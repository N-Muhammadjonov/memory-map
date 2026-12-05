import {pasteMaterial, readRuns, renderRuns, wordDraft} from "./material-format.js";
import {materialChanges, materialLayout, openMaterialReview} from "./material-review.js";
import {openMaterialHistory} from "./material-history.js";
import {openWordStructure} from "./word-structure.js";
import {openPdfStudio} from "./pdf-studio.js";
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

function sizeWordPaper(element, paper) {
  if (paper.width) element.style.inlineSize = `min(100%, ${paper.width}pt)`;
  if (paper.height) element.style.minBlockSize = paper.height + "pt";
  for (const side of ["top", "right", "bottom", "left"]) {
    if (Number.isFinite(paper[side])) element.style.setProperty(`--word-${side}`, paper[side] + "pt");
  }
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
      if (session.pdfTask) void session.pdfTask.destroy().catch(() => {});
      if (session.url) URL.revokeObjectURL(session.url);
    }
    this.container.replaceChildren();
    this.container.classList.remove("canvas-content", "mind-map-content");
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
        const view = suffix === "docx" ? "?view=document&layout=page" : "?view=document";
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
          if (this.active === session) await this.annotate(session, 1, element, "markup-visual");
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
      const filePicker = el("input");
      filePicker.type = "file";
      filePicker.hidden = true;
      if (suffix) filePicker.accept = "." + suffix;
      const editPage = el("button", suffix === "pdf" ? "Edit form fields" : "Edit text");
      const editPdfText = el("button", "Edit PDF text");
      const recognizePdf = el("button", "Recognize scan");
      const pdfPages = el("button", "Pages");
      const wordStructure = el("button", "Tables and sections");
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
      const pasteStyle = el("input");
      pasteStyle.type = "checkbox";
      pasteLabel.prepend(pasteStyle);
      pasteStyle.addEventListener("change", () => { edit.pasteFormat = pasteStyle.checked; });
      const alternatives = el("details");
      alternatives.className = "document-file-actions";
      const more = el("summary", "File actions");
      const actions = el("div");
      const upload = el("button", "Upload edited version");
      const open = el("button", "Edit in desktop app");
      const save = el("button", "Save edits to vault");
      alternatives.append(more, actions);
      actions.append(open, save, upload);
      const controls = [editPage, editPdfText, recognizePdf, pdfPages, wordStructure, history, savePage, cancelPage, review, lock, pasteStyle, open, save, upload];
      const supportsEditing = suffix === "docx" || suffix === "pdf" || TEXT.has(suffix);
      for (const control of controls) if (control.tagName === "BUTTON") control.type = "button";
      savePage.className = "primary";
      open.hidden = !info.native;
      save.hidden = !info.workingCopy;

      const updateControls = () => {
        editPage.hidden = !supportsEditing || Boolean(edit.draft);
        editPdfText.hidden = recognizePdf.hidden = pdfPages.hidden = suffix !== "pdf" || Boolean(edit.draft);
        history.hidden = !["pdf", "docx"].includes(suffix) || Boolean(edit.draft);
        wordStructure.hidden = suffix !== "docx" || Boolean(edit.draft);
        editPage.disabled = editPdfText.disabled = recognizePdf.disabled = pdfPages.disabled = wordStructure.disabled = history.disabled = !session.ready || Boolean(edit.pending);
        savePage.hidden = cancelPage.hidden = !edit.draft;
        review.hidden = lockLabel.hidden = pasteLabel.hidden = !edit.draft?.review;
        alternatives.hidden = Boolean(edit.draft);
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
      if (suffix === "docx") this.container.addEventListener("click", event => {
        const paragraph = event.target.closest("[data-word-editable]");
        if (!paragraph || !session.ready || edit.draft || session.markup?.mode || !getSelection()?.isCollapsed) return;
        const range = document.caretRangeFromPoint?.(event.clientX, event.clientY);
        void execute(async () => {
          await this.editWordPage(session, paragraph, range?.cloneRange());
          if (edit.draft && session.markup) session.markup.open.hidden = true;
        })?.catch(() => {});
      }, {signal});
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
      click(open, async () => {
        await this.request(url, {body: {action: "open"}, signal});
        if (this.active !== session) return;
        save.hidden = false;
        message.textContent = "Save the working copy in your desktop editor, then save it to the vault here.";
      });
      click(save, async () => {
        await session.markup?.flush();
        await reload(await this.request(url, {body: {action: "save"}, signal}));
      });
      upload.addEventListener("click", () => filePicker.click());
      filePicker.addEventListener("change", () => {
        const [file] = filePicker.files;
        filePicker.value = "";
        if (file) void execute(async () => {
          await session.markup?.flush();
          await reload(await replace(file));
        })?.catch(() => {});
      });
      updateControls();
      this.editHost.replaceChildren(editPage, editPdfText, recognizePdf, pdfPages, wordStructure, history, lockLabel, pasteLabel,
        review, savePage, cancelPage, alternatives, filePicker, message);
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
    if (!documentPage?.querySelector("[data-word-editable]")) throw new Error("Open this Word layout in the desktop editor.");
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
    documentPage.focus({preventScroll: true});
    const selection = getSelection();
    if (caret && documentPage.contains(caret.startContainer) && !caret.startContainer.parentElement?.closest('[contenteditable="false"]')) {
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
        documentPage.removeEventListener("beforeinput", protect);
        documentPage.removeEventListener("paste", paste);
        if (commit) {
          const data = await this.request(session.path + "?view=document&layout=page", {signal});
          if (this.active === session) await this.showOffice(session, data.sections);
        } else documentPage.replaceWith(initial);
      },
    };
  }

  async editTextPage(session, replace) {
    const {signal} = session.abort;
    const blob = await (await this.request(session.path, {blob: true, signal})).blob();
    if (this.active !== session) return;
    if (blob.size > TEXT_LIMIT) throw new Error("Use a desktop editor for files larger than 512 KiB.");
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
    const {stage, viewport} = session.pdfPage;
    const task = session.pdf.getDocument({
      data: Uint8Array.from(atob(background), char => char.charCodeAt(0)),
      isEvalSupported: false, enableXfa: false, useWasm: false,
      cMapUrl: "/pdf/cmaps/", cMapPacked: true, standardFontDataUrl: "/pdf/standard_fonts/",
    });
    const canvas = el("canvas");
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
    if (this.active !== session || pageNumber !== session.pageNumber) return;
    const surface = el("div");
    surface.className = "pdf-content-editor";
    surface.contentEditable = "true";
    surface.dataset.attachmentEditor = "pdf";
    surface.spellcheck = false;
    surface.setAttribute("autocorrect", "off");
    surface.setAttribute("role", "textbox");
    surface.setAttribute("aria-label", scan ? "Recognized PDF page text" : "PDF page text");
    surface.setAttribute("aria-multiline", "true");
    const originals = new Map();
    for (const run of runs) {
      const text = el("div");
      text.dataset.pdfId = run.id;
      const [x, baseline] = viewport.convertToViewportPoint(run.x, run.baseline);
      text.style.left = 100 * x / viewport.width + "%";
      text.style.top = 100 * (baseline - .85 * run.size * viewport.scale) / viewport.height + "%";
      text.style.color = run.color;
      text.style.setProperty("--pdf-font-size", run.size + "pt");
      renderRuns(text, [{...run, source: 0}], run.id);
      surface.append(text);
      originals.set(run.id, readRuns(text, run.id));
    }
    surface.addEventListener("beforeinput", event => {
      if (event.inputType === "insertParagraph" || event.inputType === "insertLineBreak") event.preventDefault();
    });
    surface.addEventListener("paste", event => pasteMaterial(event, {formatted: session.edit.pasteFormat, singleLine: true}));
    stage.classList.add("pdf-content-active");
    stage.append(canvas, surface);
    const initialChanges = materialChanges(surface);
    if (session.pager) session.pager.hidden = true;
    const syncScale = () => surface.style.setProperty("--material-scale", .75 * viewport.scale * stage.clientWidth / viewport.width);
    const observer = new ResizeObserver(syncScale);
    observer.observe(stage);
    syncScale();
    const remove = () => { observer.disconnect(); surface.remove(); canvas.remove(); stage.classList.remove("pdf-content-active"); };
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
    if (!session.document || !session.pdfPage) throw new Error("Open the PDF before editing its fields.");
    const fields = await session.document.getFieldObjects();
    if (this.active !== session) return;
    const storage = session.document.annotationStorage;
    const entries = new Map(Object.entries(fields || {}).flatMap(([label, items]) => items
      .filter(field => field.type === "text" && field.editable && !field.password)
      .map(field => {
        const value = String(storage.getRawValue(field.id)?.value ?? field.value ?? "");
        return [field.id, {label, original: value, value, multiline: field.multiline, maxLength: field.charLimit || 12_000}];
      })));
    if (!entries.size) throw new Error("This PDF has no editable form fields. Use the markup tools to add text on the page.");
    const render = () => this.renderPdfFields(session, entries);
    session.edit.draft = {
      pdfRender: render,
      save: async () => {
        const changed = [...entries].filter(([, field]) => field.original !== field.value);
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
        if (commit && this.active === session && [...entries.values()].some(field => field.value !== field.original)) {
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
      if (!field || !item.rect) continue;
      const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(item.rect);
      const input = el(field.multiline ? "textarea" : "input");
      input.setAttribute("aria-label", field.label);
      input.spellcheck = false;
      input.setAttribute("autocorrect", "off");
      input.maxLength = field.maxLength;
      input.value = field.value;
      input.style.left = 100 * Math.min(x1, x2) / viewport.width + "%";
      input.style.top = 100 * Math.min(y1, y2) / viewport.height + "%";
      input.style.width = 100 * Math.abs(x2 - x1) / viewport.width + "%";
      input.style.height = 100 * Math.abs(y2 - y1) / viewport.height + "%";
      input.addEventListener("input", () => { field.value = input.value; });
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
    previous.addEventListener("click", () => { void change(session.pageNumber - 1); });
    next.addEventListener("click", () => { void change(session.pageNumber + 1); });
    pager.append(previous, label, next);
    this.tools.replaceChildren(pager);
    await change(session.pageNumber);
  }

  previewTable(rows, wordRows, session, spans, tableId) {
    const table = el("table");
    if (Number.isInteger(tableId)) table.dataset.wordTable = tableId;
    const body = el("tbody");
    for (const [index, row] of rows.entries()) {
      const line = el("tr");
      line.append(...row.map((value, column) => {
        const cell = el("td");
        const size = spans?.[index]?.[column];
        if (size?.rowSpan > 1) cell.rowSpan = size.rowSpan;
        if (size?.colSpan > 1) cell.colSpan = size.colSpan;
        const paragraphs = wordRows?.[index]?.[column];
        if (paragraphs?.length) cell.append(...paragraphs.map(block => block.rows
          ? this.previewTable(block.rows, block.cells, session, block.spans, block.wordTable) : this.officeParagraph(block, session)));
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
    if (layout.align) paragraph.style.textAlign = layout.align;
    if (layout.rtl) paragraph.dir = "rtl";
    if (layout.line) paragraph.style.lineHeight = String(layout.line);
    if (layout.linePt) paragraph.style.lineHeight = layout.linePt + "pt";
    if (layout.pageBreak) paragraph.classList.add("word-page-break");
    for (const [property, value] of Object.entries({marginTop: layout.before, marginBottom: layout.after,
      marginLeft: layout.left, marginRight: layout.right, textIndent: layout.first ?? (layout.hanging && -layout.hanging)})) {
      if (Number.isFinite(value)) paragraph.style[property] = value + "pt";
    }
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
    if (block.bold) paragraph.style.fontWeight = "700";
    if (block.italic) paragraph.style.fontStyle = "italic";
    if (block.size) paragraph.style.fontSize = Math.min(48, Math.max(8, block.size)) + "pt";
    return paragraph;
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
      const sheets = section.sheets || [];
      const paperWidth = sheets.length ? Math.max(0, ...sheets.map(sheet => sheet.layout.width || 0)) : section.layout?.width;
      if (extension(session.file.name) === "docx") {
        article.classList.add("word-page");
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
          if (block.rows) container.append(this.previewTable(block.rows, block.cells, session, block.spans, block.wordTable));
          else if (block.image) {
            const figure = el("img");
            figure.alt = "Image from the document";
            figure.src = block.image;
            figure.contentEditable = "false";
            container.append(figure);
            images.push(this.decodeImage(figure).catch(() => figure.remove()));
          } else {
            container.append(this.officeParagraph(block, session));
          }
        }
      };
      if (section.blocks) {
        if (sheets.length) {
          for (const sheet of sheets) {
            const paper = el("section");
            paper.className = sheet.continuous ? "word-sheet word-sheet-continuous" : "word-sheet";
            if (sheet.continuous) sizeWordPaper(paper, {...sheet.layout, height: undefined});
            else sizeWordPaper(paper, sheet.layout);
            renderBlocks(paper, section.blocks.slice(sheet.start, sheet.end));
            article.append(paper);
          }
        } else renderBlocks(article, section.blocks);
      } else if (section.rows) {
        article.append(this.previewTable(section.rows));
      } else {
        article.append(el("pre", section.text || "No text found."));
      }
      if (article.classList.contains("word-page")) {
        for (const image of article.querySelectorAll(".word-inline-object img")) images.push(this.decodeImage(image).catch(() => {}));
      }
      await Promise.all(images);
      if (this.active === session) {
        const mounted = this.annotate(session, page, article, "markup-fixed");
        if (paperWidth && session.markup.stage) session.markup.stage.style.inlineSize = `min(${paperWidth}pt, 100%)`;
        await mounted;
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
      maxImageSize: 20_000_000, canvasMaxAreaInBytes: 32_000_000,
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

  async renderPdfPage(session, annotationMode) {
    const sequence = ++session.pageSequence;
    session.render?.cancel();
    const page = await session.document.getPage(session.pageNumber);
    if (this.active !== session || sequence !== session.pageSequence) return;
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
    canvas.setAttribute("aria-label", `PDF, page ${session.pageNumber}`);
    session.render = page.render({canvas, viewport, annotationMode});
    await session.render.promise;
    if (this.active === session && sequence === session.pageSequence) {
      await this.annotate(session, session.pageNumber, canvas, "markup-visual");
      if (this.active !== session || sequence !== session.pageSequence) return;
      session.pdfPage = {page, viewport, stage: session.markup.stage};
      await session.edit?.draft?.pdfRender?.();
    }
  }
}

