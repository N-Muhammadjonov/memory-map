/** Safe, round-trippable inline styles and precise text-range editing. */
export const FONT_SIZE_POINTS = Object.freeze([8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 32, 36, 48, 72]);
export const HIGHLIGHT_TONES = Object.freeze(["yellow", "green", "blue", "pink"]);
export const NOTE_FONTS = Object.freeze(["Arial", "Calibri", "Georgia", "Times New Roman", "Courier New", "Verdana", "Helvetica Neue", "Avenir Next"]);

export const isNoteSize = value => /^\d{1,3}(?:\.\d{1,2})?$/.test(String(value)) && Number(value) >= 4 && Number(value) <= 96;
export const isNoteFont = value => typeof value === "string" && /^[A-Za-z0-9 -]{1,64}$/.test(value) && /[A-Za-z]/.test(value);
export const validHighlight = value => HIGHLIGHT_TONES.includes(value) || /^#[0-9a-f]{6}$/i.test(value || "");
export const storedFontCSS = value => /^(?:serif|sans-serif|monospace|cursive|fantasy|system-ui)$/.test(value) ? value : `"${value}", sans-serif`;

// Persisted styles are applied through CSSOM, including when inline style
// attributes on inserted markup are disabled by the application's CSP.
export function applyStoredInlineAppearance(root) {
  for (const span of root.querySelectorAll("span[data-mm-size],span[data-mm-color],span[data-mm-font],mark[data-hl]")) {
    const {mmSize, mmColor, mmFont, hl} = span.dataset;
    if (isNoteSize(mmSize) && !FONT_SIZE_POINTS.includes(Number(mmSize))) span.style.fontSize = `${mmSize}pt`;
    if (/^#[0-9a-f]{6}$/i.test(mmColor || "")) span.style.color = mmColor;
    if (isNoteFont(mmFont)) span.style.fontFamily = storedFontCSS(mmFont);
    if (/^#[0-9a-f]{6}$/i.test(hl || "")) {
      span.style.backgroundColor = hl;
      span.style.color = "inherit";
    }
  }
}

const styleTagPattern = escaped => escaped
  ? /&lt;(?:span data-mm-size=&quot;(\d{1,3}(?:\.\d{1,2})?)&quot;|mark data-mm-hl=&quot;(#[0-9a-fA-F]{6}|[a-z]+)&quot;|\/(span|mark|u|sub|sup|strong|em|s)|span data-mm-color=&quot;(#[0-9a-fA-F]{6})&quot;|span data-mm-font=&quot;([A-Za-z0-9 -]{1,64})&quot;|(u|sub|sup|strong|em|s))&gt;/g
  : /<(?:span data-mm-size="(\d{1,3}(?:\.\d{1,2})?)"|mark data-mm-hl="(#[0-9a-fA-F]{6}|[a-z]+)"|\/(span|mark|u|sub|sup|strong|em|s)|span data-mm-color="(#[0-9a-fA-F]{6})"|span data-mm-font="([A-Za-z0-9 -]{1,64})"|(u|sub|sup|strong|em|s))>/g;

function opening(match) {
  if (match[1] !== undefined) return {tag:"span", type:"size", value:String(Number(match[1])), valid:isNoteSize(match[1])};
  if (match[2] !== undefined) return {tag:"mark", type:"highlight", value:match[2].toLowerCase(), valid:validHighlight(match[2])};
  if (match[4] !== undefined) return {tag:"span", type:"color", value:match[4].toLowerCase(), valid:true};
  if (match[5] !== undefined) return {tag:"span", type:"font", value:match[5], valid:isNoteFont(match[5])};
  if (match[6] !== undefined) return {tag:match[6], type:"semantic", value:match[6], valid:true};
  return null;
}

/** Recognize only balanced exact style syntax; raw arbitrary HTML remains untrusted. */
export function readStoredInlineStyle(source) {
  const pattern = styleTagPattern(false);
  const first = pattern.exec(source);
  const style = first && first.index === 0 ? opening(first) : null;
  if (!style?.valid) return null;
  const stack = [style.tag];
  let match;
  while ((match = pattern.exec(source))) {
    const next = opening(match);
    if (next) stack.push(next.tag);
    else {
      if (stack.at(-1) !== match[3]) return null;
      stack.pop();
      if (!stack.length) return {...style, raw:source.slice(0, pattern.lastIndex), inner:source.slice(first[0].length, match.index)};
    }
  }
  return null;
}

/** Only reinstate known escaped tag pairs; never unescape their contents or arbitrary attributes. */
export function restoreEscapedInlineStyles(source, stash) {
  const stack = [], matched = new Map();
  for (const match of source.matchAll(styleTagPattern(true))) {
    const style = opening(match);
    if (style) stack.push({style, match});
    else if (stack.at(-1)?.style.tag === match[3]) {
      const start = stack.pop();
      if (!start.style.valid) continue;
      const {tag,type,value} = start.style;
      matched.set(start.match.index, type === "highlight" ? `<mark data-hl="${value}"${value.startsWith("#") ? ` style="background-color:${value}"` : ""}>` :
        type === "color" ? `<span data-mm-color="${value}" style="color:${value}">` :
        type === "font" ? `<span data-mm-font="${value}" style='font-family:${storedFontCSS(value)}'>` :
        type === "semantic" ? `<${tag}>` : `<span data-mm-size="${value}"${!FONT_SIZE_POINTS.includes(Number(value)) ? ` style="font-size:${value}pt"` : ""}>`);
      matched.set(match.index, `</${tag}>`);
    } else stack.length = 0;
  }
  return source.replace(styleTagPattern(true), (raw, _s, _h, _c, _color, _font, _semantic, offset) => matched.has(offset) ? stash(matched.get(offset)) : raw);
}

/** Invisible placeholder that lets a size/format be chosen before any text is typed; never saved. */
export const CARET_PLACEHOLDER = "\u200B";

export function storedSize(value, inner) {
  inner = inner ? inner.replaceAll(CARET_PLACEHOLDER, "") : inner;
  return inner && isNoteSize(value) ? `<span data-mm-size="${Number(value)}">${inner}</span>` : inner;
}

export function storedHighlight(value, inner) {
  return inner && validHighlight(value) ? `<mark data-mm-hl="${value}">${inner}</mark>` : inner ? `==${inner}==` : "";
}

const semanticTags = {bold:"strong",italic:"em",underline:"u",strikeThrough:"s",subscript:"sub",superscript:"sup"};
const formatSelector = type => ({size: "span[data-mm-size]", highlight: "mark", color: "span[data-mm-color]", font: "span[data-mm-font],font[face]",bold:"strong,b",italic:"em,i",underline:"u",strikeThrough:"s,del,strike",subscript:"sub",superscript:"sup"})[type];
const validFormat = (type,value,root) => value === null || (Object.hasOwn(semanticTags,type) ? value === true : type === "size" ? isNoteSize(value) || !!(root?.dataset?.attachmentEditor && Number(value)>=6 && Number(value)<=96 && Number.isInteger(Number(value)*2)) : type === "highlight" ? validHighlight(value) : type === "font" ? isNoteFont(value) : /^#[0-9a-f]{6}$/i.test(value));
const formatValue = (element, type) => !element ? null : Object.hasOwn(semanticTags,type) ? true : ({size: element.dataset.mmSize, color: element.dataset.mmColor, font: element.dataset.mmFont || element.getAttribute("face"), highlight: element.dataset.hl || "yellow"})[type];

function styleWrapper(doc, type, value) {
  const wrapper = doc.createElement(semanticTags[type] || (type === "highlight" ? "mark" : "span"));
  if (Object.hasOwn(semanticTags,type)) return wrapper;
  if (type === "size") {
    wrapper.dataset.mmSize = String(Number(value));
    if (!FONT_SIZE_POINTS.includes(Number(value))) wrapper.style.fontSize = `${value}pt`;
  } else if (type === "highlight") {
    wrapper.dataset.hl = value;
    if (value.startsWith("#")) wrapper.style.backgroundColor = value;
  } else if (type === "font") {wrapper.dataset.mmFont = value;wrapper.style.fontFamily = storedFontCSS(value);}
  else { wrapper.dataset.mmColor = value; wrapper.style.color = value; }
  return wrapper;
}

/** Split siblings around a selected branch without cloning/moving unrelated text out of its formatting. */
function isolateChild(child, parent) {
  if (child.previousSibling) {
    const before = parent.cloneNode(false);
    parent.before(before);
    while (parent.firstChild !== child) before.append(parent.firstChild);
  }
  if (child.nextSibling) {
    const after = parent.cloneNode(false);
    parent.after(after);
    while (child.nextSibling) after.append(child.nextSibling);
  }
}

/** Lift just one text node's ancestor branch out of a style, preserving every other style. */
export function removeTextStyle(node, wrapper) {
  if (!wrapper?.contains(node)) return;
  let branch = node;
  while (branch.parentNode !== wrapper) {
    const parent = branch.parentNode;
    isolateChild(branch, parent);
    branch = parent;
  }
  isolateChild(branch, wrapper);
  wrapper.replaceWith(branch);
}

function eligibleText(node, root) {
  const boundary = node.parentElement?.closest('[contenteditable="false"], .n-code-box, pre, code, button, select, textarea, input');
  return Boolean(node.data.length && node.parentElement && root.contains(node) && (!boundary || !root.contains(boundary)));
}

export function documentTextMatches(root, query, caseSensitive) {
  if (!query) return [];
  const groups = [];
  const walker = root.ownerDocument.createTreeWalker(root, 4);
  let current;
  for (let node; (node = walker.nextNode());) {
    if (!eligibleText(node, root)) { current = null; continue; }
    const block = node.parentElement.closest("[data-pdf-id], p, h1, h2, h3, h4, h5, h6, li, blockquote, td, th") || root;
    if (current?.block !== block) {
      current = {block, text: "", nodes: []};
      groups.push(current);
    }
    current.nodes.push({node, offset: current.text.length});
    current.text += node.data;
  }
  const literal = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(literal, caseSensitive ? "gu" : "giu");
  const results = [];
  for (const group of groups) {
    let cursor = 0;
    for (const match of group.text.matchAll(pattern)) {
      const end = match.index + match[0].length;
      while (group.nodes[cursor + 1]?.offset <= match.index) cursor++;
      const parts = [];
      for (let index = cursor; index < group.nodes.length && group.nodes[index].offset < end; index++) {
        const {node, offset} = group.nodes[index];
        const start = Math.max(0, match.index - offset);
        const finish = Math.min(node.length, end - offset);
        parts.push({node, start, length: finish - start});
      }
      results.push({block: group.block, parts, text: match[0]});
    }
  }
  return results;
}

/** Read actual selected font sizes, including inherited headings and mixed selections. */
export function selectionFontSize(root, selection) {
  if (!selection?.rangeCount) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;
  const points = node => {
    const el = node.nodeType === 1 ? node : node.parentElement;
    const boundary = el?.closest('[contenteditable="false"], .n-code-box, pre, code, button, select, textarea, input');
    if (!el || (boundary && root.contains(boundary))) return null;
    const px = parseFloat(root.ownerDocument.defaultView.getComputedStyle(el).fontSize);
    return Number.isFinite(px) ? String(Math.round(px * 7.5) / 10) : null;
  };
  if (range.collapsed) return points(range.startContainer);
  const walker = root.ownerDocument.createTreeWalker(root, 4);
  const sizes = new Set();
  let node;
  while ((node = walker.nextNode())) {
    if (!eligibleText(node, root) || !range.intersectsNode(node)) continue;
    const start = node === range.startContainer ? range.startOffset : 0;
    const end = node === range.endContainer ? range.endOffset : node.length;
    if (end > start) {
      const size = points(node);
      if (size !== null) sizes.add(size);
      if (sizes.size > 1) return "mixed";
    }
  }
  return sizes.values().next().value ?? null;
}

/** Apply/remove the style to exact selected character spans, including selections spanning blocks. */
export function transformSelectedText(root, selection, transform) {
  if (!selection?.rangeCount || selection.isCollapsed) return false;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return false;
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, 4);
  const selected = [];
  for (let node; (node = walker.nextNode());) {
    if (!eligibleText(node, root) || !range.intersectsNode(node)) continue;
    const start = node === range.startContainer ? range.startOffset : 0;
    const end = node === range.endContainer ? range.endOffset : node.length;
    if (end > start) selected.push({node, start, end, text: transform(node.data.slice(start, end))});
  }
  if (!selected.length) return false;
  for (const {node, start, end, text} of selected) node.replaceData(start, end - start, text);
  const first = selected[0];
  const last = selected.at(-1);
  const updated = doc.createRange();
  updated.setStart(first.node, first.start);
  updated.setEnd(last.node, last.start + last.text.length);
  selection.removeAllRanges();
  selection.addRange(updated);
  return true;
}

export function applyInlineStyle(root, selection, type, value, toggle=true) {
  if (!selection?.rangeCount || selection.isCollapsed || !formatSelector(type) || !validFormat(type,value,root)) return false;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return false;
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, 4); // NodeFilter.SHOW_TEXT
  const selector = formatSelector(type), selected = [];
  let node;
  while ((node = walker.nextNode())) {
    if (!eligibleText(node, root) || !range.intersectsNode(node)) continue;
    const start = range.startContainer === node ? range.startOffset : 0;
    const end = range.endContainer === node ? range.endOffset : node.data.length;
    if (end > start) selected.push({node,start,end,existing:formatValue(node.parentElement.closest(selector),type)});
  }
  if (!selected.length) return false;
  const remove = value === null || (toggle && (type === "highlight" || Object.hasOwn(semanticTags,type)) && selected.every(entry => entry.existing === value));
  const nodes = [];
  // Process backwards; splitting and moving branches preserves the original text node references.
  for (const entry of selected.reverse()) {
    let text = entry.node;
    if (entry.end < text.data.length) text.splitText(entry.end);
    if (entry.start > 0) text = text.splitText(entry.start);
    let existing;
    while ((existing = text.parentElement?.closest(selector)) && root.contains(existing)) removeTextStyle(text,existing);
    if (!remove) {
      const wrapper = styleWrapper(doc, type, value);
      text.before(wrapper);wrapper.append(text);
    }
    nodes.unshift(text);
  }
  const updated = doc.createRange();
  updated.setStart(nodes[0], 0);
  updated.setEnd(nodes.at(-1), nodes.at(-1).data.length);
  selection.removeAllRanges();selection.addRange(updated);
  return true;
}

/** On the second consecutive space, insert an ordinary space outside the mark. */
export function exitHighlightAtCaret(root, selection) {
  if (!selection?.rangeCount || !selection.isCollapsed || !root.contains(selection.anchorNode)) return false;
  const range = selection.getRangeAt(0);
  const anchor = selection.anchorNode.nodeType === 3 ? selection.anchorNode.parentElement : selection.anchorNode;
  const mark = anchor?.closest?.("mark");
  if (!mark || !root.contains(mark)) return false;
  const plain = root.ownerDocument.createTextNode(" ");
  range.insertNode(plain);
  let wrapper;
  while ((wrapper = plain.parentElement?.closest("mark")) && root.contains(wrapper)) removeTextStyle(plain, wrapper);
  const caret = root.ownerDocument.createRange();caret.setStart(plain,1);caret.collapse(true);
  selection.removeAllRanges();selection.addRange(caret);
  return true;
}

/** Collapsed caret: start (or, with value=null, end) a size run so the NEXT typed characters use it. */
export function startSizeAtCaret(root, selection, value) {
  return startInlineAtCaret(root, selection, "size", value);
}

export function startInlineAtCaret(root, selection, type, value) {
  if (!selection?.rangeCount || !selection.isCollapsed || !root.contains(selection.anchorNode)) return false;
  if (!formatSelector(type) || !validFormat(type,value,root)) return false;
  const anchor = selection.anchorNode.nodeType === 3 ? selection.anchorNode.parentElement : selection.anchorNode;
  const boundary = anchor?.closest('[contenteditable="false"], .n-code-box, pre, code, button, select, textarea, input');
  if (!anchor || (boundary && root.contains(boundary))) return false;
  const doc = root.ownerDocument;
  const placeholder = doc.createTextNode(CARET_PLACEHOLDER);
  selection.getRangeAt(0).insertNode(placeholder);
  let existing;
  const selector = formatSelector(type);
  while ((existing = placeholder.parentElement?.closest(selector)) && root.contains(existing)) removeTextStyle(placeholder, existing);
  if (value !== null) {
    const wrapper = styleWrapper(doc, type, value);
    placeholder.before(wrapper);
    wrapper.append(placeholder);
  }
  // Keep previous and following characters untouched. Remove only superseded invisible caret runs.
  const walker = doc.createTreeWalker(root,4);
  for (let text; (text=walker.nextNode());) if (text!==placeholder && text.data.includes(CARET_PLACEHOLDER)) text.data=text.data.replaceAll(CARET_PLACEHOLDER,"");
  for (const stale of [...root.querySelectorAll(selector)].reverse()) if (!stale.textContent && !stale.querySelector("br,img,input,[contenteditable=false]")) stale.remove();
  const caret = doc.createRange();
  caret.setStart(placeholder, 1);caret.collapse(true);
  selection.removeAllRanges();selection.addRange(caret);
  return true;
}

/** Inspect the complete selected character range, not the word at one endpoint. */
export function selectionRuns(root, range, atomic=true) {
  if (!range || !root.contains(range.startContainer) || !root.contains(range.endContainer)) return [];
  if (range.collapsed) {const node=range.startContainer;return [node.nodeType===3?node.parentElement:node];}
  const result=[];const walker=root.ownerDocument.createTreeWalker(root,4);
  for (let node;(node=walker.nextNode());) {
    const el=node.parentElement;
    if (!el || (!eligibleText(node,root) && !(atomic && el.closest(".wiki-chip"))) || !range.intersectsNode(node)) continue;
    const a=node===range.startContainer?range.startOffset:0,b=node===range.endContainer?range.endOffset:node.length;
    if (b>a && node.data.slice(a,b).replaceAll(CARET_PLACEHOLDER,"").length) result.push(el);
  }
  return result;
}
export function inlineSelectionState(root,range) {
  const runs=selectionRuns(root,range);
  const state={};
  const same=values=>values.length&&values.every(v=>v===values[0])?values[0]:values.length?"mixed":null;
  for (const type of ["bold","italic","underline","strikeThrough","subscript","superscript","highlight","font","color","size"]) {
    const selector=formatSelector(type);
    state[type]=same(runs.map(el=>formatValue(el?.closest(selector),type)));
  }
  state.wiki=same(runs.map(el=>!!el?.closest(".wiki-chip")));
  state.link=same(runs.map(el=>!!el?.closest("a.notion-link")));
  return state;
}
export function toggleSemanticStyle(root,selection,type) {
  if (!Object.hasOwn(semanticTags,type) || !selection?.rangeCount) return false;
  const range=selection.getRangeAt(0),state=inlineSelectionState(root,range);
  if (state[type]!==true && (type==="subscript"||type==="superscript")) {
    const opposite=type==="subscript"?"superscript":"subscript";
    if (range.collapsed && state[opposite]===true) startInlineAtCaret(root,selection,opposite,null);
    else if (!range.collapsed) applyInlineStyle(root,selection,opposite,null);
  }
  return selection.isCollapsed?startInlineAtCaret(root,selection,type,state[type]===true?null:true):applyInlineStyle(root,selection,type,true);
}
