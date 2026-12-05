function control(tag, label) {
  const element = document.createElement(tag);
  if (label) element.textContent = label;
  return element;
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
    "remove-column": "Remove column", "merge-right": "Merge with right cell", "split-cell": "Split merged cell"};
  const sectionMenu = {"section-up": "Move section earlier", "section-down": "Move section later"};
  const redrawColumns = () => {
    column.replaceChildren();
    const cells = targets.get(target.value)?.rows?.[Number(row.value)]?.cells;
    for (let index = 0; index < (cells?.length || 0); index++) column.add(new Option(`Cell ${index + 1}`, index));
    submit.disabled = target.value.startsWith("table-") && !column.options.length;
  };
  const redraw = () => {
    const active = targets.get(target.value);
    const isTable = active.tagName === "TABLE";
    row.hidden = column.hidden = !isTable;
    row.replaceChildren();
    action.replaceChildren();
    for (const [key, label] of Object.entries(isTable ? menu : sectionMenu)) action.add(new Option(label, key));
    if (isTable) for (let index = 0; index < active.rows.length; index++) row.add(new Option(`Row ${index + 1}`, index));
    redrawColumns();
  };
  target.addEventListener("change", redraw);
  row.addEventListener("change", redrawColumns);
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
