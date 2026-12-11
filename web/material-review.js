import {readRuns} from "./material-format.js";

export function materialChanges(root) {
  return [...root.querySelectorAll("[data-pdf-id], p, h1, h2, h3, h4, h5, h6")]
    .filter(node => node.contentEditable !== "false")
    .map(node => ({text: node.innerText, align: node.style.textAlign, runs: readRuns(node, Number(node.dataset.wordId ?? node.dataset.pdfId))}));
}

export function materialLayout(root) {
  const origin = root.getBoundingClientRect();
  return [...root.querySelectorAll("[data-word-id], table, img, .word-sheet")].map(node => {
    const rect = node.getBoundingClientRect();
    return [rect.x - origin.x, rect.y - origin.y, rect.width, rect.height].map(value => Math.round(value * 2));
  });
}

function node(tag, content) {
  const element = document.createElement(tag);
  if (content !== undefined) element.textContent = content;
  return element;
}

export function openMaterialReview(before, after, {accept, reject, signal}) {
  const dialog = node("dialog");
  dialog.className = "material-review";
  dialog.setAttribute("aria-label", "Review document changes");
  const heading = node("h2", "Review changes");
  const grid = node("div");
  grid.className = "material-review-grid";
  grid.append(node("strong", "Before"), node("strong", "After"));
  let count = 0;
  for (let index = 0; index < Math.max(before.length, after.length); index++) {
    const old = before[index], current = after[index];
    if (JSON.stringify(old) === JSON.stringify(current)) continue;
    const previous = node("div", old?.text || "");
    const next = node("div", current?.text || "");
    if (old?.text === current?.text) {
      const color = version => [...new Set((version.runs || []).map(run => run.color).filter(Boolean))].join(", ") || "Automatic";
      const oldColor = color(old), newColor = color(current);
      previous.append(node("small", oldColor !== newColor ? `Text color ${oldColor}` : "Previous formatting"));
      next.append(node("small", oldColor !== newColor ? `Text color ${newColor}` : "Updated formatting"));
    }
    grid.append(previous, next);
    count++;
  }
  if (!count) grid.replaceChildren(node("p", "No changes to review."));
  const actions = node("div");
  actions.className = "dialog-actions";
  for (const [label, perform] of [["Continue editing", null], ["Reject all", reject], ["Accept all", accept]]) {
    const button = node("button", label);
    button.type = "button";
    if (perform === accept) button.className = "primary";
    button.disabled = Boolean(perform) && !count;
    button.addEventListener("click", () => { dialog.close(); perform?.(); });
    actions.append(button);
  }
  dialog.append(heading, grid, actions);
  document.body.append(dialog);
  const closeOnAbort = () => dialog.close();
  dialog.addEventListener("close", () => {
    signal.removeEventListener("abort", closeOnAbort);
    dialog.remove();
  }, {once: true});
  signal.addEventListener("abort", closeOnAbort, {once: true});
  dialog.showModal();
}
