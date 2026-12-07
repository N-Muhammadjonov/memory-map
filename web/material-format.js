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
    font: fontFamily(style.fontFamily),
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

/** Attach desktop editing shortcuts directly to the active document surface. */
export function bindMaterialShortcuts(root, save, signal) {
  const commands = {b: "bold", i: "italic", u: "underline", z: "undo", y: "redo"};
  root.addEventListener("keydown", event => {
    if (event.defaultPrevented || event.isComposing || event.altKey || !(event.metaKey || event.ctrlKey)) return;
    const key = event.key.toLowerCase();
    const command = event.shiftKey ? ({z: "redo", x: "strikeThrough"})[key] : commands[key];
    if (!command && (key !== "s" || event.shiftKey)) return;
    const selection = root.ownerDocument.getSelection();
    if (command && (!selection?.rangeCount || !root.contains(selection.anchorNode) || !root.contains(selection.focusNode))) return;
    event.preventDefault();
    event.stopPropagation();
    if (command) root.ownerDocument.execCommand(command);
    else void save()?.catch(() => {});
  }, {signal});
}

export function applyWordLayout(paragraph, layout) {
  if (layout.align) paragraph.style.textAlign = layout.align;
  if (layout.rtl) paragraph.dir = "rtl";
  if (layout.language) paragraph.lang = layout.language;
  if (layout.suppressHyphenation) paragraph.style.hyphens = "none";
  if (layout.line) paragraph.style.lineHeight = String(layout.line);
  else if (layout.linePt) paragraph.style.lineHeight = `${layout.linePt}pt`;
  if ("pageBreak" in layout) paragraph.classList.toggle("word-page-break", layout.pageBreak);
  if ("columnBreak" in layout) paragraph.classList.toggle("word-column-break", layout.columnBreak);
  if ("keepNext" in layout) paragraph.style.breakAfter = layout.keepNext ? "avoid" : "auto";
  if ("keepLines" in layout) paragraph.style.breakInside = layout.keepLines ? "avoid" : "auto";
  if ("widowControl" in layout) paragraph.style.widows = paragraph.style.orphans = layout.widowControl ? "2" : "1";
  for (const [property, value] of Object.entries({marginTop: layout.before, marginBottom: layout.after,
    marginLeft: layout.left, marginRight: layout.right, textIndent: layout.first ?? (layout.hanging !== undefined ? -layout.hanging : undefined)})) {
    if (Number.isFinite(value)) paragraph.style[property] = `${value}pt`;
  }
  if (layout.borders) {
    paragraph.dataset.wordBorders = JSON.stringify(layout.borders);
    for (const side of ["top", "bottom", "left", "right"]) {
      const border = layout.borders[side] || (side === "bottom" ? layout.borders.between : null);
      const original = textColor(border?.color);
      const color = original && !/^#(?:000000|ffffff)$/.test(original) ? original : "currentColor";
      paragraph.style.setProperty(`border-${side}`, border ? `${border.width}pt ${border.style} ${color}` : "none");
    }
  }
  if ("shading" in layout) {
    const color = textColor(layout.shading);
    paragraph.style.backgroundColor = color || "";
    if (color) {
      const [r, g, b] = color.slice(1).match(/../g).map(value => parseInt(value, 16));
      paragraph.style.color = .2126 * r + .7152 * g + .0722 * b > 145 ? "#202828" : "#fff";
      paragraph.style.setProperty("--document-ink", paragraph.style.color);
    } else {
      paragraph.style.removeProperty("color");
      paragraph.style.removeProperty("--document-ink");
    }
  }
  if (layout.tabs) paragraph.dataset.wordTabs = JSON.stringify(layout.tabs);
  if ("list" in layout) {
    if (layout.list) {
      paragraph.dataset.wordList = JSON.stringify(layout.list);
      paragraph.dataset.wordMarker = layout.list.marker;
      paragraph.style.setProperty("--word-list-depth", layout.list.level);
    } else {
      delete paragraph.dataset.wordList;
      delete paragraph.dataset.wordMarker;
      paragraph.style.removeProperty("--word-list-depth");
    }
  }
}

export function layoutWordTabs(surface) {
  for (const paragraph of surface.querySelectorAll("[data-word-tabs]")) {
    const stops = JSON.parse(paragraph.dataset.wordTabs);
    const start = paragraph.getBoundingClientRect().left;
    const scale = paragraph.offsetWidth ? paragraph.getBoundingClientRect().width / paragraph.offsetWidth : 1;
    if (!scale) continue;
    for (const tab of paragraph.querySelectorAll("[data-word-tab]")) {
      const x = (tab.getBoundingClientRect().left - start) / scale;
      const next = stops.find(stop => stop.position * 4 / 3 > x + 1);
      const fallback = (Math.floor(x / 48) + 1) * 48;
      tab.style.inlineSize = `${Math.max(4, (next ? next.position * 4 / 3 : fallback) - x)}px`;
      tab.dataset.leader = next?.leader ?? "none";
    }
  }
}

export function mountDrawingImage(holder, paragraph, image, preview) {
  const data = preview.wordObject;
  const width = preview.width;
  const height = preview.height;
  if (width) image.style.inlineSize = `${width}pt`;
  if (!data) {
    holder.append(image);
    return;
  }
  image.dataset.wordDrawing = JSON.stringify(data);
  let boxWidth = width, boxHeight = height;
  const transformed = data.rotation || data.flipH || data.flipV;
  if (transformed && width && height) {
    const angle = (data.rotation || 0) * Math.PI / 180;
    const cosine = Math.abs(Math.cos(angle)), sine = Math.abs(Math.sin(angle));
    boxWidth = width * cosine + height * sine;
    boxHeight = width * sine + height * cosine;
    const frame = holder.ownerDocument.createElement("span");
    frame.className = "word-rotated-image";
    frame.style.inlineSize = `${boxWidth}pt`;
    frame.style.aspectRatio = `${boxWidth} / ${boxHeight}`;
    image.style.inlineSize = `${100 * width / boxWidth}%`;
    image.style.blockSize = `${100 * height / boxHeight}%`;
    image.style.transform = `translate(-50%, -50%) rotate(${data.rotation || 0}deg) scale(${data.flipH ? -1 : 1}, ${data.flipV ? -1 : 1})`;
    frame.append(image);
    holder.append(frame);
  } else {
    holder.append(image);
  }
  const placement = data.placement;
  if (!placement) return;
  if (!placement.fixedOnPage) paragraph.setAttribute("data-word-object-flow", "");
  holder.dataset.wordWrap = placement.wrap;
  holder.style.setProperty("--word-object-width", `${boxWidth}pt`);
  if (placement.wrap === "front" || placement.wrap === "behind") {
    holder.dataset.wordLayer = placement.layer;
    holder.style.left = `${placement.x + (width - boxWidth) / 2}pt`;
    holder.style.top = `${placement.y + (height - boxHeight) / 2}pt`;
    if (placement.fixedOnPage) holder.dataset.wordFixedBottom = placement.y + (height + boxHeight) / 2;
  } else {
    holder.dataset.wordPosition = placement.align;
    holder.style.setProperty("--word-object-gap", `${placement.gap}pt`);
  }
  if (!transformed && width && height) image.style.aspectRatio = `${width} / ${height}`;
}

export function orderWordDrawingLayers(surface) {
  const objects = [...surface.querySelectorAll("[data-word-layer]")]
    .sort((left, right) => Number(left.dataset.wordLayer) - Number(right.dataset.wordLayer));
  for (const [index, object] of objects.entries()) {
    object.style.zIndex = object.dataset.wordWrap === "behind" ? index - objects.length : index + 1;
    if (!object.hasAttribute("data-word-fixed-bottom")) continue;
    let page = object.closest(".word-sheet") || surface;
    while (page.classList.contains("word-sheet-continuous") && page.previousElementSibling?.classList.contains("word-sheet")) {
      page = page.previousElementSibling;
    }
    page.classList.add("word-fixed-origin");
    const reserved = Number.parseFloat(page.style.getPropertyValue("--word-fixed-bottom")) || 0;
    page.style.setProperty("--word-fixed-bottom", `${Math.max(reserved, Number(object.dataset.wordFixedBottom))}pt`);
    object.contentEditable = "false";
    page.append(object);
  }
}

export function renderRuns(node, runs, paragraphId) {
  node.replaceChildren();
  node.removeAttribute("data-word-object-flow");
  for (const run of runs) {
    if (!run.text && !run.object) continue;
    const linked = !run.object && /^https?:\/\//i.test(run.href || "");
    const span = node.ownerDocument.createElement(linked ? "a" : "span");
    if (linked) {
      span.href = run.href;
      span.target = "_blank";
      span.rel = "noopener noreferrer";
    }
    if (Number.isInteger(run.source)) span.dataset.wordRun = run.source;
    if (Number.isInteger(paragraphId)) span.dataset.wordOrigin = paragraphId;
    if (run.object) {
      span.dataset.wordObject = "true";
      span.contentEditable = "false";
      span.className = "word-inline-object";
      for (const preview of run.images || []) {
        const image = node.ownerDocument.createElement("img");
        image.alt = preview.wordObject?.label || (preview.wordObject ? "Word drawing object" : "Image from the document");
        if (preview.imageRef) image.dataset.officeImage = preview.imageRef;
        else image.src = preview.image;
        // A fixed drawing's visual moves to the page. Its source run remains in the paragraph for editing.
        const holder = run.images.length > 1 || preview.wordObject?.placement?.fixedOnPage
          ? node.ownerDocument.createElement("span") : span;
        if (holder !== span) {
          holder.className = "word-inline-object";
          span.append(holder);
        }
        mountDrawingImage(holder, node, image, preview);
      }
      if (!span.firstChild) span.textContent = "Embedded object";
      node.append(span);
      continue;
    }
    if (run.link) span.classList.add("word-linked-text");
    if (run.language) span.lang = run.language;
    const sourceInk = textColor(run.color);
    if (sourceInk) {
      const rgb = sourceInk.slice(1).match(/../g).map(channel => parseInt(channel, 16));
      if (Math.max(...rgb) < 64 || Math.min(...rgb) > 236) {
        span.dataset.sourceInk = sourceInk;
        span.style.color = `var(--document-ink, ${sourceInk})`;
      } else span.style.color = sourceInk;
    }
    if (fontFamily(run.font)) {
      span.dataset.mmFont = run.font;
      span.style.fontFamily = `"${run.font}", sans-serif`;
    }
    if (run.bold !== undefined) span.style.fontWeight = run.bold ? "700" : "400";
    if (run.script) span.style.verticalAlign = {subscript: "sub", superscript: "super", baseline: "baseline"}[run.script] || "";
    if (run.script === "subscript" || run.script === "superscript") span.classList.add("word-script");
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
    if (Number.isInteger(paragraphId) && node.hasAttribute("data-word-id") && (run.text.includes("\t") || run.underline)) {
      for (const piece of run.text.split(/(\t| +)/)) {
        if (!piece) continue;
        if (piece === "\t" || (run.underline && /^ +$/.test(piece))) {
          const blank = node.ownerDocument.createElement("span");
          blank.className = piece === "\t" ? "word-tab" : "word-underline-space";
          if (piece === "\t") blank.dataset.wordTab = "";
          if (run.underline) blank.classList.add("word-underline-space");
          blank.textContent = piece;
          target.append(blank);
        } else target.append(piece);
      }
    } else target.textContent = run.text;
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
    const baselineShift = node.matches("sup") ? "super" : node.matches("sub") ? "sub" : node.style.verticalAlign;
    if (baselineShift) state.script = {super: "superscript", sub: "subscript", baseline: "baseline"}[baselineShift] || state.script;
    const originalInk = node.style.color.startsWith("var(--document-ink,") ? node.dataset.sourceInk : null;
    const color = textColor(originalInk || node.style.color || node.getAttribute("color"));
    if (color) state.color = color;
    const font = fontFamily(node.style.fontFamily || node.getAttribute("face") || node.dataset.mmFont);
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
    if (original?.script && run.script === undefined) run.script = "baseline";
    if (original?.size !== undefined && run.size === undefined) run.size = null;
    if (original?.font && run.font === undefined) run.font = null;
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
    owners.set(id, {container: node.parentElement, runs: readRuns(node, id), align: node.style.textAlign});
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
        if (!observed.has(anchor)) observed.set(anchor, {id: anchor, runs, after: [], align: block.style.textAlign,
          layout: block.dataset.wordLayout ? JSON.parse(block.dataset.wordLayout) : undefined});
        else observed.get(anchor).after.push(runs);
      }
    }
    return [...owners.entries()].flatMap(([id, before]) => {
      const change = observed.get(id);
      if (!change) return [{id, remove: true}];
      const alignmentChanged = change.align && change.align !== before.align;
      if (!alignmentChanged) delete change.align;
      return alignmentChanged || change.layout || change.after.length || JSON.stringify(change.runs) !== JSON.stringify(before.runs) ? [change] : [];
    });
  };
}
