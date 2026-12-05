"""Edit horizontal PDF page text without rasterizing the document."""
from __future__ import annotations

import base64
import ctypes
import io
import math
from contextlib import closing, contextmanager
from pathlib import Path
from threading import RLock

from vault import MAX_ATTACHMENT, VaultError

MAX_RUNS = 1000
MAX_PREVIEW_BYTES = 16 * 1024 * 1024
PDF_LOCK = RLock()
FONT_DIRECTORY = Path(__file__).resolve().parent / "web" / "pdf" / "standard_fonts"
PALETTE = {"yellow": (255, 235, 112), "green": (187, 247, 208),
           "blue": (191, 219, 254), "pink": (251, 207, 232)}


@contextmanager
def open_page(data, number):
    try:
        import pypdfium2 as pdf
        from pypdfium2 import raw
    except ImportError as error:
        raise VaultError("Page text editing is available in the desktop app.", 415) from error
    with PDF_LOCK:
        try:
            with pdf.PdfDocument(data) as document:
                if type(number) is not int or not 1 <= number <= len(document):
                    raise VaultError("Invalid PDF page.")
                if raw.FPDF_GetSignatureCount(document) > 0:
                    raise VaultError("Signed PDFs are read-only in the page editor.", 415)
                with closing(document[number - 1]) as page:
                    if page.get_rotation():
                        raise VaultError("Rotated PDF pages need a desktop PDF editor.", 415)
                    yield pdf, raw, document, page
        except pdf.PdfiumError as error:
            raise VaultError("This PDF could not be edited. Use the original in a desktop PDF editor.", 422) from error


def page_text(page, raw):
    records = {}
    with closing(page.get_textpage()) as textpage:
        for index, obj in enumerate(page.get_objects(filter=[raw.FPDF_PAGEOBJ_TEXT], max_depth=1, textpage=textpage)):
            if index >= MAX_RUNS:
                raise VaultError("This page contains too many PDF text objects.", 413)
            text = obj.extract()
            matrix = obj.get_matrix()
            size = obj.get_font_size()
            if not text or len(text) > 4000 or any(ord(ch) < 32 for ch in text):
                continue
            if not (matrix.a > 0 and matrix.d > 0 and abs(matrix.b) < .001 and abs(matrix.c) < .001 and 0 < size <= 200):
                continue
            if raw.FPDFTextObj_GetTextRenderMode(obj) != raw.FPDF_TEXTRENDERMODE_FILL:
                continue
            font = obj.get_font()
            family = font.get_base_name()
            color = [ctypes.c_uint() for _ in range(4)]
            if not raw.FPDFPageObj_GetFillColor(obj, *color) or color[3].value != 255:
                continue
            left, bottom, right, top = obj.get_bounds()
            records[index] = (obj, {"id": index, "text": text, "box": [left, bottom, right, top], "x": matrix.e,
                                      "baseline": matrix.f, "size": size * matrix.d, "bold": font.get_weight() >= 600,
                                      "italic": "italic" in family.lower() or "oblique" in family.lower(),
                                      "color": "#" + "".join(f"{channel.value:02x}" for channel in color[:3])})
    return records


def pdf_editor_page(data, number):
    with open_page(data, number) as (pdf, raw, document, page):
        records = page_text(page, raw)
        if not records:
            return {"runs": []}
        for obj, _ in records.values():
            page.remove_obj(obj)
            obj.close()
        page.gen_content()
        output = io.BytesIO()
        with pdf.PdfDocument.new() as background:
            background.import_pages(document, [number - 1])
            background.save(output)
        if output.tell() > MAX_PREVIEW_BYTES:
            raise VaultError("This PDF page is too large for inline editing.", 413)
        return {"runs": [record for _, record in records.values()],
                "background": base64.b64encode(output.getvalue()).decode("ascii")}


def pdf_text_segments(value):
    if not isinstance(value, list) or len(value) > 160:
        raise VaultError("Invalid PDF formatting.")
    for item in value:
        if not isinstance(item, dict):
            raise VaultError("Invalid PDF formatting.")
        text = item.get("text")
        size = item.get("size")
        if (not isinstance(text, str) or len(text) > 4000 or any(ord(ch) < 32 or 0xD800 <= ord(ch) <= 0xDFFF for ch in text)
                or (size is not None and (type(size) not in {float, int} or not 6 <= size <= 96))
                or (item.get("highlight") is not None and (not isinstance(item["highlight"], str) or item["highlight"] not in PALETTE))
                or any(key in item and type(item[key]) is not bool for key in ("bold", "italic", "underline", "strike"))):
            raise VaultError("Enter single-line PDF text with a valid text style.")
    if sum(len(item["text"]) for item in value) > 4000:
        raise VaultError("This PDF text block is too large.")
    return value


def marked_font(raw, document, fonts, bold, italic):
    variant = ("BoldItalic" if italic else "Bold") if bold else ("Italic" if italic else "Regular")
    if variant not in fonts:
        data = (FONT_DIRECTORY / f"LiberationSans-{variant}.ttf").read_bytes()
        buffer = (ctypes.c_ubyte * len(data)).from_buffer_copy(data)
        font = raw.FPDFText_LoadFont(document, buffer, len(data), raw.FPDF_FONT_TRUETYPE, True)
        if not font:
            raise VaultError("Could not load the PDF editing font.", 500)
        fonts[variant] = font
    return fonts[variant]


def append_rect(raw, page, left, bottom, width, height, color):
    rect = raw.FPDFPageObj_CreateNewRect(left, bottom, width, height)
    if not rect:
        raise VaultError("Could not create the PDF text mark.", 422)
    if not (raw.FPDFPath_SetDrawMode(rect, raw.FPDF_FILLMODE_WINDING, False)
            and raw.FPDFPageObj_SetFillColor(rect, *color, 255)):
        raw.FPDFPageObj_Destroy(rect)
        raise VaultError("Could not format the PDF text.", 422)
    raw.FPDFPage_InsertObject(page, rect)


def build_text(raw, document, page, original, scripts, fonts):
    x, baseline = original["x"], original["baseline"]
    color = tuple(int(original["color"][start:start + 2], 16) for start in (1, 3, 5))
    for item in scripts:
        if not item["text"]:
            continue
        size = item.get("size") or original["size"]
        bold = item.get("bold", original["bold"])
        italic = item.get("italic", original["italic"])
        font = marked_font(raw, document, fonts, bold, italic)
        text = raw.FPDFPageObj_CreateTextObj(document, font, size)
        if not text:
            raise VaultError("Could not create a PDF text run.", 422)
        encoded = (item["text"] + "\0").encode("utf-16-le")
        value = (ctypes.c_ushort * (len(encoded) // 2)).from_buffer_copy(encoded)
        matrix = raw.FS_MATRIX(1, 0, 0, 1, x, baseline)
        bounds = [ctypes.c_float() for _ in range(4)]
        attached = False
        try:
            if not (raw.FPDFText_SetText(text, value) and raw.FPDFPageObj_SetMatrix(text, matrix)
                    and raw.FPDFPageObj_SetFillColor(text, *color, 255) and raw.FPDFPageObj_GetBounds(text, *bounds)):
                raise VaultError("This PDF text could not be saved.", 422)
            _, bottom, right, top = (entry.value for entry in bounds)
            if not math.isfinite(right) or right > page.get_bbox()[2] + 1:
                raise VaultError("The edited text extends off the PDF page. Decrease its size or shorten it.", 422)
            width = max(0, right - x)
            if width <= 0:
                raise VaultError("This text cannot be represented in the PDF editing font.", 422)
            if item.get("highlight"):
                append_rect(raw, page, x, min(bottom, baseline - size * .18), width, max(size, top - bottom), PALETTE[item["highlight"]])
            raw.FPDFPage_InsertObject(page, text)
            attached = True
            for style, height in (("underline", -.11), ("strike", .30)):
                if item.get(style):
                    append_rect(raw, page, x, baseline + height * size, width, max(.55, size * .05), color)
            x += width
        finally:
            if not attached:
                raw.FPDFPageObj_Destroy(text)


def edit_pdf_content(data, number, changes):
    if not isinstance(changes, list) or not 0 < len(changes) <= MAX_RUNS:
        raise VaultError("Select PDF text to edit.")
    with open_page(data, number) as (_, raw, document, page):
        records = page_text(page, raw)
        fonts = {}
        seen = set()
        try:
            for change in changes:
                index = change.get("id") if isinstance(change, dict) else None
                if type(index) is not int or index not in records or index in seen:
                    raise VaultError("This PDF text could not be identified. Reopen the page.", 409)
                seen.add(index)
                obj, original = records[index]
                segments = pdf_text_segments(change.get("runs"))
                page.remove_obj(obj)
                obj.close()
                build_text(raw, document, page, original, segments, fonts)
            page.gen_content()
            output = io.BytesIO()
            document.save(output)
            if output.tell() > MAX_ATTACHMENT:
                raise VaultError("The edited PDF exceeds the attachment limit.", 413)
            return output.getvalue()
        finally:
            for font in fonts.values():
                raw.FPDFFont_Close(font)
