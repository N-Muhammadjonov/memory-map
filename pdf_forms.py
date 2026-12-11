# Copyright (c) 2026 Nurmuhammad Muhammadjonov. All rights reserved.
# Unauthorized copying, modification, redistribution or derivative works are prohibited
# except as permitted by applicable law, existing licenses or written authorization

'''Write genuine AcroForm fields while retaining the original page objects.'''

from __future__ import annotations
import io
import math
from contextlib import closing
from pdf_content import (PDF_LOCK, build_text, load_pdf_font)
from vault import MAX_ATTACHMENT, VaultError
RADIO_FLAG = 32768
NO_TOGGLE_OFF = 16384

def normalized_rectangle(rectangle):
    if not isinstance(rectangle, list) or len(rectangle) != 4 or any(type(value) not in (int, float) or not 0 <= value <= 1 for value in rectangle):
        raise VaultError('Draw a rectangle on the PDF page.')
    x1, y1, x2, y2 = rectangle
    if not (x1 < x2 and y1 < y2):
        raise VaultError('Draw a rectangle with positive width and height.')
    return x1, y1, x2, y2

def form_definition(data):
    if not isinstance(data, dict):
        raise VaultError('Choose a form field type.')
    page = data.get('page')
    kind = data.get('kind')
    name = data.get('name')
    options = data.get('options', [])
    if type(page) is not int or page < 1 or kind not in ('text', 'multiline', 'checkbox', 'dropdown', 'radio', 'list', 'signature'):
        raise VaultError('Choose a valid page and field type.')
    if not isinstance(name, str) or not name.strip() or len(name) > 72 or '.' in name or any(not char.isprintable() for char in name):
        raise VaultError('Enter a field name up to 72 characters without dots.')
    default = data.get('default')
    if kind in ('dropdown', 'radio', 'list'):
        limit = 16 if kind == 'radio' else 40
        if (not isinstance(options, list) or not 2 <= len(options) <= limit
                or any(not isinstance(value, str) or not value.strip() or len(value) > 72
                       or any(not char.isprintable() for char in value) for value in options)):
            raise VaultError(f'Enter 2 to {limit} choices of up to 72 characters, one per line.')
        options = [value.strip() for value in options]
        if len(set(options)) != len(options):
            raise VaultError('Each choice must be different.')
    if kind == 'radio' and default is not None and default not in options:
        raise VaultError('Select one of the radio choices as the default.')
    return page, kind, name.strip(), options, default, normalized_rectangle(data.get('rectangle'))

def oriented_point(x, y, rotation):
    if rotation == 90:
        return y, x
    if rotation == 180:
        return 1 - x, y
    if rotation == 270:
        return 1 - y, 1 - x
    return x, 1 - y

def display_rectangle(rectangle, bounds, rotation):
    x1, y1, x2, y2 = bounds
    if not all((math.isfinite(value) for value in bounds)) or x2 <= x1 or y2 <= y1:
        raise VaultError('This PDF page has invalid boundaries.', 422)
    uv = [oriented_point(x, y, rotation) for x, y in (rectangle[:2], rectangle[2:])]
    left, right = sorted((x1 + u * (x2 - x1) for u, _ in uv))
    bottom, top = sorted((y1 + v * (y2 - y1) for _, v in uv))
    if min(right - left, top - bottom) < 7:
        raise VaultError('Draw a larger field on the page.')
    return left, bottom, right, top

def managed_radio_groups(reader):
    form = reader.root_object.get('/AcroForm')
    if form is None or '/XFA' in form.get_object():
        return []
    groups = []
    for ref in form.get_object().get('/Fields', []):
        field = ref.get_object()
        if field.get('/MMRadioLayout') == 1 and field.get('/FT') == '/Btn' and field.get('/Ff', 0) & RADIO_FLAG:
            groups.append(field)
    return groups

def pages_for_radios(reader):
    return {page.indirect_reference: (index, page) for index, page in enumerate(reader.pages) if page.indirect_reference}

def radio_group_page(field, pages):
    widgets = [ref.get_object() for ref in field['/Kids']]
    page_ref = widgets[0].raw_get('/P')
    if any((widget.raw_get('/P') != page_ref for widget in widgets)) or page_ref not in pages:
        raise VaultError('The radio group could not be located on a single page.', 422)
    return pages[page_ref]

def list_pdf_radio_groups(content):
    try:
        import pypdfium2 as pdf
        from pypdf import PdfReader
        from pypdf.errors import PyPdfError
    except ImportError as error:
        raise VaultError('Preparing PDF forms requires the desktop document engine.', 415) from error
    try:
        reader = PdfReader(io.BytesIO(content))
        if reader.is_encrypted:
            return []
        groups = managed_radio_groups(reader)
        if not groups:
            return []
        pages = pages_for_radios(reader)
        result = []
        with PDF_LOCK, pdf.PdfDocument(content) as document:
            for field in groups:
                try:
                    index, _ = radio_group_page(field, pages)
                    corners = []
                    with closing(document[index]) as page:
                        x1, y1, x2, y2 = page.get_bbox()
                        for ref in field['/Kids']:
                            x0, y0, xr, yr = ref.get_object()['/Rect']
                            for x, y in (x0, y0), (xr, yr):
                                corners.append(oriented_point((x - x1) / (x2 - x1), (y - y1) / (y2 - y1), page.get_rotation()))
                    xs, ys = zip(*corners)
                    rectangle = [min(xs), min(ys), max(xs), max(ys)]
                    if not all(-0.0001 <= value <= 1.0001 for value in rectangle):
                        continue
                    result.append({'name': str(field['/T']), 'page': index + 1,
                                   'rectangle': [min(1, max(0, value)) for value in rectangle]})
                except (VaultError, PyPdfError, KeyError, IndexError, ValueError, TypeError, ZeroDivisionError):
                    continue
        return result
    except (PyPdfError, pdf.PdfiumError, KeyError, AttributeError, TypeError, ValueError, RecursionError) as error:
        raise VaultError('The PDF form fields could not be read.', 422) from error

def add_pdf_form_field(content, data):
    moving = isinstance(data, dict) and data.get('action') == 'move-radio'
    if moving:
        page_number, name = data.get('page'), data.get('name')
        if type(page_number) is not int or page_number < 1 or not isinstance(name, str) or not 1 <= len(name) <= 72:
            raise VaultError('Choose an existing radio group and destination page.')
        rectangle = normalized_rectangle(data.get('rectangle'))
    else:
        page_number, kind, name, options, default, rectangle = form_definition(data)
    try:
        import pypdfium2 as pdf
        from pypdf import PdfReader, PdfWriter
        from pypdf.errors import PdfReadError, PyPdfError
    except ImportError as error:
        raise VaultError('Preparing PDF forms requires the desktop document engine.', 415) from error
    try:
        reader = PdfReader(io.BytesIO(content))
        if reader.is_encrypted:
            raise VaultError('Prepare fields on an unlocked copy of the PDF.', 415)
        with PDF_LOCK, pdf.PdfDocument(content) as document:
            if pdf.raw.FPDF_GetSignatureCount(document):
                raise VaultError('Signed PDFs are read-only for form changes.', 415)
            if not 1 <= page_number <= len(document):
                raise VaultError('Choose an existing PDF page.')
            with closing(document[page_number - 1]) as page:
                bounds = page.get_bbox()
                rotation = page.get_rotation()
        writer = PdfWriter(clone_from=reader)
        if moving:
            move_radio_widgets(pdf, writer, page_number - 1, name, rectangle, bounds, rotation)
        else:
            if name in (reader.get_fields() or {}):
                raise VaultError('A field already has this name.', 409)
            required = data.get('required') is True
            if kind == 'radio':
                add_radio_widgets(pdf, writer, page_number - 1, name, options, default, rectangle, bounds, rotation, required)
            else:
                bbox = display_rectangle(rectangle, bounds, rotation)
                add_widget(writer, page_number - 1, kind, name, options, bbox, rotation, required)
        output = io.BytesIO()
        writer.write(output)
        if output.tell() > MAX_ATTACHMENT:
            raise VaultError('The form exceeds the attachment size limit.', 413)
        return output.getvalue()
    except (PdfReadError, PyPdfError, pdf.PdfiumError, KeyError, IndexError, AttributeError, TypeError, ValueError, RecursionError) as error:
        raise VaultError('The PDF could not be prepared as a form.', 422) from error

def named(value):
    from pypdf.generic import NameObject
    return NameObject('/' + value)

def dictionary(**entries):
    from pypdf.generic import DictionaryObject
    return DictionaryObject({named(key): value for key, value in entries.items()})

def ensure(parent, key, cls):
    tag = named(key)
    value = parent.get(tag)
    value = value.get_object() if value is not None else None
    if value is None:
        value = cls()
        parent[tag] = value
    if not isinstance(value, cls):
        raise VaultError('The PDF uses an unsupported form structure.', 415)
    return value

def standard_form(writer):
    from pypdf.generic import DictionaryObject
    acro = ensure(writer.root_object, 'AcroForm', DictionaryObject)
    if '/XFA' in acro:
        raise VaultError('This PDF uses XFA forms. Prepare fields on a standard AcroForm PDF.', 415)
    return acro

def add_widget(writer, index, kind, name, options, bbox, rotation, required):
    from pypdf.generic import (ArrayObject, DecodedStreamObject, DictionaryObject, FloatObject, NumberObject, RectangleObject, TextStringObject)
    def appearance(width, height, selected=False):
        stream = DecodedStreamObject()
        stream.update(dictionary(Type=named('XObject'), Subtype=named('Form'), BBox=RectangleObject((0, 0, width, height)), Resources=dictionary()))
        commands = f'q 0.98 0.99 1 rg 0.25 0.36 0.46 RG 0.6 w 0.3 0.3 {width - 0.6:.4f} {height - 0.6:.4f} re B\n'
        if selected:
            commands += f'0.12 0.25 0.38 RG 1.2 w 1 J 1 j {width * 0.22:.4f} {height * 0.5:.4f} m {width * 0.43:.4f} {height * 0.26:.4f} l {width * 0.77:.4f} {height * 0.76:.4f} l S\n'
        stream.set_data((commands + 'Q\n').encode('ascii'))
        return writer._add_object(stream)

    acro = standard_form(writer)
    fields = ensure(acro, 'Fields', ArrayObject)
    resources = ensure(acro, 'DR', DictionaryObject)
    fonts = ensure(resources, 'Font', DictionaryObject)
    font_key = named('MMFormSans')
    if font_key not in fonts:
        fonts[font_key] = writer._add_object(dictionary(Type=named('Font'), Subtype=named('Type1'), BaseFont=named('Helvetica'), Encoding=named('WinAnsiEncoding')))
    flags = (2 if required else 0) | {'multiline': 4096, 'dropdown': 131072, 'list': 2097152}.get(kind, 0)
    field_type = {'checkbox': 'Btn', 'dropdown': 'Ch', 'list': 'Ch', 'signature': 'Sig'}.get(kind, 'Tx')
    field = dictionary(Type=named('Annot'), Subtype=named('Widget'), T=TextStringObject(name), TU=TextStringObject(name), FT=named(field_type), F=NumberObject(4), Ff=NumberObject(flags), Rect=RectangleObject(bbox), DA=TextStringObject('/MMFormSans 0 Tf 0 g'), MK=dictionary(R=NumberObject(rotation), BC=ArrayObject([FloatObject(0.25), FloatObject(0.36), FloatObject(0.46)]), BG=ArrayObject([FloatObject(0.98), FloatObject(0.99), FloatObject(1)])), BS=dictionary(W=NumberObject(1), S=named('S')))
    width, height = bbox[2] - bbox[0], bbox[3] - bbox[1]
    if kind == 'checkbox':
        field.update(dictionary(V=named('Off'), AS=named('Off'), AP=dictionary(N=dictionary(Off=appearance(width, height), Yes=appearance(width, height, True)))))
    elif kind in ('dropdown', 'list'):
        field.update(dictionary(Opt=ArrayObject([TextStringObject(value) for value in options]), I=ArrayObject()))
    elif kind != 'signature':
        field.update(dictionary(V=TextStringObject(''), MaxLen=NumberObject(12000)))
    if kind != 'checkbox':
        field[named('AP')] = dictionary(N=appearance(width, height))
    inserted = writer.add_annotation(index, field)
    fields.append(inserted.indirect_reference)
    if kind == 'list':
        writer.update_page_form_field_values(writer.pages[index], {name: []}, auto_regenerate=None)
        inserted[named('I')] = ArrayObject()

def radio_layout(pdf, writer, choices, rectangle, bounds, rotation):
    left, top, right, bottom = rectangle
    step = (bottom - top) / len(choices)
    boxes = [display_rectangle((left, top + row * step, right, top + (row + 1) * step), bounds, rotation) for row in range(len(choices))]
    x1, y1, x2, y2 = boxes[0]
    width, height = (y2 - y1, x2 - x1) if rotation in (90, 270) else (x2 - x1, y2 - y1)
    if height < 16 or width < 48:
        raise VaultError('Draw a wider or taller group so every radio choice has room.')
    appearances = radio_appearances(pdf, writer, choices, width, height, rotation)
    return zip(boxes, appearances)

def radio_widget_layout(widget, index, bbox, appearances):
    from pypdf.generic import RectangleObject
    off, on = appearances
    widget[named('Rect')] = RectangleObject(bbox)
    widget[named('AP')] = dictionary(N=dictionary(Off=off, **{str(index): on}))

def add_radio_widgets(pdf, writer, index, name, choices, default, rectangle, bounds, rotation, required):
    from pypdf.generic import (ArrayObject, NumberObject, TextStringObject)
    fields = ensure(standard_form(writer), 'Fields', ArrayObject)
    layout = radio_layout(pdf, writer, choices, rectangle, bounds, rotation)
    kids = ArrayObject()
    selected = 'Off' if default is None else str(choices.index(default))
    field = dictionary(FT=named('Btn'), T=TextStringObject(name), TU=TextStringObject(name), Ff=NumberObject(RADIO_FLAG | NO_TOGGLE_OFF | (2 if required else 0)), Kids=kids, V=named(selected), DV=named(selected), Opt=ArrayObject([TextStringObject(value) for value in choices]), MMRadioLayout=NumberObject(1))
    parent = writer._add_object(field)
    fields.append(parent)
    for number, (choice, (bbox, appearances)) in enumerate(zip(choices, layout)):
        key = str(number)
        widget = dictionary(Type=named('Annot'), Subtype=named('Widget'), Parent=parent, F=NumberObject(4), TU=TextStringObject(choice), AS=named(key if key == selected else 'Off'))
        radio_widget_layout(widget, number, bbox, appearances)
        kids.append(writer.add_annotation(index, widget).indirect_reference)

def move_radio_widgets(pdf, writer, index, name, rectangle, bounds, rotation):
    from pypdf.generic import ArrayObject
    matching = [field for field in managed_radio_groups(writer) if field.get('/T') == name]
    if len(matching) != 1:
        raise VaultError('Choose a radio group created in Memory Map.', 409)
    field = matching[0]
    if field['/Ff'] & 1:
        raise VaultError('This radio group is read-only.', 415)
    kids, choices = field['/Kids'], field['/Opt']
    if (not 2 <= len(choices) == len(kids) <= 16
            or not all(isinstance(choice, str) for choice in choices) or len(set(kids)) != len(kids)):
        raise VaultError('The radio group has an unsupported choice layout.', 422)
    source_index, source = radio_group_page(field, pages_for_radios(writer))
    source_widgets = ensure(source, 'Annots', ArrayObject)
    if any((ref not in source_widgets for ref in kids)):
        raise VaultError('The radio group is missing widgets on its source page.', 422)
    layout = radio_layout(pdf, writer, choices, rectangle, bounds, rotation)
    target = writer.pages[index]
    if index != source_index:
        target_widgets = ensure(target, 'Annots', ArrayObject)
        for ref in kids:
            source_widgets.remove(ref)
            target_widgets.append(ref)
            ref.get_object()[named('P')] = target.indirect_reference
    for number, (ref, (bbox, appearances)) in enumerate(zip(kids, layout)):
        widget = ref.get_object()
        existing = widget.get('/AP').get_object()['/N']
        if str(widget['/AS']) not in ('/Off', f'/{number}') or f'/{number}' not in existing:
            raise VaultError('The radio choice order or appearance changed in another editor.', 422)
        radio_widget_layout(widget, number, bbox, appearances)

def radio_appearances(pdf, writer, choices, width, height, rotation):
    from pypdf import PdfReader
    from pypdf.generic import (ArrayObject, DecodedStreamObject, FloatObject, RectangleObject)
    radius = min(7, height / 2 - 3)
    center = radius + 4
    text_left = 2 * center + 3
    with PDF_LOCK, pdf.PdfDocument.new() as labels:
        fonts = {'Regular': load_pdf_font(pdf.raw, labels, 'NotoSans-Regular.ttf')}
        try:
            for choice in choices:
                size = min(12, height * 0.53, (width - text_left - 5) / max(1, len(choice) * 0.58))
                if size < 7:
                    raise VaultError('Widen the radio group or shorten its choices.')
                with closing(labels.new_page(width, height)) as page:
                    build_text(pdf.raw, labels, page, {'x': text_left, 'baseline': (height - size) / 2 + size * 0.2,
                                                     'size': size, 'color': '#172c36', 'box': [text_left, 1, width - 4, height - 1]},
                               [{'text': choice}], fonts, lock_layout=True)
                    page.gen_content()
            label_bytes = io.BytesIO()
            labels.save(label_bytes)
        finally:
            for font in fonts.values():
                pdf.raw.FPDFFont_Close(font)
    matrix = {0: (1, 0, 0, 1, 0, 0), 90: (0, 1, -1, 0, height, 0), 180: (-1, 0, 0, -1, width, height), 270: (0, -1, 1, 0, 0, width)}[rotation]
    off_ring = 'q 1 1 1 rg .24 .36 .45 RG .9 w ' + pdf_circle(center, height / 2, radius) + 'B Q\n'
    on_dot = 'q .07 .42 .36 rg ' + pdf_circle(center, height / 2, radius * 0.56) + 'f Q\n'
    results = []
    for page in PdfReader(label_bytes).pages:
        resources = page[named('Resources')].clone(writer)
        text = page.get_contents().get_data()
        states = []
        for marks in off_ring, off_ring + on_dot:
            stream = DecodedStreamObject()
            stream.update(dictionary(Type=named('XObject'), Subtype=named('Form'), Resources=resources, BBox=RectangleObject((0, 0, width, height)), Matrix=ArrayObject((FloatObject(value) for value in matrix))))
            stream.set_data(marks.encode('ascii') + text)
            states.append(writer._add_object(stream))
        results.append(states)
    return results

def pdf_circle(x, y, radius):
    k = 0.55228475 * radius
    return ''.join([f'{x + radius:.4f}', ' ', f'{y:.4f}', ' m ', f'{x + radius:.4f}', ' ', f'{y + k:.4f}', ' ', f'{x + k:.4f}', ' ', f'{y + radius:.4f}', ' ', f'{x:.4f}', ' ', f'{y + radius:.4f}', ' c ', f'{x - k:.4f}', ' ', f'{y + radius:.4f}', ' ', f'{x - radius:.4f}', ' ', f'{y + k:.4f}', ' ', f'{x - radius:.4f}', ' ', f'{y:.4f}', ' c ', f'{x - radius:.4f}', ' ', f'{y - k:.4f}', ' ', f'{x - k:.4f}', ' ', f'{y - radius:.4f}', ' ', f'{x:.4f}', ' ', f'{y - radius:.4f}', ' c ', f'{x + k:.4f}', ' ', f'{y - radius:.4f}', ' ', f'{x + radius:.4f}', ' ', f'{y - k:.4f}', ' ', f'{x + radius:.4f}', ' ', f'{y:.4f}', ' c h '])

