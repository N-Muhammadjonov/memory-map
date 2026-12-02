/* Local spelling marks and corrections for rich notes. */
const KEY = "mm-spelling";
const BLOCK = "p,h1,h2,h3,h4,h5,h6,li,td,th,blockquote,div,summary";
const SKIP = "br,pre,code,a,script,style,button,[hidden],[contenteditable=false],[data-mm-ref],.n-code-box";
const normalize = word => word.toLowerCase().replaceAll("’", "'");

function textRuns(doc) {
  const runs = [];
  let run = {text: "", nodes: []};
  function flush() {
    if (!run.nodes.length) return;
    runs.push(run);
    run = {text: "", nodes: []};
  }
  function visit(node) {
    if (node.nodeType === Node.TEXT_NODE && node.length) {
      run.nodes.push({node, start: run.text.length});
      run.text += node.data;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const skip = node.matches(SKIP);
    const boundary = skip || node.matches(BLOCK);
    if (boundary) flush();
    if (!skip) node.childNodes.forEach(visit);
    if (boundary) flush();
  }
  doc.childNodes.forEach(visit);
  flush();
  return runs;
}

export function collectSpellWords(doc, caret, completedOnly = false) {
  const words = [];
  for (const {text, nodes} of textRuns(doc)) {
    const activeNode = caret && nodes.find(({node}) => node === caret.startContainer);
    const cursor = activeNode ? activeNode.start + caret.startOffset : -1;
    if (completedOnly && (cursor < 2 || !/[ \u00a0]/u.test(text[cursor - 1]))) continue;
    // Keep the token being edited unmarked, even if the user pauses or adds punctuation.
    const unfinished = cursor > 0 ? text.slice(0, cursor).search(/\S+$/u) : -1;
    let firstIndex = 0, lastIndex = 0;
    for (const match of text.matchAll(/\b[A-Za-z]+(?:['’][A-Za-z]+)*\b/g)) {
      const source = match[0];
      const start = match.index, end = start + source.length;
      if (completedOnly && !/^[,.!?;:…)"’”\]]*[ \u00a0]$/u.test(text.slice(end, cursor))) continue;
      if (unfinished >= 0 && end > unfinished && start <= cursor) continue;
      const before = text[start - 1] || " ";
      const after = text[end] || " ";
      // Ignore abbreviations, identifiers, and words in other alphabets.
      if (source.length < 2 || source.length > 64 || /^[A-Z]{2,}$/.test(source) || /[\p{L}\p{N}_@/]/u.test(before + after)) continue;
      while (start >= nodes[firstIndex].start + nodes[firstIndex].node.length) firstIndex++;
      lastIndex = Math.max(lastIndex, firstIndex);
      while (end > nodes[lastIndex].start + nodes[lastIndex].node.length) lastIndex++;
      const range = document.createRange();
      range.setStart(nodes[firstIndex].node, start - nodes[firstIndex].start);
      range.setEnd(nodes[lastIndex].node, end - nodes[lastIndex].start);
      words.push({word: normalize(source), source, range, nodes: nodes.slice(firstIndex, lastIndex + 1)});
    }
  }
  return words;
}

function matchCase(source, word) {
  const cased = /^[A-Z]/.test(source) ? word[0].toUpperCase() + word.slice(1) : word;
  return source.includes("’") ? cased.replaceAll("'", "’") : cased;
}

function textAfterWord(block, range, length) {
  for (const {text, nodes} of textRuns(block)) {
    const last = nodes.find(({node}) => node === range.endContainer);
    if (!last) continue;
    const end = last.start + range.endOffset;
    return text.slice(end, end + length).replaceAll("\u00a0", " ");
  }
  return "";
}

function replaceWord(entry, replacement, moveCaret = true) {
  const {source, range, nodes} = entry;
  let prefix = 0, suffix = 0;
  while (prefix < Math.min(source.length, replacement.length) && source[prefix] === replacement[prefix]) prefix++;
  while (suffix < Math.min(source.length, replacement.length) - prefix &&
      source.at(-1 - suffix) === replacement.at(-1 - suffix)) suffix++;

  const oldEnd = source.length - suffix;
  const newEnd = replacement.length - suffix;
  // Map inline style boundaries through the edit. Shared prefixes and suffixes
  // keep their original formatting even when a letter is inserted or removed.
  const mapOffset = offset => {
    if (offset === 0) return 0;
    if (offset === source.length || offset >= oldEnd) return offset + replacement.length - source.length;
    if (offset <= prefix) return offset;
    return Math.min(offset, newEnd);
  };

  const firstOffset = range.startOffset, lastOffset = range.endOffset;
  let offset = 0, caretOffset = 0;
  for (const [index, {node}] of nodes.entries()) {
    const start = index === 0 ? firstOffset : 0;
    const end = index === nodes.length - 1 ? lastOffset : node.length;
    const next = offset + end - start;
    const text = replacement.slice(mapOffset(offset), mapOffset(next));
    node.replaceData(start, end - start, text);
    offset = next;
    caretOffset = start + text.length;
  }
  if (moveCaret) window.getSelection().collapse(nodes.at(-1).node, caretOffset);
}

export class LocalSpelling {
  constructor(doc, {request, active, commit}) {
    this.doc = doc;
    this.request = request;
    this.active = active;
    this.commit = commit;
    this.enabled = false;
    this.cache = new Map();
    this.marks = [];
    this.completions = new Set();
    this.nativeHighlights = Boolean(globalThis.CSS?.highlights && globalThis.Highlight);
    if (!this.nativeHighlights) {
      this.overlay = document.createElement("div");
      this.overlay.className = "spell-overlay";
      this.overlay.setAttribute("aria-hidden", "true");
      document.body.append(this.overlay);
    }

    this.menu = document.createElement("div");
    this.menu.className = "dropdown spell-suggestions";
    this.menu.hidden = true;
    this.menu.setAttribute("role", "group");
    this.menu.setAttribute("aria-label", "Spelling suggestions");
    document.body.append(this.menu);

    const reflow = event => {
      if (this.menu.contains(event.target)) return;
      this.closeMenu();
      if (this.overlay) this.paint();
    };
    document.addEventListener("scroll", reflow, true);
    window.addEventListener("resize", () => {
      this.closeMenu();
      if (this.overlay) this.paint();
    });
    document.addEventListener("pointerdown", event => {
      if (!this.menu.contains(event.target)) this.closeMenu();
    }, true);
    document.addEventListener("keydown", event => {
      if (event.key !== "Escape" || !this.choice) return;
      const returnFocus = this.menu.contains(document.activeElement);
      this.closeMenu();
      if (returnFocus) this.doc.focus({preventScroll: true});
      event.preventDefault();
      event.stopPropagation();
    }, true);

    const observer = new MutationObserver(records => {
      if (records.some(({target}) => {
        if (target === doc || !doc.contains(target)) return true;
        const element = target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement;
        return !element?.closest(SKIP);
      })) this.schedule();
    });
    observer.observe(doc, {childList: true, subtree: true, characterData: true});
    for (const element of [doc.parentElement, document.getElementById("reading-panel"), document.getElementById("workspace")]) {
      if (element) observer.observe(element, {attributes: true, attributeFilter: ["hidden"]});
    }
    doc.addEventListener("input", event => {
      if (event.target !== doc || event.isComposing) return;
      this.rememberCaret();
      this.schedule();
      if (event.inputType === "insertText" && (event.data === " " || event.data === "\u00a0")) {
        void this.completeWord();
      }
    });
    doc.addEventListener("compositionstart", event => {
      if (event.target !== doc) return;
      this.composing = true;
      this.schedule();
    });
    doc.addEventListener("compositionend", event => {
      if (event.target !== doc) return;
      this.composing = false;
      this.rememberCaret();
      this.schedule();
    });
    doc.addEventListener("click", event => void this.openMenu(event));
  }

  rememberCaret() {
    const selection = window.getSelection();
    this.caret = selection?.rangeCount && selection.isCollapsed && this.doc.contains(selection.anchorNode)
      ? selection.getRangeAt(0).cloneRange() : null;
  }

  setEnabled(on) {
    this.enabled = Boolean(on);
    this.schedule();
  }

  schedule() {
    this.closeMenu();
    clearTimeout(this.timer);
    this.checking?.abort();
    if (!this.enabled || !this.active() || this.composing) {
      if (!this.enabled || !this.active()) {
        this.cache.clear();
        for (const controller of this.completions) controller.abort();
      }
      this.marks = [];
      this.paint();
      return;
    }
    const currentMarks = this.marks.filter(entry => this.isCurrent(entry));
    if (currentMarks.length !== this.marks.length) {
      this.marks = currentMarks;
      this.paint();
    }
    this.timer = setTimeout(() => void this.refresh(), 80);
  }

  async completeWord() {
    if (!this.enabled || !this.active() || this.composing || !this.caret) return;
    const node = this.caret.startContainer;
    const block = node.parentElement?.closest(BLOCK);
    if (node.parentElement?.closest(SKIP)) return;
    const scope = block && this.doc.contains(block) ? block : this.doc;
    const [entry] = collectSpellWords(scope, this.caret, true);
    if (!entry || this.cache.get(entry.word) === false) return;

    const delimiter = this.caret.cloneRange();
    delimiter.setStart(entry.range.endContainer, entry.range.endOffset);
    const textAfter = delimiter.toString().replaceAll("\u00a0", " ");
    const controller = new AbortController();
    this.completions.add(controller);
    try {
      const {correction} = await this.request({action: "complete", word: entry.word}, controller.signal);
      if (controller.signal.aborted || !correction || !this.isCurrent(entry) ||
          textAfterWord(scope, entry.range, textAfter.length) !== textAfter) return;
      replaceWord(entry, matchCase(entry.source, correction), false);
      this.commit();
      this.schedule();
    } catch { /* A missed completion can still be corrected from the spelling menu. */ }
    finally { this.completions.delete(controller); }
  }

  async refresh() {
    if (!this.enabled || !this.active() || this.composing) return;
    const words = collectSpellWords(this.doc, this.caret);
    const showKnownMarks = () => {
      this.marks = words.filter(({word}) => this.cache.get(word));
      this.paint();
    };
    showKnownMarks();
    const pending = [...new Set(words.map(({word}) => word))].filter(word => !this.cache.has(word));
    if (!pending.length) return;
    const controller = new AbortController();
    this.checking = controller;
    try {
      for (let i = 0; i < pending.length; i += 256) {
        const batch = pending.slice(i, i + 256);
        const result = await this.request({words: batch}, controller.signal);
        if (controller.signal.aborted || !this.active()) return;
        const bad = new Set(result.misspelled);
        for (const word of batch) this.cache.set(word, bad.has(word));
        showKnownMarks();
      }
      if (this.cache.size > 20000) this.cache.clear();
    } catch { /* The next edit or note change can retry the local lookup. */ }
    finally {
      if (this.checking === controller) this.checking = null;
    }
  }

  closeMenu() {
    if (!this.choice) return;
    this.choice.controller.abort();
    this.choice = null;
    this.menu.hidden = true;
    this.menu.replaceChildren();
  }

  async openMenu(event) {
    if (!this.enabled || !this.active() || event.defaultPrevented || event.button !== 0 ||
        event.detail !== 1 || !window.getSelection()?.isCollapsed) return;

    for (const entry of this.marks) {
      if (!this.isCurrent(entry)) continue;
      const rect = [...entry.range.getClientRects()].find(rect =>
        event.clientX >= rect.left && event.clientX <= rect.right &&
        event.clientY >= rect.top && event.clientY <= rect.bottom);
      if (!rect) continue;
      this.closeMenu();
      const choice = {controller: new AbortController(), entry};
      this.choice = choice;
      try {
        const {suggestions} = await this.request({action: "suggest", word: entry.word}, choice.controller.signal);
        if (this.choice !== choice) return;
        if (!this.isCurrent(entry) || !suggestions.length) {
          this.closeMenu();
          return;
        }
        for (const word of suggestions) {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = matchCase(entry.source, word);
          button.addEventListener("click", () => this.applyChoice(choice, button.textContent));
          this.menu.append(button);
        }
        this.menu.hidden = false;
        const width = this.menu.offsetWidth, height = this.menu.offsetHeight;
        const below = rect.bottom + 4;
        this.menu.style.left = Math.max(4, Math.min(rect.left, innerWidth - width - 4)) + "px";
        this.menu.style.top = Math.max(4, below + height <= innerHeight - 4 ? below : rect.top - height - 4) + "px";
        this.menu.firstElementChild.focus({preventScroll: true});
      } catch {
        if (this.choice === choice) this.closeMenu();
      }
      return;
    }
  }

  isCurrent({range, source, nodes}) {
    return this.enabled && this.active() && nodes.every(({node}) => this.doc.contains(node)) &&
      range.toString() === source;
  }

  applyChoice(choice, replacement) {
    if (this.choice !== choice) return;
    const {entry} = choice;
    this.closeMenu();
    if (!this.isCurrent(entry)) return;
    this.doc.focus({preventScroll: true});
    replaceWord(entry, replacement);
    this.commit();
    this.schedule();
  }

  paint() {
    if (this.nativeHighlights) {
      CSS.highlights.delete(KEY);
      if (this.enabled && this.active() && this.marks.length) {
        CSS.highlights.set(KEY, new Highlight(...this.marks.map(({range}) => range)));
      }
      return;
    }
    if (!this.enabled || !this.active()) { this.overlay.replaceChildren(); return; }
    const clip = this.doc.closest(".note-page")?.getBoundingClientRect() || this.doc.getBoundingClientRect();
    const fragment = document.createDocumentFragment();
    for (const {range} of this.marks) for (const rect of range.getClientRects()) {
      if (rect.bottom < Math.max(0, clip.top) || rect.bottom > Math.min(innerHeight, clip.bottom)) continue;
      const left = Math.max(rect.left, clip.left, 0), right = Math.min(rect.right, clip.right, innerWidth);
      if (right <= left) continue;
      const line = document.createElement("span");
      Object.assign(line.style, {left: left + "px", top: (rect.bottom - 2) + "px", width: (right - left) + "px"});
      fragment.append(line);
    }
    this.overlay.replaceChildren(fragment);
  }
}
