/* Paint spell-check ranges without changing the editable DOM or serialized notes. */
const KEY = "mm-spelling";
const BLOCK = "p,h1,h2,h3,h4,h5,h6,li,td,th,blockquote,div";
const SKIP = "pre,code,a,script,style,[contenteditable=false],[data-mm-ref],.n-code-box,.n-img-slot,.n-mind-slot";

export function collectSpellWords(doc) {
  const groups = [];
  const walker = document.createTreeWalker(doc, NodeFilter.SHOW_TEXT);
  let node, group = null;
  while ((node = walker.nextNode())) {
    const parent = node.parentElement;
    if (!parent || parent.closest(SKIP)) { group = null; continue; }
    const block = parent.closest(BLOCK) || doc;
    if (!group || group.block !== block) {
      group = {block, text: "", nodes: []}; groups.push(group);
    }
    group.nodes.push({node, start: group.text.length});
    group.text += node.data;
  }
  const words = [];
  for (const group of groups) {
    let firstIndex = 0, lastIndex = 0;
    for (const match of group.text.matchAll(/\b[A-Za-z]+(?:['’][A-Za-z]+)*\b/g)) {
      const word = match[0];
      // Ignore abbreviations, identifiers, and words in other alphabets.
      const before = group.text[match.index - 1] || " ";
      const after = group.text[match.index + word.length] || " ";
      if (word.length < 2 || word.length > 64 || /^[A-Z]{2,}$/.test(word) || /[\p{L}\p{N}_@/]/u.test(before + after)) continue;
      const start = match.index, end = start + word.length;
      while (firstIndex < group.nodes.length && start >= group.nodes[firstIndex].start + group.nodes[firstIndex].node.length) firstIndex++;
      lastIndex = Math.max(lastIndex, firstIndex);
      while (lastIndex < group.nodes.length && end > group.nodes[lastIndex].start + group.nodes[lastIndex].node.length) lastIndex++;
      const first = group.nodes[firstIndex], last = group.nodes[lastIndex];
      if (!first || !last) continue;
      const range = document.createRange();
      range.setStart(first.node, start - first.start); range.setEnd(last.node, end - last.start);
      words.push({word: word.toLowerCase().replaceAll("’", "'"), range});
    }
  }
  return words;
}

export class LocalSpelling {
  constructor(doc, check, active) {
    this.doc = doc; this.check = check; this.active = active;
    this.enabled = false; this.generation = 0; this.cache = new Map(); this.ranges = [];
    this.nativeHighlights = Boolean(globalThis.CSS?.highlights && globalThis.Highlight);
    if (!this.nativeHighlights) {
      this.overlay = document.createElement("div"); this.overlay.className = "spell-overlay";
      this.overlay.setAttribute("aria-hidden", "true"); document.body.append(this.overlay);
      document.addEventListener("scroll", () => this.paint(), true);
      window.addEventListener("resize", () => this.paint());
    }
    this.observer = new MutationObserver(() => this.schedule());
    this.observer.observe(doc, {childList: true, subtree: true, characterData: true});
    for (const id of ["reading-panel", "workspace"]) {
      const element = document.getElementById(id);
      if (element) this.observer.observe(element, {attributes: true, attributeFilter: ["hidden"]});
    }
    doc.addEventListener("input", () => this.schedule());
    doc.addEventListener("compositionstart", () => { this.composing = true; this.schedule(); });
    doc.addEventListener("compositionend", () => { this.composing = false; this.schedule(); });
  }
  setEnabled(on) { this.enabled = Boolean(on); this.cache.clear(); this.schedule(); }
  clear() {
    this.ranges = [];
    if (this.nativeHighlights) CSS.highlights.delete(KEY);
    else this.overlay?.replaceChildren();
  }
  schedule() {
    clearTimeout(this.timer); ++this.generation; this.clear();
    if (!this.active()) { this.cache.clear(); return; }
    if (!this.enabled || this.composing) return;
    this.timer = setTimeout(() => this.refresh(this.generation), 250);
  }
  async refresh(generation) {
    if (generation !== this.generation || !this.enabled || !this.active()) return;
    const words = collectSpellWords(this.doc);
    const pending = [...new Set(words.map(x => x.word))].filter(w => !this.cache.has(w));
    try {
      for (let i = 0; i < pending.length; i += 256) {
        const batch = pending.slice(i, i + 256);
        const result = await this.check(batch);
        if (generation !== this.generation || !this.active()) return;
        const bad = new Set(result.misspelled);
        for (const w of batch) this.cache.set(w, bad.has(w));
      }
      if (generation !== this.generation || !this.active()) return;
      this.ranges = words.filter(x => this.cache.get(x.word)).map(x => x.range);
      this.paint();
      if (this.cache.size > 20000) this.cache.clear();
    } catch { if (generation === this.generation) this.clear(); }
  }
  paint() {
    if (!this.enabled || !this.active()) { this.clear(); return; }
    if (this.nativeHighlights) { CSS.highlights.set(KEY, new Highlight(...this.ranges)); return; }
    const clip = this.doc.closest(".note-page")?.getBoundingClientRect() || this.doc.getBoundingClientRect();
    const fragment = document.createDocumentFragment();
    for (const range of this.ranges) for (const rect of range.getClientRects()) {
      if (rect.bottom < Math.max(0, clip.top) || rect.bottom > Math.min(innerHeight, clip.bottom)) continue;
      const left = Math.max(rect.left, clip.left, 0), right = Math.min(rect.right, clip.right, innerWidth);
      if (right <= left) continue;
      const line = document.createElement("span");
      Object.assign(line.style, {left: `${left}px`, top: `${rect.bottom - 2}px`, width: `${right-left}px`});
      fragment.append(line);
    }
    this.overlay.replaceChildren(fragment);
  }
}
