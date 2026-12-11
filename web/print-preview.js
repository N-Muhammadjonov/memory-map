import {saveBlob} from "./native-downloads.js";

export class PrintPreview {
  constructor(dialog, request) {
    this.dialog = dialog;
    this.request = request;
    this.form = dialog.querySelector("form");
    this.control = name => this.form.elements.namedItem(name);
    this.sheets = dialog.querySelector(".print-sheets");
    this.summary = dialog.querySelector(".print-summary");
    this.position = dialog.querySelector(".print-position");
    this.error = dialog.querySelector(".print-error");
    this.form.addEventListener("submit", event => {
      event.preventDefault();
      void this.prepare();
    });
    this.form.addEventListener("input", () => {
      this.control("width").disabled = this.control("height").disabled = this.control("paper").value !== "custom";
      this.dialog.querySelector(".print-custom").hidden = this.control("width").disabled;
      this.invalidate();
      this.summary.textContent = "Update the preview to apply your changes.";
    });
    this.control("perSheet").addEventListener("change", () => {
      if (this.control("perSheet").value === "2") this.control("orientation").value = "landscape";
    });
    const action = (name, callback) => {
      const control = dialog.querySelector(`[data-print="${name}"]`);
      control.addEventListener("click", callback);
      return control;
    };
    this.prev = action("previous", () => this.turn(-1));
    this.next = action("next", () => this.turn(1));
    this.save = action("save", () => void this.deliver(false));
    this.print = action("print", () => void this.deliver(true));
    this.spread = action("spread", () => {
      const pressed = this.spread.getAttribute("aria-pressed") !== "true";
      this.spread.setAttribute("aria-pressed", String(pressed));
      void this.render();
    });
    action("close", () => this.close());
    dialog.addEventListener("cancel", event => { event.preventDefault(); this.close(); });
  }

  open(source) {
    if (this.dialog.open) return;
    this.source = source;
    this.dialog.querySelector(".print-source").textContent = source.name;
    this.dialog.showModal();
    void this.prepare();
  }

  close(force = false) {
    if (this.delivering && !force) return;
    this.invalidate();
    this.source = null;
    this.dialog.close();
    this.browserCleanup?.();
  }

  invalidate() {
    this.controller?.abort();
    this.controller = null;
    if (this.pdfTask) void this.pdfTask.destroy().catch(() => {});
    this.pdfTask = this.preview = null;
    this.sheets.replaceChildren();
    this.position.textContent = "";
    this.error.textContent = "";
    this.prev.disabled = this.next.disabled = this.spread.disabled = this.print.disabled = this.save.disabled = true;
  }

  async prepare() {
    if (this.delivering || !this.form.reportValidity() || !this.source) return;
    this.invalidate();
    const source = this.source;
    const controller = this.controller = new AbortController();
    const body = {
      attachment: source.attachment,
      paper: this.control("paper").value,
      orientation: this.control("orientation").value,
      width: this.control("width").valueAsNumber,
      height: this.control("height").valueAsNumber,
      margin: this.control("margin").valueAsNumber,
      pagesPerSheet: Number(this.control("perSheet").value),
      pages: this.control("pages").value,
    };
    this.summary.textContent = "Preparing print preview…";
    try {
      await source.flush();
      if (controller.signal.aborted) return;
      const response = await this.request(source.path, {body, blob: true, signal: controller.signal});
      const blob = await response.blob();
      const [pdf, data] = await Promise.all([import("/pdf/pdf.mjs"), blob.arrayBuffer()]);
      if (controller.signal.aborted) return;
      pdf.GlobalWorkerOptions.workerSrc = "/pdf/pdf.worker.mjs";
      const task = this.pdfTask = pdf.getDocument({data, cMapUrl: "/pdf/cmaps/", cMapPacked: true,
        standardFontDataUrl: "/pdf/standard_fonts/", isEvalSupported: false, useWasm: false, enableXfa: false});
      const document = await task.promise;
      if (controller.signal.aborted) return;
      this.preview = {document, blob, source, ticket: response.headers.get("X-Print-Token")};
      this.first = 1;
      await this.render();
      if (controller.signal.aborted) return;
      const selected = response.headers.get("X-Print-Selected-Pages");
      const total = response.headers.get("X-Print-Source-Pages");
      this.summary.textContent = `${selected} of ${total} document pages · ${document.numPages} ${document.numPages === 1 ? "sheet" : "sheets"}`;
      this.print.disabled = this.save.disabled = false;
    } catch (error) {
      if (this.controller !== controller) return;
      this.invalidate();
      this.summary.textContent = "Preview unavailable.";
      this.error.textContent = error.message;
    }
  }

  turn(direction) {
    if (!this.preview) return;
    const step = this.spread.getAttribute("aria-pressed") === "true" ? 2 : 1;
    this.first = Math.min(this.preview.document.numPages, Math.max(1, this.first + step * direction));
    void this.render();
  }

  async render() {
    const preview = this.preview;
    if (!preview) return;
    const first = this.first;
    const spread = this.spread.getAttribute("aria-pressed") === "true";
    const last = Math.min(preview.document.numPages, first + (spread ? 1 : 0));
    this.prev.disabled = first === 1;
    this.next.disabled = last >= preview.document.numPages;
    this.spread.disabled = preview.document.numPages < 2;
    const width = Math.min(520, Math.max(140, (this.sheets.clientWidth - 28) / (last === first ? 1 : 2)));
    const pages = [];
    try {
      for (let number = first; number <= last; number++) {
        const page = await preview.document.getPage(number);
        const bounds = page.getViewport({scale: 1});
        const scale = Math.min(width / bounds.width, 540 / bounds.height) * Math.min(window.devicePixelRatio, 2.5);
        pages.push(await this.renderPage(page, scale, number));
      }
      if (preview !== this.preview || first !== this.first || spread !== (this.spread.getAttribute("aria-pressed") === "true")) return;
      this.sheets.replaceChildren(...pages);
      this.position.textContent = `Sheet ${first === last ? first : `${first}–${last}`} of ${preview.document.numPages}`;
    } catch (error) {
      if (preview === this.preview) this.error.textContent = error.message;
    }
  }

  async renderPage(page, scale, number) {
    const viewport = page.getViewport({scale});
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", `Print sheet ${number}`);
    await page.render({canvasContext: canvas.getContext("2d", {alpha: false}), viewport, intent: "print"}).promise;
    return canvas;
  }

  async deliver(sendToPrinter) {
    const preview = this.preview;
    if (!preview || this.delivering) return;
    this.delivering = this.print.disabled = this.save.disabled = true;
    this.error.textContent = "";
    let consumed = false;
    try {
      if (!sendToPrinter) {
        await saveBlob(preview.blob, `${preview.source.name.replace(/\.pdf$/i, "")}-print.pdf`);
      } else if (preview.ticket && typeof window.pywebview?.api?.print_prepared_pdf === "function") {
        const result = await window.pywebview.api.print_prepared_pdf(preview.ticket);
        consumed = true;
        if (result?.error) throw new Error(result.error);
      } else {
        await this.printInBrowser(preview);
      }
    } catch (error) {
      if (this.preview === preview) this.error.textContent = error.message;
    } finally {
      this.delivering = false;
      if (this.preview === preview) {
        this.print.disabled = consumed;
        this.save.disabled = false;
        if (consumed) this.summary.textContent += " · Update preview to print again.";
      }
    }
  }

  async printInBrowser(preview) {
    const output = document.createElement("section");
    output.className = "print-output";
    const count = preview.document.numPages;
    const first = await preview.document.getPage(1);
    const {width, height} = first.getViewport({scale: 1});
    const scale = Math.min(2.5, Math.sqrt(36_000_000 / (count * width * height)));
    if (scale < 1) throw new Error("Print a smaller page range or save the prepared PDF to print the entire document.");
    for (let number = 1; number <= count; number++) {
      if (this.preview !== preview) return;
      const canvas = await this.renderPage(await preview.document.getPage(number), scale, number);
      canvas.style.width = `${width}pt`;
      canvas.style.height = `${height}pt`;
      output.append(canvas);
    }
    if (this.preview !== preview) return;
    const stylesheet = [...document.styleSheets].find(sheet => sheet.href && new URL(sheet.href).pathname === "/styles.css");
    const index = stylesheet.insertRule(`@page { size: ${width}pt ${height}pt; margin: 0 }`, stylesheet.cssRules.length);
    const rule = stylesheet.cssRules[index];
    const cleanup = this.browserCleanup = () => {
      window.removeEventListener("afterprint", cleanup);
      document.body.classList.remove("has-print-output");
      output.remove();
      const current = Array.from(stylesheet.cssRules).indexOf(rule);
      if (current >= 0) stylesheet.deleteRule(current);
      this.browserCleanup = null;
    };
    this.dialog.classList.add("printing");
    document.body.append(output);
    document.body.classList.add("has-print-output");
    window.addEventListener("afterprint", cleanup, {once: true});
    try { window.print(); }
    catch (error) { cleanup(); throw error; }
    finally { this.dialog.classList.remove("printing"); }
  }
}
