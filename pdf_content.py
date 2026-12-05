"""Edit horizontal PDF page text without rasterizing the document."""
from __future__ import annotations

import base64
import ctypes
import io
import json
import math
import re
from contextlib import closing, contextmanager
from hashlib import sha256
from pathlib import Path
from threading import RLock

from vault import MAX_ATTACHMENT, VaultError
from pdf_ocr import recognized_lines

MAX_RUNS = 1000
MAX_PREVIEW_BYTES = 16 * 1024 * 1024
PDF_LOCK = RLock()
FONT_DIRECTORY = Path(__file__).resolve().parent / "web" / "pdf" / "standard_fonts"
PALETTE = {"yellow": (255, 235, 112), "green": (187, 247, 208),
           "blue": (191, 219, 254), "pink": (251, 207, 232)}


def pdf_comparison_text(data):
    try:
        import pypdfium2 as pdf
    except ImportError as error:
        raise VaultError("PDF comparison is available in the desktop app.", 415) from error
    with PDF_LOCK:
        try:
            with pdf.PdfDocument(data) as document:
                sections = []
                remaining = 120_000
                for index in range(min(len(document), 100)):
                    with closing(document[index]) as page, closing(page.get_textpage()) as text:
                        extracted = text.get_text_range(0, min(remaining, text.count_chars())) if text.count_chars() else ""
                        sections.append(f"Page {index + 1}\n{extracted}")
                        remaining -= len(extracted)
                    if remaining <= 0:
                        break
                return "\n\n".join(sections)
        except pdf.PdfiumError as error:
            raise VaultError("This PDF could not be read for comparison.", 422) from error


def edit_pdf_pages(data, plan, annexes=(), *, extract=False):
    try:
        import pypdfium2 as pdf
        from pypdfium2 import raw
    except ImportError as error:
        raise VaultError("PDF page editing is available in the desktop app.", 415) from error
    if not isinstance(plan, list) or not 0 < len(plan) <= 600:
        raise VaultError("Keep or select at least one PDF page.")
    with PDF_LOCK:
        try:
            with pdf.PdfDocument(data) as source:
                if raw.FPDF_GetSignatureCount(source):
                    raise VaultError("Signed PDFs are read-only in the page studio.", 415)
                order, rotations = [], {}
                for entry in plan:
                    page = entry.get("page") if isinstance(entry, dict) else None
                    turn = entry.get("rotate", 0) if isinstance(entry, dict) else None
                    if type(page) is not int or page in rotations or not 1 <= page <= len(source) or type(turn) is not int or turn not in (0, 90, 180, 270):
                        raise VaultError("Invalid or repeated PDF page in the page studio.")
                    order.append(page - 1)
                    rotations[page] = turn
                page_map = {page + 1: (index + 1, rotations[page + 1]) for index, page in enumerate(order)}
                if extract:
                    with pdf.PdfDocument.new() as output:
                        output.import_pages(source, pages=order)
                        return page_studio_bytes(pdf, raw, output, page_map, annexes), page_map
                current = list(range(len(source)))
                for target, index in enumerate(order):
                    old = current.index(index)
                    if old != target:
                        selected = (ctypes.c_int * 1)(old)
                        if not raw.FPDF_MovePages(source, selected, 1, target):
                            raise VaultError("Could not move this PDF page.", 422)
                        current.insert(target, current.pop(old))
                for index in range(len(current) - 1, len(order) - 1, -1):
                    source.del_page(index)
                return page_studio_bytes(pdf, raw, source, page_map, annexes), page_map
        except pdf.PdfiumError as error:
            raise VaultError("This PDF could not be processed in the page studio.", 422) from error


def page_studio_bytes(pdf, raw, document, page_map, annexes):
    for index, turn in page_map.values():
        if turn:
            with closing(document[index - 1]) as page:
                page.set_rotation((page.get_rotation() + turn) % 360)
    for contents in annexes:
        with pdf.PdfDocument(contents) as annex:
            if raw.FPDF_GetSignatureCount(annex):
                raise VaultError("A signed PDF cannot be merged in the page studio.", 415)
            if len(document) + len(annex) > 600:
                raise VaultError("The page studio supports up to 600 output pages.", 413)
            document.import_pages(annex)
    stream = io.BytesIO()
    document.save(stream)
    if stream.tell() > MAX_ATTACHMENT:
        raise VaultError("The edited PDF exceeds the attachment limit.", 413)
    return stream.getvalue()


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


def page_background(pdf, document, number):
    output = io.BytesIO()
    with pdf.PdfDocument.new() as background:
        background.import_pages(document, [number - 1])
        background.save(output)
    if output.tell() > MAX_PREVIEW_BYTES:
        raise VaultError("This PDF page is too large for inline editing.", 413)
    return base64.b64encode(output.getvalue()).decode("ascii")


def pdf_editor_page(data, number, *, scan=False):
    with open_page(data, number) as (pdf, raw, document, page):
        if scan:
            obj, image, lines = scan_page(raw, page)
            if not lines:
                return {"runs": []}
            clear_scanned_lines(pdf, page, obj, image, lines.values())
            return {"runs": [item[2] for item in lines.values()], "recognition": recognition_id(lines),
                    "background": page_background(pdf, document, number)}
        records = page_text(page, raw)
        if not records:
            return {"runs": []}
        for obj, _ in records.values():
            page.remove_obj(obj)
            obj.close()
        page.gen_content()
        return {"runs": [record for _, record in records.values()],
                "background": page_background(pdf, document, number)}


def overlaps(a, b):
    return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]


def scan_page(raw, page):
    try:
        from PIL import Image  # noqa: F401 - needed by the PDFium bitmap bridge
    except ImportError as error:
        raise VaultError("Scan recognition is available in the desktop app.", 415) from error
    scans = []
    page_bounds = page.get_bbox()
    area = (page_bounds[2] - page_bounds[0]) * (page_bounds[3] - page_bounds[1])
    for obj in page.get_objects(filter=[raw.FPDF_PAGEOBJ_IMAGE], max_depth=1):
        matrix = obj.get_matrix()
        if (matrix.a > 0 and matrix.d > 0 and abs(matrix.b) < .001 and abs(matrix.c) < .001
                and matrix.a * matrix.d >= .6 * area):
            scans.append((obj, matrix))
    if len(scans) != 1:
        raise VaultError("This page needs one flat scanned image for text recognition.", 415)
    obj, matrix = scans[0]
    meta = obj.get_metadata()
    if not 0 < meta.width * meta.height <= 25_000_000:
        raise VaultError("This scan is too large for in-place OCR.", 413)
    with closing(obj.get_bitmap()) as bitmap:
        picture = bitmap.to_pil()
        if picture.mode == "RGBA" and picture.getextrema()[3] != (255, 255):
            raise VaultError("Scans with a transparent background cannot be edited in place.", 415)
        image = picture.convert("RGB")
    sx, sy = matrix.a / image.width, matrix.d / image.height

    def pdf_box(rect):
        left, top, right, bottom = rect
        return (matrix.e + left * sx, matrix.f + matrix.d - bottom * sy,
                matrix.e + right * sx, matrix.f + matrix.d - top * sy)

    occupied = [record["box"] for _, record in page_text(page, raw).values()]
    lines = {}
    for index, (text, rect, paper, ink) in enumerate(recognized_lines(image)):
        box = pdf_box(rect)
        if index >= MAX_RUNS:
            raise VaultError("The scan contains too many recognized lines.", 413)
        if (not all(bound - 1 <= point <= upper + 1 for point, bound, upper in zip(box, page_bounds[:2] * 2, page_bounds[2:] * 2))
                or any(overlaps(box, other) for other in occupied)):
            continue
        left, bottom, right, top = pdf_box(ink)
        size = max(6, min(96, (top - bottom) / .75))
        color = "#111111" if sum(paper) >= 380 else "#ffffff"
        lines[index] = (rect, paper, {"id": index, "text": text, "box": box, "x": left,
                                       "baseline": bottom + size * .08, "size": size, "color": color})
        occupied.append(box)
    return obj, image, lines


def recognition_id(lines):
    return sha256(json.dumps(lines, ensure_ascii=True, separators=(",", ":")).encode()).hexdigest()


def clear_scanned_lines(pdf, page, obj, image, lines):
    for rect, color, _ in lines:
        image.paste(color, rect)
    with closing(pdf.PdfBitmap.from_pil(image)) as bitmap:
        obj.set_bitmap(bitmap, [page])
    page.gen_content()


def remove_hidden_scan_text(raw, page, regions):
    for obj in list(page.get_objects(filter=[raw.FPDF_PAGEOBJ_TEXT], max_depth=1)):
        if raw.FPDFTextObj_GetTextRenderMode(obj) != raw.FPDF_TEXTRENDERMODE_INVISIBLE:
            continue
        box = obj.get_bounds()
        for region in regions:
            if not overlaps(box, region):
                continue
            if not (region[0] <= box[0] <= box[2] <= region[2] and region[1] <= box[1] <= box[3] <= region[3]):
                raise VaultError("An existing OCR text layer crosses this line. This scan needs a PDF editor that can rebuild the whole text layer.", 415)
            page.remove_obj(obj)
            obj.close()
            break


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
                or (item.get("color") is not None and (not isinstance(item["color"], str) or not re.fullmatch(r"#[0-9a-fA-F]{6}", item["color"])))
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


def build_text(raw, document, page, original, scripts, fonts, *, lock_layout=False):
    x, baseline = original["x"], original["baseline"]
    for item in scripts:
        if not item["text"]:
            continue
        size = item.get("size") or original["size"]
        hex_color = item.get("color") or original["color"]
        color = tuple(int(hex_color[start:start + 2], 16) for start in (1, 3, 5))
        bold = item.get("bold", original.get("bold", False))
        italic = item.get("italic", original.get("italic", False))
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
            if lock_layout and (right > original["box"][2] + 1 or bottom < original["box"][1] - 1 or top > original["box"][3] + 1):
                raise VaultError("The edited text does not fit inside the locked PDF text box.", 422)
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


def edit_pdf_content(data, number, changes, *, scan=False, recognition=None, lock_layout=False):
    if not isinstance(changes, list) or not 0 < len(changes) <= MAX_RUNS:
        raise VaultError("Select PDF text to edit.")
    with open_page(data, number) as (pdf, raw, document, page):
        if scan:
            obj, image, lines = scan_page(raw, page)
            if recognition != recognition_id(lines):
                raise VaultError("The OCR results changed. Recognize this page again before saving.", 409)
            records = {key: (None, values[2]) for key, values in lines.items()}
        else:
            records = page_text(page, raw)
        fonts = {}
        seen = set()
        edits = []
        try:
            for change in changes:
                index = change.get("id") if isinstance(change, dict) else None
                if type(index) is not int or index not in records or index in seen:
                    raise VaultError("This PDF text could not be identified. Reopen the page.", 409)
                seen.add(index)
                text_object, original = records[index]
                segments = pdf_text_segments(change.get("runs"))
                edits.append((text_object, original, segments))
            if scan:
                remove_hidden_scan_text(raw, page, [lines[index][2]["box"] for index in seen])
                clear_scanned_lines(pdf, page, obj, image, (lines[index] for index in seen))
            for text_object, original, segments in edits:
                if text_object is not None:
                    page.remove_obj(text_object)
                    text_object.close()
                build_text(raw, document, page, original, segments, fonts, lock_layout=lock_layout)
            page.gen_content()
            output = io.BytesIO()
            document.save(output)
            if output.tell() > MAX_ATTACHMENT:
                raise VaultError("The edited PDF exceeds the attachment limit.", 413)
            return output.getvalue()
        finally:
            for font in fonts.values():
                raw.FPDFFont_Close(font)
