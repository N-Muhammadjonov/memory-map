import {openImageRotation} from "./folder.js";
import {saveBlob} from "./native-downloads.js";
import {t} from "./i18n.js";
import {applyWordLayout, bindMaterialShortcuts, layoutWordTabs, mountDrawingImage, orderWordDrawingLayers, pasteMaterial, readRuns, renderRuns, wordDraft} from "./material-format.js";
import {materialChanges, materialLayout, openMaterialReview} from "./material-review.js";
import {openMaterialHistory} from "./material-history.js";
import {openWordDrawing, openWordGroups, openWordInsert, openWordOutline, openWordPageSetup, openWordSort, openWordStructure} from "./word-structure.js";
import {openPdfImages, openPdfMarks, openPdfPreflight, openPdfPrepareForm, openPdfProtection, openPdfRedaction, openPdfStudio, openPdfTags} from "./pdf-studio.js";
import {AttachmentMarkup} from "./attachment-markup.js";
import {CanvasBoard} from "./canvas-board.js";
import {MindMapBoard} from "./mind-map.js";
import {readMindMap} from "./mind-map-model.js";

const IMAGES = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
  webp: "image/webp", avif: "image/avif", bmp: "image/bmp", ico: "image/x-icon",
  svg: "image/svg+xml", heic: "image/heic", heif: "image/heif", tif: "image/tiff", tiff: "image/tiff",
};
const AUDIO = {
  mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", ogg: "audio/ogg",
  flac: "audio/flac", aac: "audio/aac", opus: "audio/ogg", aiff: "audio/aiff", mid: "audio/midi",
};
const VIDEO = {
  mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm", ogv: "video/ogg",
  mkv: "video/x-matroska", avi: "video/x-msvideo", mpg: "video/mpeg", mpeg: "video/mpeg",
};
const TEXT = new Set(["txt", "md", "markdown", "csv", "tsv", "json", "log", "xml", "html", "htm", "css",
  "js", "jsx", "mjs", "ts", "tsx", "py", "yaml", "yml", "ini", "toml", "conf", "srt", "vtt",
  "sh", "bash", "sql", "c", "h", "cpp", "cc", "java", "kt", "swift", "go", "rs", "rb", "php", "cs"]);
const OFFICE = new Set(["docx", "docm", "xlsx", "xlsm", "pptx", "pptm", "odt", "ods", "odp"]);
const TEXT_BOM = { "255,254": "utf-16le", "254,255": "utf-16be" };
const TEXT_LIMIT = 512 * 1024;
const CANVAS_LIMIT = 8 * 1024 * 1024;
const MIND_MAP_LIMIT = 2 * 1024 * 1024;

function extension(name) {
  return name.includes(".") ? name.split(".").pop().toLowerCase() : "";
}

export function previewKind(name, bytes) {
  const suffix = extension(name);
  if (suffix === "canvas" || suffix === "mindmap") return {kind: suffix};
  const marker = new TextDecoder("latin1").decode(bytes);
  if (/^%PDF-[0-9]+\.[0-9]+/m.test(marker.slice(0, 1024)) || suffix === "pdf") return {kind: "pdf"};
  if (byteHeader(bytes, [137, 80, 78, 71, 13, 10, 26, 10])) return {kind: "image", mime: "image/png"};
  if (byteHeader(bytes, [255, 216, 255])) return {kind: "image", mime: "image/jpeg"};
  if (/^GIF8[79]a/.test(marker)) return {kind: "image", mime: "image/gif"};
  if (marker.startsWith("RIFF") && marker.slice(8, 12) === "WEBP") return {kind: "image", mime: "image/webp"};
  if (marker.startsWith("RIFF") && marker.slice(8, 12) === "WAVE") return {kind: "audio", mime: "audio/wav"};
  if (marker.startsWith("fLaC")) return {kind: "audio", mime: "audio/flac"};
  if (marker.startsWith("ID3")) return {kind: "audio", mime: "audio/mpeg"};
  if (/^\s*(?:<\?xml[^>]*>\s*)?<svg(?:\s|>)/i.test(marker)) return {kind: "image", mime: "image/svg+xml"};
  if (OFFICE.has(suffix)) return {kind: "office"};
  if (Object.hasOwn(IMAGES, suffix)) return {kind: "image", mime: IMAGES[suffix]};
  if (Object.hasOwn(AUDIO, suffix)) return {kind: "audio", mime: AUDIO[suffix]};
  if (Object.hasOwn(VIDEO, suffix)) return {kind: "video", mime: VIDEO[suffix]};
  const encoding = TEXT_BOM[bytes.slice(0, 2).join(",")];
  if (encoding) return {kind: "text", encoding};
  let unicode = "";
  try { unicode = new TextDecoder("utf-8", {fatal: true}).decode(bytes, {stream: true}); }
  catch {}
  const looksText = unicode && !/[\x00-\x08\x0e-\x1f\x7f]/.test(unicode);
  const looksLegacyText = TEXT.has(suffix) && ![...bytes].some(byte => byte < 32 && ![9, 10, 12, 13].includes(byte));
  if (looksText || looksLegacyText || (!bytes.length && TEXT.has(suffix))) {
    return {kind: "text", encoding: looksText || !bytes.length ? "utf-8" : "windows-1252"};
  }
  return {kind: "download"};
}

function byteHeader(sample, header) {
  return header.every((value, index) => sample[index] === value);
}

export function textPreviewPages(text) {
  const pages = [];
  let lines = [];
  let length = 0;
  for (const line of text.split("\n")) {
    const chars = Array.from(line);
    const segments = [];
    for (let from = 0; from < chars.length; from += 1500) segments.push(chars.slice(from, from + 1500).join(""));
    if (!segments.length) segments.push("");
    for (const part of segments) {
      if (lines.length >= 55 || length + part.length > 7000) {
        pages.push(lines.join("\n"));
        lines = [];
        length = 0;
      }
      lines.push(part);
      length += part.length;
    }
  }
  pages.push(lines.join("\n"));
  return pages;
}

function el(tag, text) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  return element;
}

function toolIcon(button, path) {
  const label = button.textContent;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const line = document.createElementNS(svg.namespaceURI, "path");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  line.setAttribute("d", path);
  svg.append(line);
  button.classList.add("ribbon-icon");
  button.setAttribute("aria-label", label);
  button.title = label;
  button.replaceChildren(svg);
}

function sizeWordPaper(element, paper) {
  if (paper.width) element.style.inlineSize = `min(100%, ${paper.width}pt)`;
  if (paper.height) {
    element.style.setProperty("--word-paper-height", paper.height + "pt");
    element.style.minBlockSize = paper.height + "pt";
  }
  if (paper.columns) element.style.setProperty("--word-columns", paper.columns);
  if (Number.isFinite(paper.columnGap)) element.style.setProperty("--word-column-gap", `${paper.columnGap}pt`);
  if (paper.hyphenation) {
    element.lang = paper.hyphenation.language;
    element.style.hyphens = "auto";
  }
  for (const side of ["top", "right", "bottom", "left"]) {
    if (Number.isFinite(paper[side])) element.style.setProperty(`--word-${side}`, paper[side] + "pt");
  }
}

function fixedWordDrawing(block) {
  return block.wordObject?.placement?.fixedOnPage || block.wrappedObjects?.some(fixedWordDrawing) ||
    block.runs?.some(run => run.images?.some(fixedWordDrawing)) ||
    block.cells?.some(row => row.some(cell => cell?.some(fixedWordDrawing)));
}

function wordPreviewSheets(section) {
  const sections = section.sheets || [];
  const blocks = section.blocks;
  if (!blocks?.some(fixedWordDrawing)) return sections;
  const sheets = [];
  for (const part of sections.length ? sections : [{start: 0, end: blocks.length, layout: section.layout || {}}]) {
    let {start, continuous} = part;
    for (let index = start + 1; index < part.end; index++) {
      if (!blocks[index].layout?.pageBreak) continue;
      sheets.push({...part, start, end: index, continuous});
      start = index;
      continuous = false;
    }
    sheets.push({...part, start, continuous});
  }
  return sheets.length > 1 || sections.length ? sheets : [];
}

async function readMapBlob(blob) {
  if (blob.size > MIND_MAP_LIMIT) throw new Error("The mind map exceeds 2 MiB.");
  const bytes = await blob.arrayBuffer();
  const map = readMindMap(new TextDecoder().decode(bytes));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const checksum = Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
  return {map, checksum};
}

export function fileLabel(name) {
  return extension(name).slice(0, 6).toUpperCase() || "FAYL";
}

export function fileType(name) {
  const suffix = extension(name);
  if (["pdf", "canvas", "mindmap"].includes(suffix)) return suffix;
  if (Object.hasOwn(IMAGES, suffix)) return "image";
  if (OFFICE.has(suffix) || ["doc", "xls", "ppt", "rtf"].includes(suffix)) return "office";
  if (Object.hasOwn(AUDIO, suffix) || Object.hasOwn(VIDEO, suffix)) return "media";
  return "text";
}

export function usesInlineDocument(name) {
  const suffix = extension(name);
  return suffix === "pdf" || TEXT.has(suffix) || OFFICE.has(suffix);
}

export class FileViewer {
  constructor(container, tools, heading, request, openReference, mindMapOptions) {
    this.container = container;
    this.tools = tools;
    this.heading = heading;
    this.request = request;
    this.openReference = openReference;
    this.mindMapOptions = mindMapOptions;
    this.editHost = mindMapOptions?.editHost;
    this.active = null;
  }

  close() {
    const session = this.active;
    this.active = null;
    if (session) {
      session.abort.abort();
      session.board?.close();
      session.markup?.close();
      session.render?.cancel();
      session.pdfFlow?.disconnect();
      if (session.pdfTask) void session.pdfTask.destroy().catch(() => {});
      for (const url of session.officeImageUrls || []) URL.revokeObjectURL(url);
      if (session.url) URL.revokeObjectURL(session.url);
    }
    this.container.replaceChildren();
    this.container.classList.remove("canvas-content", "mind-map-content", "document-page-layout");
    this.tools.replaceChildren();
    this.editHost?.replaceChildren();
    this.tools.inert = false;
    this.heading.textContent = "";
  }

  async flush() {
    const session = this.active;
    session?.board?.finishRename(true);
    await session?.board?.flush();
    await session?.markup?.flush();
    await session?.edit?.pending;
    await session?.edit?.commit?.();
  }

  moveMindMapTo(target) {
    const session = this.active;
    if (!session?.board || fileType(session.file.name) !== "mindmap" || target.active) return false;
    const {board} = session;
    this.active = null;
    session.viewer = target;
    target.active = session;
    target.heading.textContent = session.file.mapTitle || session.file.name;
    target.tools.replaceChildren(...this.tools.childNodes);
    target.container.replaceChildren(board.main);
    target.container.classList.add("mind-map-content");
    this.container.classList.remove("mind-map-content");
    target.mindMapOptions.inspectorHost.replaceChildren(board.inspector);
    this.tools.inert = false;
    target.tools.inert = Boolean(board.reloading);
    board.tools = target.tools;
    board.firstVisible = false;
    board.schedule();
    return true;
  }

  message(text, isError = false) {
    const message = el("p", text);
    message.className = isError ? "viewer-message error" : "viewer-message";
    this.container.replaceChildren(message);
  }

  async open(noteId, file, canEdit = true) {
    this.close();
    const path = `/notes/${noteId}/files/${file.id}`;
    const session = {noteId, file, path, canEdit, viewer: this, abort: new AbortController(), pageNumber: 1, pageSequence: 0};
    this.active = session;
    this.heading.textContent = file.mapTitle || file.name;
    this.message("Opening file…");
    const suffix = extension(file.name);
    if (this.editHost && canEdit && !file.drawing && !file.managed && !["mindmap", "canvas"].includes(suffix)) {
      void this.showEditControls(session);
    }
    try {
      if (OFFICE.has(suffix)) {
        const view = suffix === "docx" ? "?view=document&layout=page&images=refs" : "?view=document&images=refs";
        const data = await this.request(path + view, {signal: session.abort.signal});
        if (this.active === session) await this.showOffice(session, data.sections);
        return;
      }
      const response = await this.request(path, {blob: true, signal: session.abort.signal});
      const blob = await response.blob();
      const sample = new Uint8Array(await blob.slice(0, 4096).arrayBuffer());
      if (this.active !== session) return;
      const preview = previewKind(file.name, sample);
      if (preview.kind === "download") {
        this.message("Download the original to open this format in its app (" + this.fileSize(blob.size) + ").");
      } else if (preview.kind === "pdf") {
        await this.showPdf(session, new Uint8Array(await blob.arrayBuffer()));
      } else if (preview.kind === "mindmap") {
        const {map, checksum: initialChecksum} = await readMapBlob(blob);
        let checksum = initialChecksum;
        if (this.active !== session) return;
        this.container.classList.add("mind-map-content");
        session.board = new MindMapBoard(this.container, this.tools, map, {
          editable: canEdit,
          notes: this.mindMapOptions.notes,
          readLinkedNote: (id, signal) => session.viewer.mindMapOptions.readLinkedNote?.(id, signal) ?? Promise.resolve(""),
          inspectorHost: this.mindMapOptions.inspectorHost,
          inline: () => Boolean(session.viewer.mindMapOptions.inline),
          showInspector: () => session.viewer.mindMapOptions.showInspector(),
          trash: canEdit ? () => session.viewer.mindMapOptions.onTrash(noteId, file) : null,
          reload: async () => {
            const response = await this.request(path, {blob: true, signal: session.abort.signal});
            const saved = await readMapBlob(await response.blob());
            checksum = saved.checksum;
            file.mapTitle = saved.map.topics.find(topic => topic.id === saved.map.root).title;
            const active = session.viewer;
            if (active.active === session) active.heading.textContent = file.mapTitle;
            return saved.map;
          },
          save: async map => {
            const result = await this.request(path + "?view=mind-map", {
              body: {map, checksum}, signal: session.abort.signal,
            });
            checksum = result.checksum;
            file.mapTitle = result.mapTitle;
            const active = session.viewer;
            if (active.active === session) active.heading.textContent = result.mapTitle;
            active.mindMapOptions.onSave(file);
          },
        });
      } else if (preview.kind === "canvas") {
        if (blob.size > CANVAS_LIMIT) throw new Error("The Canvas file exceeds 8 MiB.");
        const bytes = await blob.arrayBuffer();
        const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
        let checksum = Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
        if (this.active !== session) return;
        session.board = new CanvasBoard(this.container, this.tools, new TextDecoder().decode(bytes),
          (reference, subpath) => this.openReference(file, reference, subpath), async canvas => {
            const result = await this.request(path, {body: {canvas, checksum}, signal: session.abort.signal});
            checksum = result.checksum;
          }, canEdit);
        this.container.classList.add("canvas-content");
        session.board.fit();
      } else if (preview.kind === "text") {
        const bytes = await blob.slice(0, TEXT_LIMIT).arrayBuffer();
        const text = new TextDecoder(preview.encoding).decode(bytes, {stream: blob.size > TEXT_LIMIT});
        const pages = textPreviewPages(text);
        if (this.active !== session) return;
        await this.pager(session, pages.length, page => {
          const section = el("section");
          section.className = "markup-document";
          section.append(el("pre", pages[page - 1]));
          if (blob.size > TEXT_LIMIT && page === 1) section.prepend(el("p", "Preview of the first 512 KiB."));
          return this.annotate(session, page, section, "markup-fixed");
        });
      } else {
        const tag = preview.kind === "image" ? "img" : preview.kind;
        const element = el(tag);
        if (tag === "img") {
          element.alt = file.name;
          element.classList.add("viewer-fit");
          element.addEventListener("click", () => {
            element.classList.toggle("viewer-fit");
            session.markup?.stage.classList.toggle("markup-original", !element.classList.contains("viewer-fit"));
          });
        } else {
          element.controls = true;
          element.preload = "metadata";
          element.playsInline = true;
          element.addEventListener("error", () => {
            if (this.active === session) this.message("This browser cannot play this file. Download the original.", true);
          }, {once: true});
        }
        session.url = URL.createObjectURL(new Blob([blob], {type: preview.mime}));
        element.src = session.url;
        if (tag === "img") {
          await this.decodeImage(element);
          if (this.active === session) {await this.annotate(session, 1, element, "markup-visual");if(this.active===session){const rotate=el("button","↻");rotate.type="button";rotate.className="icon-btn";rotate.title=t("Rotate image");rotate.setAttribute("aria-label",rotate.title);rotate.dataset.documentGroup="view";rotate.addEventListener("click",()=>openImageRotation(element,file.name,saveBlob));this.tools.append(rotate);}}
        } else {
          this.container.replaceChildren(element);
        }
      }
    } catch (error) {
      if (this.active === session && error.name !== "AbortError") {
        this.message(`${error.message || "Could not open the file."} You can download it above.`, true);
      }
    } finally {
      session.ready = true;
      session.edit?.updateControls?.();
    }
  }

  async showEditControls(session) {
    const url = session.path + "?view=edit";
    const {signal} = session.abort;
    const message = el("span");
    message.className = "edit-status";
    message.setAttribute("role", "status");
    try {
      const info = await this.request(url, {signal});
      if (this.active !== session) return;
      const suffix = extension(session.file.name);
      const edit = session.edit = {...info};
      const editPage = el("button", suffix === "pdf" ? "Edit form fields" : "Edit text");
      const editPdfText = el("button", "Edit PDF text");
      const recognizePdf = el("button", "Recognize scan");
      const pdfPages = el("button", "Pages");
      const pdfImages = el("button", "Image objects");
      const pdfMarks = el("button", "PDF page marks");
      const pdfPrepare = el("button", "Prepare PDF form");
      const pdfPreflight = el("button", "PDF preflight");
      const pdfTags = el("button", "PDF tags and reading order");
      const pdfRedaction = el("button", "Export redacted PDF copy");
      const pdfProtection = el("button", "Export password-protected PDF copy");
      const wordStructure = el("button", "Tables and sections");
      const wordSetup = el("button", "Page setup");
      const wordTable = el("button", "Insert table");
      const wordPicture = el("button", "Insert picture");
      const wordLink = el("button", "Insert link");
      const wordBreak = el("button", "Insert page break");
      const wordObject = el("button", "Insert document element");
      const wordDrawing = el("button", "Word shapes and charts");
      const wordArt = el("button", "WordArt");
      const smartArt = el("button", "SmartArt");
      const wordModel = el("button", "3D Models");
      const wordPosition = el("button", "Position and wrap objects");
      const wordGroups = el("button", "Group objects");
      const wordOutline = el("button", "Document headings");
      const wordRuler = el("button", "Show ruler");
      wordRuler.setAttribute("aria-pressed", "false");
      const wordGrid = el("button", "Show gridlines");
      wordGrid.setAttribute("aria-pressed", "false");
      const wordSort = el("button", "Sort Word paragraphs");
      const wordCount = el("button", "Word count");
      const wordZoom = el("select");
      wordZoom.setAttribute("aria-label", "Document zoom");
      wordZoom.title = "Document zoom";
      for (const scale of [75, 90, 100, 110, 125, 150]) wordZoom.append(new Option(`${scale}%`, scale));
      wordZoom.value = "100";
      const history = el("button", "Compare and versions");
      const savePage = el("button", "Save changes");
      const cancelPage = el("button", "Cancel");
      const review = el("button", "Review changes");
      const lockLabel = el("label", "Lock layout");
      const lock = el("input");
      lock.type = "checkbox";
      lockLabel.prepend(lock);
      lock.addEventListener("change", () => { edit.lockLayout = lock.checked; });
      const pasteLabel = el("label", "Keep paste formatting");
      lockLabel.classList.add("document-option");
      pasteLabel.classList.add("document-option");
      const pasteStyle = el("input");
      pasteStyle.type = "checkbox";
      pasteLabel.prepend(pasteStyle);
      pasteStyle.addEventListener("change", () => { edit.pasteFormat = pasteStyle.checked; });
      const pageLayout = el("button", "Page layout");
      pageLayout.setAttribute("aria-pressed", "false");
      for (const [button, path] of [
        [editPage, suffix === "pdf" ? "M5 3h14v18H5zM8 8h7m-7 4h7m-7 4h4" : "M4 20l1-4L17 4l3 3L8 19zM14 7l3 3"],
        [editPdfText, "M4 5h16M12 5v14m-4 0h8"],
        [recognizePdf, "M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5m4-3h8"],
        [pdfPages, "M7 3h13v15H7zM4 6v15h13m-7-14h7m-7 4h7"],
        [pdfImages, "M3 5h18v14H3zM4 17l5-5 3 3 3-2 5 4M8 8h1"],
        [pdfMarks, "M5 3h14v18H5zM8 7h8m-6 5h4m-6 5h8"],
        [pdfPrepare, "M5 3h14v18H5zM8 8h2v2H8zm5 1h3m-8 6h2v2H8zm5 1h3"],
        [pdfPreflight, "M5 3h14v18H5zM8 12l2 2 5-5M8 17h8"],
        [pdfTags, "M7 3v15m0-13h3m-3 6h3m-3 6h3m1-14h8v4h-8zm0 6h8v4h-8zm0 6h8v4h-8z"],
        [pdfRedaction, "M5 3h14v18H5zM8 7h8v3H8zm0 7h8v3H8z"],
        [pdfProtection, "M6 10h12v10H6zM9 10V7a3 3 0 0 1 6 0v3m-3 4v2"],
        [wordStructure, "M3 5h18v14H3zM3 10h18M3 15h18M9 5v14m6-14v14"],
        [wordSetup, "M6 3h12v18H6zM9 6h6v12H9zM3 8v8m18-8v8"],
        [wordTable, "M3 5h18v14H3zM3 10h18M3 15h18M10 5v14m5-14v14"],
        [wordPicture, "M3 5h18v14H3zM4 17l5-5 3 3 3-2 5 4M8 8h1"],
        [wordLink, "M9 15l6-6m-7 8-1 1a3 3 0 0 1-4-4l4-4a3 3 0 0 1 4 0m2 4a3 3 0 0 0 4 0l4-4a3 3 0 0 0-4-4l-1 1"],
        [wordBreak, "M5 9V3h14v6M5 15v6h14v-6M3 12h3m3 0h3m3 0h3m3 0h1"],
        [wordObject, "M6 3h8l4 4v14H6zM9 12h6m-3-3v6"],
        [wordDrawing, "M3 4h11v10H3zM14 9a6 6 0 1 1-5 6m4 1 2 2 3-5"],
        [wordArt, "M5 16L11 4h3l5 12M8 12h8M3 20q9-5 18 0"],
        [smartArt, "M8 3h8v5H8zM4 16h6v5H4zm10 0h6v5h-6zM12 8v4m-5 4v-4h10v4"],
        [wordModel, "M12 2 21 7v10l-9 5-9-5V7zm0 10L3 7m9 5 9-5m-9 5v10"],
        [wordPosition, "M4 4h16M4 8h6m4 0h6M4 12h6m4 0h6M4 16h6m4 0h6M4 20h16M10 7h4v10h-4z"],
        [wordGroups, "M3 3h18v18H3zM6 6h7v7H6zM11 11h7v7h-7z"],
        [wordOutline, "M4 4h16v16H4zM8 8h8m-6 4h6m-6 4h6"],
        [wordRuler, "M3 7h18v10H3zM6 7v4m4-4v3m4-3v4m4-4v3"],
        [wordGrid, "M4 4h16v16H4zM4 9h16M4 15h16M9 4v16m6-16v16"],
        [wordSort, "M3 11l3-7 3 7m-5-2h4m-5 6h6l-6 6h6m7-17v17m-3-3 3 3 3-3"],
        [wordCount, "M4 5h16M4 10h16M4 15h11m1 4 2 2 4-5"],
        [pageLayout, "M4 3h16v18H4zM8 7h8m-8 4h8m-8 4h6"],
        [history, "M4 5h7v14H4zm9 0h7v14h-7M6 9h3m6 4h3"],
      ]) toolIcon(button, path);
      const insertWordTools = [[wordTable, "table"], [wordPicture, "picture"], [wordLink, "link"], [wordBreak, "page-break"], [wordObject, "object"]];
      const wordTools = [...insertWordTools.map(([button]) => button), wordDrawing, wordArt, smartArt, wordModel, wordPosition, wordGroups, wordOutline, wordRuler, wordGrid, wordSort, wordCount, wordZoom];
      const pdfTools = [pdfPages, pdfImages, pdfMarks, pdfPrepare, pdfPreflight, pdfTags, pdfRedaction, pdfProtection];
      const controls = [editPage, editPdfText, recognizePdf, ...pdfTools, wordStructure, wordSetup, ...wordTools, history, savePage, cancelPage, review, lock, pasteStyle, pageLayout];
      const supportsEditing = suffix === "docx" || suffix === "pdf" || TEXT.has(suffix);
      for (const control of controls) if (control.tagName === "BUTTON") control.type = "button";
      savePage.className = "primary";
      pageLayout.hidden = !this.mindMapOptions.inlineDocument || !["pdf", "docx"].includes(suffix);
      wordTools.forEach(control => { control.hidden = suffix !== "docx"; });

      const updateControls = () => {
        editPage.hidden = !supportsEditing || Boolean(edit.draft);
        editPdfText.hidden = recognizePdf.hidden = suffix !== "pdf" || Boolean(edit.draft);
        history.hidden = !["pdf", "docx"].includes(suffix) || Boolean(edit.draft);
        wordStructure.hidden = wordSetup.hidden = suffix !== "docx" || Boolean(edit.draft);
        editPage.disabled = editPdfText.disabled = recognizePdf.disabled = wordStructure.disabled = wordSetup.disabled = history.disabled = !session.ready || Boolean(edit.pending);
        for (const control of pdfTools) {
          control.hidden = editPdfText.hidden;
          control.disabled = editPdfText.disabled;
        }
        savePage.hidden = cancelPage.hidden = !edit.draft;
        review.hidden = lockLabel.hidden = pasteLabel.hidden = !edit.draft?.review;
        pageLayout.disabled = !session.ready || Boolean(edit.draft || edit.pending);
        wordTools.forEach(control => { control.disabled = !session.ready || Boolean(edit.pending); });
        wordSort.disabled ||= Boolean(edit.draft);
        wordDrawing.disabled ||= Boolean(edit.draft);
        wordArt.disabled ||= Boolean(edit.draft);
        smartArt.disabled ||= Boolean(edit.draft);
        wordModel.disabled ||= Boolean(edit.draft);
        wordPosition.disabled ||= Boolean(edit.draft);
        wordGroups.disabled ||= Boolean(edit.draft);
        for (const [control] of insertWordTools) {
          control.disabled ||= Boolean(edit.draft);
          control.title = edit.draft ? "Save the current document edits to insert an object" : control.getAttribute("aria-label");
        }
      };
      edit.updateControls = updateControls;
      const execute = action => {
        if (this.active !== session) return;
        if (edit.pending) return edit.pending;
        for (const control of controls) control.disabled = true;
        message.textContent = "";
        message.classList.remove("error");
        const job = Promise.resolve().then(action).catch(error => {
          if (this.active === session) {
            message.textContent = error.message;
            message.classList.add("error");
          }
          throw error;
        }).finally(() => {
          edit.pending = null;
          for (const control of controls) control.disabled = false;
          updateControls();
        });
        edit.pending = job;
        return job;
      };
      const click = (control, action) => control.addEventListener("click", () => {
        void execute(action)?.catch(() => {});
      });
      const replace = file => {
        const params = new URLSearchParams({view: "edit", name: file.name, checksum: edit.checksum});
        return this.request(session.path + "?" + params, {file, signal});
      };
      const reload = async result => {
        if (this.active !== session) return;
        if (!result.changed) { message.textContent = "No changes to save."; return; }
        this.mindMapOptions.onAttachmentEdit?.(session.file);
        const refresh = this.open(session.noteId, session.file, session.canEdit);
        this.active.returnNoteId = session.returnNoteId;
        await refresh;
      };
      click(editPage, async () => {
        await session.markup?.flush();
        session.markup?.setMode(null);
        if (suffix === "docx") await this.editWordPage(session);
        else if (suffix === "pdf") await this.editPdfPage(session, replace);
        else await this.editTextPage(session, replace);
        if (edit.draft && session.markup) session.markup.open.hidden = true;
      });
      click(editPdfText, async () => {
        await session.markup?.flush();
        session.markup?.setMode(null);
        await this.editPdfContent(session);
        if (edit.draft && session.markup) session.markup.open.hidden = true;
      });
      click(recognizePdf, async () => {
        message.textContent = "Recognizing this page on your device…";
        await session.markup?.flush();
        session.markup?.setMode(null);
        await this.editPdfContent(session, true);
        if (edit.draft && session.markup) session.markup.open.hidden = true;
        if (edit.draft) message.textContent = "Review the recognized text before saving.";
      });
      click(pdfPages, async () => {
        await session.markup?.flush();
        session.markup?.setMode(null);
        await openPdfStudio(this, session, reload);
      });
      click(pdfImages, async () => {
        await session.markup?.flush();
        session.markup?.setMode(null);
        await openPdfImages(this, session, reload);
      });
      click(pdfMarks, async () => {
        await session.markup?.flush();
        session.markup?.setMode(null);
        openPdfMarks(this, session, reload);
      });
      click(pdfPrepare, async () => {
        await session.markup?.flush();
        session.markup?.setMode(null);
        openPdfPrepareForm(this, session, reload, pdfPrepare);
      });
      click(pdfPreflight, () => openPdfPreflight(this, session, pdfPreflight));
      click(pdfTags, async () => {
        await session.markup?.flush();
        openPdfTags(this, session, reload, pdfTags);
      });
      click(pdfRedaction, async () => {
        await session.markup?.flush();
        session.markup?.setMode(null);
        openPdfRedaction(this, session);
      });
      click(pdfProtection, async () => {
        await session.markup?.flush();
        session.markup?.setMode(null);
        openPdfProtection(this, session);
      });
      click(history, async () => {
        await session.markup?.flush();
        session.markup?.setMode(null);
        await openMaterialHistory(this, session, reload);
      });
      click(wordStructure, async () => {
        await session.markup?.flush();
        session.markup?.setMode(null);
        openWordStructure(this, session, reload);
      });
      click(wordSetup, async () => {
        await session.markup?.flush();
        session.markup?.setMode(null);
        openWordPageSetup(this, session, reload);
      });
      for (const [control, kind] of insertWordTools) click(control, async () => {
        await session.markup?.flush();
        session.markup?.setMode(null);
        openWordInsert(this, session, reload, kind);
      });
      click(wordDrawing, async () => {
        await session.markup?.flush();
        session.markup?.setMode(null);
        openWordDrawing(this, session, reload);
      });
      click(wordArt, async () => {
        await session.markup?.flush();
        session.markup?.setMode(null);
        openWordDrawing(this, session, reload, {wordArt: true});
      });
      click(smartArt, async () => {
        await session.markup?.flush();
        session.markup?.setMode(null);
        openWordDrawing(this, session, reload, {smartArt: true});
      });
      click(wordModel, async () => {
        await session.markup?.flush();
        session.markup?.setMode(null);
        const {openWordModel} = await import("./word-model.js");
        if (!session.abort.signal.aborted) openWordModel(this, session, reload, wordModel);
      });
      click(wordPosition, async () => {
        await session.markup?.flush();
        session.markup?.setMode(null);
        openWordDrawing(this, session, reload, {arrange: true});
      });
      click(wordGroups, async () => {
        await session.markup?.flush();
        session.markup?.setMode(null);
        openWordGroups(this, session, reload);
      });
      click(wordOutline, () => openWordOutline(this, session));
      click(wordRuler, () => {
        session.wordRuler = !session.wordRuler;
        this.container.querySelector(".word-page")?.classList.toggle("show-word-ruler", session.wordRuler);
        wordRuler.setAttribute("aria-pressed", String(session.wordRuler));
      });
      click(wordGrid, () => {
        session.wordGrid = !session.wordGrid;
        this.container.querySelector(".word-page")?.classList.toggle("show-word-grid", session.wordGrid);
        wordGrid.setAttribute("aria-pressed", String(session.wordGrid));
      });
      click(wordSort, async () => {
        await session.markup?.flush();
        session.markup?.setMode(null);
        openWordSort(this, session, reload);
      });
      click(wordCount, () => {
        const surface = this.container.querySelector(".word-page");
        if (!surface) return;
        const selection = surface.ownerDocument.getSelection();
        const selected = !selection?.isCollapsed && surface.contains(selection?.anchorNode) && surface.contains(selection?.focusNode);
        const text = selected ? selection.toString() : [...surface.querySelectorAll("[data-word-id]")].map(node => node.textContent).join("\n");
        const words = text.match(/[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu)?.length || 0;
        message.textContent = `${selected ? "Selection" : "Document"}: ${words} ${words === 1 ? "word" : "words"} · ${Array.from(text).length} characters`;
      });
      wordZoom.addEventListener("change", () => {
        const surface = this.container.querySelector(".word-page");
        if (!surface) return;
        session.wordZoom = Number(wordZoom.value) / 100;
        surface.style.zoom = session.wordZoom;
        this.container.classList.toggle("word-zoomed", session.wordZoom > 1);
        layoutWordTabs(surface);
      });
      wordCount.addEventListener("pointerdown", event => event.preventDefault());
      const startWordEditing = event => {
        if (!session.ready || edit.draft || edit.pending || session.markup?.mode) return;
        const drawing = event.target.closest("img[data-word-drawing]");
        if (event.type === "click") {
          this.container.querySelector(".word-drawing-selected")?.classList.remove("word-drawing-selected");
          session.selectedWordDrawing = drawing ? JSON.parse(drawing.dataset.wordDrawing).id : null;
          drawing?.classList.add("word-drawing-selected");
        }
        if (drawing) return;
        const link = event.target.closest("a.word-linked-text");
        if (link && event.type === "click") {
          if (event.metaKey || event.ctrlKey || event.detail === 0) return;
          event.preventDefault();
        }
        const paragraph = event.target.closest("[data-word-editable]");
        if (!paragraph) return;
        const selection = getSelection();
        const page = paragraph.closest(".word-page");
        let range = selection?.rangeCount && !selection.isCollapsed &&
          page.contains(selection.anchorNode) && page.contains(selection.focusNode) ? selection.getRangeAt(0).cloneRange() : null;
        if (!range && event.type === "pointerup") return;
        if (!range) range = document.caretRangeFromPoint?.(event.clientX, event.clientY)?.cloneRange();
        void execute(async () => {
          await this.editWordPage(session, paragraph, range);
          if (edit.draft && session.markup) session.markup.open.hidden = true;
        })?.catch(() => {});
      };
      if (suffix === "docx") {
        this.container.addEventListener("pointerdown", event => {
          // Selecting a drawing must not return focus to the outer note and clear the document ribbon.
          if (event.button === 0 && !edit.draft && !session.markup?.mode && event.target.closest("img[data-word-drawing]")) {
            event.preventDefault();
          }
        }, {signal});
        this.container.addEventListener("click", startWordEditing, {signal});
        this.container.addEventListener("pointerup", startWordEditing, {signal});
      } else if (TEXT.has(suffix) && this.mindMapOptions.inlineDocument) {
        this.container.addEventListener("dblclick", event => {
          if (session.ready && !edit.draft && !session.markup?.mode && event.target.closest(".markup-document")) {
            editPage.click();
          }
        }, {signal});
      }
      if (suffix === "pdf" && this.mindMapOptions.inlineDocument) {
        this.container.addEventListener("dblclick", event => {
          const page = event.target.closest("[data-inline-pdf-page]");
          if (!session.ready || edit.draft || session.markup?.mode || !page) return;
          void execute(async () => {
            await session.markup?.flush();
            const number = Number(page.dataset.inlinePdfPage);
            if (number !== session.pageNumber) await session.selectPage(number);
            if (number !== session.pageNumber) return;
            await this.editPdfContent(session, false);
            if (edit.draft && session.markup) session.markup.open.hidden = true;
          })?.catch(() => {});
        }, {signal});
      }
      const finish = async commit => {
        const draft = edit.draft;
        if (!draft) return;
        const result = commit ? await draft.save() : null;
        edit.draft = null;
        if (session.markup) session.markup.open.hidden = false;
        if (result?.checksum) edit.checksum = result.checksum;
        await draft.finish(Boolean(commit));
        if (this.active !== session) return;
        if (result?.changed) this.mindMapOptions.onAttachmentEdit?.(session.file);
        message.textContent = result?.changed ? "Saved" : "";
      };
      edit.commit = () => edit.draft ? execute(() => finish(true)) : edit.pending;
      click(savePage, () => finish(true));
      click(cancelPage, () => finish(false));
      click(review, () => {
        const result = edit.draft?.review?.();
        if (!result) return;
        openMaterialReview(...result, {signal,
          accept: () => void execute(() => finish(true))?.catch(() => {}),
          reject: () => void execute(() => finish(false))?.catch(() => {}),
        });
      });
      edit.pageLayout = pageLayout;
      click(pageLayout, async () => {
        await session.markup?.flush();
        session.markup?.setMode(null);
        session.pageLayout = !session.pageLayout;
        pageLayout.setAttribute("aria-pressed", String(session.pageLayout));
        this.container.classList.toggle("document-page-layout", session.pageLayout);
        if (suffix === "pdf") await this.renderPdfPage(session, session.pdfModes.ENABLE_STORAGE);
      });
      const groups = [[editPage, suffix === "pdf" ? "insert" : "text"], [pdfPrepare, "insert"], [editPdfText, "text"],
        [recognizePdf, "text"], [pdfPages, "layout"], [pdfImages, "layout"], [pdfMarks, "layout"], [wordStructure, "layout"], [wordSetup, "layout"], [history, "review"], [pdfPreflight, "review"], [pdfTags, "review"], [pdfRedaction, "review"], [pdfProtection, "review"],
        [savePage, "always"], [cancelPage, "always"], [review, "review"], [lockLabel, "layout"],
        [pasteLabel, "text"], ...insertWordTools.map(([control]) => [control, "insert"]), [wordDrawing, "insert"], [wordArt, "insert"], [smartArt, "insert"], [wordModel, "insert"], [wordCount, "review"], [pageLayout, "view"],
        [wordPosition, "layout"], [wordGroups, "layout"], [wordOutline, "view"], [wordRuler, "view"], [wordGrid, "view"], [wordZoom, "view"], [wordSort, "text"]];
      for (const [control, group] of groups) control.dataset.documentGroup = group;
      updateControls();
      this.editHost.replaceChildren(...groups.map(([control]) => control), message);
    } catch (error) {
      if (this.active === session) {
        message.textContent = error.message;
        message.classList.add("error");
        this.editHost.replaceChildren(message);
      }
    }
  }

  async editWordPage(session, target, caret) {
    const documentPage = this.container.querySelector(".word-page");
    if (!documentPage?.querySelector("[data-word-editable]")) throw new Error("This document has no supported text paragraphs to edit.");
    const initial = documentPage.cloneNode(true);
    const initialLayout = materialLayout(documentPage);
    const initialChanges = materialChanges(documentPage);
    const changes = wordDraft(documentPage, session.wordRuns);
    const {signal} = session.abort;
    documentPage.contentEditable = "true";
    documentPage.dataset.attachmentEditor = "word";
    documentPage.setAttribute("role", "textbox");
    documentPage.setAttribute("aria-label", "Word document");
    documentPage.setAttribute("aria-multiline", "true");
    documentPage.spellcheck = false;
    documentPage.setAttribute("autocorrect", "off");
    const shortcutAbort = new AbortController();
    bindMaterialShortcuts(documentPage, () => session.edit.commit(), shortcutAbort.signal);
    documentPage.focus({preventScroll: true});
    const selection = getSelection();
    const boundary = caret?.startContainer.parentElement?.closest('[contenteditable="false"]');
    if (caret && documentPage.contains(caret.startContainer) && documentPage.contains(caret.endContainer) &&
        (!boundary || !documentPage.contains(boundary))) {
      selection.removeAllRanges();
      selection.addRange(caret);
    } else {
      const range = document.createRange();
      range.selectNodeContents(target || documentPage.querySelector("[data-word-editable]"));
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
    }
    const protect = event => {
      const active = selection.rangeCount && selection.getRangeAt(0);
      if (active && !active.collapsed &&
          [...documentPage.querySelectorAll('[contenteditable="false"]')].some(node => active.intersectsNode(node))) {
        event.preventDefault();
      }
    };
    documentPage.addEventListener("beforeinput", protect);
    const paste = event => pasteMaterial(event, {formatted: session.edit.pasteFormat});
    documentPage.addEventListener("paste", paste);
    session.edit.draft = {
      review: () => [initialChanges, materialChanges(documentPage)],
      save: () => {
        const paragraphs = changes();
        if (session.edit.lockLayout && JSON.stringify(initialLayout) !== JSON.stringify(materialLayout(documentPage))) {
          throw new Error("The change moves content outside the locked Word layout.");
        }
        return paragraphs.length ? this.request(session.path + "?view=docx-edit", {
          body: {checksum: session.edit.checksum, rich: true, paragraphs, lockLayout: Boolean(session.edit.lockLayout)}, signal,
        }) : null;
      },
      finish: async commit => {
        shortcutAbort.abort();
        documentPage.removeEventListener("beforeinput", protect);
        documentPage.removeEventListener("paste", paste);
        if (commit) {
          const data = await this.request(session.path + "?view=document&layout=page&images=refs", {signal});
          if (this.active === session) await this.showOffice(session, data.sections);
        } else documentPage.replaceWith(initial);
      },
    };
  }

  async editTextPage(session, replace) {
    const {signal} = session.abort;
    const blob = await (await this.request(session.path, {blob: true, signal})).blob();
    if (this.active !== session) return;
    if (blob.size > TEXT_LIMIT) throw new Error("In-note text editing supports files up to 512 KiB.");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const source = new TextDecoder("utf-8", {fatal: true}).decode(bytes);
    const bom = byteHeader(bytes, [239, 187, 191]) ? "\uFEFF" : "";
    const documentPage = this.container.querySelector(".markup-document");
    if (!documentPage) throw new Error("Open the text file before editing it.");
    const content = [...documentPage.childNodes];
    const input = el("textarea");
    input.className = "document-source-editor";
    input.setAttribute("aria-label", "File text");
    input.value = source;
    input.spellcheck = false;
    input.setAttribute("autocorrect", "off");
    const original = input.value;
    documentPage.replaceChildren(input);
    if (session.pager) session.pager.hidden = true;
    input.focus({preventScroll: true});
    session.edit.draft = {
      save: () => {
        if (input.value === original) return null;
        const useCrlf = /\r\n/.test(source) && !/(^|[^\r])\n/.test(source);
        const text = useCrlf ? input.value.replaceAll("\n", "\r\n") : input.value;
        return replace(new File([bom, text], session.file.name));
      },
      finish: async commit => {
        if (commit && input.value !== original) {
          const refresh = this.open(session.noteId, session.file, session.canEdit);
          this.active.returnNoteId = session.returnNoteId;
          await refresh;
        } else {
          documentPage.replaceChildren(...content);
          if (session.pager) session.pager.hidden = false;
        }
      },
    };
  }

  async editPdfContent(session, scan = false) {
    if (!session.pdfPage || !session.pdf) throw new Error("Open the PDF page before editing it.");
    const pageNumber = session.pageNumber;
    const url = session.path + "?view=pdf-content&page=" + pageNumber + (scan ? "&mode=ocr" : "");
    const {signal} = session.abort;
    const {runs, checksum, background, recognition} = await this.request(url, {signal});
    if (this.active !== session || pageNumber !== session.pageNumber) return;
    if (checksum !== session.edit.checksum) throw new Error("The PDF changed. Reopen it before editing.");
    if (!runs.length) throw new Error(scan ? "No editable lines were recognized on this page." :
      "This page has no editable PDF text. Choose Recognize scan for an image-only page.");
    if (session.pdfPage.flow && runs.some((run, index) => index && Math.abs(run.baseline - runs[index - 1].baseline) <= 2)) {
      await this.usePageLayout(session);
      if (this.active !== session || pageNumber !== session.pageNumber) return;
    }
    const {stage, viewport, flow} = session.pdfPage;
    let canvas = null;
    if (!flow) {
      const task = session.pdf.getDocument({
        data: Uint8Array.from(atob(background), char => char.charCodeAt(0)),
        isEvalSupported: false, enableXfa: false, useWasm: false,
        cMapUrl: "/pdf/cmaps/", cMapPacked: true, standardFontDataUrl: "/pdf/standard_fonts/",
      });
      canvas = el("canvas");
      canvas.className = "pdf-text-background";
      canvas.ariaHidden = "true";
      try {
        const doc = await task.promise;
        const page = await doc.getPage(1);
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        await page.render({canvas, viewport: page.getViewport({scale: viewport.scale}),
          annotationMode: session.pdfModes.ENABLE}).promise;
      } finally {
        await task.destroy();
      }
    }
    if (this.active !== session || pageNumber !== session.pageNumber) return;
    const surface = el("div");
    surface.className = flow ? "pdf-note-editor" : "pdf-content-editor";
    surface.contentEditable = "true";
    surface.dataset.attachmentEditor = "pdf";
    bindMaterialShortcuts(surface, () => session.edit.commit(), signal);
    surface.spellcheck = false;
    surface.setAttribute("autocorrect", "off");
    surface.setAttribute("role", "textbox");
    surface.setAttribute("aria-label", scan ? "Recognized PDF page text" : "PDF page text");
    surface.setAttribute("aria-multiline", "true");
    const originals = new Map();
    for (const run of runs) {
      const text = el(flow ? "p" : "div");
      text.dataset.pdfId = run.id;
      if (!flow) {
        const [x, baseline] = viewport.convertToViewportPoint(run.x, run.baseline);
        text.style.left = 100 * x / viewport.width + "%";
        text.style.top = 100 * baseline / viewport.height + "%";
        text.style.color = run.color;
        text.style.setProperty("--pdf-font-size", run.size + "pt");
        text.style.setProperty("--pdf-text-rotation", viewport.rotation + "deg");
      }
      renderRuns(text, [{...run, source: 0}], run.id);
      surface.append(text);
      originals.set(run.id, readRuns(text, run.id));
    }
    surface.addEventListener("beforeinput", event => {
      if (event.inputType === "insertParagraph" || event.inputType === "insertLineBreak") event.preventDefault();
    });
    surface.addEventListener("paste", event => pasteMaterial(event, {formatted: session.edit.pasteFormat, singleLine: true}));
    stage.classList.add("pdf-content-active");
    if (flow) flow.hidden = true;
    if (canvas) stage.append(canvas);
    stage.append(surface);
    const initialChanges = materialChanges(surface);
    if (session.pager) session.pager.hidden = true;
    const syncScale = () => surface.style.setProperty("--material-scale", .75 * viewport.scale * stage.clientWidth / viewport.width);
    const observer = canvas ? new ResizeObserver(syncScale) : null;
    observer?.observe(stage);
    if (canvas) syncScale();
    const remove = () => {
      observer?.disconnect();
      surface.remove();
      canvas?.remove();
      if (flow) flow.hidden = false;
      stage.classList.remove("pdf-content-active");
    };
    signal.addEventListener("abort", remove, {once: true});
    let updated = false;
    session.edit.draft = {
      review: () => [initialChanges, materialChanges(surface)],
      save: async () => {
        const blocks = new Map([...surface.querySelectorAll("[data-pdf-id]")].map(node => [Number(node.dataset.pdfId), node]));
        const changes = [...originals].flatMap(([id, baseline]) => {
          const node = blocks.get(id);
          const parts = node ? readRuns(node, id, new Map(baseline.map(run => [run.source, run]))) : [];
          return JSON.stringify(parts) === JSON.stringify(baseline) ? [] : [{id, runs: parts}];
        });
        if (!changes.length) return null;
        const result = await this.request(url, {body: {checksum, runs: changes, recognition,
          lockLayout: Boolean(session.edit.lockLayout)}, signal});
        updated = result.changed;
        return result;
      },
      finish: async commit => {
        remove();
        signal.removeEventListener("abort", remove);
        if (session.pager) session.pager.hidden = false;
        if (commit && updated && this.active === session) {
          const source = await this.request(session.path, {blob: true, signal});
          const updatedBytes = new Uint8Array(await (await source.blob()).arrayBuffer());
          if (this.active !== session) return;
          const previous = session.pdfTask;
          await this.showPdf(session, updatedBytes);
          await previous?.destroy();
        }
      },
    };
    surface.focus({preventScroll: true});
  }

  async editPdfPage(session, replace) {
    if (session.pdfPage?.flow) await this.usePageLayout(session);
    if (!session.document || !session.pdfPage) throw new Error("Open the PDF before editing its fields.");
    const fields = await session.document.getFieldObjects();
    if (this.active !== session) return;
    const storage = session.document.annotationStorage;
    const entries = new Map(Object.entries(fields || {}).flatMap(([label, items]) => items
      .filter(field => ["text", "checkbox", "combobox", "radiobutton", "listbox"].includes(field.type)
        && field.editable && !field.password && (!field.hidden || field.type === "radiobutton"))
      .map(field => {
        let value = storage.getRawValue(field.id)?.value ?? field.value;
        if (field.type === "checkbox") value = value === true || value === field.exportValues;
        else if (field.type === "radiobutton") value = value === true || (value !== "Off" && value === field.exportValues);
        else if (field.type !== "listbox") value = String(value ?? "");
        return [field.id, {label, original: value, value, type: field.type, choices: field.items,
          multiline: field.multiline, maxLength: field.charLimit || 12_000,
          exportValue: field.exportValues, hidden: field.hidden, multiple: field.multipleSelection}];
      })));
    if (![...entries.values()].some(field => !field.hidden)) {
      throw new Error("This PDF has no editable form fields. Use the markup tools to add text on the page.");
    }
    const render = () => this.renderPdfFields(session, entries);
    const differs = field => field.initialized
      ? field.original.length !== field.value.length || field.original.some((choice, index) => choice !== field.value[index])
      : field.original !== field.value;
    session.edit.draft = {
      pdfRender: render,
      save: async () => {
        const changed = [...entries].filter(([, field]) => differs(field));
        if (!changed.length) return null;
        const previous = changed.map(([id]) => [id, storage.getRawValue(id)]);
        for (const [id, field] of changed) storage.setValue(id, {value: field.value});
        try { return await replace(new File([await session.document.saveDocument()], session.file.name)); }
        catch (error) {
          for (const [id, value] of previous) {
            if (value) storage.setValue(id, value);
            else storage.remove(id);
          }
          throw error;
        }
      },
      finish: async commit => {
        session.pdfPage?.stage.querySelector(".pdf-form-fields")?.remove();
        if (commit && this.active === session && [...entries.values()].some(differs)) {
          await this.renderPdfPage(session, session.pdfModes.ENABLE_STORAGE);
        }
      },
    };
    await render();
  }

  async renderPdfFields(session, entries) {
    const {page, viewport, stage} = session.pdfPage;
    const annotations = await page.getAnnotations({intent: "display"});
    if (this.active !== session || stage !== session.pdfPage?.stage || !session.edit?.draft) return;
    stage.querySelector(".pdf-form-fields")?.remove();
    const layer = el("div");
    layer.className = "pdf-form-fields";
    for (const item of annotations) {
      const field = entries.get(item.id);
      if (!field || field.hidden || !item.rect) continue;
      const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(item.rect);
      const listbox = field.type === "listbox";
      const input = el(field.type === "combobox" || listbox ? "select" : field.multiline ? "textarea" : "input");
      const radio = field.type === "radiobutton";
      const choice = item.alternativeText && item.alternativeText !== field.label
        ? item.alternativeText : field.exportValue;
      input.setAttribute("aria-label", radio ? `${field.label} — ${choice}` : field.label);
      input.spellcheck = false;
      input.setAttribute("autocorrect", "off");
      if (field.type === "checkbox") {
        input.type = "checkbox";
        input.checked = field.value;
      } else if (radio) {
        input.type = "radio";
        input.name = `${session.path}:${field.label}`;
        input.checked = field.value;
      } else if (field.type === "combobox") {
        if (!field.value) input.append(new Option("", ""));
        for (const choice of field.choices || []) input.append(new Option(choice.displayValue, choice.exportValue));
        input.value = field.value;
      } else if (listbox) {
        input.multiple = Boolean(field.multiple);
        input.size = Math.max(2, Math.min(5, field.choices?.length || 2));
        if (!field.initialized) {
          const stored = session.document.annotationStorage.getRawValue(item.id)?.value ?? item.fieldValue;
          field.original = Array.isArray(stored) ? [...stored] : stored == null ? [] : [stored];
          field.value = [...field.original];
          field.initialized = true;
        }
        for (const choice of field.choices || []) {
          input.append(new Option(choice.displayValue, choice.exportValue, false, field.value.includes(choice.exportValue)));
        }
      } else {
        input.maxLength = field.maxLength;
        input.value = field.value;
      }
      input.style.left = 100 * Math.min(x1, x2) / viewport.width + "%";
      const radioSize = radio ? Math.min(Math.abs(x2 - x1), Math.abs(y2 - y1), 22 * viewport.scale) : null;
      const top = radio ? (y1 + y2 - radioSize) / 2 : Math.min(y1, y2);
      input.style.top = 100 * top / viewport.height + "%";
      input.style.width = 100 * (radioSize ?? Math.abs(x2 - x1)) / viewport.width + "%";
      input.style.height = 100 * (radioSize ?? Math.abs(y2 - y1)) / viewport.height + "%";
      input.addEventListener("input", () => {
        if (radio) {
          if (input.checked) {
            for (const option of entries.values()) {
              if (option.type === "radiobutton" && option.label === field.label) option.value = option === field;
            }
          }
        } else if (listbox) {
          field.value = [...input.selectedOptions].map(option => option.value);
        } else {
          field.value = field.type === "checkbox" ? input.checked : input.value;
        }
      });
      layer.append(input);
    }
    stage.append(layer);
  }

  fileSize(bytes) {
    const unit = bytes < 1024 ? "B" : bytes < 1024 ** 2 ? "KiB" : "MiB";
    const amount = bytes / (unit === "B" ? 1 : unit === "KiB" ? 1024 : 1024 ** 2);
    return new Intl.NumberFormat(undefined, {maximumFractionDigits: 1}).format(amount) + " " + unit;
  }

  async decodeImage(image) {
    try { await image.decode(); }
    catch { throw new Error("This browser could not decode the image."); }
  }

  annotate(session, page, element, style) {
    if (this.active !== session) return;
    session.markup ??= new AttachmentMarkup(this, session);
    if (![...this.tools.children].includes(session.markup.tools)) this.tools.append(session.markup.tools);
    return session.markup.mount(page, element, style);
  }

  async pager(session, count, render) {
    if (this.active !== session) return;
    if (!count) { this.message("This document has no pages.", true); return; }
    if (count === 1) {
      await render(1);
      return;
    }
    const previous = el("button", "‹");
    const next = el("button", "›");
    const label = el("span");
    const pager = el("div");
    pager.className = "viewer-pager";
    pager.dataset.documentGroup = "view";
    session.pager = pager;
    previous.type = next.type = "button";
    previous.setAttribute("aria-label", "Previous page");
    next.setAttribute("aria-label", "Next page");
    label.setAttribute("aria-live", "polite");
    let moving = false;
    function update() {
      label.textContent = session.pageNumber + " / " + count;
      previous.disabled = moving || session.pageNumber === 1;
      next.disabled = moving || session.pageNumber === count;
    }
    const change = async page => {
      if (moving || this.active !== session || page < 1 || page > count) return;
      moving = true;
      update();
      try {
        await session.markup?.flush();
        if (this.active !== session) return;
      } catch {
        return;
      } finally {
        moving = false;
        update();
      }
      session.pageNumber = page;
      session.markup?.suspend();
      moving = true;
      update();
      try {
        await render(page);
      } catch (error) {
        if (this.active === session && error.name !== "RenderingCancelledException") {
          this.message(error.message || "Could not open this page.", true);
        }
      } finally {
        moving = false;
        update();
      }
    };
    session.selectPage = change;
    previous.addEventListener("click", () => { void change(session.pageNumber - 1); });
    next.addEventListener("click", () => { void change(session.pageNumber + 1); });
    pager.append(previous, label, next);
    this.tools.replaceChildren(pager);
    await change(session.pageNumber);
  }

  previewTable(rows, wordRows, session, spans, tableId, cellIndices) {
    const table = el("table");
    if (Number.isInteger(tableId)) table.dataset.wordTable = tableId;
    const body = el("tbody");
    for (const [index, row] of rows.entries()) {
      const line = el("tr");
      line.append(...row.map((value, column) => {
        const cell = el("td");
        if (cellIndices) cell.dataset.wordCell = cellIndices[index][column];
        const size = spans?.[index]?.[column];
        if (size?.rowSpan > 1) cell.rowSpan = size.rowSpan;
        if (size?.colSpan > 1) cell.colSpan = size.colSpan;
        const paragraphs = wordRows?.[index]?.[column];
        if (paragraphs?.length) cell.append(...paragraphs.map(block => block.rows
          ? this.previewTable(block.rows, block.cells, session, block.spans, block.wordTable, block.cellIndices) : this.officeParagraph(block, session)));
        else cell.textContent = value;
        return cell;
      }));
      body.append(line);
    }
    table.append(body);
    return table;
  }

  officeParagraph(block, session) {
    const paragraph = el(block.level ? "h" + Math.min(block.level, 6) : "p", block.text || "");
    const layout = block.layout || {};
    applyWordLayout(paragraph, layout);
    if (Number.isInteger(block.wordId)) {
      paragraph.dataset.wordId = block.wordId;
      if (block.runs) {
        paragraph.dataset.wordEditable = "true";
        session.wordRuns.set(block.wordId, block.runs);
        renderRuns(paragraph, block.runs, block.wordId);
        return paragraph;
      }
      paragraph.contentEditable = "false";
    }
    if (block.wrappedObjects?.length) {
      renderRuns(paragraph, [...block.wrappedObjects.map(image => ({object: true, images: [image]})), {text: block.text || ""}]);
    }
    if (block.bold) paragraph.style.fontWeight = "700";
    if (block.italic) paragraph.style.fontStyle = "italic";
    if (block.size) paragraph.style.fontSize = Math.min(48, Math.max(8, block.size)) + "pt";
    return paragraph;
  }

  async loadOfficeImage(session, image) {
    try {
      const ref = image.dataset.officeImage;
      if (ref) {
        session.officeImages ??= new Map();
        session.officeImageUrls ??= new Set();
        if (!session.officeImages.has(ref)) {
          const query = new URLSearchParams({view: "document-image", member: ref});
          const job = this.request(session.path + "?" + query, {blob: true, signal: session.abort.signal})
            .then(response => response.blob()).then(blob => {
              if (session.abort.signal.aborted) return null;
              const url = URL.createObjectURL(blob);
              session.officeImageUrls.add(url);
              return url;
            }).catch(error => {
              session.officeImages.delete(ref);
              throw error;
            });
          session.officeImages.set(ref, job);
        }
        const url = await session.officeImages.get(ref);
        if (!url || this.active !== session) return;
        image.src = url;
      }
      await this.decodeImage(image);
    } catch {
      if (this.active === session) {
        const placeholder = el("span", "Image preview unavailable");
        placeholder.className = "document-media-unavailable";
        image.replaceWith(placeholder);
      }
    }
  }

  async showOffice(session, sections) {
    if (!sections.length) {
      this.message("This document has no readable preview. You can download the original.");
      return;
    }
    session.wordRuns = new Map();
    const pages = sections.flatMap(section => {
      if (section.blocks || section.rows) return [section];
      return textPreviewPages(section.text || "").map(text => ({title: section.title, text}));
    });
    await this.pager(session, pages.length, async page => {
      const section = pages[page - 1];
      const article = el("article");
      article.className = "markup-document";
      const sheets = wordPreviewSheets(section);
      const paperWidth = sheets.length ? Math.max(0, ...sheets.map(sheet => sheet.layout.width || 0)) : section.layout?.width;
      if (extension(session.file.name) === "docx") {
        article.classList.add("word-page");
        article.classList.toggle("show-word-ruler", Boolean(session.wordRuler));
        article.classList.toggle("show-word-grid", Boolean(session.wordGrid));
        if (session.wordZoom) article.style.zoom = session.wordZoom;
        if (sheets.length) article.classList.add("word-sectioned");
        else sizeWordPaper(article, section.layout || {});
      }
      const tables = [section.rows, ...(section.blocks || []).map(block => block.rows)].filter(Boolean);
      const columns = Math.max(0, ...tables.flatMap(rows => rows.map(row => row.length)));
      if (columns > 6 && !section.layout?.width) article.style.inlineSize = Math.min(3400, columns * 110) + "px";
      if (section.title) article.append(el("h3", section.title));
      const images = [];
      const renderBlocks = (container, blocks) => {
        for (const block of blocks) {
          if (block.rows) container.append(this.previewTable(block.rows, block.cells, session, block.spans, block.wordTable, block.cellIndices));
          else if (block.image || block.imageRef) {
            const figure = el("img");
            figure.alt = "Image from the document";
            if (block.wordObject) {
              figure.alt = block.wordObject.label || "Word drawing object";
              figure.dataset.wordDrawing = JSON.stringify(block.wordObject);
            }
            if (block.imageRef) figure.dataset.officeImage = block.imageRef;
            else figure.src = block.image;
            figure.contentEditable = "false";
            if (block.wordObject?.rotation || block.wordObject?.flipH || block.wordObject?.flipV || block.wordObject?.placement) {
              const holder = el("span");
              holder.className = "word-inline-object";
              mountDrawingImage(holder, container, figure, block);
              container.append(holder);
            } else {
              if (block.width) figure.style.inlineSize = block.width + "pt";
              container.append(figure);
              images.push(this.loadOfficeImage(session, figure));
            }
          } else {
            container.append(this.officeParagraph(block, session));
          }
        }
      };
      const renderStationery = (container, layout, kind) => {
        const lines = (layout?.pageMarkVariants?.first ?? layout?.pageMarks)?.[kind];
        if (!lines?.length) return;
        const mark = el(kind);
        mark.className = "word-stationery";
        for (const line of lines) {
          const row = el("p");
          for (const fragment of line) {
            if (fragment !== null) row.append(fragment);
            else {
              const field = el("span", "[Page number]");
              field.title = "The page number is filled in when printed.";
              field.className = "word-page-number-field";
              row.append(field);
            }
          }
          mark.append(row);
        }
        container.append(mark);
      };
      if (section.blocks) {
        if (sheets.length) {
          for (const sheet of sheets) {
            const paper = el("section");
            paper.className = sheet.continuous ? "word-sheet word-sheet-continuous" : "word-sheet";
            if (sheet.continuous) sizeWordPaper(paper, {...sheet.layout, height: undefined});
            else sizeWordPaper(paper, sheet.layout);
            renderStationery(paper, sheet.layout, "header");
            renderBlocks(paper, section.blocks.slice(sheet.start, sheet.end));
            renderStationery(paper, sheet.layout, "footer");
            article.append(paper);
          }
        } else {
          renderStationery(article, section.layout, "header");
          renderBlocks(article, section.blocks);
          renderStationery(article, section.layout, "footer");
        }
      } else if (section.rows) {
        article.append(this.previewTable(section.rows));
      } else {
        article.append(el("pre", section.text || "No text found."));
      }
      if (article.classList.contains("word-page")) {
        orderWordDrawingLayers(article);
        for (const image of article.querySelectorAll(".word-inline-object img")) images.push(this.loadOfficeImage(session, image));
      }
      await Promise.all(images);
      if (this.active === session) {
        const mounted = this.annotate(session, page, article, "markup-fixed");
        if (paperWidth && session.markup.stage) session.markup.stage.style.inlineSize = `min(${paperWidth}pt, 100%)`;
        await mounted;
        session.wordTabsObserver?.disconnect();
        if (article.querySelector("[data-word-tabs]")) {
          let width;
          const observer = new ResizeObserver(() => {
            if (width === article.offsetWidth) return;
            width = article.offsetWidth;
            layoutWordTabs(article);
          });
          observer.observe(article);
          session.wordTabsObserver = observer;
          session.abort.signal.addEventListener("abort", () => observer.disconnect(), {once: true});
        }
      }
    });
  }

  async showPdf(session, data) {
    const pdf = await import("/pdf/pdf.mjs");
    if (this.active !== session) return;
    session.pdf = pdf;
    pdf.GlobalWorkerOptions.workerSrc = "/pdf/pdf.worker.mjs";
    session.pdfTask = pdf.getDocument({
      data, cMapUrl: "/pdf/cmaps/", cMapPacked: true, standardFontDataUrl: "/pdf/standard_fonts/",
      isEvalSupported: false, enableXfa: false, useWasm: false, useSystemFonts: true,
      maxImageSize: 60_000_000, canvasMaxAreaInBytes: 32_000_000,
    });
    session.pdfTask.onPassword = (submit, reason) => {
      if (this.active !== session) return;
      const form = el("form");
      form.className = "viewer-pager";
      const password = el("input");
      password.type = "password";
      password.required = true;
      password.setAttribute("aria-label", "PDF password");
      password.autocomplete = "off";
      const help = reason === pdf.PasswordResponses.INCORRECT_PASSWORD ? "Incorrect PDF password" : "Enter the PDF password.";
      const unlock = el("button", "Open PDF");
      form.append(el("span", help), password, unlock);
      form.addEventListener("submit", event => {
        event.preventDefault();
        const secret = password.value;
        password.value = "";
        submit(secret);
      });
      this.tools.replaceChildren(form);
      password.focus();
    };
    session.document = await session.pdfTask.promise;
    if (this.active !== session) return;
    this.tools.replaceChildren();
    session.pdfModes = pdf.AnnotationMode;
    await this.pager(session, session.document.numPages, () => this.renderPdfPage(session, pdf.AnnotationMode.ENABLE_STORAGE));
  }

  async usePageLayout(session) {
    if (!this.mindMapOptions?.inlineDocument || session.pageLayout) return;
    session.pageLayout = true;
    session.edit?.pageLayout?.setAttribute("aria-pressed", "true");
    this.container.classList.add("document-page-layout");
    if (session.pdfPage?.flow) await this.renderPdfPage(session, session.pdfModes.ENABLE_STORAGE);
  }

  async pdfNoteFlow(session, page) {
    if (!this.mindMapOptions?.inlineDocument || session.pageLayout || page.rotate) return null;
    const annotations = await page.getAnnotations();
    if (annotations.length) return null;
    const {OPS} = session.pdf;
    const {fnArray, argsArray} = await page.getOperatorList();
    const graphics = new Set([OPS.constructPath, OPS.paintFormXObjectBegin, OPS.shadingFill,
      OPS.paintImageMaskXObject, OPS.paintImageMaskXObjectGroup, OPS.paintImageMaskXObjectRepeat,
      OPS.paintImageXObject, OPS.paintImageXObjectRepeat, OPS.paintInlineImageXObject,
      OPS.paintInlineImageXObjectGroup, OPS.paintSolidColorImageMask]);
    if (fnArray.some((operator, index) => {
      if (graphics.has(operator) || operator === OPS.setFillColorN) return true;
      if (operator === OPS.setGState) {
        return argsArray[index][0].some(([key, value]) => key === "BM" ? value !== "source-over" :
          !["CA", "ca"].includes(key) || value !== 1);
      }
      if (operator === OPS.setTextRenderingMode) return argsArray[index][0] !== 0;
      if (operator !== OPS.setFillRGBColor) return false;
      const color = argsArray[index];
      return typeof color[0] === "string" ? color[0].toLowerCase() !== "#000000" : color.some(component => component !== 0);
    })) return null;
    const {items} = await page.getTextContent();
    const rows = [];
    let line = "", previous, previousEnd;
    const reference = items.find(item => item.str?.trim());
    for (const item of items) {
      if (!item.str?.trim()) continue;
      const [a, b, c, d, x, y] = item.transform;
      if (Math.abs(b) > .01 || Math.abs(c) > .01 || a < 0 || d < 0 || item.dir === "ttb" ||
          item.fontName !== reference.fontName || Math.abs(d - reference.transform[3]) > .5 ||
          (previous && y > previous.transform[5] + 3)) return null;
      if (previous && (previous.hasEOL || Math.abs(y - previous.transform[5]) > 3)) {
        rows.push(line);
        line = "";
      }
      if (line && (x < previousEnd - d / 2 || x - previousEnd > d * 2)) return null;
      if (line && x - previousEnd > d * .12 && !/\s$/.test(line) && !/^\s/.test(item.str)) line += " ";
      line += item.str;
      previous = item;
      previousEnd = x + item.width;
    }
    if (line) rows.push(line);
    if (!rows.length) return null;
    const article = el("div");
    article.className = "pdf-note-text";
    for (const row of rows) article.append(el("p", row));
    return article;
  }

  pdfCanvas(page, number, annotationMode) {
    const size = page.getViewport({scale: 1});
    const width = Math.max(200, this.container.clientWidth - 35);
    const displayScale = width / size.width;
    const scale = Math.min(displayScale * Math.min(devicePixelRatio || 1, 3),
      6144 / size.width, 6144 / size.height, Math.sqrt(20_000_000 / (size.width * size.height)));
    const viewport = page.getViewport({scale});
    const canvas = el("canvas");
    canvas.style.inlineSize = Math.min(width, size.width * scale) + "px";
    canvas.width = Math.max(1, Math.ceil(viewport.width));
    canvas.height = Math.max(1, Math.ceil(viewport.height));
    canvas.setAttribute("aria-label", `PDF, page ${number}`);
    return {canvas, viewport, render: page.render({canvas, viewport, annotationMode})};
  }

  inlinePdfPages(session, annotationMode, stage) {
    session.pdfFlow?.disconnect();
    const sequence = session.pageSequence;
    const current = () => this.active === session && sequence === session.pageSequence;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const sheet = entry.target;
        observer.unobserve(sheet);
        const number = Number(sheet.dataset.inlinePdfPage);
        void (async () => {
          try {
            const page = await session.document.getPage(number);
            if (!current()) return;
            const flow = await this.pdfNoteFlow(session, page);
            if (!current()) return;
            if (flow) sheet.replaceChildren(flow);
            else {
              const {canvas, render} = this.pdfCanvas(page, number, annotationMode);
              await render.promise;
              if (current()) sheet.replaceChildren(canvas);
            }
          } catch (error) {
            if (current()) sheet.textContent = error.message || `Page ${number} could not be displayed.`;
          }
        })();
      }
    }, {rootMargin: "400px"});
    session.pdfFlow = observer;
    const sheets = document.createDocumentFragment();
    for (let number = 1; number <= session.document.numPages; number++) {
      const sheet = number === session.pageNumber ? stage : el("div", `Page ${number}`);
      sheet.dataset.inlinePdfPage = number;
      if (sheet !== stage) {
        sheet.className = "note-pdf-sheet";
        observer.observe(sheet);
      }
      sheets.append(sheet);
    }
    this.container.replaceChildren(sheets);
  }

  async renderPdfPage(session, annotationMode) {
    const sequence = ++session.pageSequence;
    session.render?.cancel();
    session.pdfFlow?.disconnect();
    const number = session.pageNumber;
    const page = await session.document.getPage(number);
    if (this.active !== session || sequence !== session.pageSequence) return;
    const flow = await this.pdfNoteFlow(session, page);
    if (this.active !== session || sequence !== session.pageSequence) return;
    let content = flow, viewport = page.getViewport({scale: 1});
    if (!flow) {
      const {canvas, viewport: renderedViewport, render} = this.pdfCanvas(page, number, annotationMode);
      content = canvas;
      viewport = renderedViewport;
      session.render = render;
      await render.promise;
    }
    if (this.active === session && sequence === session.pageSequence) {
      await this.annotate(session, number, content, flow ? "markup-fixed pdf-note-stage" : "markup-visual");
      if (this.active !== session || sequence !== session.pageSequence) return;
      const stage = session.markup.stage;
      session.pdfPage = {page, viewport, stage, flow};
      if (this.mindMapOptions?.inlineDocument) this.inlinePdfPages(session, annotationMode, stage);
      await session.edit?.draft?.pdfRender?.();
    }
  }
}
