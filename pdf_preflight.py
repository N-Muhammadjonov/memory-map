# Copyright (c) 2026 Nurmuhammad Muhammadjonov. All rights reserved.
# Unauthorized copying, modification, redistribution or derivative works are prohibited
# except as permitted by applicable law, existing licenses or written authorization

'''Read print-production properties and basic accessibility indicators.'''

import ctypes
import io
import math
from contextlib import closing
from pdf_content import PDF_LOCK
from vault import VaultError
PAGE_BOXES = ('MediaBox', 'CropBox', 'TrimBox', 'BleedBox', 'ArtBox')
MAX_OBJECTS = 150000
MAX_FORM_DEPTH = 15

def resolved(value):
    return value.get_object() if value is not None else None

def font_details(raw, obj):
    font = raw.FPDFTextObj_GetFont(obj)
    if not font:
        return (None, None)
    length = raw.FPDFFont_GetBaseFontName(font, None, 0)
    name = None
    if 1 < length <= 1024:
        buffer = ctypes.create_string_buffer(length)
        if raw.FPDFFont_GetBaseFontName(font, buffer, length) == length:
            name = buffer.value.decode('utf-8', errors='replace')
    embedded = raw.FPDFFont_GetIsEmbedded(font)
    return name, bool(embedded) if embedded in (0, 1) else None

def widget_has_tooltip(widget):
    seen = set()
    while widget is not None and id(widget) not in seen:
        seen.add(id(widget))
        if str(widget.get('/TU') or '').strip():
            return True
        parent = widget.get('/Parent')
        widget = resolved(parent)
    return False

def scan_page(pdf, page, page_data, threshold, remaining):
    raw = pdf.raw
    unit = float(page_data.user_unit)
    if not math.isfinite(unit) or unit <= 0:
        raise VaultError('A PDF page has an invalid physical scale.', 422)
    fonts, images = {}, []
    ancestors = [pdf.PdfMatrix()]
    limited = False
    for obj in page.get_objects(max_depth=MAX_FORM_DEPTH):
        remaining -= 1
        if remaining < 0:
            raise VaultError('This PDF contains too many objects for on-device preflight.', 413)
        del ancestors[obj.level + 1:]
        if obj.type == raw.FPDF_PAGEOBJ_FORM:
            if obj.level + 1 == MAX_FORM_DEPTH:
                limited = True
                continue
            ancestors.append(obj.get_matrix().multiply(ancestors[-1]))
            continue
        if obj.type == raw.FPDF_PAGEOBJ_TEXT:
            name, embedded = font_details(raw, obj)
            fonts[name, embedded] = {'name': name, 'embedded': embedded}
            continue
        if obj.type == raw.FPDF_PAGEOBJ_IMAGE:
            transform = obj.get_matrix().multiply(ancestors[obj.level])
            dimensions = [math.hypot(transform.a, transform.b), math.hypot(transform.c, transform.d)]
            pixels = obj.get_px_size()
            dpi = [72 * count / (length * unit) if length > 0 else 0 for count, length in zip(pixels, dimensions)]
            measured = all((value > 0 and math.isfinite(value) for value in dpi))
            images.append({'pixels': list(pixels), 'dpi': [round(value, 2) for value in dpi] if measured else None, 'belowThreshold': min(dpi) < threshold if measured else None})
    boxes = {key: [float(value) * unit for value in page_data['/' + key]] for key in PAGE_BOXES if '/' + key in page_data}
    if not all((len(values) == 4 and all((math.isfinite(value) for value in values)) for values in boxes.values())):
        raise VaultError('A PDF page has an invalid boundary.', 422)
    unlabeled = 0
    for ref in resolved(page_data.get('/Annots')) or ():
        widget = ref.get_object()
        if widget.get('/Subtype') == '/Widget' and not widget_has_tooltip(widget):
            unlabeled += 1
    return {'rotation': page.get_rotation(), 'boxes': boxes, 'fonts': list(fonts.values()), 'images': images, 'widgetsWithoutTooltip': unlabeled, 'nestedScanLimited': limited}, remaining

def inspect_pdf(content, threshold=300):
    if type(threshold) is not int or not 72 <= threshold <= 1200:
        raise VaultError('Choose an image threshold between 72 and 1200 DPI.')
    try:
        import pypdfium2 as pdf
        from pypdf import PdfReader
        from pypdf.errors import PyPdfError
    except ImportError as error:
        raise VaultError('PDF preflight requires the desktop document engine.', 415) from error
    try:
        reader = PdfReader(io.BytesIO(content))
        if reader.is_encrypted:
            raise VaultError('Run preflight on an unlocked copy of the PDF.', 415)
        root = reader.root_object
        mark = resolved(root.get('/MarkInfo'))
        marked = getattr(mark.get('/Marked'), 'value', False) if mark else False
        output_intents = []
        for reference in resolved(root.get('/OutputIntents')) or ():
            intent = reference.get_object()
            output_intents.append({'identifier': str(intent.get('/OutputConditionIdentifier') or ''), 'kind': str(intent.get('/S') or '').lstrip('/'), 'hasProfile': '/DestOutputProfile' in intent})
        pages = []
        remaining = MAX_OBJECTS
        with PDF_LOCK, pdf.PdfDocument(content) as document:
            if len(document) != len(reader.pages):
                raise VaultError('PDF readers disagree on the number of pages.', 422)
            for index, source in enumerate(reader.pages):
                with closing(document[index]) as page:
                    result, remaining = scan_page(pdf, page, source, threshold, remaining)
                pages.append({'page': index + 1, **result})
        return {'version': str(root.get('/Version') or reader.pdf_header).removeprefix('/').removeprefix('%PDF-'), 'title': str((reader.metadata or {}).get('/Title') or ''), 'language': str(root.get('/Lang') or ''), 'marked': bool(marked), 'hasStructureTree': '/StructTreeRoot' in root, 'imageThreshold': threshold, 'outputIntents': output_intents, 'pages': pages}
    except (PyPdfError, pdf.PdfiumError, TypeError, ValueError, KeyError, IndexError, AttributeError, RecursionError) as error:
        raise VaultError('This PDF could not be inspected. Check that the document opens normally.', 422) from error
