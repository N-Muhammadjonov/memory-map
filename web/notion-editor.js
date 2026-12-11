import {createNoteCaret} from "./note-caret.js";
import {htmlForNotePaste, insertRichNotePaste, noteSelectionClipboard} from "./note-clipboard.js";
import {imageLayout, imageLayoutSuffix} from "./note-image.js";
import {parseCalculationText} from "./folder.js";
import {calculationCardHtml,copyCalculation} from "./folder.js";
import {applyWordLayout, layoutWordTabs, materialRoot, materialStyle, textColor} from "./material-format.js";
import {saveBlob} from "./native-downloads.js";
import {t} from "./i18n.js";
import {applyInlineStyle, applyStoredInlineAppearance, documentTextMatches, startInlineAtCaret, startSizeAtCaret, CARET_PLACEHOLDER, exitHighlightAtCaret, isNoteFont, restoreEscapedInlineStyles, storedSize, storedHighlight, FONT_SIZE_POINTS, NOTE_FONTS, selectionFontSize, transformSelectedText, inlineSelectionState, selectionRuns, toggleSemanticStyle, removeTextStyle} from "./inline-format.js?v=55";
/**
 * Xotira v8 Unified Rich Document Editor (True Notion + Obsidian Experience)
 * - Single unified contentEditable surface:
 *   * Select across MULTIPLE paragraphs, headings, lists, or whole document (⌘A) seamlessly!
 *   * Press Backspace at the start of ANY paragraph/heading to merge seamlessly onto the previous line!
 *   * Native Undo/Redo (⌘Z / ⌘⇧Z) and multi-block Copy/Paste!
 * - Auto-links bare URLs (https://t.me/learners_area) into real clickable links!
 * - Real text highlight (<mark>) + crisp ::selection highlight!
 * - Live markdown shortcuts (# , ## , ### , - , 1. , [] , > , ---) + floating Bubble Menu + `/` Slash Menu + `[[` Wikilinks
 * - Interactive Editable Tables (+Row/+Column), Checkboxes, Toggles, Callouts, Code, Math, Mermaid!
 */

import {renderFlowchart, renderMath} from "./note-renderers.js";
import {canRunLanguage, copyCode, COPY_ICON, detectLanguage, DOWNLOAD_ICON, languageExtension,
  languageName, pastedFence, readEditableCode, snippetStatus} from "./code-tools.js";

const INLINE_MODULES = Object.freeze({calendar:"Calendar", roadmap:"Roadmap", database:"Database", tasks:"Vault tasks", timer:"Focus timer", study:"Flashcard study"});
const TOOL_BLOCKS = [
  {id:"flashcard", icon:"▣", label:"Flashcard", desc:"Active recall card inside this note"},
  {id:"calendar", icon:"▦", label:"Calendar date", desc:"Link to a specific calendar day"},
  {id:"roadmap", icon:"↗", label:"Roadmap", desc:"Live milestones and task progress"},
  {id:"database", icon:"▤", label:"Database", desc:"Live vault records and database views"},
  {id:"tasks", icon:"☑", label:"Vault tasks", desc:"Task list with completion controls"},
  {id:"study", icon:"▱", label:"Flashcard study", desc:"Open spaced repetition from this note"},
  {id:"timer", icon:"◷", label:"Focus timer", desc:"Use the existing focus timer"},
  {id:"mindmap", icon:"⌘", label:"Mind map", desc:"Create an editable map here"},
  {id:"drawing", icon:"✎", label:"Drawing", desc:"Draw and insert at this position"},
  {id:"attachment", icon:"↥", label:"Image or file", desc:"Attach a file at this position"},
  {id:"math", icon:"∑", label:"Equation", desc:"Insert a LaTeX equation"},
  {id:"flowchart", icon:"◇", label:"Flowchart", desc:"Insert a Mermaid flowchart"},
];
const TOOL_IDS = new Set(TOOL_BLOCKS.map(x=>x.id));
const SLASH_ITEMS = [
  {id: "p", icon: "T", label: "Text", desc: "Paragraph"},
  {id: "h1", icon: "H1", label: "Heading 1", desc: "Large heading"},
  {id: "h2", icon: "H2", label: "Heading 2", desc: "Medium heading"},
  {id: "h3", icon: "H3", label: "Heading 3", desc: "Small heading"},
  {id: "todo", icon: "☑", label: "To-do", desc: "Checklist item"},
  {id: "ul", icon: "•", label: "Bulleted list", desc: "Bulleted list"},
  {id: "ol", icon: "1.", label: "Numbered list", desc: "Ordered list"},
  {id: "toggle", icon: "▸", label: "Toggle block", desc: "Collapsible block"},
  {id: "callout", icon: "!", label: "Callout", desc: "Highlighted note"},
  {id: "blockquote", icon: "“", label: "Quote", desc: "Block quote"},
  {id: "table", icon: "⊞", label: "Table", desc: "Editable table"},
  {id: "code", icon: "</>", label: "Code block", desc: "Programming snippet"},
  {id: "hr", icon: "—", label: "Divider", desc: "Horizontal rule"},
  ...TOOL_BLOCKS,
];

function escapeHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const CODE_KEYWORDS = new Set([
  // Python / JS / TS / Go / Rust / Java / C++
  "def", "class", "import", "from", "as", "return", "yield", "async", "await", "if", "elif", "else",
  "for", "while", "break", "continue", "try", "except", "finally", "with", "lambda", "pass", "raise",
  "and", "or", "not", "in", "is", "global", "nonlocal", "del", "assert", "match", "case",
  "const", "let", "var", "function", "export", "default", "new", "throw", "catch", "switch", "typeof",
  "instanceof", "interface", "type", "enum", "extends", "implements", "public", "private", "protected",
  "static", "readonly", "void", "fn", "pub", "struct", "impl", "trait", "mod", "use", "mut", "package",
  "func", "defer", "go", "chan", "select", "include", "namespace", "template", "auto", "virtual",
  // Nginx / Config
  "server", "http", "events", "upstream", "listen", "location", "server_name", "ssl_protocols",
  "ssl_prefer_server_ciphers", "ssl_ciphers", "ssl_certificate", "ssl_certificate_key", "add_header",
  "proxy_pass", "proxy_set_header", "client_body_timeout", "client_header_timeout", "keepalive_timeout",
  "send_timeout", "client_max_body_size", "limit_req_zone", "limit_req", "root", "index", "always",
  "error_page", "access_log", "error_log", "worker_processes", "worker_connections", "gzip", "rewrite",
  // SQL
  "SELECT", "FROM", "WHERE", "INSERT", "INTO", "VALUES", "UPDATE", "SET", "DELETE", "CREATE", "ALTER",
  "DROP", "TABLE", "INDEX", "VIEW", "JOIN", "LEFT", "RIGHT", "INNER", "OUTER", "ON", "ORDER", "BY",
  "GROUP", "HAVING", "LIMIT", "OFFSET", "DISTINCT", "UNION", "PRIMARY", "KEY", "FOREIGN", "REFERENCES",
  "NOT", "AND", "OR", "AS", "EXISTS", "CASCADE", "DEFAULT", "UNIQUE", "CONSTRAINT", "BEGIN", "COMMIT",
  // Shell / CLI / DevOps / Security
  "sh", "bash", "zsh", "sudo", "curl", "wget", "git", "python3", "python", "pip", "pip3", "npm", "npx",
  "node", "docker", "docker-compose", "kubectl", "systemctl", "service", "cd", "ls", "ll", "cat", "grep",
  "awk", "sed", "find", "echo", "export", "source", "chmod", "chown", "mkdir", "rm", "cp", "mv", "tar",
  "zip", "unzip", "ssh", "scp", "rsync", "openssl", "nmap", "dig", "nslookup", "ss", "netstat", "ufw",
  "iptables", "tcpdump", "whois", "nc", "ncat", "hydra", "sqlmap", "gobuster", "ffuf", "nikto", "uvicorn",
  "pytest", "nginx", "certbot", "psql", "sqlite3", "redis-cli", "tail", "head", "kill", "ps", "top", "htop",
]);

const CODE_BUILTINS = new Set([
  "str", "int", "float", "bool", "list", "dict", "set", "tuple", "bytes", "object", "len", "print",
  "range", "open", "super", "isinstance", "enumerate", "zip", "map", "filter", "sorted", "min", "max",
  "sum", "any", "all", "type", "id", "dir", "vars", "getattr", "setattr", "hasattr", "Exception",
  "ValueError", "TypeError", "KeyError", "RuntimeError", "Promise", "Array", "Object", "Map", "Set",
  "Math", "JSON", "Date", "RegExp", "Error", "console", "document", "window", "fetch", "localStorage",
  "FastAPI", "APIRouter", "Request", "Response", "HTTPException", "Depends", "BaseModel", "Field",
  "Path", "Query", "Header", "Cookie", "BackgroundTasks", "CORSMiddleware", "VARCHAR", "INTEGER",
  "TEXT", "BOOLEAN", "TIMESTAMP", "SERIAL", "UUID", "JSONB", "BIGINT", "NUMERIC",
]);

const CODE_BOOLEANS = new Set([
  "True", "False", "None", "true", "false", "null", "undefined", "NaN", "Infinity", "on", "off", "yes", "no",
]);

const CODE_VARS = new Set(["self", "cls", "this", "arguments", "process", "env"]);

/** VS Code One Dark Pro / PyCharm multi-color syntax highlighter (12 vivid token classes, 100% offline). */
export function highlightCode(source, lang = "") {
  const tokenRx = /(\/\*[\s\S]*?\*\/|\/\/[^\n]*|#[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|@[A-Za-z_][A-Za-z0-9_.]*|<\/?[A-Za-z][A-Za-z0-9-]*|\$\{?[A-Za-z_][A-Za-z0-9_]*\}?|(?:^|(?<=[\s(,]))--?[A-Za-z][A-Za-z0-9_-]*|\b0x[0-9a-fA-F]+\b|\b\d+(?:\.\d+)?(?:ms|s|m|h|d|K|M|G|px|rem|em|%)?\b|\b[A-Za-z_][A-Za-z0-9_-]*\b|===|!==|==|!=|<=|>=|=>|->|&&|\|\||::)/g;
  let out = "";
  let last = 0;
  for (const m of source.matchAll(tokenRx)) {
    if (m.index > last) out += escapeHtml(source.slice(last, m.index));
    const tok = m[0];
    const esc = escapeHtml(tok);
    const nextChar = source[m.index + tok.length] || "";
    const prevChar = m.index > 0 ? source[m.index - 1] : "";

    if (tok.startsWith("#") || tok.startsWith("//") || tok.startsWith("/*")) {
      out += `<span class="tok-com">${esc}</span>`;
    } else if (tok.startsWith('"') || tok.startsWith("'") || tok.startsWith("`")) {
      // JSON / Object key ("key":) gets cyan property color!
      if (nextChar === ":" || /^\s*:/.test(source.slice(m.index + tok.length, m.index + tok.length + 4))) {
        out += `<span class="tok-prop">${esc}</span>`;
      } else {
        out += `<span class="tok-str">${esc}</span>`;
      }
    } else if (tok.startsWith("@") || (tok.startsWith("-") && tok.length > 1 && /[A-Za-z]/.test(tok[1]))) {
      out += `<span class="tok-dec">${esc}</span>`;
    } else if (tok.startsWith("<")) {
      out += `<span class="tok-tag">${esc}</span>`;
    } else if (tok.startsWith("$") || CODE_VARS.has(tok)) {
      out += `<span class="tok-var">${esc}</span>`;
    } else if (/^(?:===|!==|==|!=|<=|>=|=>|->|&&|\|\||::)$/.test(tok)) {
      out += `<span class="tok-op">${esc}</span>`;
    } else if (/^\d|^0x/i.test(tok)) {
      out += `<span class="tok-num">${esc}</span>`;
    } else if (CODE_BOOLEANS.has(tok)) {
      out += `<span class="tok-bool">${esc}</span>`;
    } else if (CODE_KEYWORDS.has(tok) || CODE_KEYWORDS.has(tok.toUpperCase())) {
      out += `<span class="tok-kw">${esc}</span>`;
    } else if (CODE_BUILTINS.has(tok) || (/^[A-Z][A-Za-z0-9_]+$/.test(tok) && /[a-z]/.test(tok))) {
      out += `<span class="tok-cls">${esc}</span>`;
    } else if (nextChar === "(") {
      out += `<span class="tok-fn">${esc}</span>`;
    } else if (nextChar === ":" || prevChar === ".") {
      out += `<span class="tok-prop">${esc}</span>`;
    } else {
      out += esc;
    }
    last = m.index + tok.length;
  }
  if (last < source.length) out += escapeHtml(source.slice(last));
  return out;
}

const CODE_COLLAPSE_MIN_LINES = 20;

function closeCodeSidePanel() {
  const existing = document.getElementById("xotira-code-side-panel");
  if (!existing) return;
  existing._cleanup?.();
  existing.remove();
}

function openCodeSidePanel({language, lineCount, codeHtml, source}) {
  closeCodeSidePanel();
  const root = document.createElement("div");
  root.id = "xotira-code-side-panel";
  root.className = "code-side-panel-root";
  const backdrop = document.createElement("button");
  backdrop.type = "button";
  backdrop.className = "code-side-panel-backdrop";
  backdrop.setAttribute("aria-label", "Close code side panel");
  backdrop.addEventListener("click", closeCodeSidePanel);
  const drawer = document.createElement("aside");
  drawer.className = "code-side-panel-drawer";
  drawer.setAttribute("role", "dialog");
  drawer.setAttribute("aria-label", "Code side panel");
  const head = document.createElement("div");
  head.className = "code-side-panel-header";
  const title = document.createElement("div");
  title.innerHTML = `<strong>${escapeHtml(languageName(language))}</strong><span class="code-side-panel-meta">${lineCount} lines</span>`;
  const actions = document.createElement("div");
  actions.className = "code-side-panel-actions";
  const copyBtn = document.createElement("button");
  copyBtn.type = "button";
  copyBtn.className = "n-code-btn";
  copyBtn.textContent = "Copy";
  copyBtn.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(source); copyBtn.textContent = "Copied"; }
    catch { copyBtn.textContent = "Failed"; }
    setTimeout(() => { if (copyBtn.isConnected) copyBtn.textContent = "Copy"; }, 1200);
  });
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "n-code-btn";
  closeBtn.textContent = "Close";
  closeBtn.addEventListener("click", closeCodeSidePanel);
  actions.append(copyBtn, closeBtn);
  head.append(title, actions);
  const pre = document.createElement("pre");
  pre.className = "n-code code-side-panel-code";
  const code = document.createElement("code");
  code.innerHTML = codeHtml;
  pre.append(code);
  drawer.append(head, pre);
  root.append(backdrop, drawer);
  const onKey = event => { if (event.key === "Escape") closeCodeSidePanel(); };
  document.addEventListener("keydown", onKey);
  root._cleanup = () => document.removeEventListener("keydown", onKey);
  document.body.append(root);
  closeBtn.focus();
}

export function buildCodeCardHtml(declared, rawCode) {
  const safe = /^[a-z0-9_+.-]{1,32}$/i.test(declared) ? declared : "";
  const language = detectLanguage(rawCode, safe);
  const lineCount = rawCode ? rawCode.split("\n").length : 1;
  const foldable = lineCount >= CODE_COLLAPSE_MIN_LINES;
  return `<div class="n-code-box${foldable ? " is-foldable" : ""}" data-lang="${escapeHtml(safe)}" data-detected-lang="${language}">
  <div class="n-code-bar" contenteditable="false">
    <div class="n-code-left"><span class="n-code-dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="n-code-title">${languageName(language)}</span><span class="n-code-lines">${lineCount} lines</span></div>
    <div class="n-code-btns">
      <button type="button" class="n-code-btn" data-cact="fold"${foldable ? "" : " hidden"} title="Collapse or expand code">Collapse</button>
      <button type="button" class="n-code-btn" data-cact="sidepanel"${foldable ? "" : " hidden"} title="View code in side panel">Side panel</button>
      <button type="button" class="n-code-btn n-code-run" data-cact="run" hidden title="Run code">Run</button>
      <button type="button" class="n-code-btn n-code-icon" data-cact="download" title="Download code" aria-label="Download code">${DOWNLOAD_ICON}</button>
      <button type="button" class="n-code-btn n-code-icon" data-cact="copy" title="Copy code" aria-label="Copy code">${COPY_ICON}</button>
      <span class="sr-only" aria-live="polite" data-code-feedback></span>
    </div>
  </div><pre class="n-code"><code>${highlightCode(rawCode, language) || "<br>"}</code></pre><pre class="n-code-output" contenteditable="false" aria-live="polite" hidden></pre></div>`;
}

function syncCodeCard(box, rehighlight = false) {
  const element = box.querySelector(".n-code code");
  const source = readEditableCode(element);
  const language = detectLanguage(source, box.dataset.lang);
  const lineCount = source ? source.split("\n").length : 1;
  const foldable = lineCount >= CODE_COLLAPSE_MIN_LINES;
  box.dataset.detectedLang = language;
  box.classList.toggle("is-foldable", foldable);
  if (!foldable) box.classList.remove("is-collapsed");
  box.querySelector(".n-code-title").textContent = languageName(language);
  const linesBadge = box.querySelector(".n-code-lines");
  if (linesBadge) linesBadge.textContent = `${lineCount} lines`;
  const foldBtn = box.querySelector('[data-cact="fold"]');
  if (foldBtn) {
    foldBtn.hidden = !foldable;
    foldBtn.textContent = box.classList.contains("is-collapsed") ? "Expand" : "Collapse";
  }
  const sideBtn = box.querySelector('[data-cact="sidepanel"]');
  if (sideBtn) sideBtn.hidden = !foldable;
  if (rehighlight) element.innerHTML = highlightCode(source, language) || "<br>";
  return {source, language, lineCount};
}

function markdownFence(language, codeText) {
  const runs = codeText.match(/`+/g) || [];
  const length = runs.reduce((max, run) => Math.max(max, run.length + 1), 3);
  const fence = "`".repeat(length);
  return `${fence}${language}
${codeText.replace(/\n$/, "")}
${fence}`;
}

/** Inline Markdown -> Rich HTML with auto-linked bare URLs, wikilinks, bold, italic, mark, code. */
export function inlineMdToHtml(md) {
  let s = escapeHtml(md);
  const slots = [];
  const stash = html => {
    const idx = slots.push(html) - 1;
    return `\u0000S${idx}\u0000`;
  };

  // 1. Inline code
  s = s.replace(/`([^`\n]+)`/g, (_, code) => stash(`<code>${code}</code>`));

  s = restoreEscapedInlineStyles(s, stash);

  // 2. Wikilinks [[Target|Label]] or [[Target]]
  s = s.replace(/\[\[([^\]|]+?)(?:\|([^\]]+))?\]\]/g, (_, target, label) => {
    const display = label || target;
    return stash(`<span class="wiki-chip" contenteditable="false" data-wiki="${target}">${display}</span>`);
  });

  // 3. Explicit Markdown links [text](url)
  s = s.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (markup, label, href) => {
    if (/^https?:\/\//i.test(href)) {
      return stash(`<a href="${href}" data-href="${href}" class="notion-link" target="_blank" rel="noopener noreferrer">${label}</a>`);
    }
    if (/^(?:xotira:|attachment:)/i.test(href) || (!/^[a-z][a-z0-9+.-]*:/i.test(href) && !href.startsWith("//"))) {
      return stash(`<a href="#" data-href="${href}" class="notion-link">${label}</a>`);
    }
    return stash(markup);
  });

  // 4. Bare URLs (e.g., https://t.me/learners_area) -> real clickable links!
  s = s.replace(/\b(https?:\/\/[^\s<>"'`]+?)([.,;:!?)]*)(?=\s|$)/gi, (_, url, trail) => {
    return stash(`<a href="${url}" data-href="${url}" class="notion-link" target="_blank" rel="noopener noreferrer">${url}</a>`) + trail;
  });

  // 5. Formatting
  s = s.replace(/\*\*\*([^*\n]+)\*\*\*/g, "<strong><em>$1</em></strong>");
  s = s.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/__([^_\n]+)__/g, "<strong>$1</strong>");
  s = s.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
  s = s.replace(/~~([^~\n]+)~~/g, "<s>$1</s>");
  s = s.replace(/==([^=\n]+)==/g, "<mark>$1</mark>");

  // Restore stashed tokens
  const restore = (value, limit) => value.replace(/\u0000S(\d+)\u0000/g, (_, i) => Number(i) < limit ? restore(slots[Number(i)] || "", Number(i)) : "");
  return restore(s, slots.length);
}

const IMAGE_LINE = /^!\[([^\]]*)\]\((attachment:[0-9a-f]{32})\)(?:[ \t]+<!--mm-image:(\d{1,4}):([0-3])-->)?\s*$/;
const MIND_MAP_LINK = /^\[Mind map\]\(attachment:([0-9a-f]{32}) "Mind map"\)\s*$/;
const ATTACHMENT_BLOCK = /^\[([^\]\n]+)\]\(attachment:([0-9a-f]{32})\)\s*$/;
const MODULE_LINE = /^\[(Calendar|Roadmap|Database|Vault tasks|Focus timer|Flashcard study)\]\(mm-module:(calendar|roadmap|database|tasks|timer|study)(?::([0-9a-f]{32}|\d{4}-\d{2}-\d{2}))?\)\s*$/;
const FLASHCARD_LINE = /^<details data-mm-flashcard="1">\s*$/;
function encodeFlashText(value) { return escapeHtml(value).replace(/\r?\n/g,"&#10;"); }
export function decodeFlashText(value) { return String(value||"").replace(/&(amp|lt|gt|quot|#10);/g,(_,key)=>({amp:"&",lt:"<",gt:">",quot:'"',"#10":"\n"}[key])); }
function flashcardHtml(front,back) {
  return `<div class="n-flashcard" contenteditable="false"><header><strong>Flashcard</strong><button type="button" data-flash-action="edit" aria-expanded="false">Edit</button><button type="button" data-bact="delete" aria-label="Delete flashcard">×</button></header><div class="flash-face" data-face="front">${escapeHtml(front)||"Enter a question"}</div><div class="flash-face" data-face="back" hidden>${escapeHtml(back)||"Enter an answer"}</div><div class="flash-editor" hidden><label>Question<textarea data-flash-field="front" maxlength="2000" rows="2">${escapeHtml(front)}</textarea></label><label>Answer<textarea data-flash-field="back" maxlength="4000" rows="3">${escapeHtml(back)}</textarea></label></div><button type="button" class="flash-reveal" data-flash-action="reveal" aria-expanded="false">Reveal answer</button></div>`;
}
function moduleHtml(kind,ref="") { return `<section class="n-inline-module" contenteditable="false" data-mm-module="${kind}"${ref?` data-mm-module-ref="${ref}"`:""}><header><strong>${escapeHtml(t(kind==="calendar"?"Calendar date":INLINE_MODULES[kind]))}</strong><button type="button" data-bact="delete" aria-label="Remove module">×</button></header><div class="mm-module-body">Loading ${INLINE_MODULES[kind]}…</div></section>`; }
const CONTINUATION_BLOCK = ".n-calculation, .n-code-box, .n-mermaid, .n-math, .n-table-wrap, details.n-toggle, hr, .n-file-slot, .n-mind-slot:not([hidden]), .n-flashcard, .n-inline-module";
const SYMBOL_SHORTCUTS = {
  "<=>": "⇔", "<->": "↔", "==>": "⇒", "<==": "⇐",
  "=>": "⇒", "->": "→", "<-": "←",
  "<=": "≤", ">=": "≥", "!=": "≠", "+/-": "±",
  "(tm)": "™", "(c)": "©", "(r)": "®", "(p)": "℗",
  "1/2": "½", "1/4": "¼", "3/4": "¾",
  "...": "…", "---": "—", "--": "–",
};

function emptyParagraph(document) {
  const paragraph = document.createElement("p");
  paragraph.append(document.createElement("br"));
  return paragraph;
}

function addContinuation(block) {
  let paragraph = block.nextElementSibling;
  if (paragraph?.tagName !== "P") {
    paragraph = emptyParagraph(block.ownerDocument);
    block.after(paragraph);
  }
  paragraph.classList.add("n-block-continuation");
  paragraph.classList.toggle("is-continuation-empty", !paragraph.textContent);
  return paragraph;
}


const LIST_LINE = /^(\s*)([-+*]|\d+[.)])\s+(.*)$/;
const NOTE_LIST_TYPES = new Set(["1", "a", "A", "i", "I"]);
const NOTE_LIST_STYLE = /^<!--mm-list:([1aAiI]|outline)-->\s*/;
const NOTE_BULLET_STYLE = /^<!--mm-bullet:(disc|circle|square)-->\s*/;
const NOTE_BULLET_TYPES = new Set(["disc","circle","square"]);
const TASK_LINE = /^\s*[-+*]\s+\[[ xX]\](?:[ \t]+|$)/;
const listIndent = line => line.match(/^\s*/)[0].replace(/\t/g, "    ").length;

/** Parse consecutive list lines; deeper indentation nests under the previous item. Returns [html, nextIndex]. */
function parseListBlock(lines, start) {
  let i = start;
  const build = (indent, ordered) => {
    const first = lines[i].match(LIST_LINE);
    const startAt = ordered ? Number.parseInt(first[2], 10) : 1;
    const tag = ordered ? "ol" : "ul";
    const style = ordered ? first[3].match(NOTE_LIST_STYLE)?.[1] : first[3].match(NOTE_BULLET_STYLE)?.[1];
    const styleAttr = !style ? "" : ordered ? (style === "outline" ? ' data-mm-outline="1"' : ` type="${style}"`) : ` data-mm-bullet="${style}"`;
    let out = `<${tag}${ordered && startAt > 1 && startAt < 100000 ? ` start="${startAt}"` : ""}${styleAttr}>`;
    while (i < lines.length) {
      const m = lines[i].match(LIST_LINE);
      if (!m || TASK_LINE.test(lines[i])) break;
      const level = listIndent(lines[i]);
      if (level < indent) break;
      const isOrdered = /\d/.test(m[2]);
      if (level > indent) {
        const nested = build(level, isOrdered);
        out = out.endsWith("</li>") ? `${out.slice(0, -5)}${nested}</li>` : `${out}<li>${nested}</li>`;
        continue;
      }
      if (isOrdered !== ordered) break;
      out += `<li>${inlineMdToHtml(m[3].replace(ordered ? NOTE_LIST_STYLE : NOTE_BULLET_STYLE, "")) || "<br>"}</li>`;
      i++;
    }
    return `${out}</${tag}>`;
  };
  const first = lines[i].match(LIST_LINE);
  return [build(listIndent(lines[i]), /\d/.test(first[2])), i];
}

/** Serialize a list (and nested lists) to Markdown lines. */
function listToMarkdown(list, depth = 0) {
  const ordered = list.tagName.toLowerCase() === "ol";
  const pad = "    ".repeat(depth);
  let num = Number.parseInt(list.getAttribute("start") || "1", 10) || 1;
  const lines = [];
  for (const li of list.querySelectorAll(":scope > li")) {
    const own = li.cloneNode(true);
    own.querySelectorAll(":scope > ul, :scope > ol").forEach(nested => nested.remove());
    const cb = own.querySelector('input[type="checkbox"]');
    if (cb) {
      // Preserve any inline text left beside the span by older editor versions.
      lines.push(`${pad}- [${cb.checked ? "x" : " "}] ${inlineDomToMd(own).trim()}`);
    } else {
      const text = inlineDomToMd(own).trim();
      if (text || !li.querySelector(":scope > ul, :scope > ol")) {
        const style = ordered ? (list.dataset.mmOutline ? "outline" : NOTE_LIST_TYPES.has(list.getAttribute("type")) ? list.getAttribute("type") : null) :
          NOTE_BULLET_TYPES.has(list.dataset.mmBullet) ? list.dataset.mmBullet : null;
        const marker = style && li === list.firstElementChild ? `<!--mm-${ordered ? "list" : "bullet"}:${style}--> ` : "";
        lines.push(`${pad}${ordered ? `${num++}.` : "-"} ${marker}${text}`);
      }
    }
    for (const nested of li.querySelectorAll(":scope > ul, :scope > ol")) lines.push(...listToMarkdown(nested, depth + 1));
  }
  return lines;
}

const NOTE_LAYOUT_MARK = /^<!--mm-paragraph:([%a-zA-Z0-9_.!~*'()-]+)-->$/;
const NOTE_LAYOUT_NUMBERS = {before:[0,144], after:[0,144], left:[0,144], right:[0,144], first:[-144,144], line:[1,3]};
function validNoteLayout(value) {
  const clean = {};
  if (!value || typeof value !== "object") return clean;
  if (["left", "center", "right", "justify"].includes(value.align)) clean.align = value.align;
  for (const [key, [low, high]] of Object.entries(NOTE_LAYOUT_NUMBERS)) {
    if (typeof value[key] === "number" && Number.isFinite(value[key]) && value[key] >= low && value[key] <= high) clean[key] = value[key];
  }
  if (["none", "bottom", "top", "left", "right", "box"].includes(value.border)) clean.border = value.border;
  if (value.shading === null || /^#[0-9a-f]{6}$/i.test(value.shading || "")) clean.shading = value.shading;
  for (const key of ["pageBreak", "keepNext", "keepLines", "widowControl"]) if (typeof value[key] === "boolean") clean[key] = value[key];
  return clean;
}
export function readNoteLayout(value) {
  try { return validNoteLayout(JSON.parse(decodeURIComponent(value || ""))); } catch { return {}; }
}
export function applyNoteLayout(block, value) {
  const layout = validNoteLayout(value);
  const preview = {...layout};
  if (layout.border) {
    const sides = layout.border === "none" ? [] : layout.border === "box" ? ["top", "bottom", "left", "right"] : [layout.border];
    preview.borders = Object.fromEntries(sides.map(side => [side, {width:.5, style:"solid"}]));
  }
  applyWordLayout(block, preview);
  block.dataset.mmParagraph = encodeURIComponent(JSON.stringify(layout));
}
/** Convert Markdown document into clean semantic HTML inside one unified editable surface. */
export function markdownToDocHtml(markdown) {
  if (!markdown || !markdown.trim()) return "<p><br></p>";
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const html = [];
  let pendingLayout = null;
  const push = markup => {
    if (pendingLayout && /^<(p|h[1-6]|ul|ol|blockquote)(?:[ >])/.test(markup)) {
      markup = markup.replace(/^<(p|h[1-6]|ul|ol|blockquote)/, `$& data-mm-paragraph="${pendingLayout}"`);
    }
    pendingLayout = null;
    html.push(markup);
  };
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    const directive = line.match(NOTE_LAYOUT_MARK);
    if (directive) {
      const layout = readNoteLayout(directive[1]);
      pendingLayout = Object.keys(layout).length ? encodeURIComponent(JSON.stringify(layout)) : null;
      i++; continue;
    }

    const module = line.match(MODULE_LINE);
    if (module && INLINE_MODULES[module[2]] === module[1]) { push(moduleHtml(module[2],module[3]||"")); i++; continue; }
    if (FLASHCARD_LINE.test(line)) {
      const frontLine = lines[i+1]?.match(/^<summary>(.*?)<\/summary>$/);
      const backLine = lines[i+3];
      if (frontLine && lines[i+2] === "" && typeof backLine === "string" && lines[i+4] === "</details>") {
        push(flashcardHtml(decodeFlashText(frontLine[1]),decodeFlashText(backLine))); i+=5; continue;
      }
    }
    // Code fence -> VS Code / PyCharm colored card with Copy & Download
    const fence = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (fence) {
      const marker = fence[1];
      const lang = fence[2].trim().split(/\s+/)[0] || "";
      const buf = [];
      i++;
      while (i < lines.length && !lines[i].match(new RegExp(`^ {0,3}${marker[0]}{${marker.length},}\\s*$`))) {
        buf.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      const rawBlock = buf.join("\n");
      if (lang.toLowerCase() === "mm-calculation") {
        const card=calculationCardHtml(rawBlock);
        if(card){push(card);continue;}
      }
      if (lang.toLowerCase() === "mermaid") {
        push(`<div class="n-mermaid" contenteditable="false" data-mermaid="${escapeHtml(rawBlock)}"></div>`);
        continue;
      }
      push(buildCodeCardHtml(lang, rawBlock));
      continue;
    }

    // Math block $$ ... $$
    if (/^ {0,3}\$\$/.test(line)) {
      const same = line.match(/^ {0,3}\$\$(.+)\$\$\s*$/);
      let expr = "";
      if (same) { expr = same[1].trim(); i++; }
      else {
        const buf = [];
        i++;
        while (i < lines.length && !/^ {0,3}\$\$\s*$/.test(lines[i])) { buf.push(lines[i]); i++; }
        if (i < lines.length) i++;
        expr = buf.join("\n").trim();
      }
      const holder = document.createElement("div");
      holder.append(renderMath(expr, true));
      push(`<div class="n-math" contenteditable="false" data-math="${escapeHtml(expr)}">${holder.innerHTML}</div>`);
      continue;
    }

    // <details> Toggle block
    if (/^<details/i.test(line.trim())) {
      const buf = [line];
      i++;
      while (i < lines.length && !/<\/details>/i.test(lines[i])) { buf.push(lines[i]); i++; }
      if (i < lines.length) { buf.push(lines[i]); i++; }
      const joined = buf.join("\n");
      const sumM = joined.match(/<summary>([\s\S]*?)<\/summary>/i);
      const summary = sumM ? sumM[1].trim() : "Toggle block";
      const inner = joined.replace(/^<details[^>]*>/i, "").replace(/<\/details>\s*$/i, "").replace(/<summary>[\s\S]*?<\/summary>/i, "").trim();
      push(`<details class="n-toggle" open><summary>${inlineMdToHtml(summary)}</summary><button type="button" class="n-block-del" data-bact="delete" contenteditable="false" title="Delete block" aria-label="Delete block">×</button><div class="n-toggle-inner">${inlineMdToHtml(inner) || "<br>"}</div></details>`);
      continue;
    }

    // Headings
    const hMatch = line.match(/^ {0,3}(#{1,6})[ \t]+(.+?)\s*$/);
    if (hMatch) {
      const lvl = hMatch[1].length;
      push(`<h${lvl}>${inlineMdToHtml(hMatch[2].replace(/[ \t]+#+$/, ""))}</h${lvl}>`);
      i++;
      continue;
    }

    // Horizontal rule
    if (/^ {0,3}(?:---+|\*\*\*+|___+)\s*$/.test(line)) {
      push(`<hr>`);
      i++;
      continue;
    }

    // GFM Table
    if (line.includes("|") && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
      const parseRow = r => r.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(c => c.trim());
      const rows = [parseRow(line)];
      i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) { rows.push(parseRow(lines[i])); i++; }
      const cols = Math.max(...rows.map(r => r.length), 2);
      const trs = rows.map((r, rIdx) => {
        const tag = rIdx === 0 ? "th" : "td";
        const tds = Array.from({length: cols}, (_, c) => `<${tag}>${inlineMdToHtml(r[c] || "")}</${tag}>`).join("");
        return `<tr>${tds}</tr>`;
      }).join("");
      push(`<div class="n-table-wrap"><table class="n-table"><tbody>${trs}</tbody></table><div class="n-table-actions" contenteditable="false"><button type="button" class="n-mini-btn" data-tact="row">+ Row</button><button type="button" class="n-mini-btn" data-tact="del-row">- Row</button><button type="button" class="n-mini-btn" data-tact="col">+ Column</button><button type="button" class="n-mini-btn" data-tact="del-col">- Column</button><button type="button" class="n-mini-btn danger" data-tact="del-table">× Delete</button></div></div>`);
      continue;
    }

    // Callout / Blockquote
    if (/^ {0,3}>/.test(line)) {
      const qLines = [];
      while (i < lines.length && /^ {0,3}>/.test(lines[i])) {
        qLines.push(lines[i].replace(/^ {0,3}>\s?/, ""));
        i++;
      }
      const cm = qLines[0].match(/^\[!([a-zA-Z]+)\][+-]?\s*(.*)$/);
      if (cm) {
        const text = [cm[2].trim(), ...qLines.slice(1)].filter(Boolean).join("<br>");
        push(`<blockquote class="n-callout" data-callout="${escapeHtml(cm[1].toLowerCase())}">${inlineMdToHtml(text.replace(/<br>/g, "\n")).replace(/\n/g, "<br>")}</blockquote>`);
      } else {
        push(`<blockquote>${qLines.map(inlineMdToHtml).join("<br>")}</blockquote>`);
      }
      continue;
    }

    // Task list
    if (TASK_LINE.test(line)) {
      const items = [];
      while (i < lines.length && TASK_LINE.test(lines[i])) {
        const m = lines[i].match(/^\s*[-+*]\s+\[([ xX])\](?:[ \t]+(.*))?$/);
        const checked = m[1] !== " ";
        items.push(`<li class="n-todo${checked ? " is-done" : ""}"><input type="checkbox"${checked ? " checked" : ""} contenteditable="false"><span>${inlineMdToHtml(m[2] || "") || "<br>"}</span></li>`);
        i++;
      }
      push(`<ul class="n-todo-list">${items.join("")}</ul>`);
      continue;
    }

    // Unordered / ordered list (indented items become nested lists)
    if (/^\s*[-+*]\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line)) {
      const [listHtml, next] = parseListBlock(lines, i);
      push(listHtml);
      i = next;
      continue;
    }

    // Standalone attachment image
    const imgMatch = line.match(IMAGE_LINE);
    if (imgMatch) {
      const layout = imageLayout(imgMatch[3], imgMatch[4]);
      push(`<div class="n-img-slot" contenteditable="false" data-img-src="${escapeHtml(imgMatch[2])}" data-img-alt="${escapeHtml(imgMatch[1])}" data-img-width="${layout.width}" data-img-turns="${layout.turns}"></div>`);
      i++;
      continue;
    }

    const attachment = line.match(ATTACHMENT_BLOCK);
    if (attachment) {
      push(`<div class="n-file-slot" contenteditable="false" data-file-id="${attachment[2]}" data-file-name="${escapeHtml(attachment[1])}"></div>`);
      i++;
      continue;
    }

    const mindMap = line.match(MIND_MAP_LINK);
    if (mindMap) {
      push(`<div class="n-mind-slot" contenteditable="false" data-map-id="${mindMap[1]}" hidden></div>`);
      i++;
      continue;
    }

    // Paragraph
    const pLines = [line];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !NOTE_LAYOUT_MARK.test(lines[i]) &&
      !MIND_MAP_LINK.test(lines[i]) &&
      !ATTACHMENT_BLOCK.test(lines[i]) &&
      !IMAGE_LINE.test(lines[i]) &&
      !/^(?:`{3,}|~{3,}|\$\$| {0,3}#{1,6}\s|>|---+|\*\*\*+|___+|<details|\s*[-+*]\s+|\s*\d+[.)]\s+)/i.test(lines[i]) &&
      !(lines[i].includes("|") && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1]))
    ) {
      pLines.push(lines[i]);
      i++;
    }
    push(`<p>${pLines.map(inlineMdToHtml).join("<br>")}</p>`);
  }

  return html.join("") || "<p><br></p>";
}

/** Serialize inline DOM nodes back to clean Markdown. */
function inlineDomToMd(node) {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent.replace(/\u00a0/g, " ").replaceAll(CARET_PLACEHOLDER, "");
  if (node.nodeType !== Node.ELEMENT_NODE) return "";
  const tag = node.tagName.toLowerCase();
  if (tag === "br") return "\n";
  if (tag === "input") return "";
  if (node.classList?.contains("wiki-chip")) {
    const target = node.dataset.wiki || node.textContent;
    const label = node.dataset.mmLinkDisplay === node.textContent
      ? node.dataset.mmLinkOriginal : node.textContent;
    return label && label !== target ? `[[${target}|${label}]]` : `[[${target}]]`;
  }
  const inner = Array.from(node.childNodes).map(inlineDomToMd).join("");
  const semantic = {strong:"strong",b:"strong",em:"em",i:"em",s:"s",del:"s",strike:"s"}[tag];
  if (semantic) {
    if (!inner) return "";
    // Adjacent/overlapping Markdown emphasis delimiters are ambiguous. Use standard,
    // allowlisted inline HTML for compound runs; keep simple Markdown unchanged.
    const selector="strong,b,em,i,s,del,strike";
    const complicated=node.querySelector(selector)||node.parentElement?.closest(selector+",a.notion-link")||node.previousSibling?.nodeType===1&&node.previousSibling.matches(selector)||node.nextSibling?.nodeType===1&&node.nextSibling.matches(selector)||/[~*]/.test(inner);
    if(complicated)return `<${semantic}>${inner}</${semantic}>`;
    const marker=semantic==="strong"?"**":semantic==="em"?"*":"~~";return `${marker}${inner}${marker}`;
  }
  if (["u", "sub", "sup"].includes(tag)) return inner ? `<${tag}>${inner}</${tag}>` : "";
  if (tag === "span" && isNoteFont(node.dataset.mmFont)) return inner ? `<span data-mm-font="${node.dataset.mmFont}">${inner}</span>` : "";
  if (tag === "font" && NOTE_FONTS.includes(node.getAttribute("face"))) return inner ? `<span data-mm-font="${node.getAttribute("face")}">${inner}</span>` : "";
  if (tag === "span" && /underline/.test(node.style.textDecorationLine || node.style.textDecoration)) return inner ? `<u>${inner}</u>` : "";
  if (tag === "mark") return storedHighlight(node.dataset.hl, inner);
  if (tag === "span" && node.dataset.mmSize) return storedSize(node.dataset.mmSize, inner);
  if (tag === "span" && textColor(node.dataset.mmColor)) return inner ? `<span data-mm-color="${node.dataset.mmColor}">${inner}</span>` : "";
  if (tag === "code") return inner ? `\`${inner}\`` : "";
  if (tag === "a") {
    const href = node.dataset.href || node.getAttribute("href") || "";
    if (!href) return inner;
    const label = node.dataset.mmLinkDisplay === node.textContent
      ? node.dataset.mmLinkOriginal : inner;
    // Keep bare URLs clean if label === href
    if (/^https?:\/\//i.test(href) && label.trim() === href.trim()) return href;
    return `[${label}](${href})`;
  }
  return inner;
}

/** Serialize the unified contentEditable document back to Obsidian-compatible Markdown. */
export function docDomToMarkdown(root) {
  const blocks = [];
  for (const child of root.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      const t = child.textContent.trim();
      if (t) blocks.push(t);
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const tag = child.tagName.toLowerCase();
    const blockStart = blocks.length;

    if (child.classList.contains("n-calculation")) {
      blocks.push(markdownFence("mm-calculation",child.querySelector("pre")?.textContent||""));
    } else if (child.classList.contains("n-flashcard")) {
      const front=child.querySelector('[data-flash-field="front"]')?.value||"",back=child.querySelector('[data-flash-field="back"]')?.value||"";
      blocks.push(`<details data-mm-flashcard="1">\n<summary>${encodeFlashText(front)}</summary>\n\n${encodeFlashText(back)}\n</details>`);
    } else if (child.classList.contains("n-inline-module") && Object.hasOwn(INLINE_MODULES,child.dataset.mmModule)) {
      const kind=child.dataset.mmModule,ref=child.dataset.mmModuleRef;blocks.push(`[${INLINE_MODULES[kind]}](mm-module:${kind}${(kind==="roadmap"&&/^[0-9a-f]{32}$/.test(ref||"")||kind==="calendar"&&/^\d{4}-\d{2}-\d{2}$/.test(ref||""))?":"+ref:""})`);
    } else if (/^h[1-6]$/.test(tag)) blocks.push(`${"#".repeat(Number(tag[1]))} ${inlineDomToMd(child).trim()}`);
    else if (tag === "hr") blocks.push("---");
    else if (child.classList.contains("n-mermaid")) {
      blocks.push(markdownFence("mermaid", child.dataset.mermaid || ""));
    } else if (child.classList.contains("n-code-box")) {
      const codeText = readEditableCode(child.querySelector(".n-code code"));
      blocks.push(markdownFence(child.dataset.lang || "", codeText));
    } else if (tag === "pre") {
      blocks.push(markdownFence(child.dataset.lang || "", child.textContent));
    } else if (child.classList.contains("n-math")) {
      blocks.push(`$$\n${child.dataset.math || ""}\n$$`);
    } else if (child.classList.contains("n-mind-slot")) {
      blocks.push(`[Mind map](attachment:${child.dataset.mapId} "Mind map")`);
    } else if (child.classList.contains("n-file-slot")) {
      blocks.push(`[${child.dataset.fileName}](attachment:${child.dataset.fileId})`);
    } else if (child.classList.contains("n-img-slot")) {
      blocks.push(`![${child.dataset.imgAlt ?? "Image"}](${child.dataset.imgSrc || ""})${imageLayoutSuffix(child.dataset.imgWidth, child.dataset.imgTurns)}`);
    } else if (tag === "details") {
      const sum = child.querySelector("summary");
      const inner = child.querySelector(".n-toggle-inner");
      blocks.push(`<details>\n<summary>${sum ? inlineDomToMd(sum).trim() : "Section"}</summary>\n\n${inner ? inlineDomToMd(inner).trim() : ""}\n</details>`);
    } else if (child.classList.contains("n-table-wrap") || tag === "table") {
      const table = tag === "table" ? child : child.querySelector("table");
      if (table) {
        const trs = Array.from(table.querySelectorAll("tr"));
        const rows = trs.map(tr => Array.from(tr.children).map(cell => inlineDomToMd(cell).replace(/\n/g, " ").trim()));
        if (rows.length) {
          const cols = Math.max(...rows.map(r => r.length), 1);
          const pad = r => Array.from({length: cols}, (_, i) => r[i] || "");
          const h = "| " + pad(rows[0]).join(" | ") + " |";
          const sep = "| " + Array(cols).fill("---").join(" | ") + " |";
          const body = rows.slice(1).map(r => "| " + pad(r).join(" | ") + " |");
          blocks.push([h, sep, ...body].join("\n"));
        }
      }
    } else if (tag === "blockquote") {
      const lines = inlineDomToMd(child).split("\n");
      const kind = child.dataset.callout;
      if (kind) {
        const first = `> [!${kind}] ${lines[0] || ""}`.trimEnd();
        const rest = lines.slice(1).map(l => `> ${l}`);
        blocks.push([first, ...rest].join("\n"));
      } else {
        blocks.push(lines.map(l => `> ${l}`).join("\n"));
      }
    } else if (tag === "ul" || tag === "ol") {
      const lines = listToMarkdown(child);
      if (lines.length) blocks.push(lines.join("\n"));
    } else {
      const text = inlineDomToMd(child).replace(/\n+$/, "");
      if (text.trim()) blocks.push(text);
    }
    if (blocks.length > blockStart && /^(p|h[1-6]|ul|ol|blockquote)$/.test(tag) && child.dataset.mmParagraph) {
      const layout = readNoteLayout(child.dataset.mmParagraph);
      if (Object.keys(layout).length) blocks[blockStart] = `<!--mm-paragraph:${encodeURIComponent(JSON.stringify(layout))}-->\n${blocks[blockStart]}`;
    }
  }
  return blocks.join("\n\n");
}

function isImageSlot(node) {
  return node?.classList?.contains("n-img-slot") === true;
}

export function ensureImageBoundaries(root) {
  for (const slot of root.querySelectorAll(":scope > .n-img-slot")) {
    for (const [sibling, insert] of [["previousElementSibling", "before"], ["nextElementSibling", "after"]]) {
      let paragraph = slot[sibling];
      if (paragraph?.tagName !== "P") {
        paragraph = root.ownerDocument.createElement("p");
        const placeholder = root.ownerDocument.createElement("br");
        placeholder.dataset.imagePlaceholder = "";
        paragraph.append(placeholder);
        slot[insert](paragraph);
      }
      paragraph.classList.add("n-image-boundary");
      const empty = !paragraph.textContent.trim();
      paragraph.classList.toggle("is-empty", empty);
      if (!empty) paragraph.querySelector(":scope > br[data-image-placeholder]")?.remove();
    }
  }
  for (const paragraph of root.querySelectorAll(":scope > .n-image-boundary")) {
    if (!isImageSlot(paragraph.previousElementSibling) && !isImageSlot(paragraph.nextElementSibling)) {
      paragraph.classList.remove("n-image-boundary", "is-empty");
    }
  }
}

function closestBlock(node, root) {
  let cur = node?.nodeType === Node.TEXT_NODE ? node.parentElement : node;
  while (cur && cur.parentElement && cur.parentElement !== root) cur = cur.parentElement;
  return cur && cur.parentElement === root ? cur : null;
}

function openDocumentFind(root, initialText = "") {
  const doc = root.ownerDocument;
  const existing = doc.querySelector(".mm-document-find");
  if (existing?._root === root) { const input = existing.querySelector("input"); input.focus({preventScroll:true}); input.select(); return; }
  existing?._close(false);
  const panel = doc.createElement("section");
  panel.className = "mm-document-find";
  panel.setAttribute("role", "search");
  panel.setAttribute("aria-label", "Find in document");
  panel.innerHTML = `<input type="search" aria-label="Find in document" placeholder="Find in document" maxlength="300" autocomplete="off"><span class="find-count" role="status" aria-live="polite">0 results</span><button type="button" data-prev aria-label="Previous match" title="Previous match (Shift+Enter)">&#8249;</button><button type="button" data-next aria-label="Next match" title="Next match (Enter)">&#8250;</button><button type="button" data-close aria-label="Close find" title="Close (Esc)">&#215;</button>`;
  const input = panel.querySelector("input"), status = panel.querySelector("[role=status]");
  const prev = panel.querySelector("[data-prev]"), next = panel.querySelector("[data-next]");
  const supportsHighlights = Boolean(globalThis.CSS?.highlights && globalThis.Highlight);
  const marks = doc.createElement("div"); marks.className = "mm-find-overlay";
  let ranges = [], current = -1;
  const saved = doc.getSelection()?.rangeCount ? doc.getSelection().getRangeAt(0).cloneRange() : null;
  function paint() {
    if (supportsHighlights) {
      CSS.highlights.set("mm-find-all", new Highlight(...ranges));
      CSS.highlights.set("mm-find-active", new Highlight(...(current >= 0 ? [ranges[current]] : [])));
    } else {
      marks.replaceChildren();
      const visible = current >= 0 ? ranges[current] : null;
      if (visible) for (const r of visible.getClientRects()) {
        const marker = doc.createElement("span");
        Object.assign(marker.style, {left:r.left+"px", top:r.top+"px", width:r.width+"px", height:r.height+"px"});
        marks.append(marker);
      }
    }
  }
  function navigate(index, scroll = true) {
    current = ranges.length ? (index + ranges.length) % ranges.length : -1;
    status.textContent = current >= 0 ? `${current+1} / ${ranges.length}` : "0 results";
    prev.disabled = next.disabled = current < 0;
    if (scroll && current >= 0) {
      const range = ranges[current];
      range.startContainer.parentElement.scrollIntoView({block:"center", inline:"nearest", behavior:"instant"});
    }
    paint();
  }
  function refresh(toLast = true) {
    if (!root.isConnected || !root.getClientRects().length) { close(false); return; }
    ranges = documentTextMatches(root, input.value, false).map(match => {
      const start = match.parts[0], end = match.parts.at(-1), range = doc.createRange();
      range.setStart(start.node,start.start); range.setEnd(end.node,end.start+end.length); return range;
    });
    navigate(toLast ? ranges.length-1 : Math.min(current,ranges.length-1), toLast);
  }
  function close(focus = true) {
    if (supportsHighlights) { CSS.highlights.delete("mm-find-active"); CSS.highlights.delete("mm-find-all"); }
    root.removeEventListener("input", onEdit);
    doc.removeEventListener("scroll", paint, true); window.removeEventListener("resize", paint);
    observer.disconnect(); panel.remove(); marks.remove();
    if (focus && root.isConnected && root.getClientRects().length) {
      root.focus({preventScroll:true});
      const sel = doc.getSelection(), range = ranges[current] || saved;
      if (range && root.contains(range.startContainer) && root.contains(range.endContainer)) {sel.removeAllRanges(); sel.addRange(range);}
    }
  }
  const onEdit = () => refresh(false);
  const observer = new MutationObserver(() => { if (!root.isConnected) close(false); });
  panel._root = root; panel._close = close;
  input.value = initialText.slice(0,300);
  input.addEventListener("input", () => refresh());
  input.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault(); event.stopPropagation(); navigate(current + (event.shiftKey || event.key === "ArrowUp" ? -1 : 1));
    }
  });
  panel.addEventListener("keydown", event => {if (event.key === "Escape") {event.preventDefault();event.stopPropagation();close();}});
  prev.addEventListener("click", () => {navigate(current-1);input.focus({preventScroll:true});});
  next.addEventListener("click", () => {navigate(current+1);input.focus({preventScroll:true});});
  panel.querySelector("[data-close]").addEventListener("click", () => close());
  root.addEventListener("input", onEdit);
  doc.body.append(marks,panel);
  observer.observe(doc.body,{childList:true,subtree:true});
  doc.addEventListener("scroll",paint,true);window.addEventListener("resize",paint);
  refresh(); input.focus({preventScroll:true});input.select();
}

export class NotionEditor {
  constructor(container, slashPopover, bubbleBar, options) {
    this.container = container;
    this.popover = slashPopover;
    this.bubble = bubbleBar;
    this.bubbleRange = null;
    this.lastHighlightSpace = null;
    this.getNotes = options.getNotes;
    this.resolveLinkLabel = options.resolveLinkLabel;
    this.onOpenLink = options.onOpenLink;
    this.canTrashAttachment = options.canTrashAttachment;
    this.onTrashAttachment = options.onTrashAttachment;
    this.onChange = options.onChange;
    this.onHistoryChange = options.onHistoryChange || null;
    this.resolveImage = options.resolveImage;
    this.getMindMaps = options.getMindMaps;
    this.openAI = options.openAI;
    this.onModule = options.onModule;
    this.onInsertTool = options.onInsertTool;
    this.lastInsertRange = null;
    this.runCode = options.runCode;
    this.checkCode = options.checkCode;
    this.codeRuns = new WeakMap();
    this.codeChecks = new WeakMap();
    this.undoStack = [];
    this.redoStack = [];
    this.lastMarkdown = "";

    this.readOnly = false;
    this.menuState = null;

    this.doc = document.createElement("div");
    this.doc.className = "notion-doc";
    this.doc.contentEditable = "true";
    this.doc.spellcheck = Boolean(options.spellcheck);
    if (options.spellcheck) this.doc.lang = "en";
    this.doc.dataset.placeholder = "Start writing or type “/” for blocks…";

    // Notion-style floating block gutter (+ insert below, ⋮⋮ drag/move/duplicate/delete)
    this.hoveredBlock = null;
    this.gutter = document.createElement("div");
    this.gutter.className = "block-gutter";
    this.gutter.hidden = true;
    this.gutter.innerHTML = `<button type="button" class="gutter-btn" data-gact="add" title="Add a block below">+</button><button type="button" class="gutter-btn" data-gact="menu" draggable="true" title="Move or manage block">⋮⋮</button>`;
    this.gutterMenu = document.createElement("div");
    this.gutterMenu.className = "gutter-menu";
    this.gutterMenu.hidden = true;
    this.gutterMenu.innerHTML = `
      <button type="button" data-bm="up">↑ Move up</button>
      <button type="button" data-bm="down">↓ Move down</button>
      <button type="button" data-bm="dup">⧉ Duplicate</button>
      <button type="button" data-bm="del" class="danger">× Delete</button>`;

    this.container.replaceChildren(this.gutter, this.gutterMenu, this.doc);
    this.visualCaret = createNoteCaret(this.doc, this.container);
    this.setupBlockGutter();
    this.setupBubbleBar();

    this.doc.addEventListener("beforeinput", e => {
      if (e.target === this.doc && !e.isComposing && !this.composing) this.normalizeTodoCaret();
    });
    this.doc.addEventListener("mousedown", e => {
      if (!this.readOnly && e.button === 0 && e.target.closest('li.n-todo > input[type="checkbox"]')) e.preventDefault();
    });
    this.doc.addEventListener("input", e => {
      if (this.readOnly || e.isComposing || e.target.closest(".n-mind-slot, .n-inline-module")) return;
      if (e.target.closest(".n-flashcard")) { this.syncFlashcard(e.target.closest(".n-flashcard")); this.emit(); return; }
      this.syncEmptyCaret();
      const anchor = window.getSelection()?.anchorNode;
      const element = anchor?.nodeType === Node.TEXT_NODE ? anchor.parentElement : anchor;
      const box = element?.closest?.(".n-code-box") || e.target.closest?.(".n-code-box");
      if (box) {
        this.codeRuns.delete(box);
        box.querySelector(".n-code-output").hidden = true;
        const run = box.querySelector('[data-cact="run"]');
        run.disabled = false;
        run.textContent = "Run";
        syncCodeCard(box);
        this.emit();
        return;
      }
      this.tryLiveShortcuts();
      this.checkInlineTriggers();
      this.emit();this.syncRibbonState?.();
    });

    this.doc.addEventListener("compositionstart", e => {
      if (e.target !== this.doc) return;
      this.composing = true;
      this.syncEmptyCaret();
    });
    this.doc.addEventListener("compositionend", e => {
      if (e.target !== this.doc) return;
      this.composing = false;
      this.syncEmptyCaret();
      if (!this.readOnly) this.emit();
    });
    this.doc.addEventListener("keydown", e => { if(!e.target.closest(".n-inline-module,.n-flashcard")) this.handleKeyDown(e); });
    document.addEventListener("selectionchange",()=>{
      const selection=window.getSelection();if(selection?.rangeCount && this.doc.contains(selection.getRangeAt(0).endContainer) && !closestBlock(selection.getRangeAt(0).endContainer,this.doc)?.matches(".n-inline-module,.n-flashcard,.n-calculation")) this.lastInsertRange=selection.getRangeAt(0).cloneRange();
    });
    this.doc.addEventListener("click",e=>{
      const control=e.target.closest("[data-flash-action]"), card=control?.closest(".n-flashcard");if(!card)return;
      e.preventDefault();e.stopPropagation();const editing=card.querySelector(".flash-editor"),front=card.querySelector('[data-face="front"]'),back=card.querySelector('[data-face="back"]'),reveal=card.querySelector('[data-flash-action="reveal"]'),edit=card.querySelector('[data-flash-action="edit"]');
      if(control.dataset.flashAction==="edit"&&!this.readOnly){const open=editing.hidden;editing.hidden=!open;front.hidden=open;back.hidden=true;reveal.hidden=open;edit.textContent=open?"Done":"Edit";edit.setAttribute("aria-expanded",String(open));reveal.textContent="Reveal answer";reveal.setAttribute("aria-expanded","false");if(open)editing.querySelector("textarea").focus();else this.emit();}
      if(control.dataset.flashAction==="reveal"){back.hidden=!back.hidden;reveal.textContent=back.hidden?"Reveal answer":"Hide answer";reveal.setAttribute("aria-expanded",String(!back.hidden));}
    });
    this.doc.addEventListener("click", event => {
      if (this.readOnly || event.target.closest("button")) return;
      const slot = event.target.closest(".n-img-slot");
      if (!slot || slot.parentElement !== this.doc) return;
      const rect = slot.getBoundingClientRect();
      this.doc.focus({preventScroll: true});
      if (event.clientY < rect.top + rect.height / 2) this.placeCaretAtEnd(slot.previousElementSibling);
      else this.placeCaretAtStart(slot.nextElementSibling);
    });

    this.doc.addEventListener("focus", () => {
      this.syncEmptyCaret();
      // WebKit can focus the editing host before it creates a usable text selection.
      requestAnimationFrame(() => {
        if (this.readOnly || this.composing || document.activeElement !== this.doc) return;
        const selection = document.getSelection();
        if (!this.containsTextSelection(selection)) {
          const range = this.restoreNoteRange?.() || this.firstTextRange();
          if (range) {
            selection.removeAllRanges();
            selection.addRange(range);
          }
        }
        this.syncEmptyCaret();
        this.syncRibbonState?.();
      });
    });
    this.doc.addEventListener("blur", () => { this.visualCaret.clear(); this.setEmptyCaret(null); });
    this.doc.addEventListener("focusout", e => {
      if (this.readOnly || this.doc.contains(e.relatedTarget)) return;
      for (const box of this.doc.querySelectorAll(".n-code-box")) syncCodeCard(box, true);
    });

    this.doc.addEventListener("copy", e => {
      const selection = document.getSelection();
      if (!e.clipboardData || !selection?.rangeCount || selection.isCollapsed ||
          !this.doc.contains(selection.anchorNode) || !this.doc.contains(selection.focusNode)) return;
      const range = selection.getRangeAt(0);
      if (range.cloneContents().querySelector("img,[contenteditable=false],pre")) return;
      const html = noteSelectionClipboard(this.doc, range);
      if (!html) return;
      e.clipboardData.setData("text/plain", selection.toString().replaceAll(CARET_PLACEHOLDER, ""));
      e.clipboardData.setData("text/html", html);
      e.preventDefault();
    });

    this.doc.addEventListener("paste", e => {
      if (this.readOnly || e.target.closest(".n-mind-slot")) return;
      this.normalizeTodoCaret();
      const text = e.clipboardData?.getData("text/plain");
      if (text == null) return;
      const sel = window.getSelection();
      const anchorEl = sel?.anchorNode?.nodeType === Node.TEXT_NODE ? sel.anchorNode.parentElement : sel?.anchorNode;
      if (anchorEl?.closest?.(".n-code-box pre")) {
        e.preventDefault();
        document.execCommand("insertText", false, text);
        this.emit();
        return;
      }
      const copiedCalculation=parseCalculationText(text);
      if(copiedCalculation){
        const range=sel?.rangeCount?sel.getRangeAt(0):null;
        const block=range&&closestBlock(range.endContainer,this.doc);
        if(block||this.doc.contains(anchorEl)){e.preventDefault();this.insertCalculation(copiedCalculation,block);return;}
      }
      const pasted = pastedFence(text);
      if (pasted && this.doc.contains(anchorEl)) {
        e.preventDefault();
        const selectedBlock = closestBlock(anchorEl, this.doc);
        const holder = document.createElement("template");
        if(pasted.language.toLowerCase()==="mm-calculation"&&parseCalculationText(pasted.source)){this.insertCalculation(pasted.source,selectedBlock);return;}
        holder.innerHTML = buildCodeCardHtml(pasted.language, pasted.source);
        const card = holder.content.firstElementChild;
        if (selectedBlock?.tagName === "P" && !selectedBlock.textContent.trim()) selectedBlock.replaceWith(card);
        else if (selectedBlock) selectedBlock.after(card);
        else this.doc.append(card);
        this.placeCaretAtEnd(card.querySelector("code"));
        this.emit();
        return;
      }
      const formatted = htmlForNotePaste(e.clipboardData.getData("text/html"), this.doc.ownerDocument);
      if (formatted && insertRichNotePaste(this.doc, sel, formatted)) {
        e.preventDefault();
        applyStoredInlineAppearance(this.doc);
        for (const block of this.doc.querySelectorAll(":scope > [data-mm-paragraph]")) applyNoteLayout(block, readNoteLayout(block.dataset.mmParagraph));
        this.emit();
        this.syncEmptyCaret();
        return;
      }
      if (/^https?:\/\/\S+$/i.test(text.trim())) {
        e.preventDefault();
        const url = text.trim();
        const safe = escapeHtml(url);
        document.execCommand("insertHTML", false, `<a href="${safe}" data-href="${safe}" class="notion-link" target="_blank" rel="noopener noreferrer">${safe}</a>&nbsp;`);
        this.emit();
      }
    });

    // Click handlers for links, wikilinks, checkboxes, table +Row/+Col
    this.doc.addEventListener("click", e => {
      if (e.target.closest(".n-mind-slot")) return;
      const chip = e.target.closest(".wiki-chip");
      if (chip) {
        e.preventDefault();
        const selected=window.getSelection();if(selected?.rangeCount&&!selected.isCollapsed&&selected.getRangeAt(0).intersectsNode(chip)){this.updateBubble();return;}
        this.onOpenLink("wiki", chip.dataset.wiki || chip.textContent);
        return;
      }
      const link = e.target.closest("a.notion-link");
      if (link) {
        e.preventDefault();
        const href = link.dataset.href || link.getAttribute("href") || "";
        if (/^https?:\/\//i.test(href)) window.open(href, "_blank", "noopener,noreferrer");
        else this.onOpenLink("md", href);
        return;
      }
      const cb = e.target.closest('li.n-todo input[type="checkbox"]');
      if (cb) {
        const item = cb.closest("li.n-todo");
        if (this.readOnly) { cb.checked = item.classList.contains("is-done"); return; }
        item.classList.toggle("is-done", cb.checked);
        // A mouse click toggles the checkbox, but the edit cursor belongs to
        // its task text. Keyboard activation retains normal checkbox focus.
        if (e.detail > 0) {
          const body = item.querySelector(":scope > span");
          this.doc.focus({preventScroll:true});
          const selection = window.getSelection();
          if (body && (!selection?.isCollapsed || !body.contains(selection.anchorNode))) this.placeCaretAtEnd(body);
          this.syncEmptyCaret();
        }
        this.emit();
        return;
      }
      const calcCopy=e.target.closest("[data-calc-copy]");
      if(calcCopy){e.preventDefault();const card=calcCopy.closest(".n-calculation");const feedback=card.querySelector("[data-calc-feedback]");void copyCalculation(card.querySelector("pre").textContent).then(()=>{feedback.textContent="Calculation copied.";calcCopy.textContent="Copied";setTimeout(()=>{calcCopy.textContent="Copy";},1200);},error=>{feedback.textContent=error.message;calcCopy.textContent="Copy failed";});return;}
      const bact = e.target.closest("[data-bact='delete']");
      if (bact && !this.readOnly) {
        e.preventDefault();
        e.stopPropagation();
        const blk = closestBlock(bact, this.doc);
        if (blk) this.deleteBlock(blk);
        return;
      }
      const cact = e.target.closest("[data-cact]");
      if (cact) {
        e.preventDefault();
        const box = cact.closest(".n-code-box");
        if (!box) return;
        const {source, language, lineCount} = syncCodeCard(box);
        if (cact.dataset.cact === "fold") {
          const collapsed = box.classList.toggle("is-collapsed");
          cact.textContent = collapsed ? "Expand" : "Collapse";
        } else if (cact.dataset.cact === "sidepanel") {
          openCodeSidePanel({
            language,
            lineCount,
            codeHtml: highlightCode(source, language),
            source,
          });
        } else if (cact.dataset.cact === "copy") {
          void copyCode(source, cact, box.querySelector("[data-code-feedback]"));
        } else if (cact.dataset.cact === "run" && this.runCode && this.codeIsReady(box, source, language)) {
          void this.runSnippet(box, cact, source, language);
        } else if (cact.dataset.cact === "download") {
          const blob = new Blob([source], {type: "text/plain;charset=utf-8"});
          void saveBlob(blob, `snippet.${languageExtension(language)}`).catch(error => {
            const feedback = box.querySelector("[data-code-feedback]");
            if (feedback) feedback.textContent = error.message;
          });
        }
        return;
      }
      const tact = e.target.closest("[data-tact]");
      if (tact && !this.readOnly) {
        e.preventDefault();
        const wrap = tact.closest(".n-table-wrap");
        const table = wrap?.querySelector("table");
        if (!table) return;
        const rows = table.querySelectorAll("tr");
        const act = tact.dataset.tact;
        if (act === "row") {
          const cols = rows[0]?.children.length || 2;
          const tr = document.createElement("tr");
          for (let c = 0; c < cols; c++) tr.append(document.createElement("td"));
          (table.querySelector("tbody") || table).append(tr);
        } else if (act === "del-row") {
          if (rows.length > 1) rows[rows.length - 1].remove();
          else { this.deleteBlock(wrap); return; }
        } else if (act === "col") {
          rows.forEach((tr, rIdx) => {
            const cell = document.createElement(rIdx === 0 ? "th" : "td");
            if (rIdx === 0) cell.textContent = `Column ${tr.children.length + 1}`;
            tr.append(cell);
          });
        } else if (act === "del-col") {
          const cols = rows[0]?.children.length || 0;
          if (cols > 1) rows.forEach(tr => tr.lastElementChild?.remove());
          else { this.deleteBlock(wrap); return; }
        } else if (act === "del-table") {
          this.deleteBlock(wrap);
          return;
        }
        this.emit();
      }
    });

    this.isMouseSelecting = false;
    this.bubbleTimer = 0;

    this.doc.addEventListener("mousedown", e => {
      this.lastHighlightSpace = null;
      if (e.target.closest(".n-mind-slot")) return;
      this.isMouseSelecting = true;
      this.bubble.hidden = true;
    });
    document.addEventListener("mouseup", () => {
      if (!this.isMouseSelecting) return;
      this.isMouseSelecting = false;
      clearTimeout(this.bubbleTimer);
      this.bubbleTimer = setTimeout(() => this.updateBubble(), 25);
    });
    document.addEventListener("selectionchange", () => {
      this.rememberBubbleSelection();
      this.syncEmptyCaret();
      if (this.isMouseSelecting) {
        this.bubble.hidden = true;
        return;
      }
      clearTimeout(this.bubbleTimer);
      this.bubbleTimer = setTimeout(() => this.updateBubble(), 140);
    });
    document.addEventListener("click", e => {
      if (this.menuState && !this.popover.contains(e.target)) this.closeMenu();
      if (!this.bubble.hidden && !this.bubble.contains(e.target) && !this.doc.contains(e.target)) {
        this.bubble.hidden = true;
      }
    });
  }

  deleteBlock(blk) {
    if (!blk || this.readOnly) return;
    if (blk.classList.contains("n-mind-slot")) return;
    if (this.doc.children.length > 1) blk.remove();
    else {
      const p = document.createElement("p");
      p.innerHTML = "<br>";
      blk.replaceWith(p);
    }
    this.hoveredBlock = null;
    this.gutter.hidden = true;
    this.emit();
  }

  trashBlock(block) {
    const id = block.matches(".n-file-slot") && block.dataset.fileId;
    if (!id) return this.deleteBlock(block);
    if (this.canTrashAttachment?.(id)) this.onTrashAttachment?.(id);
  }

  setupBlockGutter() {
    let draggedBlock = null;
    let hideTimer = 0;
    const trashTargets = [document.getElementById("trash"), document.getElementById("trash-drop-zone")].filter(Boolean);
    const clearHide = () => { clearTimeout(hideTimer); hideTimer = 0; };
    const scheduleHide = () => {
      clearHide();
      hideTimer = setTimeout(() => {
        if (this.gutterMenu.hidden && !draggedBlock) this.gutter.hidden = true;
      }, 180);
    };
    const setTrashReady = on => {
      for (const el of trashTargets) {
        el.classList.toggle("is-drop-ready", on);
        if (!on) el.classList.remove("is-drop-target");
      }
    };

    this.doc.addEventListener("mousemove", e => {
      if (this.readOnly) { this.gutter.hidden = true; return; }
      clearHide();
      const blk = closestBlock(e.target, this.doc);
      if (!blk) return;
      this.hoveredBlock = blk;
      const hostRect = this.container.getBoundingClientRect();
      const blkRect = blk.getBoundingClientRect();
      this.gutter.hidden = false;
      this.gutter.style.top = `${blkRect.top - hostRect.top + 2}px`;
    });

    this.gutter.addEventListener("mouseenter", clearHide);
    this.gutterMenu.addEventListener("mouseenter", clearHide);
    this.gutter.addEventListener("mouseleave", scheduleHide);
    this.container.addEventListener("mouseleave", scheduleHide);

    // A press just outside the text (top/side padding of the editor) must still put the caret in the note
    // and start a selection there, instead of silently dropping focus.
    this.container.addEventListener("mousedown", event => {
      if (this.readOnly || event.button !== 0 || this.doc.contains(event.target)) return;
      if (event.target.closest?.(".block-gutter, .gutter-menu, .bubble-bar, .slash-popover, button, a, input, textarea, select")) return;
      const blocks = [...this.doc.children];
      if (!blocks.length) return;
      event.preventDefault();
      this.doc.focus({preventScroll: true});
      const y = event.clientY;
      const hit = blocks.find(block => { const r = block.getBoundingClientRect(); return y >= r.top && y <= r.bottom; });
      if (hit) {
        if (event.clientX < this.doc.getBoundingClientRect().left + 12) this.placeCaretAtStart(hit);
        else this.placeCaretAtEnd(hit);
      } else if (y < blocks[0].getBoundingClientRect().top) this.placeCaretAtStart(blocks[0]);
      else this.placeCaretAtEnd(blocks[blocks.length - 1]);
    });

    this.gutter.addEventListener("mousedown", e => {
      if (e.target.closest('[data-gact="add"]')) e.preventDefault();
    });

    this.gutter.addEventListener("click", e => {
      if (this.readOnly || !this.hoveredBlock) return;
      const btn = e.target.closest("[data-gact]");
      if (!btn) return;
      if (btn.dataset.gact === "add") {
        const p = document.createElement("p");
        p.textContent = "/";
        this.hoveredBlock.after(p);
        this.placeCaretAtEnd(p);
        this.checkInlineTriggers();
        this.emit();
      } else if (btn.dataset.gact === "menu") {
        const map = this.hoveredBlock.classList.contains("n-mind-slot");
        const file = this.hoveredBlock.matches(".n-file-slot") && this.hoveredBlock.dataset.fileId;
        this.gutterMenu.querySelector('[data-bm="dup"]').hidden = map || Boolean(file);
        const remove = this.gutterMenu.querySelector('[data-bm="del"]');
        remove.hidden = map || Boolean(file && !this.canTrashAttachment?.(file));
        remove.textContent = file ? "Move file to Trash" : "× Delete";
        const rect = this.gutter.getBoundingClientRect();
        const hostRect = this.container.getBoundingClientRect();
        this.gutterMenu.style.top = `${rect.bottom - hostRect.top + 4}px`;
        this.gutterMenu.style.left = `${rect.left - hostRect.left}px`;
        this.gutterMenu.hidden = !this.gutterMenu.hidden;
      }
    });

    this.gutter.addEventListener("dragstart", e => {
      if (this.readOnly || !this.hoveredBlock) { e.preventDefault(); return; }
      clearHide();
      draggedBlock = this.hoveredBlock;
      draggedBlock.classList.add("is-dragging-blk");
      e.dataTransfer?.setData("text/x-xotira-block", "1");
      e.dataTransfer?.setData("text/plain", "xotira-block");
      if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
      setTrashReady(true);
    });

    this.gutter.addEventListener("dragend", () => {
      draggedBlock?.classList.remove("is-dragging-blk");
      draggedBlock = null;
      setTrashReady(false);
      this.doc.querySelectorAll(".blk-drop-target").forEach(el => el.classList.remove("blk-drop-target"));
    });

    for (const target of trashTargets) {
      target.addEventListener("dragover", e => {
        if (!draggedBlock || (draggedBlock.matches(".n-file-slot") && !this.canTrashAttachment?.(draggedBlock.dataset.fileId))) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
        target.classList.add("is-drop-target");
      });
      target.addEventListener("dragleave", () => {
        if (draggedBlock) target.classList.remove("is-drop-target");
      });
      target.addEventListener("drop", e => {
        if (!draggedBlock) return;
        e.preventDefault();
        e.stopPropagation();
        const toDelete = draggedBlock;
        if (toDelete.matches(".n-file-slot") && !this.canTrashAttachment?.(toDelete.dataset.fileId)) return;
        draggedBlock = null;
        toDelete.classList.remove("is-dragging-blk");
        setTrashReady(false);
        this.trashBlock(toDelete);
      });
    }

    this.doc.addEventListener("dragover", e => {
      if (!draggedBlock) return;
      e.preventDefault();
      const target = closestBlock(e.target, this.doc);
      this.doc.querySelectorAll(".blk-drop-target").forEach(el => el.classList.remove("blk-drop-target"));
      if (target && target !== draggedBlock) target.classList.add("blk-drop-target");
    });

    this.doc.addEventListener("drop", e => {
      if (!draggedBlock) return;
      e.preventDefault();
      const target = closestBlock(e.target, this.doc);
      this.doc.querySelectorAll(".blk-drop-target").forEach(el => el.classList.remove("blk-drop-target"));
      if (target && target !== draggedBlock) {
        const rect = target.getBoundingClientRect();
        if (e.clientY < rect.top + rect.height / 2) target.before(draggedBlock);
        else target.after(draggedBlock);
        this.emit();
      }
      draggedBlock.classList.remove("is-dragging-blk");
      draggedBlock = null;
      setTrashReady(false);
    });

    this.gutterMenu.addEventListener("click", e => {
      const act = e.target.closest("[data-bm]")?.dataset.bm;
      const blk = this.hoveredBlock;
      this.gutterMenu.hidden = true;
      if (!act || !blk || this.readOnly) return;
      if (act === "up" && blk.previousElementSibling) blk.previousElementSibling.before(blk);
      else if (act === "down" && blk.nextElementSibling) blk.nextElementSibling.after(blk);
      else if (act === "dup" && !blk.classList.contains("n-mind-slot")) blk.after(blk.cloneNode(true));
      else if (act === "del") { this.trashBlock(blk); return; }
      this.emit();
    });

    document.addEventListener("click", e => {
      if (!this.gutterMenu.hidden && !this.gutterMenu.contains(e.target) && !this.gutter.contains(e.target)) {
        this.gutterMenu.hidden = true;
      }
    });
  }

  setupBubbleBar() {
    this.bubble.addEventListener("pointerdown", e => {
      this.rememberBubbleSelection();
      if (!e.target.closest("select")) e.preventDefault();
    });
    this.bubble.addEventListener("click", e => {
      const btn = e.target.closest("[data-cmd]");
      if (!btn || this.readOnly || !this.restoreBubbleSelection()) return;
      const cmd = btn.dataset.cmd, selection = window.getSelection();
      if (cmd === "ai" && this.openAI) {
        const anchor = selection.getRangeAt(0).getBoundingClientRect();
        this.openAI({action: "rewrite", selection: selection.toString(), anchor});return;
      }
      if (cmd === "todo") this.applyBubbleBlock("todo");
      else if (cmd.startsWith("mark")) this.toggleInlineWrap("mark", {hl: cmd === "mark" ? "yellow" : cmd.slice(5)});
      else if (cmd === "link") this.wrapSelectionAsLink();
      else if (cmd === "wiki") this.wrapSelectionAsWiki();
      this.emit();this.rememberBubbleSelection();this.syncRibbonState?.();this.updateBubble();
    });
    const fontPick = document.getElementById("font-size-select");
    const ribbon = document.querySelector(".note-format-ribbon");
    const colors = [
      ["Black", "#202828"], ["Slate", "#475569"], ["Gray", "#64748b"], ["Silver", "#94a3b8"], ["White", "#ffffff"], ["Ivory", "#fff7db"],
      ["Red", "#9f1239"], ["Scarlet", "#dc2626"], ["Orange", "#ea580c"], ["Amber", "#d97706"], ["Gold", "#a16207"], ["Lime", "#65a30d"],
      ["Green", "#166534"], ["Emerald", "#059669"], ["Teal", "#0f766e"], ["Cyan", "#0891b2"], ["Sky", "#0284c7"], ["Blue", "#1d4ed8"],
      ["Navy", "#1e3a8a"], ["Indigo", "#4338ca"], ["Violet", "#7c3aed"], ["Purple", "#9333ea"], ["Magenta", "#c026d3"], ["Pink", "#db2777"],
    ];
    document.getElementById("material-text-palette").replaceChildren(...colors.map(([name, hex]) => {
      const swatch = document.createElement("button");
      swatch.type = "button";
      swatch.dataset.noteFormat = "color";
      swatch.dataset.value = hex;
      swatch.title = `${name} text`;
      swatch.setAttribute("aria-label", swatch.title);
      swatch.style.setProperty("--swatch", hex);
      return swatch;
    }));
    const menus = [...new Set([...ribbon.querySelectorAll(".material-menu"), ...document.querySelectorAll("#note-ribbon .material-menu")])];
    const styleList = document.getElementById("material-saved-styles");
    const styleName = document.getElementById("material-style-name");
    const styleStatus = document.getElementById("material-style-status");
    const stylesKey = "memory-map-material-styles";
    let presets = [];
    try {
      const stored = JSON.parse(localStorage.getItem(stylesKey) || "null");
      const legacy = JSON.parse(localStorage.getItem("memory-map-material-style") || "null");
      if (Array.isArray(stored)) {
        presets = stored.filter(item => typeof item?.name === "string" && item.style && typeof item.style === "object");
      } else if (legacy && typeof legacy === "object") presets = [{name: "Saved style", style: legacy}];
    } catch { /* Start with the built-in styles if persisted settings are invalid. */ }
    const renderPresets = () => {
      styleList.replaceChildren(...presets.map(({name, style}, index) => {
        const item = document.createElement("button");
        item.type = "button";
        item.dataset.noteFormat = "pasteStyle";
        item.dataset.value = String(index);
        item.style.fontWeight = style.bold ? "700" : "400";
        item.style.fontStyle = style.italic ? "italic" : "normal";
        item.textContent = name;
        item.title = `${name}${Number.isFinite(style.size) ? ` · ${style.size} pt` : ""}`;
        return item;
      }));
    };
    renderPresets();
    const closeMenus = except => menus.forEach(menu => { if (menu !== except) menu.open = false; });
    const positionMenu = menu => {
      if (!menu.open) return;
      const panel = menu.querySelector(".material-popover");
      const summary = menu.querySelector("summary");
      if (!panel || !summary) return;
      if (!menu.closest("#note-ribbon")) {
        panel.style.removeProperty("inset-inline-start");
        const overflow = panel.getBoundingClientRect().right + 8 - window.innerWidth;
        if (overflow > 0) panel.style.insetInlineStart = `-${overflow}px`;
        return;
      }
      // The ribbon may scroll in a short window. Float its menus in viewport
      // coordinates so that no row or menu is clipped behind the note surface.
      const anchor = summary.getBoundingClientRect();
      Object.assign(panel.style, {left:"8px", right:"auto", top:"0px", bottom:"auto", maxHeight:"min(320px, 60dvh)"});
      const width = panel.getBoundingClientRect().width;
      const height = panel.getBoundingClientRect().height;
      const below = innerHeight - anchor.bottom - 12, above = anchor.top - 12;
      const useAbove = below < height && above > below;
      const space = Math.max(32, Math.min(320, useAbove ? above : below));
      panel.style.maxHeight = `${space}px`;
      const visibleHeight = Math.min(height, space);
      panel.style.left = `${Math.max(8, Math.min(anchor.left, innerWidth - width - 8))}px`;
      panel.style.top = `${Math.max(8, Math.min(innerHeight - visibleHeight - 8, useAbove ? anchor.top - visibleHeight - 6 : anchor.bottom + 6))}px`;
    };
    for (const menu of menus) {
      menu.querySelector("summary").addEventListener("click", () => closeMenus(menu));
      menu.addEventListener("toggle", () => positionMenu(menu));
    }
    document.querySelector("#reading-panel > .note-bar")?.addEventListener("scroll", () => closeMenus());
    window.addEventListener("resize", () => menus.forEach(positionMenu));
    document.addEventListener("pointerdown", event => {
      closeMenus(event.target.closest(".material-menu"));
    });
    document.addEventListener("keydown", event => {
      const menu = menus.find(item => item.open);
      if (event.key === "Escape" && menu) {
        event.preventDefault();
        closeMenus();
        if (menu.contains(document.activeElement)) menu.querySelector("summary").focus();
      }
    }, true);
    let fontRange = null, fontTarget = null, noteRange = null;
    const selectionFits = (root, range) => Boolean(root?.isConnected && range &&
      root.contains(range.startContainer) && root.contains(range.endContainer) &&
      root.getClientRects().length);
    const noteIsTarget = () => !this.readOnly && !this.composing && this.doc.isContentEditable &&
      this.doc.getClientRects().length && !document.getElementById("note-ribbon").hasAttribute("data-document-focused");
    this.restoreNoteRange = () => selectionFits(this.doc, noteRange) ? noteRange.cloneRange() : null;
    const formattingRoot = selection => {
      if (!selection?.rangeCount) return null;
      const material = materialRoot(selection.anchorNode);
      const root = material || this.doc;
      if (material?.contentEditable !== "true" && root !== this.doc) return null;
      if (root === this.doc && (this.readOnly || materialRoot(selection.focusNode))) return null;
      if (!selectionFits(root, selection.getRangeAt(0))) return null;
      return root !== this.doc || this.containsTextSelection(selection) ? root : null;
    };
    const inEditorChrome = node => node?.closest("#note-ribbon, #editor-format-file, #bubble-bar");
    const familyPick = document.getElementById("material-font");
    const wordFormatting = [...ribbon.querySelectorAll("[data-word-tool]")];
    const noteAndWordTools = [...document.querySelectorAll("#note-ribbon [data-note-and-word]")];
    const noteOnlyTools = [...new Set([...ribbon.querySelectorAll("[data-note-only]"), ...document.querySelectorAll("#note-ribbon [data-note-only]")])];
    const [bullets, numbering, outline] = [ribbon.querySelector('[data-note-format="insertUnorderedList"]'),
      ribbon.querySelector('[data-note-format="insertOrderedList"]'), ribbon.querySelector('[data-note-format="wordList"][data-value="outline"]')];
    familyPick.addEventListener("pointerdown", () => {
      if (!ribbon.contains(document.activeElement)) captureFontRange();
    });
    familyPick.addEventListener("change", () => {
      const value=familyPick.value;
      const {root,selection} = restoreRibbonSelection();
      if (root?.dataset.attachmentEditor === "word" && value) {document.execCommand("fontName", false, value);finishFormat(root);}
      else if (root === this.doc && (NOTE_FONTS.includes(value)||value==="default")) {
        if (selection.isCollapsed) startInlineAtCaret(root,selection,"font",value==="default"?null:value);
        else applyInlineStyle(root,selection,"font",value==="default"?null:value);
        finishFormat(root);
      }
    });
    const activeIn = root => root && (document.activeElement === root || root.contains(document.activeElement));
    const getRange = () => {
      const selection = document.getSelection(), live = formattingRoot(selection);
      if (activeIn(live)) return {root:live, range:selection.getRangeAt(0)};
      if (inEditorChrome(document.activeElement) && selectionFits(fontTarget,fontRange)) return {root:fontTarget,range:fontRange};
      if (noteIsTarget() && selectionFits(this.doc, noteRange)) return {root:this.doc, range:noteRange};
      return {root:null,range:null};
    };
    const selectedParagraphs=(root,range)=>{
      if (!root || !range) return [];
      if (root===this.doc) return range.collapsed?[closestBlock(range.startContainer,root)].filter(Boolean):[...root.children].filter(el=>el.matches("p,h1,h2,h3,h4,h5,h6,ul,ol,blockquote") && range.intersectsNode(el));
      return [...root.querySelectorAll("[data-word-editable]")].filter(el=>range.intersectsNode(el));
    };
    const syncWordTools = (root,range) => {
      const word = root?.dataset.attachmentEditor === "word";
      for (const tool of wordFormatting) tool.hidden = !word;
      const note = root === this.doc || (!root && !document.querySelector("[data-attachment-editor]"));
      for (const tool of noteAndWordTools) tool.hidden = !word && !note;
      for (const tool of noteOnlyTools) tool.hidden = !note;
      familyPick.hidden = !word && !note;
      [bullets, numbering].forEach(control => { control.hidden = Boolean(root?.dataset.attachmentEditor) && !word; });
      const state=root&&range?inlineSelectionState(root,range):{};
      const elements=root&&range?selectionRuns(root,range):[];
      const same=values=>values.length&&values.every(v=>v===values[0])?values[0]:values.length?"mixed":null;
      const mark=(control,on)=>{if(!control)return;control.setAttribute("aria-pressed",on==="mixed"?"mixed":String(!!on));};
      const domState=(command)=>same(elements.map(el=>{
        if (!word && root===this.doc) return Boolean(el.closest({bold:"b,strong",italic:"i,em",underline:"u",strikeThrough:"s,strike,del",subscript:"sub",superscript:"sup"}[command]));
        const css=getComputedStyle(el),sel={bold:"b,strong",italic:"i,em",underline:"u",strikeThrough:"s,strike,del",subscript:"sub",superscript:"sup"}[command];
        return Boolean(el.closest(sel)) || ({bold:Number(css.fontWeight)>=600,italic:css.fontStyle!=="normal",underline:css.textDecorationLine.includes("underline"),strikeThrough:css.textDecorationLine.includes("line-through"),subscript:css.verticalAlign==="sub",superscript:css.verticalAlign==="super"}[command]);
      }));
      for (const command of ["bold","italic","underline","strikeThrough","subscript","superscript"]) mark(ribbon.querySelector(`[data-note-format="${command}"]`),domState(command));
      const highlight=state.highlight,quickHighlight=ribbon.querySelector('[data-note-format="highlight"]:not([data-value])');
      mark(quickHighlight,highlight==="mixed"?"mixed":!!highlight);quickHighlight.dataset.highlightTone=highlight||"";
      for(const button of ribbon.querySelectorAll('[data-note-format="highlight"][data-value]'))mark(button,highlight==="mixed"?"mixed":highlight===button.dataset.value);
      for(const button of ribbon.querySelectorAll('[data-note-format="color"]')) mark(button,state.color==="mixed"?"mixed":state.color===button.dataset.value);
      const ink=ribbon.querySelector(".material-ink-icon");if(ink){ink.style.setProperty("--current-ink",typeof state.color==="string"&&state.color.startsWith("#")?state.color:"currentColor");}
      const fontMenu=ribbon.querySelector('.note-color-menu > summary');if(fontMenu){fontMenu.dataset.formatState=state.color||"";fontMenu.setAttribute("aria-label",`Text color${state.color?": "+state.color:""}`);}
      const hlMenu=ribbon.querySelector('[aria-label="Highlight color"]');if(hlMenu){hlMenu.dataset.formatState=highlight||"";hlMenu.title=highlight?`Highlight color: ${highlight}`:"Highlight color";}
      if ((word||note) && document.activeElement!==familyPick) {
        const font=same(elements.map(el=>el.closest("[data-mm-font]")?.dataset.mmFont || (word?getComputedStyle(el).fontFamily.split(",")[0].replace(/["']/g,"").trim():null)));
        familyPick.querySelector('[data-current-family]')?.remove();
        if(font && ![...familyPick.options].some(o=>o.value===font)){const option=new Option(font==="mixed"?"Mixed fonts":font,font);option.dataset.currentFamily="";option.disabled=font==="mixed";familyPick.append(option);}
        familyPick.value=font|| (root===this.doc?"default":"");
      }
      const blocks=selectedParagraphs(root,range);
      const layouts=blocks.map(block=>word?(()=>{try{return JSON.parse(block.dataset.wordLayout||"{}");}catch{return {};}})():readNoteLayout(block.dataset.mmParagraph));
      const alignment=same(blocks.map((block,i)=>layouts[i]?.align||block.style.textAlign||"left"));
      for (const control of ribbon.querySelectorAll('[data-note-format="wordAlign"]')) mark(control,alignment==="mixed"?"mixed":alignment===control.dataset.value);
      const listState=word?same(blocks.map(block=>{try{return JSON.parse(block.dataset.wordList||"{}").style||null;}catch{return null;}})):same(elements.map(el=>{const l=el.closest("ul,ol");return !l?null:l.matches(".n-todo-list")?"todo":l.tagName==="UL"?"bullet":l.dataset.mmOutline?"outline":"decimal";}));
      mark(bullets,listState==="mixed"?"mixed":listState==="bullet");mark(numbering,listState==="mixed"?"mixed":listState==="decimal");mark(outline,listState==="mixed"?"mixed":listState==="outline");
      for(const control of ribbon.querySelectorAll('[data-note-format="noteList"],[data-note-format="noteBullet"]')){
        const type=control.dataset.noteFormat==="noteList"?same(elements.map(el=>{const list=el.closest("ol");return list?.dataset.mmOutline?"outline":list?(list.getAttribute("type")||"1"):null;})):same(elements.map(el=>{const list=el.closest("ul:not(.n-todo-list)");return list?(list.dataset.mmBullet||"disc"):null;}));mark(control,type==="mixed"?"mixed":type===control.dataset.value);
      }
      for(const command of ["wordShading","wordBorder"]){const key=command==="wordShading"?"shading":"border",value=same(layouts.map(l=>l[key]||"none"));for(const control of ribbon.querySelectorAll(`[data-note-format="${command}"]`))mark(control,value==="mixed"?"mixed":value===control.dataset.value);}
      ribbon.querySelector('[data-note-format="wordMarks"]').setAttribute("aria-pressed", String(Boolean(word && root.classList.contains("show-word-marks"))));
    };
    const captureFontRange = () => {
      const selection=window.getSelection(),root=formattingRoot(selection);
      if (activeIn(root)) {
        fontTarget = root;
        fontRange = selection.getRangeAt(0).cloneRange();
        if (root === this.doc) noteRange = fontRange.cloneRange();
      } else if (!inEditorChrome(document.activeElement)) {
        fontTarget = null;
        fontRange = null;
      }
      syncRibbon();
    };
    const syncFontSize = (root,range) => {
      if (!fontPick || document.activeElement===fontPick) return;
      if (!root && !range) ({root,range}=getRange());
      let size=null;
      if(root&&range){const runs=selectionRuns(root,range);const sizes=[...new Set(runs.map(el=>(el.closest('[data-mm-size]')?.dataset.mmSize||String(Math.round(parseFloat(getComputedStyle(el).fontSize)*7.5)/10))))];size=sizes.length>1?"mixed":sizes[0]||null;}
      fontPick.querySelector('[data-current-size]')?.remove();
      if (size && size!=="mixed" && !FONT_SIZE_POINTS.includes(Number(size))) {const option=new Option(`${size} pt`,size);option.dataset.currentSize="true";option.disabled=true;fontPick.append(option);}
      fontPick.value=size||"";
    };
    const syncRibbon = () => {const {root,range}=getRange();syncWordTools(root,range);syncFontSize(root,range);};
    this.syncFontSize=syncFontSize;this.syncRibbonState=syncRibbon;
    this.resetFontRange = (resetNote = false) => {
      fontRange = null;
      fontTarget = null;
      if (resetNote) noteRange = null;
      syncRibbon();
    };
    document.addEventListener("selectionchange",()=>{if(!inEditorChrome(document.activeElement))captureFontRange();else syncRibbon();});
    document.addEventListener("focusin", event => {
      if (!inEditorChrome(event.target) && !this.doc.contains(event.target) && !materialRoot(event.target)) {
        // Editing the note title is a separate task. Its ribbon actions must not restyle the note body.
        this.resetFontRange(event.target.id === "title");
      } else syncRibbon();
    });
    document.getElementById("note-ribbon").addEventListener("pointerdown",event=>{if(!inEditorChrome(document.activeElement))captureFontRange();},true);
    const finishFormat = root => {
      if (root === this.doc) {this.emit();this.rememberBubbleSelection();this.updateBubble();}
      else root?.dispatchEvent(new Event("input",{bubbles:true}));
      captureFontRange();syncRibbon();
    };
    const restoreRibbonSelection = () => {
      const selection = document.getSelection();
      if (this.composing || document.querySelector("dialog[open]")) return {selection, root:null};
      const live = formattingRoot(selection);
      if (activeIn(live)) return {selection, root:live};
      const material = inEditorChrome(document.activeElement) && fontTarget !== this.doc &&
        fontTarget?.isContentEditable && selectionFits(fontTarget, fontRange);
      const root = material ? fontTarget : noteIsTarget() ? this.doc : null;
      const range = material ? fontRange.cloneRange() : root ? this.restoreNoteRange() ||
        (document.activeElement === this.doc ? this.firstTextRange() : null) : null;
      if (!root || !range) return {selection, root:null};
      root.focus({preventScroll:true});
      selection.removeAllRanges();
      selection.addRange(range);
      this.syncEmptyCaret();
      return {selection, root:activeIn(root) ? formattingRoot(selection) : null};
    };
    const wordParagraphCommand = (root, selection, command, value, scope = ribbon) => {
      const range = selection.getRangeAt(0);
      const targets = [...root.querySelectorAll("[data-word-editable]")].filter(paragraph => range.intersectsNode(paragraph));
      let paragraphSettings;
      if (command === "wordParagraph") {
        const fields = [...scope.querySelectorAll("[data-word-paragraph]")].filter(field => field.value !== "");
        if (fields.some(field => !field.reportValidity())) return;
        paragraphSettings = Object.fromEntries(fields.map(field => {
          const name = field.dataset.wordParagraph;
          return [name, ["pageBreak", "keepNext", "keepLines", "widowControl"].includes(name) ? field.value === "1" : Number(field.value)];
        }));
        fields.forEach(field => { if (field.querySelector?.('option[value=""]') || field.tagName === "INPUT") field.value = ""; });
      }
      const listStyle = {insertUnorderedList: "bullet", insertOrderedList: "decimal", wordList: value}[command];
      const togglingOff = Boolean(listStyle && targets.length && targets.every(paragraph =>
        paragraph.dataset.wordList && JSON.parse(paragraph.dataset.wordList).style === listStyle));
      let listCounter = 0;
      for (const paragraph of targets) {
        const saved = JSON.parse(paragraph.dataset.wordLayout || "{}");
        const list = paragraph.dataset.wordList ? JSON.parse(paragraph.dataset.wordList) : null;
        let update = paragraphSettings || {};
        let preview = update;
        if (command === "wordAlign") update = preview = {align: value};
        if (command === "wordShading") update = preview = {shading: value === "none" ? null : value};
        if (command === "wordBorder") {
          const borders = value === "none" ? {} : JSON.parse(paragraph.dataset.wordBorders || "{}");
          for (const side of value === "none" ? [] : value === "box" ? ["top", "right", "bottom", "left"] : [value]) {
            borders[side] = {style: "solid", width: .5, color: null};
          }
          const actions = value === "none" ? [] : Array.isArray(saved.border) ? saved.border : [];
          update = {border: [...new Set([...actions, value])]};
          preview = {borders};
        }
        if (command === "wordIndent") {
          if (list) {
            const level = Math.max(0, Math.min(8, list.level + Number(value)));
            update = {listLevel: level};
            preview = {list: {...list, level}};
          } else {
            const left = Math.max(0, Math.min(144, (parseFloat(paragraph.style.marginLeft) || 0) + 18 * Number(value)));
            update = preview = {left};
          }
        }
        if (listStyle) {
          const nextStyle = togglingOff || listStyle === "none" ? "none" : listStyle;
          update = {listStyle: nextStyle, listLevel: 0};
          preview = {list: nextStyle === "none" ? null : {level: 0, marker: nextStyle === "bullet" ? "•" : `${++listCounter}.`,
            format: nextStyle === "bullet" ? "bullet" : "decimal", style: nextStyle}};
        }
        if (Object.keys(update).length) {
          paragraph.dataset.wordLayout = JSON.stringify({...saved, ...update});
          applyWordLayout(paragraph, preview);
        }
      }
      layoutWordTabs(root);
      syncRibbon();
    };
    const noteTargets = (root, selection) => {
      const range = selection.getRangeAt(0);
      if(range.collapsed){const block=closestBlock(range.startContainer,root);return block?.matches("p,h1,h2,h3,h4,h5,h6,ul,ol,blockquote")?[block]:[];}
      return [...new Set(selectionRuns(root,range).map(el=>closestBlock(el,root)))].filter(block=>block?.matches("p,h1,h2,h3,h4,h5,h6,ul,ol,blockquote"));
    };
    // Native execCommand can create a list nested inside an existing paragraph (and
    // then the note serializer loses the list marker). Convert real document blocks.
    const convertNoteList = (root,selection,kind,configure,toggle=false) => {
      const range=selection.getRangeAt(0),collapsed=range.collapsed,block=closestBlock(range.startContainer,root);
      if(!block)return;
      const node=range.startContainer.nodeType===3?range.startContainer.parentElement:range.startContainer;
      const existing=node?.closest(kind==="ol"?"ol":"ul:not(.n-todo-list)");
      if(existing&&root.contains(existing)&&!toggle){
        const targets=noteTargets(root,selection).filter(el=>el.matches(kind==="ol"?"ol":"ul:not(.n-todo-list)"));
        (targets.length?targets:[existing]).forEach(configure);return;
      }
      if(collapsed&&block.tagName==="P"&&!block.textContent.replaceAll(CARET_PLACEHOLDER,"")){
        const list=document.createElement(kind),li=document.createElement("li");configure(list);li.append(document.createElement("br"));list.append(li);if(block.dataset.mmParagraph)applyNoteLayout(list,readNoteLayout(block.dataset.mmParagraph));block.replaceWith(list);
        root.focus({preventScroll:true});this.placeCaretAtStart(li);this.syncEmptyCaret();return;
      }
      let offset=0;
      if(collapsed){
        const unit=node?.closest("li")||block;
        if(unit.matches("li")&&unit.querySelector(":scope > ul,:scope > ol"))return;
        const prefix=range.cloneRange();prefix.selectNodeContents(unit);prefix.setEnd(range.startContainer,range.startOffset);offset=prefix.toString().length;
        const target=document.createRange();target.selectNodeContents(unit);selection.removeAllRanges();selection.addRange(target);
      }
      const targetKind=existing&&toggle?"p":kind;
      if(!this.applyBubbleBlock(targetKind)){if(collapsed){selection.removeAllRanges();selection.addRange(range);}return;}
      const convertedRange=selection.getRangeAt(0),converted=selectionRuns(root,convertedRange).map(el=>closestBlock(el,root));
      const selected=[...new Set(converted)].filter(Boolean);
      if(targetKind!=="p")selected.filter(el=>el.tagName.toLowerCase()===kind).forEach(configure);
      if(collapsed&&selected.length){
        const target=selected[0],walk=document.createTreeWalker(target,NodeFilter.SHOW_TEXT);let text,remaining=offset,last=null;
        while((text=walk.nextNode())){last=text;if(remaining<=text.length){const caret=document.createRange();caret.setStart(text,remaining);caret.collapse(true);selection.removeAllRanges();selection.addRange(caret);last=null;break;}remaining-=text.length;}
        if(last){const caret=document.createRange();caret.setStart(last,last.length);caret.collapse(true);selection.removeAllRanges();selection.addRange(caret);}
      }
      this.syncEmptyCaret();
    };
    const noteList=(root,selection,type,toggle=false)=>{
      if(!NOTE_LIST_TYPES.has(type)&&type!=="outline")return;
      const configure=list=>{if(type==="outline"){list.removeAttribute("type");list.dataset.mmOutline="1";for(const nested of list.querySelectorAll("ol")){nested.removeAttribute("type");nested.dataset.mmOutline="1";}}else{list.setAttribute("type",type);delete list.dataset.mmOutline;}};
      convertNoteList(root,selection,"ol",configure,toggle);
    };
    const noteBullet=(root,selection,type,toggle=false)=>{
      if(!NOTE_BULLET_TYPES.has(type))return;
      convertNoteList(root,selection,"ul",list=>list.dataset.mmBullet=type,toggle);
    };
    const noteParagraphCommand = (root, selection, command, value, scope = ribbon) => {
      const targets = noteTargets(root, selection);
      const fields = [...scope.querySelectorAll("[data-word-paragraph]")].filter(field => field.value !== "");
      if (command === "wordParagraph" && fields.some(field => !field.reportValidity())) return;
      for (const block of targets) {
        const old = readNoteLayout(block.dataset.mmParagraph);
        let update = {};
        if (command === "wordAlign") update.align = value;
        if (command === "wordShading") update.shading = value === "none" ? null : value;
        if (command === "wordBorder") update.border = value;
        if (command === "wordIndent") update.left = Math.max(0, Math.min(144, (old.left || 0) + 18 * Number(value)));
        if (command === "wordParagraph") update = Object.fromEntries(fields.map(field => [field.dataset.wordParagraph,
          ["pageBreak", "keepNext", "keepLines", "widowControl"].includes(field.dataset.wordParagraph) ? field.value === "1" : Number(field.value)]));
        applyNoteLayout(block,{...old,...update});
      }
      if (command === "wordParagraph") fields.forEach(field => {if (field.querySelector?.('option[value=""]') || field.tagName === "INPUT") field.value = "";});
    };
    const applyFormat = (command, value, scope = ribbon) => {
      const {selection, root} = restoreRibbonSelection();
      if (command === "findText" || command === "findReplace") {
        const editor = root || (!this.readOnly && this.doc.isConnected && this.doc.getClientRects().length ? this.doc : null);
        if (editor) openDocumentFind(editor, root ? selection.toString() : "");
        return;
      }
      if (!root) return;
      if (root === this.doc && ["noteList", "insertOrderedList", "wordList"].includes(command)) {
        if (command === "wordList" && value === "none") {
          const node=selection.anchorNode?.nodeType===3?selection.anchorNode.parentElement:selection.anchorNode;
          const list=node?.closest("ol,ul:not(.n-todo-list)");if(list){if(list.tagName==="OL")noteList(root,selection,"1",true);else noteBullet(root,selection,"disc",true);}
        } else noteList(root,selection,command === "insertOrderedList" ? "1" : value,command === "insertOrderedList");
        finishFormat(root);return;
      }
      if (root === this.doc && ["noteBullet", "insertUnorderedList"].includes(command)) {
        noteBullet(root,selection,command === "noteBullet" ? value : "disc",command === "insertUnorderedList");finishFormat(root);return;
      }
      if (root === this.doc && command === "noteTable") {
        const rowsField=document.getElementById("note-table-rows"),colsField=document.getElementById("note-table-cols");
        if (!rowsField.reportValidity() || !colsField.reportValidity()) return;
        const rows=Number(rowsField.value),cols=Number(colsField.value);
        if (!Number.isInteger(rows)||!Number.isInteger(cols)||rows<2||rows>12||cols<2||cols>12) return;
        const blank="| "+Array(cols).fill(" ").join(" | ")+" |",separator="| "+Array(cols).fill("---").join(" | ")+" |";
        const template=document.createElement("template");template.innerHTML=markdownToDocHtml([blank,separator,...Array(rows-1).fill(blank)].join("\n"));
        const table=template.content.firstElementChild,block=closestBlock(selection.anchorNode,root);
        if (!table?.matches(".n-table-wrap")) return;
        if (block?.tagName==="P" && !block.textContent) block.replaceWith(table);
        else if (block) block.after(table);else root.append(table);
        addContinuation(table);root.focus({preventScroll:true});this.placeCaretAtStart(table.querySelector("th"));finishFormat(root);return;
      }
      if (root === this.doc && ["wordAlign", "wordParagraph", "wordShading", "wordBorder", "wordIndent"].includes(command)) {
        noteParagraphCommand(root,selection,command,value,scope); finishFormat(root); return;
      }
      if (root === this.doc && command === "noteSort") {
        const blocks = noteTargets(root,selection);
        if (blocks.length > 1 && blocks.every(block => block.tagName === "P")) {
          const placeholder = document.createComment("sort");blocks[0].before(placeholder);
          for (const block of blocks.sort((a,b)=>a.textContent.localeCompare(b.textContent,undefined,{numeric:true}) * (value === "desc" ? -1 : 1))) placeholder.before(block);
          placeholder.remove();finishFormat(root);
        }
        return;
      }
      if (root.dataset.attachmentEditor === "word" && ["wordAlign", "wordParagraph", "wordBorder", "wordShading", "wordList", "wordIndent", "insertUnorderedList", "insertOrderedList"].includes(command)) {
        wordParagraphCommand(root, selection, command, value, scope);
        return;
      }
      if (command === "wordMarks") {
        root.classList.toggle("show-word-marks");
        syncRibbon();
        return;
      }
      if (root===this.doc && ["bold","italic","underline","strikeThrough","subscript","superscript"].includes(command)) {
        toggleSemanticStyle(root,selection,command);finishFormat(root);return;
      }
      if (command === "highlight" || command === "clearHighlight") {
        const tone = command === "clearHighlight" ? null : value || "yellow";
        if (selection.isCollapsed) {
          const node = selection.anchorNode;
          const marked = (node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement).closest("mark");
          startInlineAtCaret(root, selection, "highlight", (marked?.dataset.hl || (marked && "yellow")) === tone ? null : tone);
        } else applyInlineStyle(root, selection, "highlight", tone);
      } else if (command === "textCase") {
        let boundary = true;
        transformSelectedText(root, selection, text => {
          if (value === "upper") return text.toLocaleUpperCase();
          if (value === "lower") return text.toLocaleLowerCase();
          if (value === "toggle") return Array.from(text, char => char === char.toLocaleUpperCase() ? char.toLocaleLowerCase() : char.toLocaleUpperCase()).join("");
          return Array.from(text, char => {
            if (!/\p{L}/u.test(char)) {
              if (value === "title" ? /[\s\-–—/]/.test(char) : /[.!?\n]/.test(char)) boundary = true;
              return char;
            }
            const next = boundary ? char.toLocaleUpperCase() : char.toLocaleLowerCase();
            boundary = false;
            return next;
          }).join("");
        });
      } else if (command === "fontStep") {
        const size = Number(selectionFontSize(root, selection)) || materialStyle(selection)?.size || 12;
        const larger = Number(value) > 0;
        const next = larger ? FONT_SIZE_POINTS.find(point => point > size) : FONT_SIZE_POINTS.findLast(point => point < size);
        if (next === undefined) return;
        if (selection.isCollapsed) startSizeAtCaret(root, selection, next);
        else applyInlineStyle(root, selection, "size", next);
      } else if (command === "removeFormat") {
        for (const type of ["size", "highlight", ...(root === this.doc ? ["color", "font", "bold", "italic", "underline", "strikeThrough", "subscript", "superscript"] : [])]) {
          if (selection.isCollapsed) {
            const anchor = selection.anchorNode;
            if (inlineSelectionState(root,selection.getRangeAt(0))[type]) {
              startInlineAtCaret(root, selection, type, null);
            }
          } else applyInlineStyle(root, selection, type, null);
        }
        if(root!==this.doc)document.execCommand("removeFormat");
      } else if (command === "color") {
        const color = textColor(value);
        if (!color) return;
        if (root !== this.doc) document.execCommand("foreColor", false, color);
        else if (selection.isCollapsed) startInlineAtCaret(root, selection, "color", color);
        else applyInlineStyle(root, selection, "color", color);
      } else if (["copyStyle", "pasteStyle", "headingStyle", "bodyStyle"].includes(command)) {
        if (command === "copyStyle") {
          const state=inlineSelectionState(root,selection.getRangeAt(0));
          const style = root===this.doc?{font:state.font==="mixed"?null:state.font,color:state.color==="mixed"?null:state.color,size:Number(selectionFontSize(root,selection))||12,bold:state.bold===true,italic:state.italic===true,underline:state.underline===true,strike:state.strikeThrough===true,highlight:state.highlight==="mixed"?null:state.highlight}:materialStyle(selection);
          const name = styleName.value.trim() || `Saved style ${presets.length + 1}`;
          if (!style) return;
          const named = presets.findIndex(item => item.name === name);
          if (named >= 0) presets[named] = {name, style};
          else presets.push({name, style});
          try {
            localStorage.setItem(stylesKey, JSON.stringify(presets));
            styleStatus.textContent = `${name} saved`;
          } catch { styleStatus.textContent = `${name} saved for this session`; }
          styleName.value = "";
          renderPresets();
          return;
        }
        const preset = command === "pasteStyle" ? presets[Number(value)]?.style :
          {color: root===this.doc?null:"#202828", size: command === "headingStyle" ? 22 : 12, bold: command === "headingStyle",
            italic: false, underline: false, strike: false, highlight: null};
        if (!preset) return;
        if(root===this.doc){
          const state=inlineSelectionState(root,selection.getRangeAt(0));
          const apply=(type,value)=>{if(selection.isCollapsed){if(value!==null||state[type])startInlineAtCaret(root,selection,type,value);}else applyInlineStyle(root,selection,type,value,false);};
          for(const [key,command] of Object.entries({bold:"bold",italic:"italic",underline:"underline",strike:"strikeThrough"}))apply(command,preset[key]?true:null);
          if(NOTE_FONTS.includes(preset.font))apply("font",preset.font);else apply("font",null);
          apply("color",textColor(preset.color)||null);if(FONT_SIZE_POINTS.includes(Number(preset.size)))apply("size",Number(preset.size));
          apply("highlight",preset.highlight||null);styleStatus.textContent="Style applied";finishFormat(root);return;
        }
        if (textColor(preset.color)) document.execCommand("foreColor", false, preset.color);
        if (root.dataset.attachmentEditor === "word" && typeof preset.font === "string" && /^[\p{L}\p{N}_ .-]{1,80}$/u.test(preset.font)) {
          document.execCommand("fontName", false, preset.font);
        }
        for (const [style, name] of Object.entries({bold: "bold", italic: "italic", underline: "underline", strike: "strikeThrough"})) {
          if (typeof preset[style] === "boolean" && document.queryCommandState(name) !== preset[style]) document.execCommand(name);
        }
        if (Number.isFinite(preset.size)) {
          if (selection.isCollapsed) startSizeAtCaret(root, selection, preset.size);
          else applyInlineStyle(root, selection, "size", preset.size);
        }
        if (materialStyle(selection)?.highlight !== preset.highlight) {
          applyInlineStyle(root, selection, "highlight", preset.highlight || null);
        }
        styleStatus.textContent = "Style applied";
      } else document.execCommand(command);
      finishFormat(root);
    };
    document.addEventListener("keydown", event => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "f") return;
      if (document.querySelector("dialog[open]")) return;
      const active = document.activeElement;
      const current = document.querySelector(".mm-document-find");
      if (current) {event.preventDefault();event.stopPropagation();const input=current.querySelector("input");input.focus({preventScroll:true});input.select();return;}
      if (active?.matches("input,textarea,select") && !inEditorChrome(active)) return;
      const selection = window.getSelection(), root = formattingRoot(selection) || materialRoot(active);
      const editor = root || (!this.readOnly && this.doc.getClientRects().length ? this.doc : null);
      if (!editor?.getClientRects().length) return;
      event.preventDefault();event.stopPropagation();openDocumentFind(editor,root && selection?.rangeCount ? selection.toString() : "");
    }, true);
    ribbon.addEventListener("pointerdown", event => {
      if (event.target.closest("[data-note-format]")) event.preventDefault();
    });
    const handleRibbonClick = event => {
      const control = event.target.closest("[data-note-format]");
      if (!control || control.disabled) return;
      applyFormat(control.dataset.noteFormat, control.dataset.value, control.closest(".material-popover") || ribbon);
      if (control.dataset.noteFormat !== "copyStyle") closeMenus();
    };
    ribbon.addEventListener("click",handleRibbonClick);
    for (const extraRibbon of [document.getElementById("ribbon-insert"), document.getElementById("ribbon-layout")]) {
      extraRibbon?.addEventListener("pointerdown",event=>{
        if(event.target.closest("summary") && !inEditorChrome(document.activeElement)) captureFontRange();
        if(event.target.closest("[data-note-format]"))event.preventDefault();
      });
      extraRibbon?.addEventListener("click",handleRibbonClick);
    }
    // The note view settings do not rewrite the document; keep them separate from stored paragraph formatting.
    const zoom=document.getElementById("note-view-zoom");
    const applyZoom=()=>{const scale=Math.max(.75,Math.min(2,Number(zoom.value)||1));this.doc.style.zoom=scale;this.syncEmptyCaret();try{localStorage.setItem("memorymap-note-zoom",String(scale));}catch{}};
    if (zoom) {try{const saved=localStorage.getItem("memorymap-note-zoom");if([...zoom.options].some(o=>o.value===saved))zoom.value=saved;}catch{} applyZoom();zoom.addEventListener("change",applyZoom);}
    for (const control of document.querySelectorAll("[data-note-view-toggle]")) {
      const name=control.dataset.noteViewToggle,apply=on=>{this.doc.classList.toggle(`note-view-${name}`,on);control.setAttribute("aria-pressed",String(on));};
      let on=false;try{on=localStorage.getItem(`memorymap-note-view-${name}`)==="1";}catch{} apply(on);
      control.addEventListener("click",()=>{const next=control.getAttribute("aria-pressed")!=="true";apply(next);try{localStorage.setItem(`memorymap-note-view-${name}`,next?"1":"0");}catch{}});
    }
    document.getElementById("note-view-outline")?.addEventListener("click",()=>{
      const control=document.getElementById("note-view-outline");
      const existing=document.getElementById("mm-note-outline");
      if (existing) {existing.remove();control.setAttribute("aria-expanded","false");return;}
      control.setAttribute("aria-expanded","true");
      const panel=document.createElement("section");panel.id="mm-note-outline";panel.className="mm-note-outline";panel.setAttribute("aria-label","Note navigation");
      const header=document.createElement("header");header.textContent="Navigation";const close=document.createElement("button");close.type="button";close.textContent="×";close.setAttribute("aria-label","Close navigation");header.append(close);panel.append(header);
      const nav=document.createElement("nav"),headings=[...this.doc.querySelectorAll(":scope > h1,:scope > h2,:scope > h3,:scope > h4,:scope > h5,:scope > h6")];
      if (!headings.length) nav.textContent="Add headings to navigate this note.";
      for (const heading of headings) {const button=document.createElement("button");button.type="button";button.textContent=heading.textContent;button.style.paddingInlineStart=`${(Number(heading.tagName[1])-1)*9+8}px`;button.addEventListener("click",()=>{if(heading.isConnected){heading.scrollIntoView({block:"center"});this.doc.focus({preventScroll:true});this.placeCaretAtStart(heading);}});nav.append(button);}
      close.addEventListener("click",()=>{panel.remove();control.setAttribute("aria-expanded","false");});panel.append(nav);document.body.append(panel);
    });
    styleName.addEventListener("keydown", event => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      applyFormat("copyStyle");
    });
    document.getElementById("material-color").addEventListener("change", event => {
      applyFormat("color", event.target.value);
      closeMenus();
    });
    fontPick?.addEventListener("change", () => {
      const raw=fontPick.value;if(!raw||raw==="mixed")return;
      const value=raw==="default"?null:Number(raw);if(value!==null&&!FONT_SIZE_POINTS.includes(value))return;
      const {root,selection}=restoreRibbonSelection();if(!root)return;
      const changed=selection.isCollapsed?startSizeAtCaret(root,selection,value):applyInlineStyle(root,selection,"size",value);
      if(changed)finishFormat(root);else syncRibbon();
    });
    const blockPick=this.bubble.querySelector(".bubble-block-pick");
    blockPick?.addEventListener("change",()=>{
      const value=blockPick.value;if(this.readOnly||!value||!this.restoreBubbleSelection())return;
      if(TOOL_IDS.has(value)){this.insertTool(value,window.getSelection().getRangeAt(0).cloneRange(),window.getSelection().toString());blockPick.value="";this.bubble.hidden=true;return;}
      const changed=this.applyBubbleBlock(value);if(!changed){this.updateBubble();return;}this.emit();this.rememberBubbleSelection();this.syncRibbonState?.();this.updateBubble();
    });
  }

  moveListItem(item, outdent, sel) {
    const {anchorNode, anchorOffset} = sel;
    const list = item.parentElement;
    if (outdent) {
      const parentItem = list.parentElement?.closest("li");
      if (!parentItem || !this.doc.contains(parentItem)) return false;
      const following = [];
      for (let next = item.nextElementSibling; next; next = next.nextElementSibling) following.push(next);
      if (following.length) {
        const sub = list.cloneNode(false);
        sub.removeAttribute("start");
        following.forEach(node => sub.append(node));
        item.append(sub);
      }
      parentItem.after(item);
      if (!list.children.length) list.remove();
    } else {
      const previous = item.previousElementSibling;
      if (!previous || previous.tagName !== "LI") return false;
      let sub = Array.from(previous.children).findLast(child => child.matches("ul, ol"));
      if (!sub) {
        sub = this.doc.ownerDocument.createElement(list.tagName.toLowerCase());
        if (list.hasAttribute("type")) sub.setAttribute("type",list.getAttribute("type"));
        if (list.dataset.mmOutline) sub.dataset.mmOutline="1";
        if (list.dataset.mmBullet) sub.dataset.mmBullet=list.dataset.mmBullet;
        previous.append(sub);
      }
      sub.append(item);
    }
    if (anchorNode && item.contains(anchorNode)) {
      const range = document.createRange();
      range.setStart(anchorNode, anchorOffset);range.collapse(true);
      sel.removeAllRanges();sel.addRange(range);
    }
    return true;
  }

  rememberBubbleSelection() {
    const sel = window.getSelection();
    if (sel?.rangeCount && !sel.isCollapsed && this.doc.contains(sel.getRangeAt(0).startContainer) && this.doc.contains(sel.getRangeAt(0).endContainer)) {
      this.bubbleRange = sel.getRangeAt(0).cloneRange();
    } else if(document.activeElement===this.doc) this.bubbleRange=null;
  }

  restoreBubbleSelection() {
    const range = this.bubbleRange?.cloneRange();
    if (this.readOnly||!range||range.collapsed||!this.doc.contains(range.startContainer)||!this.doc.contains(range.endContainer)) return false;
    this.doc.focus({preventScroll: true});
    const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range);return true;
  }

  // </> in the bubble bar: turn the selected text into a real code block (like the slash menu does),
  // keeping any text before/after the selection as normal paragraphs. Returns false when the selection
  // sits somewhere a block cannot replace (lists, tables, existing code), so the caller can fall back.
  setSpellcheck(on) {
    this.doc.spellcheck = on;
    if (on) this.doc.lang = "en";
    else this.doc.removeAttribute("lang");
  }

  selectionToCodeBlock() {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || sel.isCollapsed) return false;
    const range = sel.getRangeAt(0);
    const first = closestBlock(range.startContainer, this.doc);
    const last = closestBlock(range.endContainer, this.doc);
    const plain = /^(P|H[1-6]|BLOCKQUOTE|DIV)$/;
    if (!first || !last || !plain.test(first.tagName) || !plain.test(last.tagName)) return false;
    for (let node = first; ; node = node.nextElementSibling) {
      if (!node || node.classList.contains("n-code-box") || !plain.test(node.tagName)) return false;
      if (node === last) break;
    }
    const fragment = range.cloneContents();
    fragment.querySelectorAll("br").forEach(br => br.replaceWith("\n"));
    const lines = [...fragment.querySelectorAll("p, h1, h2, h3, h4, h5, h6, blockquote, div")]
      .filter(element => !element.querySelector("p, h1, h2, h3, h4, h5, h6, blockquote, div"));
    const text = (lines.length > 1 ? lines.map(element => element.textContent).join("\n") : fragment.textContent)
      .replace(/\u00a0/g, " ").replace(/^\n+|\n+$/g, "");
    if (!text.trim()) return false;
    const leftover = (from, to, source) => {
      const part = document.createRange();
      part.setStart(from[0], from[1]);
      part.setEnd(to[0], to[1]);
      const element = document.createElement(source.tagName.toLowerCase() === "div" ? "p" : source.tagName.toLowerCase());
      element.append(part.cloneContents());
      return element.textContent.trim() ? element : null;
    };
    const beforeEl = leftover([first, 0], [range.startContainer, range.startOffset], first);
    const afterEl = leftover([range.endContainer, range.endOffset], [last, last.childNodes.length], last);
    const holder = document.createElement("template");
    holder.innerHTML = buildCodeCardHtml("", text);
    const card = holder.content.firstElementChild;
    const replaced = [];
    for (let node = first; ; node = node.nextElementSibling) {
      replaced.push(node);
      if (node === last) break;
    }
    first.before(...[beforeEl, card, afterEl].filter(Boolean));
    replaced.forEach(node => node.remove());
    sel.removeAllRanges();
    this.placeCaretAtEnd(card.querySelector("code"));
    return true;
  }

  wrapSelectionAsLink() {
    const sel=window.getSelection();if(!sel?.rangeCount||sel.isCollapsed)return;
    const range=sel.getRangeAt(0).cloneRange();if(!this.doc.contains(range.startContainer)||!this.doc.contains(range.endContainer))return;
    const state=inlineSelectionState(this.doc,range);
    if(state.link===true){
      const nodes=[];const walker=document.createTreeWalker(this.doc,4);
      for(let node;(node=walker.nextNode());){if(!node.parentElement?.closest("a.notion-link")||!range.intersectsNode(node))continue;const a=node===range.startContainer?range.startOffset:0,b=node===range.endContainer?range.endOffset:node.length;if(b>a)nodes.push({node,a,b});}
      const changed=[];for(const {node,a,b} of nodes.reverse()){let text=node;if(b<text.length)text.splitText(b);if(a)text=text.splitText(a);let link;while((link=text.parentElement?.closest("a.notion-link"))&&this.doc.contains(link))removeTextStyle(text,link);changed.unshift(text);}
      if(changed.length){const r=document.createRange();r.setStart(changed[0],0);r.setEnd(changed.at(-1),changed.at(-1).length);sel.removeAllRanges();sel.addRange(r);}return;
    }
    const text=range.toString();if(!text.trim()||state.link==="mixed"||state.wiki===true||state.wiki==="mixed")return;
    if(closestBlock(range.startContainer,this.doc)!==closestBlock(range.endContainer,this.doc))return;
    const url=window.prompt("Enter a link address (https://…)",/^https?:\/\//i.test(text)?text:"https://");if(!url||!/^https?:\/\//i.test(url.trim()))return;
    if(!this.doc.contains(range.startContainer)||!this.doc.contains(range.endContainer))return;
    const link=document.createElement("a");link.href=url.trim();link.dataset.href=url.trim();link.className="notion-link";link.target="_blank";link.rel="noopener noreferrer";
    link.append(range.extractContents());range.insertNode(link);const r=document.createRange();r.selectNodeContents(link);sel.removeAllRanges();sel.addRange(r);
  }

  wrapSelectionAsWiki() {
    const sel=window.getSelection();if(!sel?.rangeCount||sel.isCollapsed)return;
    const range=sel.getRangeAt(0).cloneRange();if(!this.doc.contains(range.startContainer)||!this.doc.contains(range.endContainer))return;
    const state=inlineSelectionState(this.doc,range);
    if(state.wiki===true){const chips=[...this.doc.querySelectorAll(".wiki-chip")].filter(chip=>range.intersectsNode(chip));const changed=chips.map(chip=>{const text=document.createTextNode(chip.textContent);chip.replaceWith(text);return text;});if(changed.length){const r=document.createRange();r.setStart(changed[0],0);r.setEnd(changed.at(-1),changed.at(-1).length);sel.removeAllRanges();sel.addRange(r);}return;}
    if(state.wiki==="mixed"||state.link===true||state.link==="mixed"||closestBlock(range.startContainer,this.doc)!==closestBlock(range.endContainer,this.doc))return;
    const text=range.toString();if(!text.trim()||/[\[\]\n|]/.test(text))return;
    const chip=document.createElement("span");chip.className="wiki-chip";chip.contentEditable="false";chip.dataset.wiki=text.trim();chip.textContent=text;
    range.deleteContents();range.insertNode(chip);const r=document.createRange();r.selectNode(chip);sel.removeAllRanges();sel.addRange(r);
  }

  toggleInlineWrap(tagName, dataset = {}) {
    const sel = window.getSelection();
    if (tagName === "mark") { applyInlineStyle(this.doc, sel, "highlight", dataset.hl || "yellow"); return; }
    if (!sel || !sel.rangeCount || sel.isCollapsed) return;
    const range = sel.getRangeAt(0);
    const parentTag = range.commonAncestorContainer.nodeType === Node.TEXT_NODE
      ? range.commonAncestorContainer.parentElement
      : range.commonAncestorContainer;
    const existing = parentTag?.closest?.(tagName);
    if (existing && this.doc.contains(existing)) {
      const sameTone = !dataset.hl || existing.dataset.hl === dataset.hl;
      if (sameTone) {
        const text = document.createTextNode(existing.textContent);
        existing.replaceWith(text);
        const r = document.createRange();
        r.selectNodeContents(text);
        sel.removeAllRanges();
        sel.addRange(r);
        return;
      }
      Object.assign(existing.dataset, dataset);
      return;
    }
    const el = document.createElement(tagName);
    Object.assign(el.dataset, dataset);
    el.textContent = sel.toString();
    range.deleteContents();
    range.insertNode(el);
    const r = document.createRange();
    r.selectNodeContents(el);
    sel.removeAllRanges();
    sel.addRange(r);
  }

  /** Block-level operations deliberately affect only the selected paragraphs/list items. */
  applyBubbleBlock(kind) {
    const selection=window.getSelection();if(!selection?.rangeCount||selection.isCollapsed||this.readOnly)return false;
    const range=selection.getRangeAt(0).cloneRange();if(!this.doc.contains(range.startContainer)||!this.doc.contains(range.endContainer))return false;
    if(kind==="code")return this.selectionToCodeBlock();
    const runs=selectionRuns(this.doc,range),blocks=[...new Set(runs.map(el=>closestBlock(el,this.doc)))].filter(Boolean);
    if(!blocks.length)return false;
    const first=blocks[0],last=blocks.at(-1);
    if(kind==="table"||kind==="hr"){
      const template=document.createElement("template");template.innerHTML=kind==="hr"?"<hr>":markdownToDocHtml("| Column 1 | Column 2 |\n| --- | --- |\n|  |  |");
      const inserted=template.content.firstElementChild;last.after(inserted);addContinuation(inserted);
      this.doc.focus({preventScroll:true});this.placeCaretAtStart(kind==="table"?inserted.querySelector("td"):inserted.nextElementSibling);return true;
    }
    if(!["p","h1","h2","h3","blockquote","todo","ul","ol","callout","toggle"].includes(kind))return false;
    // Existing complex objects (tables, drawings, code, attachments) are not destructively converted.
    if(blocks.some(block=>!block.matches("p,h1,h2,h3,h4,h5,h6,blockquote,ul,ol,details.n-toggle")))return false;
    const selected=[];
    for(const block of blocks){
      if(block.matches("ul,ol")){
        const items=[...block.querySelectorAll(":scope > li")].filter(li=>runs.some(el=>li.contains(el)));
        // Retain nested lists. Changing the type of an item that owns a nested list is not a safe flat conversion.
        if(items.some(li=>li.querySelector(":scope > ul,:scope > ol")))return false;
        for(const item of items)selected.push({block,item});
      }else selected.push({block,item:null});
    }
    if(!selected.length)return false;
    const allTodo=selected.every(({item})=>item?.classList.contains("n-todo"));
    if(kind==="todo"&&allTodo)kind="p";
    const isList=["todo","ul","ol"].includes(kind),output=[];
    const selectOutput=()=>{
      const r=document.createRange();r.setStartBefore(output[0]);r.setEndAfter(output.at(-1));selection.removeAllRanges();selection.addRange(r);
    };
    function splitLines(el){
      // BR-separated lines are actual logical task lines. Clone their inline formatting.
      const all=[...el.querySelectorAll("br")].filter(br=>!br.closest("[contenteditable=false]"));
      if(!all.length){const fragment=document.createDocumentFragment();while(el.firstChild)fragment.append(el.firstChild);return [fragment];}
      const pieces=[];let start=[el,0];
      for(const br of all){const part=document.createRange();part.setStart(...start);part.setEndBefore(br);pieces.push(part.cloneContents());const parent=br.parentNode;start=[parent,[...parent.childNodes].indexOf(br)+1];}
      const part=document.createRange();part.setStart(...start);part.setEnd(el,el.childNodes.length);pieces.push(part.cloneContents());
      return pieces.filter(f=>f.textContent.trim()||f.querySelector(".wiki-chip,img"));
    }
    const converted=(fragments,layout,checked=false)=>{
      if(isList){const list=document.createElement(kind==="ol"?"ol":"ul");if(kind==="todo")list.className="n-todo-list";
        for(const fragment of fragments){const li=document.createElement("li");if(kind==="todo"){li.className="n-todo"+(checked?" is-done":"");const cb=document.createElement("input");cb.type="checkbox";cb.contentEditable="false";cb.checked=checked;const span=document.createElement("span");span.append(fragment);if(!span.textContent && !span.childNodes.length)span.append(document.createElement("br"));li.append(cb,span);}else li.append(fragment);if(!li.textContent && kind!=="todo")li.append(document.createElement("br"));list.append(li);}
        if(layout)applyNoteLayout(list,readNoteLayout(layout));return list;
      }
      const element=document.createElement(kind==="callout"?"blockquote":kind==="toggle"?"details":kind);
      const fragment=fragments[0]||document.createDocumentFragment();
      if(kind==="toggle"){element.className="n-toggle";element.open=true;const summary=document.createElement("summary");summary.append(fragment);if(!summary.textContent)summary.textContent="Section";const del=document.createElement("button");del.type="button";del.className="n-block-del";del.dataset.bact="delete";del.contentEditable="false";del.title="Delete block";del.setAttribute("aria-label","Delete block");del.textContent="×";const inner=document.createElement("div");inner.className="n-toggle-inner";inner.append(document.createElement("br"));element.append(summary,del,inner);}
      else {element.append(fragment);if(kind==="callout"){element.className="n-callout";element.dataset.callout="note";}if(!element.hasChildNodes())element.append(document.createElement("br"));if(layout)applyNoteLayout(element,readNoteLayout(layout));}
      return element;
    };
    for(const block of blocks){
      if(block.matches("ul,ol")){
        const items=[...block.querySelectorAll(":scope > li")],chosen=new Set(selected.filter(row=>row.block===block).map(row=>row.item));
        const anchor=document.createComment("block conversion");block.before(anchor);let remaining=null;
        for(const [index,item] of items.entries()){
          if(!chosen.has(item)){if(!remaining){remaining=block.cloneNode(false);if(block.tagName==="OL")remaining.start=(Number(block.getAttribute("start"))||1)+index;anchor.before(remaining);}remaining.append(item);continue;}
          remaining=null;const checked=item.querySelector(":scope > input")?.checked||false;
          const body=item.classList.contains("n-todo")?item.querySelector(":scope > span"):item;
          if(!body)continue;const fragments=isList?splitLines(body):(()=>{const f=document.createDocumentFragment();while(body.firstChild)f.append(body.firstChild);return [f];})();
          const next=converted(fragments,block.dataset.mmParagraph,checked);anchor.before(next);output.push(next);
        }
        block.remove();anchor.remove();
      }else {
        if(block.matches("details.n-toggle")&&kind!=="toggle"){
          // Preserve both the summary and hidden body when converting a disclosure.
          const summary=block.querySelector("summary"),inner=block.querySelector(".n-toggle-inner"),plain=document.createElement("p");if(summary)plain.append(...summary.childNodes);if(inner?.textContent.trim()){plain.append(document.createElement("br"),...inner.childNodes);}block.replaceWith(plain);
          const fragments=isList?splitLines(plain):(()=>{const f=document.createDocumentFragment();while(plain.firstChild)f.append(plain.firstChild);return [f];})();const next=converted(fragments,block.dataset.mmParagraph);plain.replaceWith(next);output.push(next);
        }else if(block.matches("details.n-toggle")&&kind==="toggle")output.push(block);
        else {
          // A partial selection of a BR-separated paragraph becomes only the selected task lines.
          // All unselected text is preserved, and ordinary paragraph operations apply to the whole paragraph.
          let next;
          if(isList&&block.querySelector("br")){
            const brs=[...block.querySelectorAll("br")],lines=[];let start=[block,0];
            for(const br of brs){const rr=document.createRange();rr.setStart(...start);rr.setEndBefore(br);lines.push(rr);start=[br.parentNode,[...br.parentNode.childNodes].indexOf(br)+1];}
            const rr=document.createRange();rr.setStart(...start);rr.setEnd(block,block.childNodes.length);lines.push(rr);
            // compareBoundaryPoints conventions vary in naming; use points on cloned ranges for exact overlap.
            const overlap=lines.map(rr=>{const a=rr.cloneRange();a.collapse(true);const z=rr.cloneRange();z.collapse(false);const rs=range.cloneRange();rs.collapse(true);const re=range.cloneRange();re.collapse(false);return rr.toString().trim()&&a.compareBoundaryPoints(Range.START_TO_START,re)<0&&z.compareBoundaryPoints(Range.START_TO_START,rs)>0;});
            if(overlap.some(Boolean)&&!overlap.every(Boolean)){
              let pieces=[],previous=null;const flush=()=>{if(!pieces.length)return;if(previous){const el=converted(pieces,block.dataset.mmParagraph);block.before(el);output.push(el);}else{const el=document.createElement(block.tagName.toLowerCase());pieces.forEach((piece,i)=>{if(i)el.append(document.createElement("br"));el.append(piece);});if(block.dataset.mmParagraph)applyNoteLayout(el,readNoteLayout(block.dataset.mmParagraph));block.before(el);}pieces=[];};
              lines.forEach((line,i)=>{const current=!!overlap[i];if(previous!==null&&previous!==current)flush();previous=current;pieces.push(line.cloneContents());});flush();block.remove();continue;
            }
          }
          const fragments=isList?splitLines(block):(()=>{const f=document.createDocumentFragment();while(block.firstChild)f.append(block.firstChild);return [f];})();
          next=converted(fragments,block.dataset.mmParagraph);block.replaceWith(next);output.push(next);
        }
      }
    }
    if(!output.length)return false;
    // Merge only new adjacent lists of the same kind; never merge with unrelated existing lists.
    for(let i=1;i<output.length;i++){const a=output[i-1],b=output[i];if(a.matches("ol,ul")&&b.tagName===a.tagName&&a.className===b.className&&a.dataset.mmParagraph===b.dataset.mmParagraph&&a.nextElementSibling===b){a.append(...b.childNodes);b.remove();output.splice(i--,1);}}
    this.doc.focus({preventScroll:true});selectOutput();return true;
  }

  syncBubbleState(range){
    const state=inlineSelectionState(this.doc,range),runs=selectionRuns(this.doc,range);
    const pressed=(button,value)=>{button.setAttribute("aria-pressed",value==="mixed"?"mixed":String(!!value));};
    for(const button of this.bubble.querySelectorAll("[data-cmd]")){
      const cmd=button.dataset.cmd;if(cmd.startsWith("mark"))pressed(button,state.highlight==="mixed"?"mixed":state.highlight===(cmd==="mark"?"yellow":cmd.slice(5)));
      else if(cmd==="wiki"||cmd==="link"){pressed(button,state[cmd]);button.title=state[cmd]===true?(cmd==="wiki"?"Remove note link":"Remove external link"):cmd==="wiki"?"Link to a note":"Add external link";}
      else if(cmd==="todo"){const values=runs.map(el=>!!el.closest(".n-todo"));pressed(button,values.every(Boolean)?true:values.some(Boolean)?"mixed":false);}
    }
    const blockPick=this.bubble.querySelector(".bubble-block-pick");
    const types=[...new Set(runs.map(el=>el.closest(".n-todo")?"todo":el.closest("ol")?"ol":el.closest("ul")?"ul":closestBlock(el,this.doc)?.matches(".n-callout")?"callout":closestBlock(el,this.doc)?.matches("details.n-toggle")?"toggle":closestBlock(el,this.doc)?.matches(".n-table-wrap")?"table":closestBlock(el,this.doc)?.matches(".n-code-box")?"code":closestBlock(el,this.doc)?.tagName.toLowerCase()))];
    const type=types.length===1&&[...blockPick.options].some(o=>o.value===types[0])?types[0]:"";
    if(document.activeElement!==blockPick)blockPick.value=type;
    blockPick.title=type?`Block type: ${blockPick.selectedOptions[0]?.textContent||type}`:"Change block type (mixed selection)";
    const sizes=[...new Set(runs.map(el=>(el.closest('[data-mm-size]')?.dataset.mmSize||String(Math.round(parseFloat(getComputedStyle(el).fontSize)*7.5)/10))))];
    const info=this.bubble.querySelector(".bubble-selection-info");
    if(info){const marks=[sizes.length===1?`${sizes[0]} pt`:sizes.length>1?"Mixed sizes":"",state.font==="mixed"?"Mixed fonts":state.font,...["bold","italic","underline","strikeThrough","subscript","superscript"].filter(k=>state[k]===true).map(k=>({bold:"Bold",italic:"Italic",underline:"Underline",strikeThrough:"Strike",subscript:"Subscript",superscript:"Superscript"}[k]))].filter(Boolean);info.textContent=marks.join(" · ");info.title=info.textContent;info.hidden=!marks.length;}
  }

  updateBubble() {
    if (this.bubble.contains(document.activeElement) && document.activeElement?.tagName === "SELECT") return;
    if (this.readOnly || this.isMouseSelecting) { this.bubble.hidden = true; return; }
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount || !this.doc.contains(sel.anchorNode) || !this.doc.contains(sel.focusNode)) {
      this.bubble.hidden = true;
      return;
    }
    if (!sel.toString().trim() || closestBlock(sel.anchorNode,this.doc)?.matches(".n-flashcard,.n-inline-module,.n-calculation")) { this.bubble.hidden = true; return; }
    this.rememberBubbleSelection();
    let rect=sel.getRangeAt(0).getBoundingClientRect();
    if(!rect.width){const selected=selectionRuns(this.doc,sel.getRangeAt(0));rect=selected[0]?.getBoundingClientRect()||rect;}
    if (!rect.width) { this.bubble.hidden = true; return; }
    this.bubble.hidden = false;
    this.syncBubbleState(sel.getRangeAt(0));
    const barW = this.bubble.offsetWidth || 360;
    const left = Math.max(12, Math.min(window.innerWidth - barW - 12, rect.left + rect.width / 2 - barW / 2));
    const top = Math.max(12, rect.top - (this.bubble.offsetHeight || 38) - 8);
    this.bubble.style.left = `${left}px`;
    this.bubble.style.top = `${top}px`;
  }

  codeIsReady(box, source, language) {
    const check = this.codeChecks.get(box);
    return Boolean(check?.runnable && check.source === source && check.language === language);
  }

  refreshCodeChecks() {
    for (const box of this.doc.querySelectorAll(".n-code-box")) {
      const source = readEditableCode(box.querySelector(".n-code code"));
      const language = detectLanguage(source, box.dataset.lang);
      const previous = this.codeChecks.get(box);
      if (previous?.source === source && previous.language === language) continue;
      clearTimeout(previous?.timer);
      previous?.controller?.abort();

      const run = box.querySelector('[data-cact="run"]');
      const title = box.querySelector(".n-code-title");
      run.hidden = true;
      title.removeAttribute("title");
      const entry = {source, language, runnable: false};
      this.codeChecks.set(box, entry);
      if (!this.runCode || !this.checkCode || !canRunLanguage(language) || !source.trim()
          || new TextEncoder().encode(source).length > 16_384) continue;

      entry.timer = setTimeout(async () => {
        if (!box.isConnected || this.codeChecks.get(box) !== entry) return;
        entry.controller = new AbortController();
        try {
          const result = await this.checkCode(language, source, entry.controller.signal);
          if (!box.isConnected || this.codeChecks.get(box) !== entry) return;
          entry.runnable = result.runnable === true;
          run.hidden = !entry.runnable;
          if (result.reason) title.title = result.reason;
        } catch (error) {
          if (box.isConnected && this.codeChecks.get(box) === entry && error.name !== "AbortError") {
            title.title = "Could not check this code.";
          }
        }
      }, 175);
    }
  }

  async runSnippet(box, button, source, language) {
    if (this.codeRuns.has(box) || !source.trim()) return;
    const token = {};
    this.codeRuns.set(box, token);
    const output = box.querySelector(".n-code-output");
    button.disabled = true;
    button.textContent = "Running…";
    output.hidden = false;
    output.classList.remove("is-error");
    output.textContent = "Running…";
    try {
      const result = await this.runCode(language, source);
      if (!box.isConnected || this.codeRuns.get(box) !== token) return;
      output.textContent = snippetStatus(result);
      output.classList.toggle("is-error", Boolean(result.error));
    } catch (error) {
      if (!box.isConnected || this.codeRuns.get(box) !== token) return;
      output.textContent = error.message || "Could not run the snippet.";
      output.classList.add("is-error");
    } finally {
      if (this.codeRuns.get(box) === token) {
        this.codeRuns.delete(box);
        button.disabled = false;
        button.textContent = "Run";
      }
    }
  }

  // Refresh only link text, not the document, history, selection, or saved
  // Markdown. The original label is serialized until the user edits it.
  refreshLinkLabels() {
    if (!this.resolveLinkLabel) return;
    for (const el of this.doc.querySelectorAll(".wiki-chip[data-wiki],a.notion-link[data-href]")) {
      const wiki = el.classList.contains("wiki-chip");
      const ref = wiki ? el.dataset.wiki : el.dataset.href;
      if (!wiki && (/^[a-z][a-z0-9+.-]*:/i.test(ref) && !/^xotira:/i.test(ref) || ref.startsWith("//"))) continue;
      // Do not flatten manually formatted Markdown link labels.
      if (!wiki && el.childElementCount) continue;
      if (el.dataset.mmLinkDisplay !== undefined && el.textContent !== el.dataset.mmLinkDisplay) {
        delete el.dataset.mmLinkOriginal;
        delete el.dataset.mmLinkDisplay;
        continue;
      }
      const original = el.dataset.mmLinkOriginal ?? el.textContent;
      const next = this.resolveLinkLabel(wiki ? "wiki" : "md", ref, original);
      if (typeof next !== "string" || next === original) {
        if (el.dataset.mmLinkDisplay !== undefined) el.textContent = original;
        delete el.dataset.mmLinkOriginal;
        delete el.dataset.mmLinkDisplay;
        continue;
      }
      if (el.textContent !== next) {
        // Do not replace the text node while a caret or selection is inside it.
        const sel = window.getSelection();
        if (sel && (el.contains(sel.anchorNode) || el.contains(sel.focusNode))) continue;
        el.textContent = next;
      }
      el.dataset.mmLinkOriginal = original;
      el.dataset.mmLinkDisplay = next;
    }
  }

  setValue(markdown, readOnly = false, {preserveHistory = false} = {}) {
    document.querySelector(".mm-document-find")?._close(false);
    document.getElementById("mm-note-outline")?.remove();
    this.setEmptyCaret(null);
    this.visualCaret.clear();
    this.composing = false;
    this.readOnly = readOnly;
    this.doc.contentEditable = String(!readOnly);
    this.bubbleRange = null;
    this.lastInsertRange = null;
    this.lastHighlightSpace = null;
    this.resetFontRange?.(true);
    this.doc.innerHTML = markdownToDocHtml(markdown);
    applyStoredInlineAppearance(this.doc);
    for (const checkbox of this.doc.querySelectorAll('.n-todo > input[type="checkbox"]')) checkbox.disabled = readOnly;
    for (const block of this.doc.querySelectorAll(":scope > [data-mm-paragraph]")) applyNoteLayout(block, readNoteLayout(block.dataset.mmParagraph));
    this.syncFontSize?.();
    this.hydrateImages();
    this.hydrateMermaid();
    this.hydrateMindMaps();
    this.hydrateModules();
    this.refreshCodeChecks();
    this.closeMenu();
    this.bubble.hidden = true;
    this.refreshLinkLabels();
    const normalized = this.getValue();
    if (!preserveHistory) {
      this.undoStack = [];
      this.redoStack = [];
    }
    this.lastMarkdown = normalized;
    this.syncEmptyCaret();
    this.onHistoryChange?.();
  }

  canUndo() { return !this.readOnly && this.undoStack.length > 0; }
  canRedo() { return !this.readOnly && this.redoStack.length > 0; }

  undo() {
    if (!this.canUndo()) return;
    const prev = this.undoStack.pop();
    this.redoStack.push(this.lastMarkdown);
    this.setValue(prev, false, {preserveHistory: true});
    this.onChange(prev);
  }

  redo() {
    if (!this.canRedo()) return;
    const next = this.redoStack.pop();
    this.undoStack.push(this.lastMarkdown);
    this.setValue(next, false, {preserveHistory: true});
    this.onChange(next);
  }

  syncFlashcard(card) {
    for(const face of ["front","back"]) card.querySelector(`[data-face="${face}"]`).textContent=card.querySelector(`[data-flash-field="${face}"]`).value||(face==="front"?"Enter a question":"Enter an answer");
  }

  hydrateModules() {
    for(const card of this.doc.querySelectorAll(":scope > .n-calculation")) card.querySelector('[data-bact="delete"]').hidden=this.readOnly;
    for(const card of this.doc.querySelectorAll(":scope > .n-flashcard")) {
      this.syncFlashcard(card);card.querySelector('[data-flash-action="edit"]').hidden=this.readOnly;card.querySelector('[data-bact="delete"]').hidden=this.readOnly;
      for(const input of card.querySelectorAll("textarea"))input.readOnly=this.readOnly;
    }
    for(const slot of this.doc.querySelectorAll(":scope > .n-inline-module")) {
      slot.querySelector('[data-bact="delete"]').hidden=this.readOnly;
      if(this.readOnly){slot.querySelector(".mm-module-body").textContent="Open an active note to use this module.";continue;}
      if(!slot._moduleReady&&this.onModule){slot._moduleReady=true;this.onModule(slot.dataset.mmModule,slot);}
    }
  }

  captureBlockRange() {
    const selection=window.getSelection();
    let range=selection?.rangeCount?selection.getRangeAt(0).cloneRange():null;
    if(!range||!this.doc.contains(range.endContainer))range=this.lastInsertRange?.cloneRange();
    if(!range||!this.doc.contains(range.endContainer))return null;
    const block=closestBlock(range.endContainer,this.doc);
    if(block){range.selectNodeContents(block);range.collapse(false);return range;}
    return null;
  }

  // Capture before the picker/clipboard changes focus. Split ordinary text
  // at a collapsed caret, but never split a structured block or link.
  captureMediaPoint(explicit=undefined,split=true){
    const body=this.getValue(),selection=window.getSelection();
    let range=explicit===undefined?(selection?.rangeCount?selection.getRangeAt(0).cloneRange():null):explicit?.cloneRange();
    if(explicit&&!this.doc.contains(explicit.endContainer))throw new Error("The selected insertion position changed. Choose it again.");
    if(!range||!this.doc.contains(range.endContainer))range=this.lastInsertRange?.cloneRange();
    if(!range||!this.doc.contains(range.endContainer))return {body,left:body,right:""};
    if(range.endContainer===this.doc){const a=document.createElement("div"),b=document.createElement("div");[...this.doc.childNodes].forEach((child,i)=>(i<range.endOffset?a:b).append(child.cloneNode(true)));return {body,left:docDomToMarkdown(a),right:docDomToMarkdown(b)};}
    const block=closestBlock(range.endContainer,this.doc);if(!block)return {body,left:body,right:""};
    const offset=this.insertionOffset(range);let left=body.slice(0,offset),right=body.slice(offset);
    const element=range.endContainer.nodeType===3?range.endContainer.parentElement:range.endContainer;
    if(split&&range.collapsed&&block.tagName==="P"&&!element.closest("a,.wiki-chip,code,[contenteditable=false]")&&!block.querySelector("img,[contenteditable=false],input,textarea")){
      const before=document.createRange(),after=document.createRange();before.selectNodeContents(block);before.setEnd(range.endContainer,range.endOffset);after.selectNodeContents(block);after.setStart(range.endContainer,range.endOffset);
      const preceding=document.createElement("div"),following=document.createElement("div");
      for(const child of this.doc.children){if(child===block)break;preceding.append(child.cloneNode(true));}
      for(let child=block.nextElementSibling;child;child=child.nextElementSibling)following.append(child.cloneNode(true));
      const l=block.cloneNode(false),r=block.cloneNode(false);l.append(before.cloneContents());r.append(after.cloneContents());
      if(l.textContent.trim())preceding.append(l);if(r.textContent.trim())following.prepend(r);
      left=docDomToMarkdown(preceding);right=docDomToMarkdown(following);
    }
    return {body,left,right};
  }

  // All insertion commands share one block boundary. It avoids corrupting Markdown
  // when the selected text is in a list, link, styled span or another complex block.
  insertionOffset(range) {
    if(!range||!this.doc.contains(range.endContainer))return null;
    const block=closestBlock(range.endContainer,this.doc);if(!block)return null;
    const holder=document.createElement("div");for(const child of this.doc.children){holder.append(child.cloneNode(true));if(child===block)break;}
    return docDomToMarkdown(holder).length;
  }

  // Insert a calculation after the current paragraph, not over the selected text.
  insertCalculation(text,block){
    if(this.readOnly||!parseCalculationText(text)||block&&block.parentElement!==this.doc)return false;
    const template=document.createElement("template");template.innerHTML=calculationCardHtml(text);const inserted=template.content.firstElementChild;
    if(block&&block.matches("p")&&!block.textContent.trim()&&!block.querySelector("img"))block.replaceWith(inserted);else if(block)block.after(inserted);else this.doc.append(inserted);
    const next=addContinuation(inserted);this.emit();this.doc.focus({preventScroll:true});this.placeCaretAtStart(next);return true;
  }

  insertTool(kind,range,selected="") {
    if(this.readOnly||!TOOL_IDS.has(kind))return false;
    const block=range&&this.doc.contains(range.endContainer)?closestBlock(range.endContainer,this.doc):null;
    const point=block?document.createRange():null;if(point){point.selectNodeContents(block);point.collapse(false);}
    if(["drawing","mindmap","attachment"].includes(kind)){this.onInsertTool?.(kind,point,selected);return true;}
    let markup;
    if(kind==="flashcard") markup=flashcardHtml(selected.trim().slice(0,2000),"");
    else if(kind==="math"||kind==="flowchart") {
      const value=window.prompt(kind==="math"?"LaTeX equation":"Mermaid flowchart",kind==="math"?"x^2+y^2=z^2":"graph TD\nA[Start] --> B[Finish]");
      if(!value?.trim())return false;markup=markdownToDocHtml(kind==="math"?`$$\n${value.slice(0,8000)}\n$$`:markdownFence("mermaid",value.slice(0,8000)));
    } else if(Object.hasOwn(INLINE_MODULES,kind))markup=moduleHtml(kind,kind==="calendar"?new Date().toLocaleDateString("sv-SE"):"");else return false;
    const template=document.createElement("template");template.innerHTML=markup;const inserted=template.content.firstElementChild;
    if(block&&block.matches("p")&&!block.textContent.trim()&&!block.querySelector("img"))block.replaceWith(inserted);else if(block)block.after(inserted);else this.doc.append(inserted);
    addContinuation(inserted);this.hydrateModules();this.hydrateMermaid();this.emit();
    if(kind==="flashcard") inserted.querySelector('[data-flash-action="edit"]').click();
    else if(inserted.isConnected){this.doc.focus({preventScroll:true});this.placeCaretAtStart(inserted.nextElementSibling);}
    return true;
  }

  hydrateMermaid() {
    for (const slot of this.doc.querySelectorAll(".n-mermaid")) {
      const source = slot.dataset.mermaid || "";
      const diagram = renderFlowchart(source);
      if (diagram) {
        slot.replaceChildren(diagram);
      } else {
        const holder = document.createElement("div");
        holder.innerHTML = buildCodeCardHtml("mermaid", source);
        const card = holder.firstElementChild;
        if (card) slot.replaceWith(card);
      }
    }
  }

  hydrateImages(source) {
    if (!this.resolveImage) return;
    for (const slot of this.doc.querySelectorAll(".n-img-slot")) {
      if (source && slot.dataset.imgSrc !== source) continue;
      const node = this.resolveImage(slot.dataset.imgSrc, slot.dataset.imgAlt, slot);
      if (node) slot.replaceChildren(node);
    }
  }

  hydrateMindMaps() {
    const maps = new Map(this.getMindMaps?.() || []);
    for (const slot of this.doc.querySelectorAll(":scope > .n-mind-slot")) {
      const card = maps.get(slot.dataset.mapId);
      slot.hidden = !card;
      if (card) {
        if (card.parentElement !== slot) slot.replaceChildren(card);
        maps.delete(slot.dataset.mapId);
      } else if (slot.firstChild) slot.replaceChildren();
    }
    for (const [id, card] of maps) {
      const slot = this.doc.ownerDocument.createElement("div");
      slot.className = "n-mind-slot";
      slot.contentEditable = "false";
      slot.dataset.mapId = id;
      slot.append(card);
      this.doc.append(slot);
    }
    this.ensureBoundaries();
  }

  ensureBoundaries() {
    if (this.readOnly) return;
    ensureImageBoundaries(this.doc);
    for (const block of this.doc.children) {
      if (block.matches(CONTINUATION_BLOCK)) addContinuation(block);
      if (block.classList.contains("n-block-continuation") && !block.previousElementSibling?.matches(CONTINUATION_BLOCK)) {
        block.classList.remove("n-block-continuation", "is-continuation-empty");
      }
    }
  }

  getValue() {
    return docDomToMarkdown(this.doc);
  }

  insertAttachment(markdown, point, afterBlock) {
    if (this.readOnly) return null;
    const holder = this.doc.ownerDocument.createElement("div");
    holder.innerHTML = markdownToDocHtml(markdown);
    const insert = holder.firstElementChild;
    if (afterBlock?.parentNode === this.doc) {
      afterBlock.after(insert);
    } else {
      const block = point && this.doc.contains(point.startContainer) && closestBlock(point.startContainer, this.doc);
      if (block?.tagName === "P") {
        const tail = point.cloneRange();
        tail.setEnd(block, block.childNodes.length);
        if (tail.toString().trim()) {
          const continuation = this.doc.ownerDocument.createElement("p");
          continuation.append(tail.extractContents());
          block.after(continuation);
        }
        if (block.textContent.trim()) block.after(insert);
        else block.replaceWith(insert);
      } else if (block) {
        block.after(insert);
      } else {
        this.doc.append(insert);
      }
    }
    this.hydrateImages();
    this.emit();
    return insert;
  }

  emit() {
    this.ensureBoundaries();
    this.refreshCodeChecks();
    const next = this.getValue();
    if (next !== this.lastMarkdown) {
      this.undoStack.push(this.lastMarkdown);
      if (this.undoStack.length > 100) this.undoStack.shift();
      this.redoStack = [];
      this.lastMarkdown = next;
      this.onHistoryChange?.();
    }
    this.onChange(next);
  }

  focusBlock() {
    if (this.readOnly) return;
    this.doc.focus();
    const block = [...this.doc.children].find(item => !item.hidden && item.contentEditable !== "false");
    if (block) this.placeCaretAtStart(block.querySelector(".n-code code") || block);
    this.syncEmptyCaret();
  }

  setEmptyCaret(block) {
    if (this.emptyCaret === block) return;
    if (this.emptyCaret) {
      this.emptyCaret.removeAttribute("data-empty-caret");
      this.emptyCaret.removeAttribute("data-empty-caret-align");
    }
    this.emptyCaret = block;
    if (block) {
      const alignment = getComputedStyle(block).textAlign;
      block.setAttribute("data-empty-caret", "");
      block.setAttribute("data-empty-caret-align", alignment === "center" ? "center" : /^(right|end)$/.test(alignment) ? "end" : "start");
    }
  }

  containsTextSelection(selection) {
    if (!selection?.rangeCount) return false;
    return [selection.anchorNode, selection.focusNode].every(node => {
      const element = node?.nodeType === Node.TEXT_NODE ? node.parentElement : node;
      return element && this.doc.contains(element) &&
        !element.closest("[contenteditable='false'],input,textarea,select,button");
    });
  }

  firstTextRange() {
    let block = [...this.doc.children].find(item => !item.hidden && item.isContentEditable);
    if (!block) {
      this.ensureBoundaries();
      block = [...this.doc.children].find(item => !item.hidden && item.isContentEditable);
    }
    if (!block) return null;
    const line = block.matches("ul,ol") ? block.querySelector(":scope > li") : block;
    const editable = line?.matches("li.n-todo") ? line.querySelector(":scope > span") : line;
    if (!editable) return null;
    const range = document.createRange();
    range.selectNodeContents(editable.querySelector(".n-code code") || editable);
    range.collapse(true);
    return range;
  }

  // WebKit can place the native selection on the LI/UL boundary beside a
  // non-editable checkbox. Redirect it into the real text span before editing.
  normalizeTodoCaret(selection = window.getSelection()) {
    if (this.readOnly || this.composing || document.activeElement !== this.doc || !selection?.isCollapsed || !selection.rangeCount) return false;
    const anchor = selection.anchorNode;
    const element = anchor?.nodeType === Node.TEXT_NODE ? anchor.parentElement : anchor;
    if (!element || !this.doc.contains(element)) return false;
    let item = element.closest("li.n-todo"), atEnd = false;
    if (element.matches("ul.n-todo-list")) {
      const next = element.childNodes[selection.anchorOffset];
      item = next?.nodeType === Node.ELEMENT_NODE && next.matches("li.n-todo") ? next : element.lastElementChild;
      atEnd = item !== next;
    }
    if (!item?.matches("li.n-todo")) return false;
    const body = item.querySelector(":scope > span");
    if (!body || body.contains(anchor)) return false;
    // Leave nested ordinary lists and other editable descendants alone.
    if (element !== item && !element.matches("ul.n-todo-list,input[type='checkbox']") && element.closest("ul,ol") !== item.parentElement) return false;
    if (anchor === item) atEnd = selection.anchorOffset > [...item.childNodes].indexOf(body);
    if (atEnd) this.placeCaretAtEnd(body);
    else this.placeCaretAtStart(body);
    return true;
  }

  syncEmptyCaret() {
    if (this.readOnly || this.composing || document.activeElement !== this.doc) {
      this.visualCaret.clear();
      this.setEmptyCaret(null);
      return;
    }
    const selection = window.getSelection();
    if (!selection?.isCollapsed) { this.visualCaret.clear(); this.setEmptyCaret(null); return; }
    this.normalizeTodoCaret(selection);
    const boundary = selection.anchorNode;
    if (boundary === this.doc || boundary?.matches?.("ul,ol")) {
      const before = boundary.childNodes[selection.anchorOffset - 1];
      const after = boundary.childNodes[selection.anchorOffset];
      const editable = node => node?.nodeType === Node.ELEMENT_NODE && node.isContentEditable &&
        node.matches("p,li,h1,h2,h3,h4,h5,h6,blockquote");
      if (editable(after)) this.placeCaretAtStart(after);
      else if (editable(before)) this.placeCaretAtEnd(before);
    }
    const block = closestBlock(selection.anchorNode, this.doc);
    const anchor = selection.anchorNode;
    const li = (anchor?.nodeType === Node.TEXT_NODE ? anchor.parentElement : anchor)?.closest("li");
    const element = anchor?.nodeType === Node.TEXT_NODE ? anchor.parentElement : anchor;
    if (!element || !this.doc.contains(element) || element.closest("[contenteditable='false'],input,textarea,select,button")) {
      this.visualCaret.clear();
      this.setEmptyCaret(null); return;
    }
    // A checklist's flex row is not its editable text surface. Mark the span, not the checkbox or list.
    const task = li?.classList.contains("n-todo") ? li.querySelector(":scope > span") : null;
    const target = task || element.closest("p,li,h1,h2,h3,h4,h5,h6,blockquote,td,th,summary,.n-toggle-inner,.n-code code") || (block?.matches("p,li,h1,h2,h3,h4,h5,h6,blockquote") ? block : null);
    const empty = target && this.doc.contains(target) && !target.textContent.replaceAll(CARET_PLACEHOLDER, "") && !target.querySelector("img,svg,video,canvas,[contenteditable='false']");
    this.setEmptyCaret(empty ? target : null);
    if (empty) this.visualCaret.clear();
    else this.visualCaret.sync();
  }

  replaceSymbolShortcut(event, selection) {
    if (this.readOnly || !selection?.isCollapsed || (event.key !== " " && event.key !== "Enter") ||
        event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const node = selection.anchorNode;
    if (node?.nodeType !== Node.TEXT_NODE || node.parentElement.closest("a, code, pre, [contenteditable='false']")) return;
    const before = node.textContent.slice(0, selection.anchorOffset);
    if (/(?:^|\s)(?:https?:\/\/|www\.)\S*$/i.test(before)) return;
    const prefix = before.toLowerCase();
    const shortcut = Object.keys(SYMBOL_SHORTCUTS).find(item => prefix.endsWith(item));
    if (!shortcut) return;
    const start = before.length - shortcut.length;
    if (/^[\d(]/.test(shortcut) && /[\p{L}\p{N}/]$/u.test(before.slice(0, start))) return;
    const replacement = document.createRange();
    replacement.setStart(node, start);
    replacement.setEnd(node, before.length);
    selection.removeAllRanges();
    selection.addRange(replacement);
    const symbol = SYMBOL_SHORTCUTS[shortcut];
    if (document.execCommand("insertText", false, symbol)) return;
    replacement.deleteContents();
    replacement.insertNode(document.createTextNode(symbol));
    replacement.collapse(false);
    this.emit();
  }

  tryLiveShortcuts() {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    const blk = closestBlock(sel.anchorNode, this.doc);
    if (!blk || blk.tagName.toLowerCase() !== "p") return;
    const text = blk.textContent || "";

    const headingMap = [[/^#\s/, "h1"], [/^##\s/, "h2"], [/^###\s/, "h3"], [/^>\s/, "blockquote"]];
    for (const [rx, tag] of headingMap) {
      if (rx.test(text)) {
        const el = document.createElement(tag);
        el.textContent = text.replace(rx, "");
        if (!el.textContent) el.innerHTML = "<br>";
        blk.replaceWith(el);
        this.placeCaretAtStart(el);
        return;
      }
    }
    if (/^[-*]\s/.test(text)) {
      const ul = document.createElement("ul");
      const li = document.createElement("li");
      li.textContent = text.replace(/^[-*]\s/, "");
      if (!li.textContent) li.innerHTML = "<br>";
      ul.append(li);
      blk.replaceWith(ul);
      this.placeCaretAtStart(li);
      return;
    }
    if (/^1\.\s/.test(text)) {
      const ol = document.createElement("ol");
      const li = document.createElement("li");
      li.textContent = text.replace(/^1\.\s/, "");
      if (!li.textContent) li.innerHTML = "<br>";
      ol.append(li);
      blk.replaceWith(ol);
      this.placeCaretAtStart(li);
      return;
    }
    if (/^(?:\[\]|- \[ \])\s/.test(text)) {
      const ul = document.createElement("ul");
      ul.className = "n-todo-list";
      const li = document.createElement("li");
      li.className = "n-todo";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.contentEditable = "false";
      const span = document.createElement("span");
      span.textContent = text.replace(/^(?:\[\]|- \[ \])\s/, "") || "Task";
      li.append(cb, span);
      ul.append(li);
      blk.replaceWith(ul);
      this.placeCaretAtEnd(span);
      return;
    }
    if (/^---\s*$/.test(text)) {
      const hr = document.createElement("hr");
      const next = document.createElement("p");
      next.innerHTML = "<br>";
      blk.replaceWith(hr, next);
      this.placeCaretAtStart(next);
    }
  }

  placeCaretAtStart(el) {
    if (el?.matches("ul.n-todo-list")) el = el.querySelector(":scope > li.n-todo") || el;
    if (el?.matches("li.n-todo")) el = el.querySelector(":scope > span") || el;
    const r = document.createRange();
    r.selectNodeContents(el);
    r.collapse(true);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
  }

  placeCaretAtEnd(el) {
    if (el?.matches("ul.n-todo-list")) el = [...el.children].findLast(child => child.matches("li.n-todo")) || el;
    if (el?.matches("li.n-todo")) el = el.querySelector(":scope > span") || el;
    const r = document.createRange();
    r.selectNodeContents(el);
    r.collapse(false);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
  }

  handleImageBoundaryKey(event, selection) {
    if (!selection?.isCollapsed || !selection.rangeCount || event.ctrlKey || event.metaKey ||
        event.altKey || event.shiftKey) return false;
    const backwards = ["ArrowUp", "ArrowLeft", "Backspace"].includes(event.key);
    const forward = ["ArrowDown", "ArrowRight", "Delete"].includes(event.key);
    if (!backwards && !forward) return false;
    const block = closestBlock(selection.anchorNode, this.doc);
    if (!block?.classList.contains("n-image-boundary")) return false;
    const image = backwards ? block.previousElementSibling : block.nextElementSibling;
    if (!isImageSlot(image)) return false;
    const edge = selection.getRangeAt(0).cloneRange();
    if (backwards) edge.setStart(block, 0);
    else edge.setEnd(block, block.childNodes.length);
    if (edge.toString()) return false;
    event.preventDefault();
    if (["Backspace", "Delete"].includes(event.key)) {
      const remove = document.createRange();
      remove.selectNode(image);
      selection.removeAllRanges();
      selection.addRange(remove);
      // Native editing records the deletion in the browser's Undo history.
      if (!document.execCommand("delete")) {
        if (backwards) this.placeCaretAtStart(block);
        else this.placeCaretAtEnd(block);
      }
    } else if (backwards) {
      this.placeCaretAtEnd(image.previousElementSibling);
    } else {
      this.placeCaretAtStart(image.nextElementSibling);
    }
    return true;
  }

  handleKeyDown(e) {
    if (e.key !== " " || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) this.lastHighlightSpace = null;
    if (e.isComposing || e.keyCode === 229 || e.target.closest(".n-mind-slot") || materialRoot(e.target)) return;
    if (this.menuState) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        this.menuState.selectedIdx = (this.menuState.selectedIdx + 1) % this.menuState.items.length;
        this.renderMenu();
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        this.menuState.selectedIdx = (this.menuState.selectedIdx - 1 + this.menuState.items.length) % this.menuState.items.length;
        this.renderMenu();
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        this.applyMenuChoice(this.menuState.items[this.menuState.selectedIdx]);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        this.closeMenu();
        return;
      }
    }

    const sel = window.getSelection();
    this.normalizeTodoCaret(sel);
    this.replaceSymbolShortcut(e, sel);
    const anchorNode = sel?.anchorNode;
    const anchorEl = anchorNode?.nodeType === Node.TEXT_NODE ? anchorNode.parentElement : anchorNode;

    if (!this.readOnly && this.handleImageBoundaryKey(e, sel)) return;

    if (e.key === " " && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && sel?.isCollapsed && !this.readOnly) {
      const mark = anchorEl?.closest?.("mark");
      if (mark && this.doc.contains(mark)) {
        const preceding = sel.getRangeAt(0).cloneRange();
        preceding.setStart(mark, 0);
        if (this.lastHighlightSpace === mark && /[ \u00a0]$/.test(preceding.toString())) {
          e.preventDefault();this.lastHighlightSpace = null;
          if (exitHighlightAtCaret(this.doc, sel)) this.emit();
          return;
        }
        this.lastHighlightSpace = mark;
      } else this.lastHighlightSpace = null;
    }

    if(e.key==="Enter"&&!e.shiftKey&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&sel?.isCollapsed&&!this.readOnly){
      const item=anchorEl?.closest("li.n-todo"),body=item?.querySelector(":scope > span");
      if(body&&body.contains(sel.anchorNode)){
        e.preventDefault();const list=item.parentElement;
        if(!body.textContent.replaceAll(CARET_PLACEHOLDER,"").trim()){
          const p=emptyParagraph(document);if(item===list.lastElementChild){list.after(p);item.remove();if(!list.children.length)list.remove();this.placeCaretAtStart(p);}
          else{const tail=list.cloneNode(false);while(item.nextElementSibling)tail.append(item.nextElementSibling);list.after(p,tail);item.remove();if(!list.children.length)list.remove();this.placeCaretAtStart(p);}
        }else{
          const r=sel.getRangeAt(0).cloneRange();r.setEnd(body,body.childNodes.length);const tail=r.extractContents();const next=document.createElement("li");next.className="n-todo";const cb=document.createElement("input");cb.type="checkbox";cb.contentEditable="false";const span=document.createElement("span");span.append(tail);if(!span.textContent)span.append(document.createElement("br"));next.append(cb,span);item.after(next);this.placeCaretAtStart(span);
        }
        this.syncEmptyCaret();this.emit();this.syncRibbonState?.();return;
      }
    }

    // Tab / Shift+Tab inside a list item nests / un-nests it instead of moving focus out of the editor.
    if (e.key === "Tab" && !e.ctrlKey && !e.metaKey && !e.altKey && !this.readOnly) {
      const item = anchorEl?.closest?.("li");
      if (item && this.doc.contains(item) && item.parentElement?.matches("ul, ol") && !item.closest(".n-code-box")) {
        e.preventDefault();
        if (this.moveListItem(item, e.shiftKey, sel)) this.emit();
        return;
      }
    }

    // Inside code block: Enter inserts newline (Shift/Cmd+Enter exits), Tab inserts 2 spaces
    const codeBox = anchorEl?.closest?.(".n-code-box");
    const code = anchorEl?.closest?.(".n-code code");
    if (codeBox && code) {
      if (e.key === "Tab") {
        e.preventDefault();
        document.execCommand("insertText", false, "  ");
        this.emit();
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        if (e.shiftKey || e.metaKey || e.ctrlKey) {
          const p = addContinuation(codeBox);
          syncCodeCard(codeBox, true);
          this.placeCaretAtStart(p);
          return;
        } else {
          document.execCommand("insertText", false, "\n");
        }
        this.emit();
        return;
      }
    }

    if (e.key === "Enter" && !e.shiftKey && sel?.isCollapsed) {
      const block = closestBlock(anchorNode, this.doc);
      if (block?.tagName === "P") {
        const text = block.textContent.trim();
        const fence = text.match(/^(?:`{3,}|~{3,})([a-z0-9_+.-]{0,32})$/i);
        const snippet = pastedFence(text);
        if (fence || snippet) {
          e.preventDefault();
          const holder = document.createElement("template");
          holder.innerHTML = buildCodeCardHtml(snippet?.language ?? fence[1], snippet?.source ?? "");
          const card = holder.content.firstElementChild;
          block.replaceWith(card);
          this.placeCaretAtEnd(card.querySelector("code"));
          this.emit();
          return;
        }
      }
    }

    // Enter at the end of H1/H2/H3 creates a clean paragraph below instead of another heading
    if (e.key === "Enter" && !e.shiftKey && sel && sel.isCollapsed && anchorNode) {
      const blk = closestBlock(anchorNode, this.doc);
      if (blk && /^H[1-3]$/.test(blk.tagName)) {
        const r = sel.getRangeAt(0).cloneRange();
        r.selectNodeContents(blk);
        r.setStart(sel.anchorNode, sel.anchorOffset);
        if (r.toString().length === 0) {
          e.preventDefault();
          const p = document.createElement("p");
          p.innerHTML = "<br>";
          blk.after(p);
          this.placeCaretAtStart(p);
          this.emit();
          return;
        }
      }
    }

    // Auto-link bare URL when pressing Space after typing https://...
    if (e.key === " " && sel && sel.isCollapsed && anchorNode?.nodeType === Node.TEXT_NODE && !anchorEl?.closest?.("a, code, pre")) {
      const before = anchorNode.textContent.slice(0, sel.anchorOffset);
      const m = before.match(/(https?:\/\/[^\s<>"'`]+)$/);
      if (m) {
        e.preventDefault();
        const url = m[1];
        const start = sel.anchorOffset - url.length;
        const after = anchorNode.textContent.slice(sel.anchorOffset);
        anchorNode.textContent = before.slice(0, start);
        const a = document.createElement("a");
        a.href = url;
        a.dataset.href = url;
        a.className = "notion-link";
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = url;
        const space = document.createTextNode(" " + after);
        anchorNode.after(a, space);
        const r = document.createRange();
        r.setStart(space, 1);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);
        this.emit();
        return;
      }
    }

    if ((e.metaKey || e.ctrlKey)) {
      const k = e.key.toLowerCase();
      // Use the same history as the toolbar for note edits, including spelling fixes.
      if (!this.readOnly && e.target === this.doc && !e.altKey && (k === "z" || (k === "y" && !e.metaKey && !e.shiftKey))) {
        e.preventDefault();
        if (e.shiftKey || k === "y") this.redo();
        else this.undo();
        return;
      }
      const semantic=!e.shiftKey?({b:"bold",i:"italic",u:"underline"})[k]:k==="x"?"strikeThrough":null;
      if(semantic&&!this.readOnly&&!e.altKey){e.preventDefault();toggleSemanticStyle(this.doc,sel,semantic);this.emit();this.syncRibbonState?.();this.updateBubble();return;}
      if (k === "e") { e.preventDefault(); this.toggleInlineWrap("code"); this.emit(); return; }
      if (k === "h" && e.shiftKey) { e.preventDefault(); this.toggleInlineWrap("mark"); this.emit(); return; }
    }
  }

  checkInlineTriggers() {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || !sel.isCollapsed) { this.closeMenu(); return; }
    const node = sel.anchorNode;
    if (!node || node.nodeType !== Node.TEXT_NODE) { this.closeMenu(); return; }
    const before = node.textContent.slice(0, sel.anchorOffset);

    const wiki = before.match(/\[\[([^\[\]\n]*)$/);
    if (wiki) {
      const q = wiki[1].toLowerCase();
      const items = this.getNotes()
        .filter(n => !q || n.title.toLowerCase().includes(q))
        .slice(0, 8)
        .map(n => ({kind: "wiki", icon: "↗", label: n.title, desc: n.path || "Note", value: n.title}));
      if (items.length) {
        this.menuState = {type: "wiki", node, offset: sel.anchorOffset, matchLen: wiki[0].length, items, selectedIdx: 0};
        this.showPopoverAtCaret(sel);
        this.renderMenu();
        return;
      }
    }

    const blk = closestBlock(node, this.doc);
    const slash = blk && blk.tagName.toLowerCase() === "p" && (blk.textContent || "").match(/^\/([a-zA-Z0-9_-]*)$/);
    if (slash) {
      const q = slash[1].toLowerCase();
      const candidates = this.openAI
        ? [{id: "ai", label: t("ai-title"), desc: t("ai-preview-button"), icon: "AI"}, ...SLASH_ITEMS]
        : SLASH_ITEMS;
      const items = candidates.filter(c => !q || c.id.includes(q) || c.label.toLowerCase().includes(q));
      if (items.length) {
        this.menuState = {type: "slash", blk, items, selectedIdx: 0};
        this.showPopoverAtCaret(sel);
        this.renderMenu();
        return;
      }
    }
    this.closeMenu();
  }

  showPopoverAtCaret(sel) {
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    this.popover.hidden = false;
    this.popover.style.top = `${Math.min(window.innerHeight - 290, Math.max(50, (rect.bottom || 120) + 6))}px`;
    this.popover.style.left = `${Math.min(window.innerWidth - 280, Math.max(12, rect.left || 80))}px`;
  }

  renderMenu() {
    if (!this.menuState) return;
    const {type, items, selectedIdx} = this.menuState;
    const head = document.createElement("div");
    head.className = "popover-head";
    head.textContent = t(type === "wiki" ? "Link a note" : "Add block");
    const list = document.createElement("div");
    items.forEach((item, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "popover-item" + (i === selectedIdx ? " is-active" : "");
      const ic = document.createElement("span");
      ic.className = "popover-icon";
      ic.textContent = item.icon;
      const copy = document.createElement("span");
      copy.className = "popover-copy";
      const st = document.createElement("strong");
      st.textContent = type === "wiki" ? item.label : t(item.label);
      const sm = document.createElement("small");
      sm.textContent = type === "wiki" ? item.desc : t(item.desc);
      copy.append(st, sm);
      btn.append(ic, copy);
      btn.addEventListener("mousedown", e => { e.preventDefault(); this.applyMenuChoice(item); });
      list.append(btn);
    });
    this.popover.replaceChildren(head, list);
  }

  applyMenuChoice(item) {
    if (!item || !this.menuState) return;
    const state = this.menuState;
    this.closeMenu();

    if (state.type === "wiki") {
      const {node, offset, matchLen} = state;
      const start = offset - matchLen;
      const before = node.textContent.slice(0, start);
      const after = node.textContent.slice(offset);
      const chip = document.createElement("span");
      chip.className = "wiki-chip";
      chip.contentEditable = "false";
      chip.dataset.wiki = item.value;
      chip.textContent = item.value;
      const space = document.createTextNode(" " + after);
      node.textContent = before;
      node.after(chip, space);
      const r = document.createRange();
      r.setStart(space, 1);
      r.collapse(true);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
      this.emit();
      return;
    }

    const blk = state.blk;
    if (!blk) return;
    if(TOOL_IDS.has(item.id)){
      // Slash invocation is only enabled in an empty block or a slash query.
      blk.replaceChildren(document.createElement("br"));const point=document.createRange();point.selectNodeContents(blk);point.collapse(false);this.placeCaretAtStart(blk);this.emit();this.insertTool(item.id,point,"");return;
    }
    if (item.id === "ai" && this.openAI) {
      const anchor = blk.getBoundingClientRect();
      blk.replaceChildren(document.createElement("br"));
      this.placeCaretAtStart(blk);
      this.emit();
      this.openAI({anchor});
      return;
    }
    if (["p", "h1", "h2", "h3", "blockquote"].includes(item.id)) {
      const el = document.createElement(item.id);
      el.innerHTML = "<br>";
      blk.replaceWith(el);
      this.placeCaretAtStart(el);
    } else if (item.id === "ul" || item.id === "ol") {
      const list = document.createElement(item.id);
      const li = document.createElement("li");
      li.innerHTML = "<br>";
      list.append(li);
      blk.replaceWith(list);
      this.placeCaretAtStart(li);
    } else if (item.id === "todo") {
      const ul = document.createElement("ul");
      ul.className = "n-todo-list";
      ul.innerHTML = `<li class="n-todo"><input type="checkbox" contenteditable="false"><span>Task</span></li>`;
      blk.replaceWith(ul);
      this.placeCaretAtEnd(ul.querySelector("span"));
    } else if (item.id === "callout") {
      const bq = document.createElement("blockquote");
      bq.className = "n-callout";
      bq.dataset.callout = "note";
      bq.textContent = "Note text";
      blk.replaceWith(bq);
      this.placeCaretAtEnd(bq);
    } else if (item.id === "toggle") {
      const det = document.createElement("details");
      det.className = "n-toggle";
      det.open = true;
      det.innerHTML = `<summary>Collapsible section</summary><button type="button" class="n-block-del" data-bact="delete" contenteditable="false" title="Delete block" aria-label="Delete block">×</button><div class="n-toggle-inner">Details…</div>`;
      blk.replaceWith(det);
      this.placeCaretAtEnd(det.querySelector(".n-toggle-inner"));
    } else if (item.id === "table") {
      const wrap = document.createElement("div");
      wrap.className = "n-table-wrap";
      wrap.innerHTML = `<table class="n-table"><tbody><tr><th>Column 1</th><th>Column 2</th></tr><tr><td></td><td></td></tr></tbody></table><div class="n-table-actions" contenteditable="false"><button type="button" class="n-mini-btn" data-tact="row">+ Row</button><button type="button" class="n-mini-btn" data-tact="del-row">- Row</button><button type="button" class="n-mini-btn" data-tact="col">+ Column</button><button type="button" class="n-mini-btn" data-tact="del-col">- Column</button><button type="button" class="n-mini-btn danger" data-tact="del-table">× Delete</button></div>`;
      blk.replaceWith(wrap);
      this.placeCaretAtStart(wrap.querySelector("td"));
    } else if (item.id === "code") {
      const holder = document.createElement("div");
      holder.innerHTML = buildCodeCardHtml("", "");
      const card = holder.firstElementChild;
      blk.replaceWith(card);
      this.placeCaretAtEnd(card.querySelector("code"));
    } else if (item.id === "hr") {
      const hr = document.createElement("hr");
      const next = document.createElement("p");
      next.innerHTML = "<br>";
      blk.replaceWith(hr, next);
      this.placeCaretAtStart(next);
    }
    this.emit();
  }

  closeMenu() {
    this.menuState = null;
    this.popover.hidden = true;
    this.popover.replaceChildren();
  }
}
