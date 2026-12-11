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

function setRunStyles(element, parent, doc) {
  const tag = element.tagName, css = element.style;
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
        node.hasAttribute("hidden") || node.style.display === "none") return;
    const tag = node.tagName;
    const visual = setRunStyles(node, style, doc);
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
      const align = node.style.textAlign || node.getAttribute("align");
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
