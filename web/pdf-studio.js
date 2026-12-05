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

export async function openPdfStudio(viewer, session, reload) {
  const {signal} = session.abort;
  const pdf = session.document;
  if (!pdf) throw new Error("Open the PDF before organizing its pages.");
  if (pdf.numPages > 600) throw new Error("The page studio supports PDFs with up to 600 pages.");
  const note = await viewer.request("/notes/" + session.noteId, {signal});
  if (signal.aborted) return;
  const pages = Array.from({length: pdf.numPages}, (_, index) => ({page: index + 1, rotate: 0, picked: false}));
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
        checksum: session.edit.checksum, pages: chosen.map(({page, rotate}) => ({page, rotate})),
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
      card.append(canvas, caption, buttons);
      body.append(card);
      observer.observe(canvas);
    }
    extract.disabled = !pages.some(page => page.picked);
  }

  document.body.append(dialog);
  dialog.showModal();
  render();
}
