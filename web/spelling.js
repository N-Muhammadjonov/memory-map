/* Local spelling marks and corrections for rich notes. */
const KEY = "mm-spelling";
const BLOCK = "p,h1,h2,h3,h4,h5,h6,li,td,th,blockquote,div,summary";
const SKIP = "br,pre,code,a,script,style,button,[hidden],[contenteditable=false],[data-mm-ref],.n-code-box";
const normalize = word => word.toLowerCase().replace(/[’‘ʻʼ`]/gu, "'");
const WORD = /\p{L}+(?:['’‘ʻʼ`]\p{L}+)*/gu;
// English only: recognizable Uzbek words and non-English clauses are excluded
// before any request. The English dictionaries never generate Uzbek corrections.
const ENGLISH = new Set("a an and are as at be been but by can could did do does for from had has have he hello her here him his how i if in is it its may me more most my no not of on one or our out she should so some than that the their them then there these they this those through to too up us very was we were what when where which who will with would yes you your please".split(" "));
const UZBEK = new Set("aka albatta ammo avval aytmoq balki bilan bir birdan biz bizda bizga bormi bugun bu bunga bunday uchun undan uni ular ushbu yoq yaxshi yoz yozing yozmoq yangi yana yordam yomon juda qanday qayerda qaysi qancha qachon haqida ham hali hafta hamma har hech nima nechta nega men meni menga mening mumkin sen senga seni siz sizga sizni salom assalomu alaykum rahmat iltimos mayli xo'p agar kerak kerakmas lekin keyin hozir hozirda avvalo emas edi ekan bor mavjud bola odam dunyo kitob maktab maktabda maktbda vazifa oila uy ish vaqt kun yil til dars daftar xona matn fayl tugma xato to'g'ri o'zbek o'zbekcha ingliz inglizcha ruscha gap gaplashmoq shunday shu shuni shunda endi ertaga kecha bo'ladi bo'lgan bo'lsa bo'lib bo'ldi qoldi keladi ketadi qildi qiladi qilish oling oldi olish bering berdi berish qo'yish ochish saqlash bo'lim joy joylashgan to'liq muammo javob savol raqam so'z soz sozlar togri korish boladi ozbek ozbekcha koz qogoz uzbekcha qorongu oqish oquvchi kop katta kichik turib qolgan xuddi huddi keyingi davom et eting mana birinchi ikkinchi tanlang falon ta'lim ma'no e'tibor a'lo o'quvchi o'quvchilar g'oya maqsad mashq ilova dastur dasturchi foydalanuvchi yozuvlar tekshir tekshirish tuzat tuzatish yakunla tayyor mavzu mavzular natija natijalar sinov qizil chiziq o'qish o'rganish".split(" "));
const UZBEK_SUFFIX = new RegExp("(?:ayotgan(?:da|lar)?|adigan|moqda|moqchi|moq|maslik|ingiz(?:da|ni|ga|dan)?|imiz(?:ning|dan|ga|ni|da)?|chilik|lardan|larning|larga|larini|larimiz|laringiz)$", "u");
const UZBEK_STEM = new RegExp("(?:lar|ning|dan|ga|da|ni|im|ing|imiz|ingiz|si|mi)$", "u");
const UZBEK_APOSTROPHE = new RegExp("[og]'(?!(?:s|t|re|ve|d|ll|m)$)[a-z]", "u");
const KNOWN_TYPOS = new Set("speling spelingg recieve definately librery seperate documemt acommodate acommodte foood".split(" "));
function isUzbek(word) {
  return UZBEK.has(word) || UZBEK_APOSTROPHE.test(word) || UZBEK_SUFFIX.test(word) || UZBEK.has(word.replace(UZBEK_STEM, ""));
}
export function checkableSpellToken(source) {
  return /^[a-z]+(?:['’‘ʻʼ`][a-z]+)*$/.test(source) && !isUzbek(normalize(source));
}
export function acceptsEnglish(source, context) {
  if (!checkableSpellToken(source)) return false;
  const words = Array.from(context.matchAll(WORD), match => normalize(match[0]));
  const english = words.filter(word => ENGLISH.has(word)).length;
  const uzbek = words.filter(isUzbek).length;
  return !uzbek || (english >= 2 && english > uzbek) || (english > 0 && KNOWN_TYPOS.has(normalize(source)));
}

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
    const separators = Array.from(text.matchAll(/(?<=[.!?;:])\s+|[\n,]/gu));
    let clause = 0, clauseStart = 0;
    for (const match of text.matchAll(WORD)) {
      const source = match[0];
      const start = match.index, end = start + source.length;
      if (completedOnly && !/^[,.!?;:…)"’”\]]*[ \u00a0]$/u.test(text.slice(end, cursor))) continue;
      if (unfinished >= 0 && end > unfinished && start <= cursor) continue;
      const before = text[start - 1] || " ";
      const after = text[end] || " ";
      if (source.length < 2 || source.length > 64 || !checkableSpellToken(source) ||
          /[\p{L}\p{N}_@/]/u.test(before + after)) continue;
      while (clause < separators.length && start >= separators[clause].index + separators[clause][0].length) {
        clauseStart = separators[clause].index + separators[clause][0].length;
        clause++;
      }
      if (!acceptsEnglish(source, text.slice(clauseStart, separators[clause]?.index))) continue;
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
  const apostrophe = source.match(/['’‘`]/u)?.[0];
  return apostrophe ? word.replace(/['’‘ʻʼ`]/gu, apostrophe) : word;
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
  const updated = document.createRange();
  updated.setStart(nodes[0].node, firstOffset);
  updated.setEnd(nodes.at(-1).node, caretOffset);
  return {...entry, source: replacement, word: normalize(replacement), range: updated};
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
    this.undoGeneration = 0;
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
    this.undoButton = document.createElement("button");
    this.undoButton.type = "button";
    this.undoButton.className = "spell-undo";
    this.undoButton.hidden = true;
    this.undoButton.addEventListener("pointerdown", event => event.preventDefault());
    this.undoButton.addEventListener("click", () => this.undoCorrection());
    document.body.append(this.undoButton);

    const reflow = event => {
      if (this.menu.contains(event.target)) return;
      this.closeMenu();
      if (this.overlay) this.paint();
      this.paintUndo();
    };
    document.addEventListener("scroll", reflow, true);
    window.addEventListener("resize", () => {
      this.closeMenu();
      if (this.overlay) this.paint();
      this.paintUndo();
    });
    document.addEventListener("pointerdown", event => {
      if (!this.menu.contains(event.target)) this.closeMenu();
      if (!this.undoButton.contains(event.target) && !this.menu.contains(event.target)) this.dismissUndo();
    }, true);
    document.addEventListener("keydown", event => {
      if (event.key === "Escape") this.dismissUndo();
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
    // The correction action belongs to the edit that completed the word, not
    // to subsequent typing. beforeinput hides it before the next character is
    // painted; input also covers browsers and editors without beforeinput.
    doc.addEventListener("beforeinput", event => {
      if (event.target === doc) this.dismissUndo();
    }, true);
    doc.addEventListener("input", event => {
      if (event.target !== doc) return;
      this.dismissUndo();
      if (event.isComposing) return;
      this.rememberCaret();
      this.schedule();
      if (event.inputType === "insertText" && (event.data === " " || event.data === "\u00a0")) {
        void this.completeWord();
      }
    });
    doc.addEventListener("compositionstart", event => {
      if (event.target !== doc) return;
      this.dismissUndo();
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
    doc.addEventListener("keydown", event => {
      if (event.key !== "Backspace" || !this.undo || !this.isCurrent(this.undo.entry)) return;
      this.rememberCaret();
      const caret = this.caret;
      const end = this.undo.entry.range.cloneRange();
      end.collapse(false);
      if (!caret || caret.compareBoundaryPoints(Range.START_TO_START, end) < 0) return;
      end.setEnd(caret.startContainer, caret.startOffset);
      if (!/^[\u00a0 ]?$/u.test(end.toString()) || end.startContainer.parentElement?.closest(BLOCK) !==
          caret.startContainer.parentElement?.closest(BLOCK)) return;
      event.preventDefault();
      this.undoCorrection();
    });
  }

  rememberCaret() {
    const selection = window.getSelection();
    this.caret = selection?.rangeCount && selection.isCollapsed && this.doc.contains(selection.anchorNode)
      ? selection.getRangeAt(0).cloneRange() : null;
  }

  dismissUndo() {
    // Invalidate pending asynchronous notifications as well as the visible one.
    this.undoGeneration++;
    this.undo = null;
    this.undoButton.hidden = true;
  }

  setEnabled(on) {
    this.enabled = Boolean(on);
    if (!this.enabled) this.dismissUndo();
    this.schedule();
  }

  schedule() {
    this.closeMenu();
    clearTimeout(this.timer);
    this.checking?.abort();
    this.paintUndo();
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
    const generation = this.undoGeneration;
    const controller = new AbortController();
    this.completions.add(controller);
    try {
      const {correction} = await this.request({action: "complete", word: entry.word}, controller.signal);
      if (controller.signal.aborted || this.composing || !correction || !this.isCurrent(entry) ||
          textAfterWord(scope, entry.range, textAfter.length) !== textAfter) return;
      const corrected = replaceWord(entry, matchCase(entry.source, correction), false);
      // A slow dictionary response may safely correct the previous token, but
      // must not resurrect its Undo after the user has continued editing.
      if (generation === this.undoGeneration) this.undo = {entry: corrected, original: entry.source};
      this.commit();
      this.schedule();
    } catch { /* A missed completion can still be corrected from the spelling menu. */ }
    finally { this.completions.delete(controller); }
  }

  async refresh() {
    if (!this.enabled || !this.active() || this.composing) return;
    const words = collectSpellWords(this.doc, this.caret, false);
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
        for (const word of new Set(suggestions)) {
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
        this.menu.firstElementChild.focus({preventScroll: true, focusVisible: false});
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
    this.undo = {entry: replaceWord(entry, replacement), original: entry.source};
    this.commit();
    this.schedule();
  }

  undoCorrection() {
    const edit = this.undo;
    this.dismissUndo();
    if (edit && this.isCurrent(edit.entry)) {
      this.doc.focus({preventScroll: true});
      replaceWord(edit.entry, edit.original, false);
      this.commit();
      this.rememberCaret();
    }
    this.schedule();
  }

  paintUndo() {
    if (!this.undo || !this.isCurrent(this.undo.entry)) this.undo = null;
    const rect = this.undo?.entry.range.getBoundingClientRect();
    const clip = this.doc.closest(".note-page")?.getBoundingClientRect();
    this.undoButton.hidden = !rect || !rect.width || rect.bottom > (clip?.bottom ?? innerHeight) || rect.top < (clip?.top ?? 0);
    if (this.undoButton.hidden) return;
    const title = `Undo correction to ${this.undo.entry.source}`;
    this.undoButton.textContent = "↶ Undo";
    this.undoButton.setAttribute("aria-label", title);
    this.undoButton.title = title;
    const width = this.undoButton.offsetWidth, height = this.undoButton.offsetHeight;
    this.undoButton.style.left = Math.max(4, Math.min(rect.left, innerWidth - width - 4)) + "px";
    this.undoButton.style.top = Math.max(4, rect.top - height - 3) + "px";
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
