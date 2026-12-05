// Keep native document geometry separate from the note's Markdown representation.
const paragraphTags = "p,h1,h2,h3,h4,h5,h6,div";
const marks = ["bold", "italic", "underline", "strike"];

export function materialRoot(node) {
  const element = node?.nodeType === 1 ? node : node?.parentElement;
  return element?.closest("[data-attachment-editor]") || null;
}

export function renderRuns(node, runs, paragraphId) {
  node.replaceChildren();
  for (const run of runs) {
    if (!run.text && !run.object) continue;
    const span = node.ownerDocument.createElement("span");
    if (Number.isInteger(run.source)) span.dataset.wordRun = run.source;
    if (Number.isInteger(paragraphId)) span.dataset.wordOrigin = paragraphId;
    if (run.object) {
      span.dataset.wordObject = "true";
      span.contentEditable = "false";
      span.className = "word-inline-object";
      for (const preview of run.images || []) {
        const image = node.ownerDocument.createElement("img");
        image.alt = "Image from the document";
        image.src = preview.image;
        if (preview.width) image.style.inlineSize = preview.width + "pt";
        span.append(image);
      }
      if (!span.firstChild) span.textContent = "Embedded object";
      node.append(span);
      continue;
    }
    if (run.link) span.classList.add("word-linked-text");
    if (run.bold !== undefined) span.style.fontWeight = run.bold ? "700" : "400";
    if (run.italic !== undefined) span.style.fontStyle = run.italic ? "italic" : "normal";
    if (run.underline || run.strike) span.style.textDecoration = [run.underline && "underline", run.strike && "line-through"].filter(Boolean).join(" ");
    let target = span;
    if (run.size) {
      target = node.ownerDocument.createElement("span");
      target.dataset.mmSize = run.size;
      span.append(target);
    }
    if (run.highlight) {
      const marker = node.ownerDocument.createElement("mark");
      marker.dataset.hl = run.highlight;
      target.append(marker);
      target = marker;
    }
    target.textContent = run.text;
    node.append(span);
  }
  if (!node.firstChild) node.append(node.ownerDocument.createElement("br"));
}

export function readRuns(paragraph, paragraphId, baseline = new Map()) {
  const runs = [];
  const add = (text, marks) => {
    if (!text) return;
    const {origin, ...record} = marks;
    if (origin !== paragraphId) delete record.source;
    const previous = runs.at(-1);
    if (previous && Object.keys(record).length === Object.keys(previous).length - 1 &&
        Object.entries(record).every(([key, value]) => previous[key] === value)) previous.text += text;
    else runs.push({...record, text});
  };
  const read = (node, inherited) => {
    if (node.nodeType === 3) {
      add(node.data.replaceAll("\u200b", "").replaceAll("\u00a0", " "), inherited);
      return;
    }
    if (node.nodeType !== 1) return;
    const state = {...inherited};
    if (node.hasAttribute("data-word-run")) {
      state.origin = Number(node.dataset.wordOrigin);
      state.source = Number(node.dataset.wordRun);
    }
    if (node.dataset.wordObject === "true") {
      if (state.origin === paragraphId) runs.push({source: state.source, object: true});
      return;
    }
    if (node.matches("b,strong")) state.bold = true;
    if (node.matches("i,em")) state.italic = true;
    if (node.matches("u")) state.underline = true;
    if (node.matches("s,strike,del")) state.strike = true;
    if (node.matches("mark")) state.highlight = node.dataset.hl || "yellow";
    const {fontWeight, fontStyle, textDecorationLine, textDecoration, fontSize} = node.style;
    if (fontWeight) state.bold = fontWeight === "bold" || Number(fontWeight) >= 600;
    if (fontStyle) state.italic = /italic|oblique/.test(fontStyle);
    const lines = textDecorationLine || textDecoration;
    if (lines) {
      state.underline = lines.includes("underline");
      state.strike = lines.includes("line-through");
    }
    if (node.dataset.mmSize || /^\d+(\.\d+)?pt$/.test(fontSize)) state.size = Number(node.dataset.mmSize || fontSize.slice(0, -2));
    if (node.tagName === "BR") add("\n", state);
    else node.childNodes.forEach(child => read(child, state));
  };
  paragraph.childNodes.forEach(node => read(node, {}));
  if (runs.length === 1 && runs[0].text === "\n" && paragraph.childNodes.length === 1 && paragraph.firstChild.tagName === "BR") return [];
  for (const run of runs) {
    const original = baseline.get(run.source);
    if (original?.size !== undefined && run.size === undefined) run.size = null;
    if (original?.highlight && !run.highlight) run.highlight = null;
    for (const mark of marks) {
      if (original?.[mark] === true && run[mark] === undefined) run[mark] = false;
    }
  }
  return runs;
}

export function wordDraft(page, original) {
  const owners = new Map();
  for (const node of page.querySelectorAll("[data-word-editable]")) {
    const id = Number(node.dataset.wordId);
    owners.set(id, {container: node.parentElement, runs: readRuns(node, id), after: []});
  }
  const protectedBlocks = [...page.querySelectorAll("[contenteditable=false]")];
  const cells = [...page.querySelectorAll("td")];
  return () => {
    if (protectedBlocks.some(node => !page.contains(node)) || cells.some(node => !page.contains(node))) {
      throw new Error("Keep embedded objects and table cells in their original positions.");
    }
    const observed = new Map();
    for (const container of new Set([...owners.values()].map(item => item.container))) {
      const blocks = [...container.children].filter(node => node.matches(paragraphTags) && node.contentEditable !== "false");
      let last = null;
      for (const [position, block] of blocks.entries()) {
        let id = block.hasAttribute("data-word-id") ? Number(block.dataset.wordId) : null;
        if (owners.get(id)?.container !== container) id = null;
        if (id === null && last === null) {
          const next = blocks.slice(position + 1).find(node => owners.get(Number(node.dataset.wordId))?.container === container);
          id = next ? Number(next.dataset.wordId) : [...owners].find(([, item]) => item.container === container)?.[0];
        }
        const anchor = id ?? last;
        if (!owners.has(anchor)) continue;
        if (id !== null) last = id;
        const baseline = new Map((original.get(anchor) || []).map(run => [run.source, run]));
        const runs = readRuns(block, anchor, baseline);
        if (!observed.has(anchor)) observed.set(anchor, {id: anchor, runs, after: []});
        else observed.get(anchor).after.push(runs);
      }
    }
    return [...owners.entries()].flatMap(([id, before]) => {
      const change = observed.get(id);
      if (!change) return [{id, remove: true}];
      return change.after.length || JSON.stringify(change.runs) !== JSON.stringify(before.runs) ? [change] : [];
    });
  };
}
