import {saveBlob} from "./native-downloads.js";

function create(tag, label) {
  const node = document.createElement(tag);
  if (label) node.textContent = label;
  return node;
}

function action(label, handler) {
  const button = create("button", label);
  button.type = "button";
  button.addEventListener("click", handler);
  return button;
}

function regionPreview(dialog, session, update) {
  const stage = create("div");
  stage.className = "pdf-region-preview";
  const canvas = create("canvas");
  const outline = create("div");
  outline.className = "pdf-image-selection";
  outline.hidden = true;
  stage.append(canvas, outline);
  let anchor, renderTask, generation = 0;
  const normalizedPoint = event => {
    const bounds = stage.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width)),
      Math.min(1, Math.max(0, (event.clientY - bounds.top) / bounds.height))];
  };
  const boundsFor = event => {
    const [x, y] = normalizedPoint(event);
    return [Math.min(anchor[0], x), Math.min(anchor[1], y), Math.max(anchor[0], x), Math.max(anchor[1], y)];
  };
  const show = rectangle => {
    outline.hidden = !rectangle;
    if (!rectangle) return;
    const [left, top, right, bottom] = rectangle;
    Object.assign(outline.style, {left: `${100 * left}%`, top: `${100 * top}%`,
      width: `${100 * (right - left)}%`, height: `${100 * (bottom - top)}%`});
  };
  stage.addEventListener("pointerdown", event => {
    if (event.button !== 0 || !canvas.width || canvas.hidden) return;
    stage.setPointerCapture(event.pointerId);
    anchor = normalizedPoint(event);
    show(null);
  });
  stage.addEventListener("pointermove", event => { if (anchor) show(boundsFor(event)); });
  stage.addEventListener("pointerup", event => {
    if (!anchor) return;
    const rectangle = boundsFor(event);
    anchor = null;
    show(rectangle);
    update(rectangle);
  });
  stage.addEventListener("pointercancel", () => { anchor = null; show(null); update(null); });
  dialog.addEventListener("close", () => { generation++; renderTask?.cancel(); });
  return {stage, show, async render(number) {
    const current = ++generation;
    canvas.hidden = true;
    show(null);
    renderTask?.cancel();
    const page = await session.document.getPage(number);
    if (current !== generation) return;
    const base = page.getViewport({scale: 1});
    const width = Math.max(140, Math.min(560, dialog.clientWidth - 40));
    const scale = Math.min(width / base.width, 330 / base.height);
    const viewport = page.getViewport({scale: scale * Math.min(2, devicePixelRatio || 1)});
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    canvas.style.width = `${base.width * scale}px`;
    canvas.setAttribute("aria-label", `PDF page ${number} selection surface`);
    renderTask = page.render({canvasContext: canvas.getContext("2d", {alpha: false}), viewport});
    try { await renderTask.promise; }
    catch (error) { if (error.name !== "RenderingCancelledException") throw error; }
    if (current === generation) canvas.hidden = false;
  }};
}

export function openPdfPrepareForm(viewer, session, reload, opener) {
  const dialog = create("dialog");
  dialog.className = "material-review pdf-region-dialog";
  dialog.setAttribute("aria-label", "Prepare PDF form");
  const form = create("form");
  const settings = create("div");
  settings.className = "word-page-settings";
  const existing = create("select");
  existing.add(new Option("New field", ""));
  const groups = new Map();
  const page = create("input");
  Object.assign(page, {type: "number", min: 1, max: session.document.numPages, value: session.pageNumber || 1, required: true});
  const kind = create("select");
  for (const [value, label] of [["text", "Text"], ["multiline", "Multiline text"], ["checkbox", "Checkbox"],
    ["dropdown", "Dropdown"], ["radio", "Radio group"], ["list", "List box (multiple choices)"], ["signature", "Signature field (unsigned)"]]) {
    kind.add(new Option(label, value));
  }
  const fieldName = create("input");
  Object.assign(fieldName, {required: true, maxLength: 72});
  const options = create("textarea");
  options.rows = 3;
  const initial = create("select");
  const required = create("input");
  required.type = "checkbox";
  const positions = ["Left (%)", "Top (%)", "Right (%)", "Bottom (%)"].map((name, index) => {
    const input = create("input");
    Object.assign(input, {type: "number", min: 0, max: 100, step: .1, value: [12, 20, 52, 28][index], required: true});
    return [name, input];
  });
  for (const [name, field] of [["Radio group to move", existing], ["Page", page], ["Field type", kind], ["Field name", fieldName], ["Required", required],
    ["Dropdown choices", options], ["Default choice", initial], ...positions]) {
    const label = create("label", name);
    field.setAttribute("aria-label", name);
    label.append(field);
    settings.append(label);
  }
  existing.parentElement.hidden = true;
  const rectangle = () => positions.map(([, input]) => input.valueAsNumber / 100);
  const preview = regionPreview(dialog, session, bounds => {
    if (bounds) positions.forEach(([, input], index) => { input.value = (bounds[index] * 100).toFixed(1); });
  });
  for (const [, input] of positions) input.addEventListener("input", () => {
    if (positions.every(([, value]) => value.validity.valid)) preview.show(rectangle());
  });
  const message = create("p");
  message.setAttribute("role", "status");
  const refresh = async () => {
    if (!page.validity.valid) return;
    try { await preview.render(page.valueAsNumber); preview.show(rectangle()); }
    catch (error) { message.textContent = error.message; }
  };
  page.addEventListener("change", () => void refresh());
  const choices = () => options.value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const choiceLabel = options.parentElement;
  const help = create("p", "Drag on the page to place the field, or enter its position above.");
  const submit = create("button", "Add field");
  const toggleOptions = () => {
    const moving = Boolean(existing.value);
    const radio = !moving && kind.value === "radio";
    options.disabled = choiceLabel.hidden = moving || (!radio && !["dropdown", "list"].includes(kind.value));
    options.required = !options.disabled;
    choiceLabel.firstChild.textContent = radio ? "Radio choices" : kind.value === "list" ? "List choices" : "Dropdown choices";
    options.setAttribute("aria-label", choiceLabel.firstChild.textContent);
    initial.disabled = initial.parentElement.hidden = !radio;
    if (radio) {
      const previous = initial.value;
      const labels = choices();
      initial.replaceChildren(new Option("None", ""), ...labels.map(choice => new Option(choice, choice)));
      if (labels.includes(previous)) initial.value = previous;
    }
    for (const field of [kind, fieldName, required]) field.disabled = field.parentElement.hidden = moving;
    submit.textContent = moving ? "Move group" : "Add field";
    help.textContent = moving ? "Choose a page and draw the new position for the group."
      : radio ? "Enter one choice per line and draw a rectangle for the entire group."
        : "Drag on the page to place the field, or enter its position above.";
  };
  kind.addEventListener("change", toggleOptions);
  options.addEventListener("input", toggleOptions);
  existing.addEventListener("change", () => {
    const group = groups.get(existing.value);
    if (group) {
      page.value = group.page;
      positions.forEach(([, input], index) => { input.value = (group.rectangle[index] * 100).toFixed(1); });
      void refresh();
    }
    toggleOptions();
  });
  toggleOptions();
  const footer = create("div");
  footer.className = "dialog-actions";
  submit.type = "submit";
  submit.className = "primary";
  footer.append(action("Cancel", () => dialog.close()), submit);
  form.append(settings, help, preview.stage, message, footer);
  dialog.append(create("h2", "Prepare form"), form);
  const signal = session.abort.signal;
  const abort = () => dialog.close();
  signal.addEventListener("abort", abort, {once: true});
  dialog.addEventListener("close", () => {
    signal.removeEventListener("abort", abort);
    dialog.remove();
    if (!signal.aborted && opener.isConnected) opener.focus({preventScroll: true});
  }, {once: true});
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const field = existing.value
      ? {action: "move-radio", page: page.valueAsNumber, name: existing.value, rectangle: rectangle()}
      : {page: page.valueAsNumber, kind: kind.value, name: fieldName.value, required: required.checked,
        rectangle: rectangle(), options: choices(), default: initial.disabled ? null : initial.value || null};
    submit.disabled = settings.inert = true;
    try {
      const result = await viewer.request(session.path + "?view=pdf-form-field", {signal, body: {checksum: session.edit.checksum, field}});
      dialog.close();
      await reload(result);
      if (viewer.active?.file.id === session.file.id) await viewer.active.selectPage?.(field.page);
    } catch (error) { message.textContent = error.message; }
    finally { submit.disabled = settings.inert = false; }
  });
  document.body.append(dialog);
  dialog.showModal();
  void refresh();
  void viewer.request(session.path + "?view=pdf-form-field", {signal}).then(({radioGroups, checksum}) => {
    if (!dialog.open || checksum !== session.edit.checksum) return;
    for (const group of radioGroups) {
      groups.set(group.name, group);
      existing.add(new Option(group.name, group.name));
    }
    existing.parentElement.hidden = groups.size === 0;
  }).catch(error => { if (dialog.open) message.textContent = error.message; });
}

export function openPdfPreflight(viewer, session, opener) {
  const dialog = create("dialog");
  dialog.className = "material-review pdf-region-dialog";
  dialog.setAttribute("aria-label", "PDF preflight");
  const form = create("form");
  const label = create("label", "Minimum image DPI");
  const dpi = Object.assign(create("input"), {type: "number", min: 72, max: 1200, step: 1, value: 300, required: true});
  dpi.setAttribute("aria-label", "Minimum image DPI");
  label.append(dpi);
  const run = create("button", "Run preflight");
  run.className = "primary";
  const footer = create("div");
  footer.className = "dialog-actions";
  const status = create("p");
  status.setAttribute("role", "status");
  const results = create("div");
  results.className = "pdf-preflight-results";
  let report;
  const save = action("Save report", async () => {
    if (!report) return;
    try {
      await saveBlob(new Blob([JSON.stringify(report, null, 2)], {type: "application/json"}),
        session.file.name.replace(/\.pdf$/i, "-preflight.json"));
    } catch (error) { status.textContent = error.message; }
  });
  save.disabled = true;
  footer.append(run, save, action("Close", () => dialog.close()));
  form.append(label, footer);
  dialog.append(create("h2", "PDF preflight"), form, status, results);
  const abort = () => dialog.close();
  const signal = session.abort.signal;
  signal.addEventListener("abort", abort, {once: true});
  dialog.addEventListener("close", () => {
    signal.removeEventListener("abort", abort);
    dialog.remove();
    if (!signal.aborted && opener.isConnected) opener.focus({preventScroll: true});
  }, {once: true});

  function render(data) {
    const unembedded = new Set(data.pages.flatMap(page => page.fonts.filter(font => font.embedded === false).map(font => font.name)));
    const low = data.pages.reduce((total, page) => total + page.images.filter(image => image.belowThreshold).length, 0);
    const unlabeled = data.pages.reduce((total, page) => total + page.widgetsWithoutTooltip, 0);
    results.replaceChildren(
      create("p", `PDF ${data.version} · ${data.pages.length} pages · ${low} images below ${data.imageThreshold} DPI · ${unembedded.size} unembedded fonts`),
      create("p", `Title: ${data.title || "Missing"} · Language: ${data.language || "Missing"} · Structure tree: ${data.hasStructureTree ? "Present" : "Missing"} · Marked: ${data.marked ? "Yes" : "No"}`),
      create("p", `Form widgets without a tooltip: ${unlabeled}`),
      create("p", `Output intents: ${data.outputIntents.map(item => item.identifier || item.kind).join(", ") || "None declared"}`));
    for (const page of data.pages) {
      const section = create("details");
      const issues = page.images.some(image => image.belowThreshold) || page.fonts.some(font => font.embedded === false);
      const first = create("summary", `Page ${page.page} · ${page.rotation}°${issues ? " · Output warnings" : ""}`);
      const visit = action("Go to page " + page.page, () => {
        dialog.close();
        void session.selectPage?.(page.page);
      });
      section.append(first, visit);
      const lines = [
        ...Object.entries(page.boxes).map(([name, box]) => `${name}: ${box.map(n => Number(n.toFixed(2))).join(", ")} pt`),
        ...page.fonts.map(font => `${font.name || "Unnamed font"} · ${font.embedded === true ? "Embedded" : font.embedded === false ? "Unembedded" : "Embedding unknown"}`),
        ...page.images.map(image => `${image.pixels.join(" × ")} pixels · ${image.dpi ? image.dpi.join(" × ") + " DPI" : "DPI unavailable"}`),
      ];
      if (page.nestedScanLimited) lines.push("Depth limit reached for nested PDF objects.");
      const list = create("ul");
      list.append(...lines.map(line => create("li", line)));
      section.append(list);
      results.append(section);
    }
  }

  async function inspect() {
    if (!form.reportValidity() || run.disabled) return;
    run.disabled = save.disabled = true;
    status.textContent = "Inspecting PDF…";
    try {
      const data = await viewer.request(session.path + "?view=pdf-preflight&dpi=" + dpi.value, {signal});
      if (!dialog.open) return;
      report = data;
      render(report);
      status.textContent = "Preflight finished.";
      save.disabled = false;
    } catch (error) {
      if (dialog.open) status.textContent = error.message;
    } finally { run.disabled = false; }
  }
  form.addEventListener("submit", event => { event.preventDefault(); void inspect(); });
  document.body.append(dialog);
  dialog.showModal();
  void inspect();
}

export function openPdfTags(viewer, session, reload, opener) {
  const dialog = create("dialog");
  dialog.className = "material-review pdf-region-dialog";
  dialog.setAttribute("aria-label", "PDF tags and reading order");
  const settings = create("div");
  settings.className = "word-page-settings";
  function field(label, type, attributes = {}) {
    const row = create("label", label);
    const input = Object.assign(create(type), attributes);
    input.setAttribute("aria-label", label);
    row.append(input);
    settings.append(row);
    return input;
  }
  const tag = field("Tag in reading order", "select");
  const role = field("Tag type", "select");
  const title = field("Tag title", "input", {maxLength: 200});
  const alternateText = field("Alternate text", "textarea", {maxLength: 2000, rows: 3});
  const language = field("Tag language", "input", {maxLength: 100, placeholder: "e.g. uz-Latn"});
  const message = create("p", "Reading PDF tags…");
  message.setAttribute("role", "status");
  const footer = create("div");
  footer.className = "dialog-actions";
  const earlier = action("Move earlier", () => void commit(-1));
  const later = action("Move later", () => void commit(1));
  const save = action("Save tag", () => void commit(0));
  save.className = "primary";
  footer.append(earlier, later, save, action("Close", () => dialog.close()));
  dialog.append(create("h2", "PDF tags and reading order"), settings, message, footer);
  const tags = new Map();
  const signal = session.abort.signal;
  let checksum, roles, pending = false;
  const fields = {role, title, alternateText, language};

  function update() {
    const current = tags.get(tag.value);
    settings.hidden = !current;
    earlier.disabled = pending || !current?.canMoveEarlier;
    later.disabled = pending || !current?.canMoveLater;
    save.disabled = pending || !current;
    if (!current) return;
    const choices = current.namespaced ? [current.role] : [...new Set([current.role, ...roles])];
    role.replaceChildren(...choices.map(name => new Option(name, name)));
    role.disabled = current.namespaced;
    for (const [key, input] of Object.entries(fields)) input.value = current[key];
  }

  async function commit(move) {
    const current = tags.get(tag.value);
    if (!current || pending) return;
    const changed = Object.entries(fields).filter(([key, input]) => current[key] !== input.value);
    if (!move && !changed.length) {
      message.textContent = "No tag changes to save.";
      return;
    }
    const changes = Object.fromEntries(changed.map(([key, input]) => [key, input.value]));
    pending = settings.inert = earlier.disabled = later.disabled = save.disabled = true;
    try {
      const result = await viewer.request(session.path + "?view=pdf-tags", {signal,
        body: {checksum, tag: {id: current.id, move, ...changes}}});
      dialog.close();
      await reload(result);
    } catch (error) {
      if (!dialog.open) return;
      message.textContent = error.message;
      pending = settings.inert = save.disabled = false;
      earlier.disabled = !current.canMoveEarlier;
      later.disabled = !current.canMoveLater;
    }
  }

  const abort = () => dialog.close();
  signal.addEventListener("abort", abort, {once: true});
  dialog.addEventListener("close", () => {
    signal.removeEventListener("abort", abort);
    dialog.remove();
    if (!signal.aborted && opener.isConnected) opener.focus({preventScroll: true});
  }, {once: true});
  tag.addEventListener("change", update);
  update();
  document.body.append(dialog);
  dialog.showModal();
  void viewer.request(session.path + "?view=pdf-tags", {signal}).then(data => {
    if (!dialog.open) return;
    ({checksum, roles} = data);
    function append(nodes, depth) {
      for (const item of nodes) {
        tags.set(item.id, item);
        const label = [item.role, item.title, item.page ? `Page ${item.page}` : ""].filter(Boolean).join(" · ");
        tag.add(new Option("\u00a0\u00a0".repeat(depth) + label, item.id));
        append(item.children, depth + 1);
      }
    }
    append(data.tags, 0);
    message.textContent = "Moving a tag changes its order among tags with the same parent.";
    update();
  }).catch(error => { if (dialog.open) message.textContent = error.message; });
}

export function openPdfRedaction(viewer, session) {
  const dialog = create("dialog");
  dialog.className = "material-review pdf-region-dialog";
  dialog.setAttribute("aria-label", "Redacted PDF copy");
  const pageLabel = create("label", "Page");
  const page = create("input");
  Object.assign(page, {type: "number", min: 1, max: session.document.numPages, value: session.pageNumber || 1, required: true});
  page.setAttribute("aria-label", "Redaction page");
  pageLabel.append(page);
  const regions = [];
  let pending = null;
  const message = create("p");
  message.setAttribute("role", "status");
  const preview = regionPreview(dialog, session, bounds => {
    pending = bounds && bounds[2] - bounds[0] >= .001 && bounds[3] - bounds[1] >= .001 ? bounds : null;
    mark.disabled = !pending || regions.length >= 200;
  });
  const masks = create("div");
  masks.className = "pdf-redaction-masks";
  masks.setAttribute("aria-hidden", "true");
  preview.stage.append(masks);
  const count = create("p");
  count.setAttribute("aria-live", "polite");
  const mark = action("Mark area", () => {
    if (!pending || !page.validity.valid || regions.length >= 200) return;
    regions.push({page: page.valueAsNumber, rectangle: pending});
    pending = null;
    preview.show(null);
    update();
  });
  const undo = action("Remove last mark", () => { regions.pop(); update(); });
  const signal = session.abort.signal;
  const save = action("Save redacted copy", async () => {
    if (save.disabled) return;
    dialog.inert = save.disabled = true;
    message.textContent = "Preparing redacted copy…";
    try {
      const response = await viewer.request(session.path + "?view=pdf-redacted-copy", {signal, blob: true,
        body: {checksum: session.edit.checksum, regions}});
      await saveBlob(await response.blob(), `${session.file.name.replace(/\.pdf$/i, "")}-redacted.pdf`);
      dialog.close();
    } catch (error) { message.textContent = error.message; }
    finally { dialog.inert = false; save.disabled = !regions.length; }
  });
  function update() {
    masks.replaceChildren(...regions.filter(region => region.page === page.valueAsNumber).map(({rectangle}) => {
      const box = create("span");
      const [left, top, right, bottom] = rectangle;
      Object.assign(box.style, {left: `${100 * left}%`, top: `${100 * top}%`,
        width: `${100 * (right - left)}%`, height: `${100 * (bottom - top)}%`});
      return box;
    }));
    count.textContent = `${regions.length} ${regions.length === 1 ? "area" : "areas"} marked`;
    mark.disabled = !pending || regions.length >= 200;
    undo.disabled = save.disabled = !regions.length;
  }
  const refresh = async () => {
    pending = null;
    masks.replaceChildren();
    mark.disabled = true;
    if (!page.validity.valid) return;
    try { await preview.render(page.valueAsNumber); update(); }
    catch (error) { message.textContent = error.message; }
  };
  page.addEventListener("change", () => void refresh());
  const footer = create("div");
  footer.className = "dialog-actions";
  save.className = "primary";
  footer.append(mark, undo, action("Cancel", () => dialog.close()), save);
  dialog.append(create("h2", "Redacted copy"),
    create("p", "Draw and mark each area to conceal. The downloaded copy contains page images. Searchable text, form fields, and attachments are removed from the copy."),
    pageLabel, preview.stage, count, message, footer);
  const abort = () => dialog.close();
  signal.addEventListener("abort", abort, {once: true});
  dialog.addEventListener("close", () => {
    signal.removeEventListener("abort", abort);
    dialog.remove();
  }, {once: true});
  update();
  document.body.append(dialog);
  dialog.showModal();
  void refresh();
}

export function openPdfProtection(viewer, session) {
  const dialog = create("dialog");
  dialog.className = "material-review";
  dialog.setAttribute("aria-label", "Password-protected PDF copy");
  const form = create("form");
  const fields = create("div");
  fields.className = "word-page-settings";
  const password = create("input"), confirm = create("input");
  for (const [name, input] of [["Opening password", password], ["Confirm password", confirm]]) {
    const label = create("label", name);
    Object.assign(input, {type: "password", required: true, minLength: 12, maxLength: 127, autocomplete: "new-password"});
    input.setAttribute("aria-label", name);
    label.append(input);
    fields.append(label);
  }
  const message = create("p");
  message.setAttribute("role", "status");
  const footer = create("div");
  footer.className = "dialog-actions";
  const save = create("button", "Save protected copy");
  save.type = "submit";
  save.className = "primary";
  footer.append(action("Cancel", () => dialog.close()), save);
  form.append(fields, message, footer);
  dialog.append(create("h2", "Require a password to open"), form);
  const signal = session.abort.signal;
  const abort = () => dialog.close();
  signal.addEventListener("abort", abort, {once: true});
  dialog.addEventListener("close", () => {
    signal.removeEventListener("abort", abort);
    form.reset();
    dialog.remove();
  }, {once: true});
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (save.disabled) return;
    if (password.value !== confirm.value) {
      message.textContent = "The two passwords differ.";
      confirm.focus();
      return;
    }
    save.disabled = fields.inert = true;
    message.textContent = "Encrypting the PDF…";
    try {
      const response = await viewer.request(session.path + "?view=pdf-encrypted-copy", {signal, blob: true,
        body: {checksum: session.edit.checksum, password: password.value}});
      await saveBlob(await response.blob(), `${session.file.name.replace(/\.pdf$/i, "")}-protected.pdf`);
      dialog.close();
    } catch (error) { message.textContent = error.message; }
    finally { save.disabled = fields.inert = false; }
  });
  document.body.append(dialog);
  dialog.showModal();
}

export function openPdfMarks(viewer, session, reload) {
  const dialog = create("dialog");
  dialog.className = "material-review";
  dialog.setAttribute("aria-label", "PDF page marks");
  const form = create("form");
  const fields = create("div");
  fields.className = "word-page-settings";
  const kind = create("select");
  for (const [value, label] of [["header", "Header"], ["footer", "Footer"], ["watermark", "Watermark"], ["numbers", "Page numbers"]]) {
    kind.add(new Option(label, value));
  }
  const text = create("input");
  text.maxLength = 120;
  text.required = true;
  const pages = create("input");
  pages.placeholder = "All pages";
  pages.maxLength = 200;
  for (const [name, field] of [["Mark", kind], ["Text", text], ["PDF page range", pages]]) {
    const label = create("label", name);
    field.setAttribute("aria-label", name);
    label.append(field);
    fields.append(label);
  }
  kind.addEventListener("change", () => {
    text.disabled = text.parentElement.hidden = kind.value === "numbers";
  });
  const message = create("p");
  message.setAttribute("role", "status");
  const footer = create("div");
  footer.className = "dialog-actions";
  const submit = create("button", "Add to PDF");
  submit.type = "submit";
  submit.className = "primary";
  footer.append(action("Cancel", () => dialog.close()), submit);
  form.append(fields, message, footer);
  dialog.append(create("h2", "Page marks"), form);
  const signal = session.abort.signal;
  const abort = () => dialog.close();
  signal.addEventListener("abort", abort, {once: true});
  dialog.addEventListener("close", () => {
    signal.removeEventListener("abort", abort);
    dialog.remove();
  }, {once: true});
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const mark = {kind: kind.value, text: text.value, pages: pages.value};
    submit.disabled = fields.inert = true;
    try {
      const result = await viewer.request(session.path + "?view=pdf-marks", {signal, body: {checksum: session.edit.checksum, mark}});
      dialog.close();
      await reload(result);
    } catch (error) {
      message.textContent = error.message;
    } finally {
      submit.disabled = fields.inert = false;
    }
  });
  document.body.append(dialog);
  dialog.showModal();
}

export async function openPdfImages(viewer, session, reload) {
  const signal = session.abort.signal;
  const number = session.pageNumber;
  const url = `${session.path}?view=pdf-content&page=${number}&mode=images`;
  const {images, checksum} = await viewer.request(url, {signal});
  if (signal.aborted || number !== session.pageNumber) return;
  const pdfPage = await session.document.getPage(number);
  if (signal.aborted || number !== session.pageNumber) return;
  const dialog = create("dialog");
  dialog.className = "material-review pdf-image-editor";
  dialog.setAttribute("aria-label", "PDF image objects");
  const surface = create("div");
  surface.className = "pdf-image-preview";
  const canvas = create("canvas");
  canvas.setAttribute("aria-label", `Preview of page ${number}`);
  const outline = create("div");
  outline.className = "pdf-image-selection";
  const size = pdfPage.getViewport({scale: 1});
  const viewport = pdfPage.getViewport({scale: Math.min(550 / size.width, 380 / size.height) * Math.min(devicePixelRatio || 1, 2)});
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  surface.append(canvas, outline);
  const target = create("select");
  target.setAttribute("aria-label", "Image on page");
  for (const {id} of images) target.add(new Option(`Image ${id + 1}`, id));
  target.add(new Option("Insert new image", ""));
  const fields = create("div");
  fields.className = "pdf-image-position";
  const inputs = ["Left (%)", "Top (%)", "Width (%)", "Height (%)"].map(name => {
    const label = create("label", name);
    const input = create("input");
    input.type = "number";
    input.min = 0;
    input.max = 100;
    input.step = .01;
    label.append(input);
    fields.append(label);
    return input;
  });
  const picture = create("input");
  picture.type = "file";
  picture.accept = "image/png,image/jpeg";
  picture.setAttribute("aria-label", "PNG or JPEG image");
  const geometry = () => inputs.map(input => input.valueAsNumber);
  const showSelection = () => {
    const [left, top, width, height] = geometry();
    outline.hidden = ![left, top, width, height].every(Number.isFinite);
    Object.assign(outline.style, {left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%`});
  };
  fields.addEventListener("input", showSelection);
  const tools = create("div");
  tools.className = "dialog-actions";
  const message = create("p");
  message.setAttribute("role", "status");
  const edit = verb => async () => {
    tools.inert = fields.inert = target.disabled = picture.disabled = true;
    try {
      const change = {id: Number(target.value), action: verb};
      if (verb === "place" || verb === "insert") {
        const [left, top, width, height] = geometry();
        if (![left, top, width, height].every(Number.isFinite) || left < 0 || top < 0 || width <= 0 || height <= 0 || left + width > 100.01 || top + height > 100.01) {
          throw new Error("Enter a position and size within the page.");
        }
        const first = viewport.convertToPdfPoint(left * viewport.width / 100, top * viewport.height / 100);
        const last = viewport.convertToPdfPoint(Math.min(100, left + width) * viewport.width / 100, Math.min(100, top + height) * viewport.height / 100);
        change.bounds = [Math.min(first[0], last[0]), Math.min(first[1], last[1]), Math.max(first[0], last[0]), Math.max(first[1], last[1])];
      }
      if (verb === "replace" || verb === "insert") {
        const file = picture.files[0];
        if (!file?.size || file.size > 8 * 1024 * 1024) throw new Error("Select a PNG or JPEG image up to 8 MiB.");
        change.data = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.addEventListener("load", () => resolve(String(reader.result).split(",", 2)[1]), {once: true});
          reader.addEventListener("error", () => reject(new Error("The picture could not be read.")), {once: true});
          reader.readAsDataURL(file);
        });
      }
      const result = await viewer.request(url, {signal, body: {checksum, image: change}});
      dialog.close();
      await reload(result);
      if (viewer.active?.file.id === session.file.id && number !== viewer.active.pageNumber) await viewer.active.selectPage(number);
    } catch (error) {
      message.textContent = error.message;
    } finally {
      tools.inert = fields.inert = target.disabled = picture.disabled = false;
    }
  };
  const imageActions = [["flip-horizontal", "Flip horizontally"], ["flip-vertical", "Flip vertically"],
    ["rotate-left", "Rotate left"], ["rotate-right", "Rotate right"], ["place", "Move or resize"],
    ["replace", "Replace image"], ["remove", "Remove image"]].map(([verb, label]) => action(label, edit(verb)));
  const insert = action("Insert image", edit("insert"));
  const resetSelection = () => {
    const existing = images[target.selectedIndex];
    let bounds = [10, 10, 40, 40];
    if (existing) {
      const [x, y, x2, y2] = viewport.convertToViewportRectangle(existing.bounds);
      bounds = [Math.min(x, x2) / viewport.width, Math.min(y, y2) / viewport.height,
        Math.abs(x - x2) / viewport.width, Math.abs(y - y2) / viewport.height].map(value => value * 100);
    }
    for (const [index, input] of inputs.entries()) input.value = bounds[index].toFixed(2);
    for (const button of imageActions) button.hidden = !existing;
    insert.hidden = Boolean(existing);
    showSelection();
  };
  target.addEventListener("change", resetSelection);
  tools.append(...imageActions, insert, action("Close", () => dialog.close()));
  dialog.append(create("h2", "Image objects"), target, surface, fields, picture, message, tools);
  const abort = () => dialog.close();
  const render = pdfPage.render({canvas, viewport});
  void render.promise.catch(error => { if (dialog.open) message.textContent = error.message; });
  signal.addEventListener("abort", abort, {once: true});
  dialog.addEventListener("close", () => {
    signal.removeEventListener("abort", abort);
    render.cancel();
    dialog.remove();
  }, {once: true});
  document.body.append(dialog);
  dialog.showModal();
  resetSelection();
}

export async function openPdfStudio(viewer, session, reload) {
  const {signal} = session.abort;
  const pdf = session.document;
  if (!pdf) throw new Error("Open the PDF before organizing its pages.");
  if (pdf.numPages > 600) throw new Error("The page studio supports PDFs with up to 600 pages.");
  const note = await viewer.request("/notes/" + session.noteId, {signal});
  if (signal.aborted) return;
  const pages = Array.from({length: pdf.numPages}, (_, index) => ({page: index + 1, rotate: 0, picked: false, crop: [0, 0, 0, 0]}));
  const dialog = create("dialog");
  dialog.className = "pdf-studio";
  dialog.setAttribute("aria-label", "PDF page studio");
  const heading = create("h2", "PDF pages");
  const body = create("div");
  body.className = "pdf-studio-grid";
  const merge = create("select");
  merge.multiple = true;
  merge.setAttribute("aria-label", "PDF files to append");
  for (const file of note.attachments || []) {
    if (file.id === session.file.id || !/\.pdf$/i.test(file.name)) continue;
    const option = create("option", file.name);
    option.value = file.id;
    merge.append(option);
  }
  const mergePanel = create("details");
  mergePanel.hidden = !merge.options.length;
  mergePanel.append(create("summary", "Append PDFs from this note"), merge);
  const message = create("p");
  message.setAttribute("role", "status");
  const url = session.path + "?view=pdf-pages";
  let saving = false;
  const save = action("Save page order", () => void submit(false));
  const extract = action("Export selected pages", () => void submit(true));
  const selectAll = action("Select all", () => {
    const picked = !pages.every(page => page.picked);
    for (const page of pages) page.picked = picked;
    render();
  });
  const close = action("Cancel", () => dialog.close());
  const controls = create("div");
  controls.className = "dialog-actions";
  controls.append(selectAll, extract, close, save);
  save.className = "primary";
  dialog.append(heading, mergePanel, body, message, controls);
  const cancelOnAbort = () => dialog.close();
  let observer;
  dialog.addEventListener("cancel", event => { if (saving) event.preventDefault(); });
  dialog.addEventListener("close", () => {
    observer?.disconnect();
    signal.removeEventListener("abort", cancelOnAbort);
    dialog.remove();
  }, {once: true});
  signal.addEventListener("abort", cancelOnAbort, {once: true});

  async function submit(extractOnly) {
    if (saving) return;
    const chosen = extractOnly ? pages.filter(page => page.picked) : pages;
    if (!chosen.length) return;
    saving = true;
    message.textContent = "Preparing PDF…";
    body.inert = controls.inert = mergePanel.inert = true;
    try {
      const result = await viewer.request(url, {signal, blob: extractOnly, body: {
        checksum: session.edit.checksum, pages: chosen.map(({page, rotate, crop}) => ({page, rotate, crop})),
        append: Array.from(merge.selectedOptions, option => option.value), extract: extractOnly,
      }});
      if (extractOnly) {
        await saveBlob(await result.blob(), session.file.name.replace(/\.pdf$/i, " — selected pages.pdf"));
        message.textContent = "PDF export prepared.";
      } else {
        dialog.close();
        await reload(result);
      }
    } catch (error) {
      message.textContent = error.message;
    } finally {
      saving = false;
      body.inert = controls.inert = mergePanel.inert = false;
    }
  }

  async function thumbnail(canvas) {
    const page = await pdf.getPage(Number(canvas.dataset.page));
    if (!canvas.isConnected) return;
    const rotation = (page.rotate + Number(canvas.dataset.turn)) % 360;
    const shape = page.getViewport({scale: 1, rotation});
    const viewport = page.getViewport({rotation, scale: Math.min(240 / shape.width, 280 / shape.height)});
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({canvas, viewport}).promise;
  }

  function render() {
    observer?.disconnect();
    observer = new IntersectionObserver(items => {
      for (const item of items) if (item.isIntersecting) {
        observer.unobserve(item.target);
        void thumbnail(item.target).catch(() => item.target.setAttribute("aria-label", "Thumbnail unavailable"));
      }
    }, {root: body});
    body.replaceChildren();
    for (const [index, page] of pages.entries()) {
      const card = create("article");
      const canvas = create("canvas");
      canvas.dataset.page = page.page;
      canvas.dataset.turn = page.rotate;
      canvas.setAttribute("aria-label", `Preview of page ${page.page}`);
      const crop = create("details");
      crop.className = "pdf-crop";
      crop.append(create("summary", "Crop page"));
      const originalIndex = index => (index + 4 - page.rotate / 90) % 4;
      const showCrop = () => {
        canvas.style.clipPath = `inset(${[0, 1, 2, 3].map(index => `${page.crop[originalIndex(index)]}%`).join(" ")})`;
      };
      showCrop();
      crop.addEventListener("toggle", () => {
        if (!crop.open || crop.childElementCount > 1) return;
        for (const [index, side] of ["Top", "Right", "Bottom", "Left"].entries()) {
          const label = create("label", `${side} (%)`);
          const input = create("input");
          input.type = "number";
          input.min = "0";
          input.max = "45";
          input.step = ".1";
          input.value = page.crop[originalIndex(index)];
          input.addEventListener("input", () => {
            if (!Number.isFinite(input.valueAsNumber) || !input.validity.valid) return;
            page.crop[originalIndex(index)] = input.valueAsNumber;
            showCrop();
          });
          label.append(input);
          crop.append(label);
        }
      });
      const caption = create("label", `Page ${page.page}`);
      const select = create("input");
      select.type = "checkbox";
      select.checked = page.picked;
      select.addEventListener("change", () => {
        page.picked = select.checked;
        extract.disabled = !pages.some(page => page.picked);
      });
      caption.prepend(select);
      const move = (offset, label) => {
        const button = action(label, () => {
          pages.splice(index, 1);
          pages.splice(index + offset, 0, page);
          render();
          body.children[index + offset]?.querySelector("button")?.focus();
        });
        button.disabled = !pages[index + offset];
        return button;
      };
      const remove = action("Remove", () => { pages.splice(index, 1); render(); });
      remove.disabled = pages.length <= 1;
      const buttons = create("div");
      buttons.append(move(-1, "Earlier"), move(1, "Later"), action("Rotate", () => {
        page.rotate = (page.rotate + 90) % 360;
        render();
      }), remove);
      card.append(canvas, caption, buttons, crop);
      body.append(card);
      observer.observe(canvas);
    }
    extract.disabled = !pages.some(page => page.picked);
  }

  document.body.append(dialog);
  dialog.showModal();
  render();
}
