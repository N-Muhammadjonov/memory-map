import {saveBlob} from "./native-downloads.js";

export async function openMaterialHistory(viewer, session, reload) {
  const {signal} = session.abort;
  const historyUrl = session.path + "?view=file-versions";
  const [{versions}, note] = await Promise.all([
    viewer.request(historyUrl, {signal}), viewer.request("/notes/" + session.noteId, {signal}),
  ]);
  if (signal.aborted) return;
  const dialog = document.createElement("dialog");
  dialog.className = "material-review";
  dialog.setAttribute("aria-label", "Compare documents and versions");
  const title = document.createElement("h2");
  title.textContent = "Compare documents and versions";
  const select = document.createElement("select");
  select.setAttribute("aria-label", "Document or saved version");
  const sources = new Map();
  const add = (value, label, data) => {
    const option = new Option(label, value);
    select.append(option);
    sources.set(value, data);
  };
  for (const {revision, saved} of versions) add(`version-${revision}`, `Version ${revision} · ${saved.slice(0, 19).replace("T", " ")}`, {revision});
  for (const file of note.attachments || []) {
    if (file.id !== session.file.id && /\.(docx|pdf)$/i.test(file.name)) add(file.id, file.name, {other: file.id});
  }
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  const grid = document.createElement("div");
  grid.className = "material-review-grid";
  const close = document.createElement("button");
  close.type = "button";
  close.textContent = "Close";
  const restore = document.createElement("button");
  restore.type = "button";
  restore.textContent = "Restore selected version";
  const controls = document.createElement("div");
  controls.className = "dialog-actions";
  controls.append(close, restore);
  const batch = document.createElement("details");
  const batchTitle = document.createElement("summary");
  batchTitle.textContent = "Export text or exercises from multiple files";
  const filePicker = document.createElement("select");
  filePicker.multiple = true;
  filePicker.setAttribute("aria-label", "Documents for batch export");
  for (const file of note.attachments || []) if (/\.(docx|pdf)$/i.test(file.name)) filePicker.add(new Option(file.name, file.id));
  const exportButtons = document.createElement("div");
  const batchStatus = document.createElement("p");
  batchStatus.setAttribute("role", "status");
  for (const [mode, label] of [["text", "Export text"], ["exercises", "Extract exercises"]]) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.addEventListener("click", async () => {
      const files = Array.from(filePicker.selectedOptions, option => option.value);
      if (!files.length) { batchStatus.textContent = "Select one or more documents."; return; }
      batch.inert = true;
      batchStatus.textContent = "Preparing export…";
      try {
        const result = await viewer.request("/notes/" + session.noteId + "?view=material-batch",
          {signal, blob: true, body: {files, action: mode}});
        if (await saveBlob(await result.blob(), `MemoryMap-${mode}.json`)) batchStatus.textContent = "Export saved.";
        else batchStatus.textContent = "Export canceled.";
      } catch (error) {
        batchStatus.textContent = error.message;
      } finally {
        batch.inert = false;
      }
    });
    exportButtons.append(button);
  }
  batch.append(batchTitle, filePicker, exportButtons, batchStatus);
  dialog.append(title, select, status, grid, batch, controls);
  const abort = () => dialog.close();
  let sequence = 0;
  dialog.addEventListener("close", () => {
    sequence++;
    signal.removeEventListener("abort", abort);
    dialog.remove();
  }, {once: true});
  signal.addEventListener("abort", abort, {once: true});
  async function compare() {
    const generation = ++sequence;
    const source = sources.get(select.value);
    grid.replaceChildren();
    restore.disabled = true;
    if (!source) {
      status.textContent = "Saved versions and other PDF or Word attachments in this note appear here.";
      select.hidden = true;
      return;
    }
    status.textContent = "Loading text for comparison…";
    try {
      const {before, after} = await viewer.request(session.path + "?view=file-compare", {signal, body: source});
      if (generation !== sequence) return;
      status.textContent = "";
      const columns = [[select.selectedOptions[0].textContent, before], ["Current document", after]];
      const headings = columns.map(([label]) => Object.assign(document.createElement("strong"), {textContent: label}));
      const text = columns.map(([, value]) => Object.assign(document.createElement("div"), {textContent: value}));
      grid.append(...headings, ...text);
      restore.disabled = !source.revision;
    } catch (error) {
      if (generation === sequence) status.textContent = error.message;
    }
  }
  select.addEventListener("change", () => void compare());
  close.addEventListener("click", abort);
  restore.addEventListener("click", async () => {
    const {revision} = sources.get(select.value) || {};
    if (!revision) return;
    restore.disabled = select.disabled = true;
    try {
      const result = await viewer.request(historyUrl, {signal, body: {revision, checksum: session.edit.checksum}});
      dialog.close();
      await reload(result);
    } catch (error) {
      status.textContent = error.message;
      restore.disabled = select.disabled = false;
    }
  });
  document.body.append(dialog);
  dialog.showModal();
  void compare();
}
