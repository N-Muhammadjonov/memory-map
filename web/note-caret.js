/** Paint the insertion point using the active text run's font size. */
export function createNoteCaret(root, container) {
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  const cursor = doc.createElement("span");
  cursor.className = "mm-note-caret";
  cursor.hidden = true;
  cursor.setAttribute("aria-hidden", "true");
  container.append(cursor);
  let frame = 0;

  const clear = () => {
    if (frame) win.cancelAnimationFrame(frame);
    frame = 0;
    cursor.hidden = true;
    root.classList.remove("has-note-caret");
  };

  const editableText = (node, end) => {
    if (!node) return null;
    if (node.nodeType === win.Node.TEXT_NODE) return node.length ? node : null;
    if (node.nodeType !== win.Node.ELEMENT_NODE ||
        node.matches('button,input,textarea,select,[contenteditable="false"]')) return null;
    for (let child = end ? node.lastChild : node.firstChild; child;
         child = end ? child.previousSibling : child.nextSibling) {
      const found = editableText(child, end);
      if (found) return found;
    }
    return null;
  };

  const runAtBoundary = (anchor, offset) => {
    if (anchor.nodeType === win.Node.TEXT_NODE && anchor.length) return {text: anchor, offset};
    if (anchor.nodeType !== win.Node.ELEMENT_NODE) return null;
    const before = editableText(anchor.childNodes[offset - 1], true);
    if (before) return {text: before, offset: before.length};
    const after = editableText(anchor.childNodes[offset], false);
    return after ? {text: after, offset: 0} : null;
  };

  const paint = () => {
    frame = 0;
    const selection = doc.getSelection();
    if (!selection?.isCollapsed || !selection.rangeCount || doc.activeElement !== root || !root.isContentEditable) {
      clear();
      return;
    }
    const range = selection.getRangeAt(0);
    const anchor = range.startContainer;
    const anchorElement = anchor.nodeType === win.Node.TEXT_NODE ? anchor.parentElement : anchor;
    if (!root.contains(anchorElement) || anchorElement.closest('button,input,textarea,select,[contenteditable="false"]')) {
      clear();
      return;
    }
    const run = runAtBoundary(anchor, range.startOffset);
    const style = win.getComputedStyle(run?.text.parentElement || anchorElement);
    const zoom = parseFloat(win.getComputedStyle(root).zoom) || 1;
    const height = parseFloat(style.fontSize) * zoom;
    let rect = range.getBoundingClientRect(), x = rect.left;
    if (!rect.height && run) {
      const {text, offset} = run;
      const previous = offset === text.length;
      const probe = doc.createRange();
      probe.setStart(text, previous ? offset - 1 : offset);
      probe.setEnd(text, previous ? offset : offset + 1);
      const rects = probe.getClientRects();
      rect = (previous ? rects[rects.length - 1] : rects[0]) || probe.getBoundingClientRect();
      x = previous === (style.direction === "rtl") ? rect.left : rect.right;
    }
    const area = container.getBoundingClientRect(), bounds = root.getBoundingClientRect();
    if (!(height > 0 && rect.height > 0) || !bounds.height || x < bounds.left - 2 || x > bounds.right + 2 ||
        rect.bottom < bounds.top || rect.top > bounds.bottom) {
      // Keep the native caret in use whenever a custom position cannot be calculated.
      clear();
      return;
    }
    cursor.style.left = `${x - area.left - container.clientLeft + container.scrollLeft}px`;
    cursor.style.top = `${rect.top + (rect.height - height) / 2 - area.top - container.clientTop + container.scrollTop}px`;
    cursor.style.height = `${height}px`;
    cursor.hidden = false;
    root.classList.add("has-note-caret");
  };
  const sync = () => { if (!frame && doc.activeElement === root) frame = win.requestAnimationFrame(paint); };
  win.addEventListener("resize", sync);
  win.addEventListener("scroll", sync, true);
  win.addEventListener("focus", sync);
  win.addEventListener("blur", clear);
  return {sync, clear};
}
