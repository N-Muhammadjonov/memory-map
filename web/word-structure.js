function control(tag, label) {
  const element = document.createElement(tag);
  if (label) element.textContent = label;
  return element;
}

const DIAGRAM_CHOICES = [["process", "Process"], ["hierarchy", "Hierarchy"], ["cycle", "Cycle"]];
const MAX_DIAGRAM_NODES = 8;

function drawingNodes() {
  const fields = control("fieldset");
  fields.className = "word-diagram-nodes";
  fields.append(control("legend", "Nodes"));
  const list = control("ol");
  const add = control("button", "Add node");
  add.type = "button";
  fields.append(list, add);
  let layout = "process";
  let nodes = [];

  function afterBranch(index) {
    let after = index + 1;
    while (after < nodes.length && nodes[after].depth > nodes[index].depth) after++;
    return after;
  }

  function parent(index) {
    for (let previous = index - 1; previous >= 0; previous--) {
      if (nodes[previous].depth < nodes[index].depth) return previous;
    }
    return -1;
  }

  function moveBranch(first, second) {
    const start = Math.min(first, second), middle = Math.max(first, second);
    const end = afterBranch(middle);
    nodes.splice(start, end - start, ...nodes.slice(middle, end), ...nodes.slice(start, middle));
    render(first < second ? start + end - middle : start);
  }

  function render(focusIndex = null) {
    const hierarchical = layout === "hierarchy";
    const inputs = [];
    list.replaceChildren(...nodes.map((node, index) => {
      const row = control("li");
      row.style.setProperty("--node-depth", node.depth);
      const label = control("input");
      label.type = "text";
      label.value = node.label;
      label.maxLength = 64;
      label.required = true;
      label.setAttribute("aria-label", `Node ${index + 1}`);
      label.addEventListener("input", () => { node.label = label.value; });
      inputs.push(label);
      const actions = control("div");
      actions.className = "word-diagram-node-actions";
      const button = (glyph, title, disabled, action) => {
        const controlNode = control("button", glyph);
        controlNode.type = "button";
        controlNode.title = title;
        controlNode.setAttribute("aria-label", title);
        controlNode.disabled = disabled;
        controlNode.addEventListener("click", action);
        actions.append(controlNode);
      };
      const end = afterBranch(index);
      const parentIndex = parent(index);
      let previous = index - 1;
      while (previous >= 0 && nodes[previous].depth > node.depth) previous--;
      const up = previous >= 0 && nodes[previous].depth === node.depth;
      const down = end < nodes.length && nodes[end].depth === node.depth;
      button("↑", `Move node ${index + 1} up`, !up, () => moveBranch(index, previous));
      button("↓", `Move node ${index + 1} down`, !down, () => moveBranch(index, end));
      if (hierarchical) {
        const fits = nodes.slice(index, end).every(child => child.depth < 2);
        button("←", `Outdent node ${index + 1}`, node.depth <= 1, () => {
          const boundary = afterBranch(parentIndex);
          const branch = nodes.splice(index, end - index);
          for (const child of branch) child.depth--;
          nodes.splice(boundary - branch.length, 0, ...branch);
          render(boundary - branch.length);
        });
        button("→", `Indent node ${index + 1}`, !up || !fits, () => {
          for (let child = index; child < end; child++) nodes[child].depth++;
          render(index);
        });
      }
      button("×", `Remove node ${index + 1}`, nodes.length <= 2 || (hierarchical && !index), () => {
        for (let child = index + 1; child < end; child++) nodes[child].depth--;
        nodes.splice(index, 1);
        render(Math.min(index, nodes.length - 1));
      });
      row.append(label, actions);
      return row;
    }));
    add.disabled = nodes.length >= MAX_DIAGRAM_NODES;
    if (focusIndex !== null) inputs[focusIndex]?.focus({preventScroll: true});
  }

  add.addEventListener("click", () => {
    nodes.push({label: "", depth: layout === "hierarchy" ? 1 : 0});
    render(nodes.length - 1);
  });

  return {
    fields,
    set(style, source) {
      if (source) nodes = source.map(node => ({...node}));
      else if (style !== layout) nodes.forEach((node, index) => { node.depth = style === "hierarchy" && index ? 1 : 0; });
      layout = style;
      render();
    },
    value() { return nodes; },
  };
}

export function openWordDrawing(viewer, session, reload, {arrange = false, wordArt = false, smartArt = false} = {}) {
  const dialog = control("dialog");
  dialog.className = "material-review";
  const title = arrange ? "Position and wrap objects" : wordArt ? "WordArt" : smartArt ? "SmartArt" : "Word shapes and charts";
  dialog.setAttribute("aria-label", title);
  const form = control("form");
  const fields = control("div");
  fields.className = "word-page-settings";
  function field(label, tag, options = {}) {
    const row = control("label", label);
    const input = Object.assign(control(tag), options);
    input.setAttribute("aria-label", label);
    row.append(input);
    fields.append(row);
    return input;
  }
  const existing = field("Drawing object", "select");
  if (!arrange) existing.add(new Option("Insert a new object", ""));
  const records = new Map();
  for (const image of viewer.container.querySelectorAll("[data-word-drawing]")) {
    const data = JSON.parse(image.dataset.wordDrawing);
    if (data.kind === "model3d") continue;
    if (!arrange && (["picture", "group"].includes(data.kind) || wordArt !== (data.style === "wordArt") ||
        smartArt !== (data.kind === "diagram"))) continue;
    records.set(String(data.id), data);
    existing.add(new Option(data.label || `${data.kind} ${data.id}`, data.id));
  }
  if (arrange && !records.size) throw new Error("No supported drawing or picture is available in this document.");
  if ((arrange || wordArt || smartArt) && records.has(String(session.selectedWordDrawing))) existing.value = session.selectedWordDrawing;
  existing.parentElement.hidden = !records.size;
  const kind = field("Drawing type", "select");
  kind.append(new Option("Shape", "shape"), new Option("Chart", "chart"));
  if (arrange) kind.append(new Option("Picture", "picture"), new Option("Group", "group"));
  if (arrange || smartArt) kind.add(new Option("Diagram", "diagram"));
  const style = field(smartArt ? "Diagram layout" : "Style", "select");
  const label = field(wordArt ? "WordArt text" : smartArt ? "Diagram name" : "Label", "input", {maxLength: 120, required: wordArt});
  const color = field(wordArt ? "Text fill" : smartArt ? "Accent color" : "Color", "input", {type: "color", value: "#3868a5"});
  const width = field("Width (pt)", "input", {type: "number", min: smartArt ? 170 : 12, max: 450, step: "any",
    value: smartArt ? 410 : wordArt ? 220 : 192, required: true});
  const height = field("Height (pt)", "input", {type: "number", min: smartArt ? 92 : 12, max: 450, step: "any",
    value: smartArt ? 195 : wordArt ? 75 : 90, required: true});
  const nodeEditor = smartArt ? drawingNodes() : null;
  if (nodeEditor) {
    fields.append(nodeEditor.fields);
    style.addEventListener("change", () => nodeEditor.set(style.value));
  }
  const warp = field("Text shape", "select");
  for (const [value, name] of [["straight", "Straight"], ["arch-up", "Arch up"], ["arch-down", "Arch down"]]) warp.add(new Option(name, value));
  const size = field("Font size (pt)", "input", {type: "number", min: 10, max: 72, step: 0.5, value: 32, required: true});
  const outline = field("Text outline", "input", {type: "checkbox"});
  const outlineColor = field("Outline color", "input", {type: "color", value: "#152c4c"});
  const shadow = field("Drop shadow", "input", {type: "checkbox"});
  for (const input of [warp, size, outline, shadow]) input.parentElement.hidden = input.disabled = !wordArt;
  const syncOutline = () => { outlineColor.parentElement.hidden = outlineColor.disabled = !wordArt || !outline.checked; };
  outline.addEventListener("change", syncOutline);
  const rows = field("Categories and values", "textarea", {rows: 4, maxLength: 2500, placeholder: "January, 12\nFebruary, 18"});
  const wrap = field("Text wrapping", "select");
  for (const [value, name] of [["inline", "In line with text"], ["square", "Square"], ["top-bottom", "Top and bottom"],
    ["behind", "Behind text"], ["front", "In front of text"]]) wrap.add(new Option(name, value));
  const align = field("Horizontal position", "select");
  for (const [value, name] of [["left", "Left"], ["center", "Center"], ["right", "Right"]]) align.add(new Option(name, value));
  const gap = field("Text distance (pt)", "input", {type: "number", min: 0, max: 36, step: "any", value: 8, required: true});
  const fixed = field("Fix position on page", "input", {type: "checkbox"});
  fixed.title = "Measure from the edge of the page that contains the anchor paragraph.";
  const x = field("Horizontal offset (pt)", "input", {type: "number", min: -1440, max: 1440, step: "any", value: 0, required: true});
  const y = field("Vertical offset (pt)", "input", {type: "number", min: -1440, max: 1440, step: "any", value: 0, required: true});
  const rotation = field("Rotation (degrees)", "input", {type: "number", min: -360, max: 360, step: "any", value: 0, required: true});
  const flipH = field("Flip horizontally", "input", {type: "checkbox"});
  const flipV = field("Flip vertically", "input", {type: "checkbox"});
  const anchor = field("Anchor paragraph", "select");
  const after = field("Insert after", "select");
  after.add(new Option("End of document", ""));
  anchor.add(new Option("Current paragraph or end of document", ""));
  for (const block of viewer.container.querySelectorAll(".word-page > [data-word-id], .word-sheet > [data-word-id]")) {
    const caption = block.textContent.trim().replace(/\s+/g, " ");
    after.add(new Option(caption.slice(0, 60) || `Paragraph ${Number(block.dataset.wordId) + 1}`, block.dataset.wordId));
    if (block.hasAttribute("data-word-editable")) anchor.add(new Option(after.lastChild.label, block.dataset.wordId));
  }
  const layerActions = [["Bring forward", "forward"], ["Send backward", "backward"]].map(([name, value]) => {
    const button = control("button", name);
    button.type = "submit";
    button.value = value;
    return button;
  });
  function updatePlacement() {
    const inline = wrap.value === "inline";
    const overlay = wrap.value === "front" || wrap.value === "behind";
    for (const field of [align, gap]) field.parentElement.hidden = field.disabled = inline || overlay;
    for (const field of [x, y, fixed]) field.parentElement.hidden = field.disabled = !overlay;
    for (const [field, pageLabel, offsetLabel] of [[x, "From left edge (pt)", "Horizontal offset (pt)"],
      [y, "From top edge (pt)", "Vertical offset (pt)"]]) {
      const caption = overlay && fixed.checked ? pageLabel : offsetLabel;
      field.parentElement.firstChild.textContent = caption;
      field.setAttribute("aria-label", caption);
    }
    anchor.parentElement.hidden = anchor.disabled = inline;
    after.parentElement.hidden = !inline || Boolean(existing.value);
    align.options[1].disabled = wrap.value === "square";
    if (align.value === "center" && align.options[1].disabled) align.value = "left";
    const ordered = overlay ? [...records.values()].filter(record => record.placement?.wrap === wrap.value)
      .sort((first, second) => first.placement.layer - second.placement.layer) : [];
    const index = ordered.findIndex(record => String(record.id) === existing.value);
    for (const [position, button] of layerActions.entries()) {
      button.hidden = !arrange || !overlay;
      button.disabled = index === -1 || index === (position === 0 ? ordered.length - 1 : 0);
    }
  }
  function update() {
    const chart = kind.value === "chart";
    const art = wordArt || records.get(existing.value)?.style === "wordArt";
    const diagram = kind.value === "diagram";
    const choices = diagram ? DIAGRAM_CHOICES : art ? [["wordArt", "WordArt"]] : chart ? [["column", "Column"], ["line", "Line"]] : [["rect", "Rectangle"], ["roundRect", "Rounded rectangle"],
      ["ellipse", "Ellipse"], ["triangle", "Triangle"], ["rightArrow", "Arrow"], ["line", "Line"], ["textBox", "Text box"]];
    style.replaceChildren(...choices.map(([value, name]) => new Option(name, value)));
    rows.parentElement.hidden = rows.disabled = !chart || arrange;
    rows.required = chart;
    for (const field of [rotation, flipH, flipV]) field.parentElement.hidden = field.disabled = chart || diagram;
    updatePlacement();
  }
  kind.addEventListener("change", update);
  wrap.addEventListener("change", updatePlacement);
  fixed.addEventListener("change", updatePlacement);
  function showDrawing() {
    const selected = records.get(existing.value);
    kind.disabled = Boolean(selected);
    kind.value = selected?.kind || (smartArt ? "diagram" : "shape");
    update();
    for (const option of wrap.options) option.disabled = selected?.kind === "group" && !["front", "behind"].includes(option.value);
    wrap.value = selected?.placement?.wrap || "inline";
    align.value = selected?.placement?.align || "left";
    gap.value = selected?.placement?.gap ?? 8;
    fixed.checked = Boolean(selected?.placement?.fixedOnPage);
    x.value = selected?.placement?.x ?? 0;
    y.value = selected?.placement?.y ?? 0;
    rotation.value = selected?.rotation ?? 0;
    flipH.checked = Boolean(selected?.flipH);
    flipV.checked = Boolean(selected?.flipV);
    anchor.value = "";
    updatePlacement();
    if (arrange) {
      for (const field of [kind, style, label, color, width, height]) field.parentElement.hidden = field.disabled = true;
    }
    if (wordArt) {
      for (const field of [kind, style]) field.parentElement.hidden = field.disabled = true;
      label.value = selected?.label ?? "";
      warp.value = selected?.wordArt?.warp ?? "straight";
      size.value = selected?.wordArt?.size ?? 32;
      outline.checked = Boolean(selected?.wordArt?.outline);
      outlineColor.value = selected?.wordArt?.outline ?? "#152c4c";
      shadow.checked = Boolean(selected?.wordArt?.shadow);
      syncOutline();
    }
    if (smartArt) {
      kind.parentElement.hidden = kind.disabled = true;
      style.value = selected?.style ?? "process";
      label.value = selected?.label ?? "";
      color.value = selected?.color ?? "#3868a5";
      width.value = selected?.width ?? 410;
      height.value = selected?.height ?? 195;
      nodeEditor.set(style.value, selected?.nodes ?? [{label: "", depth: 0}, {label: "", depth: 0}]);
    }
    if (!selected) return;
    style.value = selected.style;
    label.value = selected.label;
    color.value = selected.color;
    width.value = selected.width;
    height.value = selected.height;
    rows.value = (selected.rows || []).map(row => row.join(", ")).join("\n");
  }
  existing.addEventListener("change", showDrawing);
  showDrawing();
  const message = control("p");
  message.setAttribute("role", "status");
  const footer = control("div");
  footer.className = "dialog-actions";
  const cancel = control("button", "Cancel");
  cancel.type = "button";
  cancel.addEventListener("click", () => dialog.close());
  const submit = control("button", "Save drawing");
  submit.type = "submit";
  submit.className = "primary";
  footer.append(cancel, submit, ...layerActions);
  form.append(fields, message, footer);
  dialog.append(control("h2", arrange || wordArt || smartArt ? title : "Shapes and charts"), form);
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
    const object = {kind: kind.value, style: style.value, label: label.value, color: color.value,
      width: width.valueAsNumber, height: height.valueAsNumber};
    if (object.kind === "diagram") object.nodes = nodeEditor ? nodeEditor.value() : records.get(existing.value)?.nodes;
    if (object.style === "wordArt") {
      object.wordArt = wordArt
        ? {warp: warp.value, size: size.valueAsNumber, outline: outline.checked ? outlineColor.value : null, shadow: shadow.checked}
        : records.get(existing.value)?.wordArt;
    }
    if (!rotation.disabled) Object.assign(object, {rotation: rotation.valueAsNumber, flipH: flipH.checked, flipV: flipV.checked});
    const structure = {action: existing.value ? "edit-object" : "insert-object", object,
      id: existing.value === "" ? null : Number(existing.value), after: after.value === "" ? null : Number(after.value)};
    if (wrap.value !== "inline") {
      object.placement = wrap.value === "front" || wrap.value === "behind"
        ? {wrap: wrap.value, x: x.valueAsNumber, y: y.valueAsNumber, fixedOnPage: fixed.checked,
          layer: records.get(existing.value)?.placement?.layer}
        : {wrap: wrap.value, align: align.value, gap: gap.valueAsNumber};
      if (anchor.value !== "") structure.anchor = Number(anchor.value);
    }
    if (["picture", "group"].includes(kind.value)) {
      structure.action = kind.value === "picture" ? "position-picture" : "position-group";
      structure.placement = object.placement;
      structure.rotation = object.rotation;
      structure.flipH = object.flipH;
      structure.flipV = object.flipV;
      delete structure.object;
    }
    if (layerActions.includes(event.submitter)) structure.layerDirection = event.submitter.value;
    submit.disabled = fields.inert = true;
    for (const button of layerActions) button.disabled = true;
    try {
      if (kind.value === "chart") object.rows = rows.value.split(/\r?\n/).filter(line => line.trim()).map(line => {
        const separator = line.lastIndexOf(",");
        const number = line.slice(separator + 1).trim();
        if (separator < 1 || !number || !Number.isFinite(Number(number))) throw new Error("Enter each chart row as a category, then a number.");
        return [line.slice(0, separator).trim(), Number(number)];
      });
      const result = await viewer.request(session.path + "?view=docx-edit", {signal, body: {checksum: session.edit.checksum, structure}});
      dialog.close();
      await reload(result);
    } catch (error) { message.textContent = error.message; }
    finally { submit.disabled = fields.inert = false; updatePlacement(); }
  });
  document.body.append(dialog);
  dialog.showModal();
}

export function openWordGroups(viewer, session, reload) {
  const records = new Map([...viewer.container.querySelectorAll("[data-word-drawing]")].map(image => {
    const drawing = JSON.parse(image.dataset.wordDrawing);
    return [drawing.id, drawing];
  }));
  const candidates = [...records.values()].filter(item => ["picture", "shape", "group"].includes(item.kind) &&
    ["front", "behind"].includes(item.placement?.wrap));
  const groups = [...records.values()].filter(item => item.kind === "group");
  if (candidates.length < 2 && !groups.length) {
    throw new Error("Position at least two drawings in front of or behind the text to group them.");
  }
  const dialog = control("dialog");
  dialog.className = "material-review";
  dialog.setAttribute("aria-label", "Group or ungroup drawings");
  const list = control("fieldset");
  list.className = "word-group-list";
  list.append(control("legend", "Drawings"));
  const entries = candidates.map(drawing => {
    const name = drawing.label || `${drawing.kind} ${drawing.id}`;
    const row = control("label", name);
    const check = control("input");
    check.type = "checkbox";
    check.value = drawing.id;
    check.checked = drawing.id === session.selectedWordDrawing;
    row.prepend(check);
    list.append(row);
    return check;
  });
  list.hidden = candidates.length < 2;
  const grouping = control("button", "Group selected drawings");
  grouping.type = "button";
  grouping.hidden = list.hidden;
  const select = control("select");
  select.setAttribute("aria-label", "Group to ungroup");
  for (const group of groups) select.add(new Option(`${group.count} drawings (#${group.id})`, group.id));
  if (groups.some(group => group.id === session.selectedWordDrawing)) select.value = session.selectedWordDrawing;
  const ungroup = control("button", "Ungroup drawing");
  ungroup.type = "button";
  select.hidden = ungroup.hidden = !groups.length;
  const close = control("button", "Close");
  close.type = "button";
  close.addEventListener("click", () => dialog.close());
  const footer = control("div");
  footer.className = "dialog-actions";
  footer.append(close, grouping, ungroup);
  const message = control("p");
  message.setAttribute("role", "status");
  const hint = control("p", "Choose consecutive layers on the same anchor paragraph with matching text wrapping and positioning.");
  hint.hidden = list.hidden;
  dialog.append(control("h2", "Group objects"), hint, list, select, message, footer);
  const {signal} = session.abort;
  const abort = () => dialog.close();
  signal.addEventListener("abort", abort, {once: true});
  dialog.addEventListener("close", () => {
    signal.removeEventListener("abort", abort);
    dialog.remove();
  }, {once: true});
  const selected = () => entries.filter(entry => entry.checked).map(entry => Number(entry.value));
  const sync = () => { grouping.disabled = selected().length < 2 || selected().length > 16; };
  for (const entry of entries) entry.addEventListener("change", sync);
  sync();
  const save = async structure => {
    message.textContent = "";
    list.inert = select.disabled = grouping.disabled = ungroup.disabled = true;
    try {
      const result = await viewer.request(session.path + "?view=docx-edit", {signal, body: {checksum: session.edit.checksum, structure}});
      dialog.close();
      await reload(result);
    } catch (error) { message.textContent = error.message; }
    finally { list.inert = select.disabled = ungroup.disabled = false; sync(); }
  };
  grouping.addEventListener("click", () => void save({action: "group-drawings", ids: selected()}));
  ungroup.addEventListener("click", () => void save({action: "ungroup-drawing", id: Number(select.value)}));
  document.body.append(dialog);
  dialog.showModal();
}

export function openWordSort(viewer, session, reload) {
  const blocks = [...viewer.container.querySelectorAll(".word-page > [data-word-id], .word-sheet > [data-word-id]")]
    .filter(block => block.textContent.trim());
  if (blocks.length < 2) throw new Error("This document has fewer than two text paragraphs to sort.");
  const dialog = control("dialog");
  dialog.className = "material-review";
  dialog.setAttribute("aria-label", "Sort Word paragraphs");
  const form = control("form");
  const fields = control("div");
  fields.className = "word-page-settings";
  const order = control("select");
  order.append(new Option("A to Z", "ascending"), new Option("Z to A", "descending"));
  const first = control("select"), last = control("select");
  for (const block of blocks) {
    const label = block.textContent.trim().replace(/\s+/g, " ").slice(0, 80);
    first.add(new Option(label, block.dataset.wordId));
    last.add(new Option(label, block.dataset.wordId));
  }
  last.selectedIndex = blocks.length - 1;
  for (const [title, field] of [["First paragraph", first], ["Last paragraph", last], ["Order", order]]) {
    const label = control("label", title);
    label.append(field);
    fields.append(label);
  }
  const message = control("p");
  message.setAttribute("role", "status");
  const footer = control("div");
  footer.className = "dialog-actions";
  const cancel = control("button", "Cancel");
  cancel.type = "button";
  cancel.addEventListener("click", () => dialog.close());
  const submit = control("button", "Sort paragraphs");
  submit.type = "submit";
  submit.className = "primary";
  footer.append(cancel, submit);
  form.append(fields, message, footer);
  dialog.append(control("h2", "Sort paragraphs"), form);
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
    const structure = {action: "sort-paragraphs", first: Number(first.value), last: Number(last.value), order: order.value};
    submit.disabled = fields.inert = true;
    try {
      const result = await viewer.request(session.path + "?view=docx-edit", {signal, body: {checksum: session.edit.checksum, structure}});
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

export function openWordInsert(viewer, session, reload, kind) {
  const labelText = {table: "table", picture: "picture", link: "link", "page-break": "page break", object: "document element"}[kind];
  const dialog = control("dialog");
  dialog.className = "material-review";
  dialog.setAttribute("aria-label", `Insert Word ${labelText}`);
  const form = control("form");
  const fields = control("div");
  fields.className = "word-page-settings";
  let configureObject = () => {};
  for (const [name, value, max] of kind === "table" ? [["Rows", 3, 30], ["Columns", 2, 12]] : []) {
    const label = control("label", name);
    const field = control("input");
    Object.assign(field, {name: name.toLowerCase(), type: "number", min: "1", max: String(max), value: String(value), required: true});
    label.append(field);
    fields.append(label);
  }
  if (kind === "picture") {
    const label = control("label", "Picture file");
    const file = control("input");
    Object.assign(file, {name: "picture", type: "file", accept: "image/png,image/jpeg", required: true});
    label.append(file);
    fields.append(label);
  } else if (kind === "link") {
    for (const [name, title, type, maxLength] of [["address", "Web address", "url", 2048], ["title", "Text to display", "text", 300]]) {
      const label = control("label", title);
      const input = control("input");
      Object.assign(input, {name, type, maxLength, required: true});
      label.append(input);
      fields.append(label);
    }
  } else if (kind === "object") {
    const typeLabel = control("label", "Element");
    const type = control("select");
    type.name = "element";
    type.setAttribute("aria-label", "Element");
    const options = [["blank-page", "Blank page"], ["column-break", "Column break"], ["symbol", "Symbol"],
      ["date", "Date or time"], ["equation", "Equation"], ["header", "Header"],
      ["footer", "Footer"], ["numbers", "Page numbers in footer"],
      ["section-nextPage", "Section break · Next page"], ["section-continuous", "Section break · Continuous"],
      ["section-evenPage", "Section break · Even page"], ["section-oddPage", "Section break · Odd page"]];
    for (const [value, label] of options) type.add(new Option(label, value));
    typeLabel.append(type);
    const textLabel = control("label");
    const caption = control("span", "Text");
    const text = control("input");
    text.type = "text";
    text.name = "text";
    text.maxLength = 160;
    textLabel.append(caption, text);
    const symbolLabel = control("label", "Common symbols");
    const symbols = control("select");
    symbols.setAttribute("aria-label", "Common symbols");
    symbols.add(new Option("Choose a symbol", ""));
    for (const symbol of ["©", "®", "™", "°", "§", "¶", "•", "→", "±", "×", "÷", "≤", "≥", "Ω", "π", "∞"]) symbols.add(new Option(symbol));
    symbols.addEventListener("change", () => { text.value = symbols.value; });
    symbolLabel.append(symbols);
    const stationeryFields = [];
    function markSelect(name, label, values) {
      const row = control("label", label);
      const select = control("select");
      select.name = name;
      select.setAttribute("aria-label", label);
      for (const [value, title] of values) select.add(new Option(title, value));
      row.append(select);
      stationeryFields.push(select);
      return select;
    }
    const count = Math.max(1, viewer.container.querySelectorAll(".word-sheet").length);
    markSelect("section", "Apply to", [["", "All sections"], ...Array.from({length: count}, (_, index) =>
      [String(index), `Section ${index + 1}`])]);
    markSelect("variant", "Pages", [["default", "Default / odd pages"], ["first", "First page of section"],
      ["even", "Even pages (enables separate even pages for this document)"]]);
    const treatment = markSelect("mode", "Header or footer action", [["replace", "Set content"], ["inherit", "Link to previous section"],
      ["blank", "Leave blank in this section"]]);
    fields.append(typeLabel, ...stationeryFields.map(input => input.parentElement), textLabel, symbolLabel);
    configureObject = position => {
      function update() {
        const mode = type.value;
        const stationery = ["header", "footer", "numbers"].includes(mode);
        position.hidden = stationery;
        for (const input of stationeryFields) input.parentElement.hidden = input.disabled = !stationery;
        textLabel.hidden = text.disabled = ["blank-page", "column-break"].includes(mode) || mode.startsWith("section-") ||
          (stationery && treatment.value !== "replace");
        text.required = !text.disabled && mode !== "numbers";
        text.maxLength = stationery ? 200 : 160;
        caption.textContent = mode === "numbers" ? "Optional text before the page number" : "Text";
        symbolLabel.hidden = mode !== "symbol";
        text.placeholder = mode === "equation" ? "e.g. a² + b² = c²" : "";
      }
      type.addEventListener("change", () => {
        text.value = type.value === "date" ? new Intl.DateTimeFormat(undefined, {dateStyle: "medium"}).format(new Date()) : "";
        update();
      });
      treatment.addEventListener("change", update);
      update();
    };
  }
  const position = control("label", "Insert after");
  const after = control("select");
  after.name = "after";
  after.setAttribute("aria-label", "Insert after");
  after.add(new Option("End of document", ""));
  const blocks = viewer.container.querySelectorAll(".word-page > [data-word-id], .word-sheet > [data-word-id]");
  for (const block of blocks) {
    const label = block.textContent.trim().replace(/\s+/g, " ");
    after.add(new Option(label ? label.slice(0, 66) : `Empty paragraph ${Number(block.dataset.wordId) + 1}`, block.dataset.wordId));
  }
  position.append(after);
  fields.append(position);
  configureObject(position);
  const message = control("p");
  message.setAttribute("role", "status");
  const footer = control("div");
  footer.className = "dialog-actions";
  const cancel = control("button", "Cancel");
  cancel.type = "button";
  cancel.addEventListener("click", () => dialog.close());
  const insert = control("button", `Insert ${labelText}`);
  insert.type = "submit";
  insert.className = "primary";
  footer.append(cancel, insert);
  form.append(fields, message, footer);
  dialog.append(control("h2", `Insert ${labelText}`), form);
  const signal = session.abort.signal;
  const abort = () => dialog.close();
  signal.addEventListener("abort", abort, {once: true});
  dialog.addEventListener("close", () => {
    signal.removeEventListener("abort", abort);
    dialog.remove();
  }, {once: true});
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (insert.disabled) return;
    const values = new FormData(form);
    const structure = {action: `insert-${kind}`, after: after.value === "" ? null : Number(after.value)};
    insert.disabled = fields.inert = true;
    try {
      if (kind === "table") Object.assign(structure, {rows: Number(values.get("rows")), columns: Number(values.get("columns"))});
      if (kind === "link") Object.assign(structure, {address: values.get("address").trim(), title: values.get("title")});
      if (kind === "object") {
        const element = values.get("element");
        const text = values.get("text") || "";
        if (["header", "footer", "numbers"].includes(element)) {
          Object.assign(structure, {action: "page-marks", kind: element, text, variant: values.get("variant"), mode: values.get("mode"),
            section: values.get("section") === "" ? null : Number(values.get("section"))});
        }
        else if (element.startsWith("section-")) Object.assign(structure, {action: "insert-section-break", kind: element.slice(8)});
        else Object.assign(structure, {action: `insert-${element}`, text});
      }
      if (kind === "picture") {
        const file = values.get("picture");
        if (!file?.size || file.size > 4.5 * 1024 * 1024) throw new Error("Select a PNG or JPEG image up to 4.5 MiB.");
        const reader = new FileReader();
        structure.image = await new Promise((resolve, reject) => {
          reader.addEventListener("load", () => resolve(String(reader.result).split(",", 2)[1]), {once: true});
          reader.addEventListener("error", () => reject(new Error("The picture file could not be read.")), {once: true});
          reader.readAsDataURL(file);
        });
        structure.title = file.name;
      }
      const result = await viewer.request(session.path + "?view=docx-edit", {signal, body: {checksum: session.edit.checksum, structure}});
      await reload(result);
      dialog.close();
    } catch (error) {
      message.textContent = error.message;
    } finally {
      insert.disabled = fields.inert = false;
    }
  });
  document.body.append(dialog);
  dialog.showModal();
}

export function openWordOutline(viewer, session) {
  const documentPage = viewer.container.querySelector(".word-page");
  const headings = [...documentPage?.querySelectorAll("h1, h2, h3, h4, h5, h6") || []];
  const dialog = control("dialog");
  dialog.className = "material-review word-outline";
  dialog.setAttribute("aria-label", "Document headings");
  const contents = control("nav");
  contents.setAttribute("aria-label", "Jump to heading");
  for (const heading of headings) {
    const jump = control("button", heading.textContent.trim() || "Untitled heading");
    jump.type = "button";
    jump.style.marginInlineStart = `${(Number(heading.tagName[1]) - 1) * 12}px`;
    jump.addEventListener("click", () => {
      dialog.close();
      heading.scrollIntoView({block: "center", inline: "nearest"});
    });
    contents.append(jump);
  }
  const close = control("button", "Close");
  close.type = "button";
  close.addEventListener("click", () => dialog.close());
  dialog.append(control("h2", "Document headings"), headings.length ? contents : control("p", "This document has no headings."), close);
  const abort = () => dialog.close();
  session.abort.signal.addEventListener("abort", abort, {once: true});
  dialog.addEventListener("close", () => {
    session.abort.signal.removeEventListener("abort", abort);
    dialog.remove();
  }, {once: true});
  document.body.append(dialog);
  dialog.showModal();
}

export function openWordPageSetup(viewer, session, reload) {
  const dialog = control("dialog");
  dialog.className = "material-review";
  dialog.setAttribute("aria-label", "Word page setup");
  const form = control("form");
  const fields = control("div");
  fields.className = "word-page-settings";
  const sectionCount = viewer.container.querySelectorAll(".word-sheet").length;
  const settings = [
    ["Apply to", "section", Array.from({length: sectionCount}, (_, index) => [String(index), `Section ${index + 1}`]), "All sections"],
    ["Size", "size", [["letter", "Letter"], ["a5", "A5"], ["a4", "A4"], ["a3", "A3"], ["legal", "Legal"]]],
    ["Orientation", "orientation", [["portrait", "Portrait"], ["landscape", "Landscape"]]],
    ["Margins", "margins", [["normal", "Normal · 1 in"], ["narrow", "Narrow · 0.5 in"], ["wide", "Wide · 1.5 in"]]],
    ["Columns", "columns", [["1", "One"], ["2", "Two"], ["3", "Three"]]],
    ["Line numbers", "lineNumbers", [["none", "None"], ["continuous", "Continuous"], ["newPage", "Restart on each page"], ["newSection", "Restart in each section"]]],
    ["Hyphenation (whole document)", "hyphenation", [["on", "Automatic"], ["off", "None"]]],
  ];
  for (const [label, name, values, placeholder = "Keep current"] of settings) {
    if (name === "section" && sectionCount < 2) continue;
    const row = control("label", label);
    const select = control("select");
    select.name = name;
    select.add(new Option(placeholder, ""));
    for (const [value, text] of values) select.add(new Option(text, value));
    row.append(select);
    fields.append(row);
  }
  const message = control("p");
  message.setAttribute("role", "status");
  const footer = control("div");
  footer.className = "dialog-actions";
  const cancel = control("button", "Cancel");
  cancel.type = "button";
  cancel.addEventListener("click", () => dialog.close());
  const submit = control("button", "Apply page setup");
  submit.type = "submit";
  submit.className = "primary";
  footer.append(cancel, submit);
  form.append(fields, message, footer);
  dialog.append(control("h2", "Page setup"), form);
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
    const selected = [...new FormData(form)].filter(([, value]) => value !== "");
    if (!selected.some(([key]) => key !== "section")) {
      message.textContent = "Choose a page setting to change.";
      return;
    }
    const structure = {action: "page-layout", ...Object.fromEntries(selected.map(([key, value]) =>
      [key, key === "section" || key === "columns" ? Number(value) : value]))};
    submit.disabled = fields.inert = true;
    try {
      const result = await viewer.request(session.path + "?view=docx-edit", {signal, body: {checksum: session.edit.checksum, structure}});
      dialog.close();
      await reload(result);
      if (viewer.active?.file.id === session.file.id) await viewer.usePageLayout(viewer.active);
    } catch (error) {
      message.textContent = error.message;
    } finally {
      submit.disabled = fields.inert = false;
    }
  });
  document.body.append(dialog);
  dialog.showModal();
}

export function openWordStructure(viewer, session, reload) {
  const documentPage = viewer.container.querySelector(".word-page");
  if (!documentPage) throw new Error("Open the Word layout first.");
  const tables = [...documentPage.querySelectorAll("table[data-word-table]")];
  const sections = [...documentPage.querySelectorAll(".word-sheet")];
  if (!tables.length && sections.length < 2) throw new Error("This document has no table or section to organize.");
  const dialog = control("dialog");
  dialog.className = "material-review";
  dialog.setAttribute("aria-label", "Word tables and sections");
  const error = control("p");
  error.setAttribute("role", "status");
  const choices = control("div");
  choices.className = "word-structure-options";
  const action = control("select");
  action.setAttribute("aria-label", "Structure action");
  const submit = control("button", "Apply to document");
  submit.type = "button";
  submit.className = "primary";
  const close = control("button", "Cancel");
  close.type = "button";
  const controls = control("div");
  controls.className = "dialog-actions";
  controls.append(close, submit);
  close.addEventListener("click", () => dialog.close());
  const targets = new Map();
  const target = control("select");
  target.setAttribute("aria-label", "Table or section");
  for (const [index, table] of tables.entries()) {
    const value = `table-${index}`;
    targets.set(value, table);
    target.add(new Option(`Table ${index + 1}`, value));
  }
  if (sections.length > 1) for (const [index, section] of sections.entries()) {
    const value = `section-${index}`;
    targets.set(value, section);
    target.add(new Option(`Section ${index + 1}`, value));
  }
  const row = control("select");
  row.setAttribute("aria-label", "Row");
  const column = control("select");
  column.setAttribute("aria-label", "Cell");
  const menu = {"add-row": "Add row below", "remove-row": "Remove row", "add-column": "Add column to the right",
    "remove-column": "Remove column", "merge-right": "Merge with right cell", "split-cell": "Split merged cell",
    "merge-down": "Merge with cell below", "split-vertical": "Split vertical merge"};
  const sectionMenu = {"section-up": "Move section earlier", "section-down": "Move section later"};
  const updateControls = () => {
    const isTable = target.value.startsWith("table-");
    const usesCell = !["add-row", "remove-row"].includes(action.value);
    column.hidden = !isTable || (!usesCell && !column.options.length);
    submit.disabled = isTable && (!row.options.length || (usesCell && !column.options.length));
  };
  const redrawColumns = () => {
    column.replaceChildren();
    const cells = targets.get(target.value)?.rows?.[Number(row.value)]?.cells;
    for (const [index, cell] of [...(cells || [])].entries()) column.add(new Option(`Cell ${index + 1}`, cell.dataset.wordCell ?? index));
    updateControls();
  };
  const redraw = () => {
    const active = targets.get(target.value);
    const isTable = active.tagName === "TABLE";
    row.hidden = !isTable;
    row.replaceChildren();
    action.replaceChildren();
    for (const [key, label] of Object.entries(isTable ? menu : sectionMenu)) action.add(new Option(label, key));
    if (isTable) for (let index = 0; index < active.rows.length; index++) row.add(new Option(`Row ${index + 1}`, index));
    redrawColumns();
  };
  target.addEventListener("change", redraw);
  row.addEventListener("change", redrawColumns);
  action.addEventListener("change", updateControls);
  choices.append(target, row, column, action);
  dialog.append(control("h2", "Tables and sections"), choices, error, controls);
  submit.addEventListener("click", async () => {
    const selected = targets.get(target.value);
    const structure = selected.tagName === "TABLE"
      ? {table: Number(selected.dataset.wordTable), row: Number(row.value), column: Number(column.value), action: action.value}
      : {section: sections.indexOf(selected), action: action.value};
    submit.disabled = choices.inert = true;
    error.textContent = "";
    try {
      const result = await viewer.request(session.path + "?view=docx-edit", {
        signal: session.abort.signal, body: {checksum: session.edit.checksum, structure},
      });
      dialog.close();
      await reload(result);
    } catch (reason) {
      error.textContent = reason.message;
      submit.disabled = choices.inert = false;
    }
  });
  const abort = () => dialog.close();
  session.abort.signal.addEventListener("abort", abort, {once: true});
  dialog.addEventListener("close", () => {
    session.abort.signal.removeEventListener("abort", abort);
    dialog.remove();
  }, {once: true});
  document.body.append(dialog);
  redraw();
  dialog.showModal();
}
