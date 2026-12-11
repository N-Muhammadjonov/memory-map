/** Paint a stable collapsed caret where the browser reports the text insertion point. */
export function createNoteCaret(root, container) {
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  const cursor = doc.createElement("span");
  cursor.className = "mm-note-caret";
  cursor.hidden = true;
  cursor.setAttribute("aria-hidden", "true");
  container.append(cursor);
  let frame = 0, target = null, offset = -1, hidden = true;
  const clear = () => {
    if (frame) win.cancelAnimationFrame(frame);
    frame = 0;
    hidden = true;
    target = null;
    offset = -1;
    cursor.hidden = true;
    root.classList.remove("has-note-caret");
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
    const element = anchor.nodeType === 3 ? anchor.parentElement : anchor;
    if (!root.contains(element) || element.closest('button,input,textarea,[contenteditable="false"]')) {
      clear();
      return;
    }
    const style = win.getComputedStyle(element);
    const zoom = parseFloat(win.getComputedStyle(root).zoom) || 1;
    const height = parseFloat(style.fontSize) * zoom;
    let rect = range.getBoundingClientRect(), x = rect.left;
    if (!rect.height && anchor.nodeType === 3 && anchor.length) {
      const index = range.startOffset, previous = index === anchor.length;
      const probe = range.cloneRange();
      probe.setStart(anchor, previous ? index - 1 : index);
      probe.setEnd(anchor, previous ? index : index + 1);
      rect = probe.getBoundingClientRect();
      x = previous === (style.direction === "rtl") ? rect.left : rect.right;
    }
    const area = container.getBoundingClientRect(), bounds = root.getBoundingClientRect();
    if (!(height > 0 && rect.height > 0) || !bounds.height || x < bounds.left - 2 || x > bounds.right + 2 ||
        rect.bottom < bounds.top || rect.top > bounds.bottom) {
      clear();
      return;
    }
    cursor.style.left = `${x - area.left - container.clientLeft + container.scrollLeft}px`;
    cursor.style.top = `${rect.top + (rect.height - height) / 2 - area.top - container.clientTop + container.scrollTop}px`;
    cursor.style.height = `${height}px`;
    if (hidden || target !== anchor || offset !== range.startOffset) {
      cursor.getAnimations?.().forEach(animation => { animation.currentTime = 0; });
      target = anchor;
      offset = range.startOffset;
    }
    hidden = cursor.hidden = false;
    root.classList.add("has-note-caret");
  };
  return {
    sync: () => { if (!frame) frame = win.requestAnimationFrame(paint); },
    clear,
  };
}
