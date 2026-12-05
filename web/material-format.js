// Keep native document geometry separate from the note's Markdown representation.
const paragraphTags = "p,h1,h2,h3,h4,h5,h6,div";
const marks = ["bold", "italic", "underline", "strike"];

export function textColor(value) {
  if (/^#[\da-f]{6}$/i.test(value)) return value.toLowerCase();
  const components = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i.exec(value);
  if (!components || components.slice(1).some(channel => Number(channel) > 255)) return null;
  return "#" + components.slice(1).map(channel => Number(channel).toString(16).padStart(2, "0")).join("");
}

function fontFamily(value) {
  const name = String(value || "").split(",", 1)[0].trim().replace(/^['"]|['"]$/g, "");
  return /^[\p{L}\p{N}_ .-]{1,80}$/u.test(name) ? name : null;
}

export function materialStyle(selection) {
  const node = selection.anchorNode;
  const element = node?.nodeType === 1 ? node : node?.parentElement;
  if (!element) return null;
  const style = element.ownerDocument.defaultView.getComputedStyle(element);
  return {
    font: fontFamily(element.closest("[data-mm-font]")?.dataset.mmFont),
    color: textColor(style.color), size: Math.round(parseFloat(style.fontSize) * 1.5) / 2,
    bold: Number(style.fontWeight) >= 600, italic: style.fontStyle !== "normal",
    underline: Boolean(element.closest("u")) || style.textDecorationLine.includes("underline"),
    strike: Boolean(element.closest("s,strike,del")) || style.textDecorationLine.includes("line-through"),
    highlight: element.closest("mark")?.dataset.hl || null,
  };
}

export function pasteMaterial(event, {formatted = false, singleLine = false} = {}) {
  if (!event.clipboardData || event.defaultPrevented) return;
  event.preventDefault();
  const plain = event.clipboardData.getData("text/plain");
  const source = formatted && event.clipboardData.getData("text/html");
  if (!source || source.length > 400000) {
    document.execCommand("insertText", false, singleLine ? plain.replace(/[\r\n\t]+/g, " ") : plain);
    return;
  }
  const parsed = new DOMParser().parseFromString(source, "text/html");
  const output = document.createElement("div");
  const copy = (node, parent) => {
    if (node.nodeType === 3) {
      parent.append(document.createTextNode(singleLine ? node.data.replace(/[\r\n\t]+/g, " ") : node.data));
      return;
    }
    if (node.nodeType !== 1 || node.matches("script,style,iframe,object,svg,math,template")) return;
    if (node.matches("br")) {
      parent.append(singleLine ? document.createTextNode(" ") : document.createElement("br"));
      return;
    }
    const block = node.matches("p,div,li,h1,h2,h3,h4,h5,h6,blockquote");
    const tag = node.matches("strong,b,em,i,u,s,strike,del") ? node.localName : block && !singleLine ? "p" : "span";
    const target = document.createElement(tag);
    const declarations = Object.fromEntries((node.getAttribute("style") || "").split(";").flatMap(declaration => {
      const colon = declaration.indexOf(":");
      return colon > 0 ? [[declaration.slice(0, colon).trim().toLowerCase(), declaration.slice(colon + 1).trim()]] : [];
    }));
    const color = textColor(declarations.color || node.getAttribute("color"));
    if (color) target.dataset.mmPasteColor = color;
    const weight = declarations["font-weight"];
    if (weight === "bold" || Number(weight) >= 600) target.dataset.mmPasteWeight = "700";
    if (/^(italic|oblique)$/.test(declarations["font-style"])) target.dataset.mmPasteItalic = "true";
    const decoration = declarations["text-decoration-line"] || declarations["text-decoration"];
    if (/^(?:underline|line-through)(?: (?:underline|line-through))?$/.test(decoration)) target.dataset.mmPasteDecoration = decoration;
    const size = /^(\d{1,2}(?:\.5)?)pt$/.exec(declarations["font-size"]);
    if (size && Number(size[1]) >= 6 && Number(size[1]) <= 96) target.dataset.mmSize = size[1];
    node.childNodes.forEach(child => copy(child, target));
    if (target.hasChildNodes()) parent.append(target);
    if (block && singleLine) parent.append(document.createTextNode(" "));
  };
  parsed.body.childNodes.forEach(node => copy(node, output));
  if (!output.textContent.trim()) {
    document.execCommand("insertText", false, singleLine ? plain.replace(/[\r\n\t]+/g, " ") : plain);
    return;
  }
  const root = materialRoot(event.target);
  document.execCommand("insertHTML", false, output.innerHTML);
  for (const element of root?.querySelectorAll("[data-mm-paste-color], [data-mm-paste-weight], [data-mm-paste-italic], [data-mm-paste-decoration]") || []) {
    const color = textColor(element.dataset.mmPasteColor);
    if (color) element.style.color = color;
    if (element.dataset.mmPasteWeight === "700") element.style.fontWeight = "700";
    if (element.dataset.mmPasteItalic === "true") element.style.fontStyle = "italic";
    if (/^(?:underline|line-through)(?: (?:underline|line-through))?$/.test(element.dataset.mmPasteDecoration)) {
      element.style.textDecoration = element.dataset.mmPasteDecoration;
    }
    for (const key of ["mmPasteColor", "mmPasteWeight", "mmPasteItalic", "mmPasteDecoration"]) delete element.dataset[key];
  }
}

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
    if (textColor(run.color)) span.style.color = run.color;
    if (fontFamily(run.font)) {
      span.dataset.mmFont = run.font;
      span.style.fontFamily = `"${run.font}", sans-serif`;
    }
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
    const color = textColor(node.style.color || node.getAttribute("color"));
    if (color) state.color = color;
    const font = fontFamily(node.dataset.mmFont || node.style.fontFamily || node.getAttribute("face"));
    if (font) state.font = font;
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
    if (original?.color && !run.color) run.color = null;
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
