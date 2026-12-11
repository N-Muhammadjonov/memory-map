# Copyright (c) 2026 Nurmuhammad Muhammadjonov. All rights reserved.
# Unauthorized copying, modification, redistribution or derivative works are prohibited
# except as permitted by applicable law, existing licenses or written authorization

'''Inspect and revise the logical order of an already tagged PDF.'''

import io
import re
from pdf_content import PDF_LOCK
from vault import MAX_ATTACHMENT, VaultError
MAX_TAGS = 4000
MAX_DEPTH = 24
ROLES = ('Document', 'Part', 'Art', 'Sect', 'Div', 'H', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'P', 'Span', 'Quote', 'Note', 'Reference', 'Link', 'Annot', 'L', 'LI', 'Lbl', 'LBody', 'Table', 'TR', 'TH', 'TD', 'THead', 'TBody', 'TFoot', 'Caption', 'Figure', 'Formula', 'Form', 'Code')
TEXT_FIELDS = {'title': ('/T', 200), 'alternateText': ('/Alt', 2000), 'language': ('/Lang', 100)}

def tagged_pdf(content, change=None):
    try:
        from pypdf import (PdfReader, PdfWriter, generic)
        from pypdf.errors import PyPdfError
        import pypdfium2 as pdf
    except ImportError as error:
        raise VaultError('Editing PDF tags requires the desktop document engine.', 415) from error
    try:
        reader = PdfReader(io.BytesIO(content))
        if reader.is_encrypted:
            raise VaultError('Open an unlocked PDF to inspect its tags.', 415)
        if '/StructTreeRoot' not in reader.root_object:
            raise VaultError('This PDF has no existing tag tree.', 415)
        document = reader
        if change is not None:
            with PDF_LOCK, pdf.PdfDocument(content) as native:
                if pdf.raw.FPDF_GetSignatureCount(native):
                    raise VaultError('Signed PDFs are read-only in the tags editor.', 415)
            document = PdfWriter(clone_from=reader)
        root = document.root_object['/StructTreeRoot']
        if not isinstance(root, generic.DictionaryObject):
            raise ValueError('Invalid tag root')
        pages = {page.indirect_reference: index for index, page in enumerate(document.pages, 1) if page.indirect_reference}
        positions = {}
        tree = tag_children(root, generic, positions, pages)
        if not tree:
            raise VaultError('This PDF has no editable tags.', 415)
        if change is None:
            return {'tags': tree, 'roles': ROLES}
        revise_tag(change, positions, generic)
        output = io.BytesIO()
        document.write(output)
        if output.tell() > MAX_ATTACHMENT:
            raise VaultError('The edited PDF exceeds the attachment limit.', 413)
        return output.getvalue()
    except (PyPdfError, pdf.PdfiumError, TypeError, ValueError, KeyError, AttributeError, RecursionError) as error:
        raise VaultError('The PDF tag structure could not be read safely.', 422) from error

def tag_children(parent, types, positions, pages, *, prefix='', level=0, page=None, seen=None):
    if level >= MAX_DEPTH:
        raise VaultError('This PDF exceeds the supported tag nesting depth.', 413)
    children = parent.get('/K')
    if children is None:
        return []
    children = children.get_object()
    is_array = isinstance(children, types.ArrayObject)
    values = children if is_array else [children]
    if len(values) > MAX_TAGS:
        raise VaultError('This PDF has too many tags to edit at once.', 413)
    seen = set() if seen is None else seen
    entries = []
    for index, reference in enumerate(values):
        node = reference.get_object()
        if not isinstance(node, types.DictionaryObject) or not isinstance(node.get('/S') and node['/S'], types.NameObject):
            continue
        if len(positions) >= MAX_TAGS or id(node) in seen:
            raise VaultError('The PDF tag tree is repeated, circular, or exceeds the tag limit.', 422)
        seen.add(id(node))
        key = f'{prefix}{index}'
        entry = {'id': key, 'role': str(node['/S'])[1:], 'page': pages.get(node.get('/Pg'), page), 'namespaced': '/NS' in node}
        entry.update({field: (str(node[pdf_key]) if pdf_key in node else '')[:limit] for field, (pdf_key, limit) in TEXT_FIELDS.items()})
        positions[key] = node, values, index, entries
        entries.append(entry)
        entry['children'] = tag_children(node, types, positions, pages, prefix=key + '.', level=level + 1, page=entry['page'], seen=seen)
    for offset, entry in enumerate(entries):
        entry['canMoveEarlier'] = offset > 0
        entry['canMoveLater'] = offset < len(entries) - 1
    return entries

def revise_tag(change, positions, types):
    if not isinstance(change, dict) or not isinstance(change.get('id'), str) or change['id'] not in positions:
        raise VaultError('Select an existing PDF tag.')
    node, siblings, index, entries = positions[change['id']]
    if 'role' in change:
        role = change['role']
        if not isinstance(role, str) or ((role not in ROLES or '/NS' in node) and role != str(node['/S'])[1:]):
            raise VaultError('Choose a supported tag type.')
        node[types.NameObject('/S')] = types.NameObject('/' + role)
    for field, (key, limit) in TEXT_FIELDS.items():
        if field not in change:
            continue
        value = change[field]
        if not isinstance(value, str) or len(value) > limit or any(ord(character) < 32 and character not in '\n\t' for character in value):
            raise VaultError('Use valid text within the tag field limits.')
        value = value.strip()
        if field == 'language' and value and not re.fullmatch('[A-Za-z]{1,8}(?:-[A-Za-z0-9]{1,8})*', value):
            raise VaultError('Enter a language tag such as en, uz, or uz-Latn.')
        if value:
            node[types.NameObject(key)] = types.TextStringObject(value)
        else:
            node.pop(key, None)
    move = change.get('move', 0)
    if type(move) is not int or move not in (-1, 0, 1):
        raise VaultError('Choose a valid reading order change.')
    if move:
        current = next((offset for offset, entry in enumerate(entries) if entry['id'] == change['id']))
        target = current + move
        if not isinstance(siblings, types.ArrayObject) or not 0 <= target < len(entries):
            raise VaultError('There is no sibling tag in that direction.')
        neighbor = positions[entries[target]['id']][2]
        siblings[index], siblings[neighbor] = siblings[neighbor], siblings[index]
