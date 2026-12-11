import {HIGHLIGHT_TONES, isNoteFont, isNoteSize, storedFontCSS, validHighlight} from "./inline-format.js?v=55";

const BLOCKS = new Set(["P", "DIV", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "UL", "OL", "LI", "TABLE", "THEAD", "TBODY", "TR", "TD", "TH", "PRE", "BR", "HR"]);
const OMIT = new Set(["SCRIPT", "STYLE", "LINK", "META", "IFRAME", "OBJECT", "EMBED", "SVG", "MATH", "FORM", "INPUT", "BUTTON", "NOSCRIPT", "TEMPLATE", "TITLE"]);
const SIZE_BY_INDEX = [0, 8, 10, 12, 14, 18, 24, 36];
const colorContexts = new WeakMap();
const GENERIC_FONTS = new Set(["serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui"]);

function safeColor(value, doc) {
  if (!value || /^(?:transparent|currentcolor|inherit|initial)$/i.test(value)) return null;
  if (!colorContexts.has(doc)) colorContexts.set(doc, doc.createElement("canvas").getContext("2d"));
  const ctx = colorContexts.get(doc);
  if (!ctx) return null;
  ctx.fillStyle = "#010203";
  ctx.fillStyle = value;
  const first = ctx.fillStyle;
  ctx.fillStyle = "#040506";
  ctx.fillStyle = value;
  return first === ctx.fillStyle && /^#[0-9a-f]{6}$/i.test(first) ? first.toLowerCase() : null;
}

function pointSize(value) {
  const match = /^(\d+(?:\.\d+)?)(pt|px)$/i.exec(value || "");
  if (!match) return null;
  const size = Math.round(Number(match[1]) * (match[2].toLowerCase() === "px" ? .75 : 1) * 100) / 100;
  return isNoteSize(size) ? String(size) : null;
}

function fontName(value) {
  const name = (value || "").split(",")[0].trim().replace(/^["']|["']$/g, "");
  return GENERIC_FONTS.has(name.toLowerCase()) ? name.toLowerCase() : isNoteFont(name) ? name : null;
}

function clipboardStyles(element, doc) {
  const source = element.getAttribute("style");
  if (!source || element.style.length) return element.style;
  // Chromium blocks clipboard style attributes under the app's CSP. Parse
  // the declarations on a detached element through CSSOM, then use only
  // the supported values. The source CSS never enters the editor.
  const style = doc.createElement("span").style;
  style.cssText = source;
  return style;
}

function setRunStyles(element, parent, doc, css = clipboardStyles(element, doc)) {
  const tag = element.tagName;
  const weight = css.fontWeight;
  const decoration = css.textDecorationLine || css.textDecoration;
  const mark = element.dataset.hl || element.dataset.mmHl;
  const size = pointSize(css.fontSize) || (tag === "FONT" ? SIZE_BY_INDEX[Number(element.getAttribute("size"))] || null : null);
  return {
    bold: weight ? weight === "bold" || weight === "bolder" || Number(weight) >= 600 : (tag === "B" && !element.id.startsWith("docs-internal-guid") || tag === "STRONG") || parent.bold,
    italic: css.fontStyle ? /^(?:italic|oblique)/.test(css.fontStyle) : tag === "I" || tag === "EM" || parent.italic,
    underline: /underline/.test(decoration) || tag === "U" || parent.underline,
    strike: /line-through/.test(decoration) || ["S", "DEL", "STRIKE"].includes(tag) || parent.strike,
    offset: css.verticalAlign === "super" || tag === "SUP" ? "sup" : css.verticalAlign === "sub" || tag === "SUB" ? "sub" : parent.offset,
    size: isNoteSize(element.dataset.mmSize) ? element.dataset.mmSize : size || parent.size,
    font: fontName(element.dataset.mmFont || css.fontFamily || element.getAttribute("face")) || parent.font,
    color: safeColor(element.dataset.mmColor || css.color || element.getAttribute("color"), doc) || parent.color,
    highlight: validHighlight(mark) ? mark : safeColor(css.backgroundColor, doc) || (tag === "MARK" ? "yellow" : parent.highlight),
  };
}

function styledText(doc, value, state) {
  let node = doc.createTextNode(value.replaceAll("\u200B", ""));
  const wrap = (tag, configure) => {
    const wrapper = doc.createElement(tag);
    configure?.(wrapper);
    wrapper.append(node);
    node = wrapper;
  };
  if (!node.length) return node;
  if (state.bold) wrap("strong");
  if (state.italic) wrap("em");
  if (state.underline) wrap("u");
  if (state.strike) wrap("s");
  if (state.offset) wrap(state.offset);
  if (state.font) wrap("span", el => {
    el.dataset.mmFont = state.font;
    el.style.fontFamily = storedFontCSS(state.font);
  });
  if (state.size) wrap("span", el => { el.dataset.mmSize = String(state.size); el.style.fontSize = `${state.size}pt`; });
  if (state.color) wrap("span", el => { el.dataset.mmColor = state.color; el.style.color = state.color; });
  if (state.highlight) wrap("mark", el => {
    el.dataset.hl = state.highlight;
    if (!HIGHLIGHT_TONES.includes(state.highlight)) el.style.backgroundColor = state.highlight;
  });
  return node;
}

function convertClipboard(source, doc, startingStyle = {}) {
  const holder = doc.createElement("div");
  function append(node, output, style) {
    if (node.nodeType === 3) {
      if (node.data) output.append(styledText(doc, node.data, style));
      return;
    }
    if (node.nodeType !== 1 || OMIT.has(node.tagName) || node.namespaceURI !== "http://www.w3.org/1999/xhtml" ||
        node.hasAttribute("hidden")) return;
    const tag = node.tagName, css = clipboardStyles(node, doc);
    if (css.display === "none" || css.visibility === "hidden") return;
    const visual = setRunStyles(node, style, doc, css);
    let clean;
    if (BLOCKS.has(tag) || tag === "CODE") clean = doc.createElement(tag.toLowerCase());
    if (tag === "A") {
      const href = node.dataset.href || node.getAttribute("href") || "";
      if (/^(?:https?:\/\/|mailto:)[^\s<>]+$/i.test(href)) {
        clean = doc.createElement("a");
        clean.href = href;
        clean.dataset.href = href;
        clean.className = "notion-link";
        clean.rel = "noopener noreferrer";
        clean.target = "_blank";
      }
    }
    const target = clean || output;
    if (clean && ["P", "DIV", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "LI"].includes(tag)) {
      const align = css.textAlign || node.getAttribute("align");
      if (/^(?:left|center|right|justify)$/.test(align || "")) clean.dataset.mmParagraph = encodeURIComponent(JSON.stringify({align}));
    }
    for (const child of node.childNodes) append(child, target, visual);
    if (clean) output.append(clean);
  }
  for (const node of source.childNodes) append(node, holder, startingStyle);
  return holder;
}

export function htmlForNotePaste(html, doc) {
  if (!html || html.length > 2_000_000) return null;
  const source = doc.createElement("template");
  source.innerHTML = html;
  const result = convertClipboard(source.content, doc);
  return result.textContent.trim() || result.querySelector("br,hr") ? result.innerHTML : null;
}

export function noteSelectionClipboard(root, range) {
  const doc = root.ownerDocument;
  const ancestors = [];
  for (let node = range.commonAncestorContainer.nodeType === 3 ? range.commonAncestorContainer.parentElement : range.commonAncestorContainer;
       node && node !== root; node = node.parentElement) {
    ancestors.unshift(node);
  }
  const start = ancestors.reduce((style, el) => setRunStyles(el, style, doc), {});
  const result = convertClipboard(range.cloneContents(), doc, start);
  for (const mark of result.querySelectorAll("mark[data-hl]")) {
    const value = mark.dataset.hl;
    if (HIGHLIGHT_TONES.includes(value)) {
      // Also useful to clipboard consumers outside Memory Map.
      mark.style.backgroundColor = {yellow:"#fde68a", green:"#a7f3d0", blue:"#bfdbfe", pink:"#fbcfe8"}[value];
    }
  }
  return result.innerHTML;
}

const PARAGRAPH = "p,div,h1,h2,h3,h4,h5,h6,blockquote";
const LINE = "p,h1,h2,h3,h4,h5,h6,blockquote,li,td,th,summary,.n-toggle-inner,.n-todo > span";
const isBlock = node => node.nodeType === 1 && BLOCKS.has(node.tagName) && node.tagName !== "BR";

function pasteBlocks(fragment, doc) {
  const output = doc.createDocumentFragment();
  let paragraph = null;
  function append(node) {
    if (node.nodeType === 1 && node.tagName === "DIV" && [...node.childNodes].some(isBlock)) {
      [...node.childNodes].forEach(append);
      paragraph = null;
    } else if (isBlock(node)) {
      paragraph = null;
      if (node.tagName === "DIV") {
        const p = doc.createElement("p");
        if (node.dataset.mmParagraph) p.dataset.mmParagraph = node.dataset.mmParagraph;
        p.append(...node.childNodes);
        output.append(p);
      } else output.append(node);
    } else if (paragraph || node.nodeType !== 3 || node.data.trim()) {
      if (!paragraph) {
        paragraph = doc.createElement("p");
        output.append(paragraph);
      }
      paragraph.append(node);
    }
  }
  [...fragment.childNodes].forEach(append);
  return output;
}

function flattenBlocksInLine(fragment, doc) {
  const result = doc.createDocumentFragment();
  let separated = false;
  const append = node => {
    if (isBlock(node)) {
      if (result.lastChild) separated = true;
      [...node.childNodes].forEach(append);
      if (result.lastChild) separated = true;
    } else if (node.nodeType !== 3 || node.data.trim() || !separated) {
      if (separated && result.lastChild?.nodeName !== "BR") result.append(doc.createElement("br"));
      separated = false;
      result.append(node);
    }
  };
  [...fragment.childNodes].forEach(append);
  return result;
}

export function insertRichNotePaste(root, selection, html) {
  if (!selection?.rangeCount) return false;
  const range = selection.getRangeAt(0);
  const {ownerDocument: doc} = root;
  const elementAt = node => node.nodeType === 3 ? node.parentElement : node;
  if (![range.startContainer, range.endContainer].every(node =>
    root.contains(node) && !elementAt(node).closest('[contenteditable="false"],input,textarea,button'))) return false;
  const template = doc.createElement("template");
  template.innerHTML = html;
  let fragment = template.content;
  const sole = fragment.childNodes.length === 1 ? fragment.firstElementChild : null;
  const initialLine = elementAt(range.startContainer).closest(LINE);
  if (sole?.matches("p,div") && !sole.dataset.mmParagraph && initialLine && root.contains(initialLine) && initialLine !== root &&
      ![...sole.childNodes].some(isBlock)) {
    fragment = doc.createDocumentFragment();
    fragment.append(...sole.childNodes);
  }
  let blocks = [...fragment.childNodes].some(isBlock);
  range.deleteContents();
  const point = elementAt(range.startContainer);
  const line = point.closest(LINE);
  const usableLine = line && line !== root && root.contains(line);
  const splitBlock = usableLine && line.parentElement === root && line.matches(PARAGRAPH);
  if (blocks && usableLine && !splitBlock) {
    fragment = flattenBlocksInLine(fragment, doc);
    blocks = false;
  }
  if (usableLine) {
    const suffix = doc.createRange();
    suffix.setStart(range.startContainer, range.startOffset);
    suffix.setEnd(line, line.childNodes.length);
    const trailing = suffix.extractContents();
    if (!trailing.textContent && trailing.childNodes.length === 1 && trailing.firstChild.nodeName === "BR") {
      trailing.firstChild.remove();
    }
    if (blocks) {
      const batch = pasteBlocks(fragment, doc);
      const last = batch.lastElementChild;
      const continuation = line.cloneNode(false);
      continuation.removeAttribute("data-empty-caret");
      continuation.removeAttribute("data-empty-caret-align");
      line.after(batch);
      if (!line.textContent && !line.querySelector("img,input,[contenteditable=false]")) line.remove();
      if (trailing.textContent || trailing.querySelector("br,img,input,[contenteditable=false]")) {
        continuation.append(trailing);
        last.after(continuation);
      }
      if (last.matches(PARAGRAPH)) {
        range.selectNodeContents(last);
        range.collapse(false);
      } else range.setStartAfter(last);
    } else {
      const last = fragment.lastChild;
      line.append(fragment, trailing);
      if (last) range.setStartAfter(last);
    }
  } else {
    const batch = pasteBlocks(fragment, doc);
    const last = batch.lastElementChild;
    if (!last) return false;
    if (range.startContainer === root) range.insertNode(batch);
    else {
      let direct = point;
      while (direct.parentElement && direct.parentElement !== root) direct = direct.parentElement;
      direct.after(batch);
    }
    range.setStartAfter(last);
  }
  range.collapse(true);
  return true;
}
