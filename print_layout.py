# Copyright (c) 2026 Nurmuhammad Muhammadjonov. All rights reserved.
# Unauthorized copying, modification, redistribution or derivative works are prohibited
# except as permitted by applicable law, existing licenses or written authorization

'''Prepare physical print sheets from PDF pages without rasterizing page content.'''

from __future__ import annotations
import io
import math
import re
import textwrap
from contextlib import closing
from dataclasses import dataclass
from vault import VaultError
POINTS_PER_MM = 2.834645669291339
PAPER_MM = {'a5': (148, 210), 'a4': (210, 297), 'a3': (297, 420), 'letter': (215.9, 279.4), 'legal': (215.9, 355.6)}

@dataclass(frozen=True)
class PrintSettings:
    width: float
    height: float
    margin: float
    pages_per_sheet: int
    page_range: str
    @classmethod
    def read(cls, data):
        paper = data.get('paper', 'a4')
        orientation = data.get('orientation', 'portrait')
        per_sheet = data.get('pagesPerSheet', 1)
        page_range = data.get('pages', '')
        if type(per_sheet) is not int or per_sheet not in (1, 2):
            raise VaultError('Choose one or two pages per sheet.')
        if orientation not in ('portrait', 'landscape'):
            raise VaultError('Choose portrait or landscape orientation.')
        if not isinstance(page_range, str) or len(page_range) > 200 or not re.fullmatch('[0-9,\\-– ]*', page_range):
            raise VaultError('Enter page numbers or ranges such as 1-3, 5.')
        def number(key, default, lower, upper):
            value = data.get(key, default)
            if type(value) not in (float, int) or not lower <= value <= upper:
                raise VaultError(f'{key} must be between {lower} and {upper} mm.')
            return value

        if paper == 'custom':
            width = number('width', None, 70, 600)
            height = number('height', None, 70, 600)
        elif isinstance(paper, str) and paper in PAPER_MM:
            width, height = PAPER_MM[paper]
        else:
            raise VaultError('Choose a supported paper size.')
        width, height = sorted((width, height), reverse=orientation == 'landscape')
        margin = number('margin', 12, 0, min(60, min(width, height) / 4))
        return cls(width * POINTS_PER_MM, height * POINTS_PER_MM, margin * POINTS_PER_MM, per_sheet, page_range.strip().replace('–', '-'))

    def selected_pages(self, count):
        if not count:
            raise VaultError('This document contains no printable pages.', 422)
        if not self.page_range:
            return range(count)
        selected = {}
        for item in self.page_range.split(','):
            bounds = re.fullmatch('\\s*([0-9]{1,7})(?:\\s*-\\s*([0-9]{1,7}))?\\s*', item)
            if not bounds:
                raise VaultError('Enter page numbers or ranges such as 1-3, 5.')
            first = int(bounds[1])
            last = int(bounds[2] or bounds[1])
            if not 1 <= first <= last <= count:
                raise VaultError(f'Choose pages between 1 and {count}.')
            selected.update(dict.fromkeys(range(first - 1, last)))
        return tuple(selected)

    def slots(self, content_has_margins):
        margin = 0 if content_has_margins and self.pages_per_sheet == 1 else self.margin
        width, height = self.width - 2 * margin, self.height - 2 * margin
        if self.pages_per_sheet == 1:
            return [(margin, margin, width, height)]
        gap = 4 * POINTS_PER_MM
        if self.width >= self.height:
            half = (width - gap) / 2
            return [(margin, margin, half, height), (margin + half + gap, margin, half, height)]
        half = (height - gap) / 2
        return [(margin, margin + half + gap, width, half), (margin, margin, width, half)]


def add_pdf_marks(pdf, output, sheet, marks, x, y, width, height, fonts):
    from pdf_content import append_rect, build_text
    raw = pdf.raw
    for mark in marks:
        color = tuple((int(mark['color'][offset:offset + 2], 16) for offset in (1, 3, 5)))
        if mark['kind'] == 'text':
            size = max(6, mark['size'] * width / 1000)
            left = min(x + mark['point'][0] * width, x + width - 4 * size)
            chars = max(3, int((x + width - left - 4) / size))
            lines = [part for line in mark['text'].splitlines() for part in textwrap.wrap(line, chars) or ['']]
            lines = lines[:max(1, int((height - 6) / (size * 1.2)))]
            box_height = len(lines) * size * 1.2 + 6
            box_width = min(x + width - left, max(map(len, lines)) * size + 6)
            top = max(y + box_height, y + (1 - mark['point'][1]) * height)
            append_rect(raw, sheet, left, top - box_height, box_width, box_height, color)
            append_rect(raw, sheet, left + 0.6, top - box_height + 0.6, box_width - 1.2, box_height - 1.2, (255, 254, 250))
            for index, line in enumerate(lines):
                build_text(raw, output, sheet, {'x': left + 3, 'baseline': top - (index + 1) * size * 1.2, 'size': size, 'color': '#202828'}, [{'text': line}], fonts)
            continue
        thickness = max(0.75, mark['size'] * width / 1000)
        points = [(x + px * width, y + (1 - py) * height) for px, py in mark['points']]
        start_x, start_y = points[0]
        path = raw.FPDFPageObj_CreateNewPath(start_x, start_y)
        if not path:
            raise VaultError('Could not render a print annotation.', 422)
        if len(points) == 1:
            points.append((start_x + 0.01, start_y))
        alpha = 89 if mark['kind'] == 'highlight' else 255
        if not (all(raw.FPDFPath_LineTo(path, px, py) for px, py in points[1:])
                and raw.FPDFPageObj_SetStrokeColor(path, *color, alpha)
                and raw.FPDFPageObj_SetStrokeWidth(path, thickness)
                and raw.FPDFPageObj_SetLineCap(path, raw.FPDF_LINECAP_ROUND)
                and raw.FPDFPageObj_SetLineJoin(path, raw.FPDF_LINEJOIN_ROUND)
                and raw.FPDFPath_SetDrawMode(path, raw.FPDF_FILLMODE_NONE, True)):
            raw.FPDFPageObj_Destroy(path)
            raise VaultError('Could not render a print annotation.', 422)
        raw.FPDFPage_InsertObject(sheet, path)
        continue

def prepare_print_sheets(data, settings, *, content_has_margins=False, marks_for_page=None):
    try:
        import pypdfium2 as pdf
        from pdf_content import PDF_LOCK
    except ImportError as error:
        raise VaultError('Print layout requires the desktop document engine.', 415) from error
    try:
        with PDF_LOCK, pdf.PdfDocument(data) as source, pdf.PdfDocument.new() as output:
            if source.get_formtype() == pdf.raw.FORMTYPE_ACRO_FORM:
                source.init_forms(config=pdf.raw.FPDF_FORMFILLINFO(version=2))
            selected = settings.selected_pages(len(source))
            slots = settings.slots(content_has_margins)
            for offset in range(0, len(selected), len(slots)):
                pages = selected[offset:offset + len(slots)]
                with closing(output.new_page(settings.width, settings.height)) as sheet:
                    for index, (left, bottom, width, height) in zip(pages, slots):
                        with closing(source[index]) as page:
                            page_width, page_height = page.get_size()
                            if not all((math.isfinite(value) and value > 0 for value in (page_width, page_height))):
                                raise VaultError('A source page has invalid dimensions.', 422)
                            result = pdf.raw.FPDFPage_Flatten(page, pdf.raw.FLAT_PRINT)
                            if result == pdf.raw.FLATTEN_FAIL:
                                raise VaultError('Could not prepare a page’s printable annotations.', 422)
                            if result == pdf.raw.FLATTEN_SUCCESS:
                                page.gen_content()
                        scale = min(width / page_width, height / page_height)
                        x = left + (width - page_width * scale) / 2
                        y = bottom + (height - page_height * scale) / 2
                        with closing(source.page_as_xobject(index, output)) as form:
                            obj = form.as_pageobject()
                            obj.set_matrix(pdf.PdfMatrix().scale(scale, scale).translate(x, y))
                            sheet.insert_obj(obj)
                        if marks_for_page:
                            fonts = {}
                            try:
                                add_pdf_marks(pdf, output, sheet, marks_for_page(index + 1), x, y, page_width * scale, page_height * scale, fonts)
                            finally:
                                for font in fonts.values():
                                    pdf.raw.FPDFFont_Close(font)
                    sheet.gen_content()
            result = io.BytesIO()
            output.save(result)
            return result.getvalue(), len(source), len(selected)
    except pdf.PdfiumError as error:
        raise VaultError('The document could not be prepared for print. Check that the PDF opens and is unlocked.', 422) from error
