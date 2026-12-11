# Copyright (c) 2026 Nurmuhammad Muhammadjonov. All rights reserved.
# Unauthorized copying, modification, redistribution or derivative works are prohibited
# except as permitted by applicable law, existing licenses or written authorization

'''Round-trip supported attachments through the system document editor.'''

from __future__ import annotations
import base64
import binascii
import hashlib
import io
import math
import os
import posixpath
import shutil
import stat
import subprocess
import sys
import re
from uuid import uuid4
from pathlib import Path
from urllib.parse import urlsplit
from tempfile import TemporaryDirectory
from xml.dom import Node, minidom
from xml.etree import ElementTree
from xml.parsers.expat import ExpatError
from zipfile import BadZipFile, ZipFile
from academic_export import (INLINE_NS, OFFICE_REL_NS, inline_word_drawing)
from document_preview import (WORD_HIGHLIGHTS, WORD_MARKS, word_numbering_part, word_runs, xml_member)
from vault import (MAX_ATTACHMENT, Vault, VaultError)
NATIVE_FORMATS = frozenset('.pdf .docx .doc .rtf .odt .xlsx .xls .ods .pptx .ppt .odp .txt .md .csv .tsv'.split())
WORD_PART = 'word/document.xml'
WORD_NAMESPACES = ('http://schemas.openxmlformats.org/wordprocessingml/2006/main', 'http://purl.oclc.org/ooxml/wordprocessingml/main')
XML_NAMESPACE = 'http://www.w3.org/XML/1998/namespace'
MAX_WORD_PARAGRAPH = 12000

def word_paragraphs(archive):
    try:
        xml_member(archive, WORD_PART)
        xml = minidom.parseString(archive.read(WORD_PART))
    except (KeyError, ValueError, OSError, SyntaxError, ExpatError) as error:
        raise VaultError('The DOCX text could not be opened.', 422) from error
    namespace = xml.documentElement.namespaceURI
    if namespace not in WORD_NAMESPACES:
        raise VaultError('This DOCX uses an unsupported document format.', 415)
    paragraphs = {}
    for index, paragraph in enumerate(xml.getElementsByTagNameNS(namespace, 'p')):
        runs = list(paragraph.getElementsByTagNameNS(namespace, 't'))
        if not runs or any(item.localName in {'p', 'br', 'cr', 'del', 'ins', 'tab', 'object', 'drawing', 'fldChar', 'fldSimple'}
                           for item in paragraph.getElementsByTagNameNS(namespace, '*')):
            continue
        text = ''.join((word_run_text(run) for run in runs))
        if len(text) <= MAX_WORD_PARAGRAPH:
            paragraphs[index] = text, runs
    return xml, paragraphs

def word_run_text(run):
    return ''.join((child.data for child in run.childNodes if child.nodeType == Node.TEXT_NODE))

def word_text(data: bytes):
    try:
        with ZipFile(io.BytesIO(data)) as archive:
            _, paragraphs = word_paragraphs(archive)
    except BadZipFile as error:
        raise VaultError('The DOCX file is damaged.', 422) from error
    return [{'id': index, 'text': value[0]} for index, value in paragraphs.items()]

def edit_word(data: bytes, changes, *, rich=False, lock_layout=False, structure=None):
    if structure is None and (not isinstance(changes, list) or not 0 < len(changes) <= 2000):
        raise VaultError('Choose the Word paragraphs to update.')
    output = io.BytesIO()
    try:
        with ZipFile(io.BytesIO(data)) as original:
            total_size = sum((member.file_size for member in original.infolist()))
            if total_size > MAX_ATTACHMENT * 4 or len(original.namelist()) != len(set(original.namelist())):
                raise VaultError('This Word package exceeds the editing size limit or contains duplicate parts.', 413)
            xml, paragraphs = word_paragraphs(original)
            replacements = {}
            if structure is not None:
                replacements = update_word_structure(xml, structure, original) or {}
                if 'layerDirection' in structure:
                    if structure.get('action') not in ('edit-object', 'position-picture', 'position-group'):
                        raise VaultError('Save the existing object before changing its layer.')
                    layer_word_drawing(xml, {'id': structure.get('id'), 'direction': structure['layerDirection']})
            elif rich:
                replacements = update_word_runs(original, xml, changes, lock_layout=lock_layout)
            else:
                seen = set()
                for change in changes:
                    if not isinstance(change, dict) or type(change.get('id')) is not int:
                        raise VaultError('Invalid Word paragraph.')
                    index, text = change['id'], change.get('text')
                    if index not in paragraphs or index in seen or not valid_word_text(text):
                        raise VaultError('Enter plain text for each Word paragraph.')
                    seen.add(index)
                    old, runs = paragraphs[index]
                    if text != old:
                        replace_runs(xml, runs, old, text)
            with ZipFile(output, 'w') as edited:
                for member in original.infolist():
                    if member.filename == WORD_PART:
                        edited.writestr(member, xml.toxml(encoding='utf-8'))
                    elif member.filename in replacements:
                        edited.writestr(member, replacements.pop(member.filename))
                    else:
                        if member.file_size > MAX_ATTACHMENT:
                            raise VaultError('A Word document component exceeds the attachment limit.', 413)
                        with original.open(member) as source, edited.open(member, 'w') as target:
                            shutil.copyfileobj(source, target)
                for name, data in replacements.items():
                    edited.writestr(name, data)
            if output.tell() > MAX_ATTACHMENT:
                raise VaultError('The edited document exceeds the attachment limit.', 413)
    except BadZipFile as error:
        raise VaultError('The DOCX file is damaged.', 422) from error
    return output.getvalue()

def valid_word_text(value, whitespace=''):
    return isinstance(value, str) and len(value) <= MAX_WORD_PARAGRAPH and not any((ord(char) < 32 and char not in whitespace or 55296 <= ord(char) <= 57343 or ord(char) in {65534, 65535} for char in value))

def update_word_runs(archive, xml, changes, *, lock_layout=False):
    source = xml_member(archive, WORD_PART)
    originals = list(source.iterfind('.//{*}p'))
    ns = xml.documentElement.namespaceURI
    paragraphs = list(xml.getElementsByTagNameNS(ns, 'p'))
    seen = set()
    total = 0
    numbering = None
    previous_list = None
    for change in changes:
        index = change.get('id') if isinstance(change, dict) else None
        if type(index) is not int or not 0 <= index < len(paragraphs) or index in seen:
            raise VaultError('Invalid Word paragraph.')
        seen.add(index)
        paragraph = paragraphs[index]
        old = word_runs(originals[index])
        if old is None:
            raise VaultError('This paragraph contains a Word object that is preserved as read-only.', 415)
        items = [child for child in paragraph.childNodes if child.namespaceURI == ns and child.localName in {'r', 'hyperlink'}]
        previous = [run for item in items for run in (direct_children(item, ns, 'r') if item.localName == 'hyperlink' else [item])]
        protected = [entry['source'] for entry in old if entry.get('object')]
        properties = direct_children(paragraph, ns, 'pPr')
        section = direct_children(properties[0], ns, 'sectPr') if properties else []
        layout = change.get('layout', {})
        if not isinstance(layout, dict):
            raise VaultError('Invalid Word paragraph layout.')
        if 'numberId' in layout:
            raise VaultError('Choose a Word list style instead of a numbering ID.')
        if change.get('align') is not None:
            layout = {**layout, 'align': change['align']}
        requested_list = layout.get('listStyle')
        if 'listStyle' in layout:
            if not isinstance(requested_list, str) or requested_list not in {'none', 'bullet', 'decimal', 'outline'}:
                raise VaultError('Invalid Word list style.')
            if requested_list == 'none':
                number_id = 0
            elif previous_list is not None and previous_list[:2] == (index - 1, requested_list):
                number_id = previous_list[2]
            else:
                if numbering is None:
                    numbering = WordNumbering(archive, ns)
                number_id = numbering.add(requested_list)
            previous_list = index, requested_list, number_id
            layout = {key: value for key, value in layout.items() if key != 'listStyle'}
            layout['numberId'] = number_id
        else:
            previous_list = None
        if layout:
            if lock_layout:
                raise VaultError('Unlock the Word layout before changing paragraph formatting.', 422)
            properties = [format_word_paragraph(xml, paragraph, properties, layout)]
        after = change.get('after', [])
        if not isinstance(after, list) or len(after) > 200:
            raise VaultError('Too many new paragraphs.')
        if lock_layout and (after or change.get('remove') is True):
            raise VaultError('Unlock the Word layout before adding or removing blocks.', 422)
        can_remove = paragraph.parentNode.localName in {'tc', 'body'}
        if change.get('remove') is True and can_remove:
            if protected or section:
                raise VaultError('Keep inline objects and section breaks in the document.', 422)
            if paragraph.parentNode.localName == 'tc' and len(direct_children(paragraph.parentNode, ns, 'p')) == 1:
                raise VaultError('A Word table cell needs a paragraph.')
            paragraph.parentNode.removeChild(paragraph)
            continue
        groups = [change.get('runs'), *after]
        for runs in groups:
            if not isinstance(runs, list) or not all(isinstance(segment, dict) for segment in runs):
                raise VaultError('Invalid document formatting.')
        protected_edit = [entry.get('source') for runs in groups for entry in runs if entry.get('object') is True]
        if protected_edit != protected:
            raise VaultError('Keep inline objects in their original order.', 422)
        rewritten = [make_word_runs(xml, paragraph, previous, old, runs) for runs in groups]
        total += sum((len(segment.get('text', '')) for runs in groups for segment in runs))
        if total > 500000:
            raise VaultError('The edited text exceeds the document edit limit.', 413)
        for item in items:
            paragraph.removeChild(item)
        for run in rewritten[0]:
            paragraph.appendChild(run)
        last = paragraph
        for runs in rewritten[1:]:
            sibling = xml.createElementNS(ns, word_name(paragraph, 'p'))
            if properties:
                inherited = properties[0].cloneNode(True)
                for section_properties in direct_children(inherited, ns, 'sectPr'):
                    inherited.removeChild(section_properties)
                sibling.appendChild(inherited)
            for run in runs:
                sibling.appendChild(run)
            paragraph.parentNode.insertBefore(sibling, last.nextSibling)
            last = sibling
        if section and last is not paragraph:
            properties[0].removeChild(section[0])
            direct_children(last, ns, 'pPr')[0].appendChild(section[0])
    if numbering:
        return numbering.parts()
    return {}

def direct_children(node, namespace, local):
    return [child for child in node.childNodes if child.namespaceURI == namespace if child.localName == local]

def word_name(node, local):
    if node.prefix:
        return f'{node.prefix}:{local}'
    return local

class WordNumbering:
    def __init__(self, archive, namespace):
        self.archive = archive
        self.namespace = namespace
        self.path = word_numbering_part(archive)
        self.xml = word_package_xml(archive, self.path, f'<w:numbering xmlns:w="{namespace}"/>')
        self.root = self.xml.documentElement
        self.abstract = {}
        self.abstract_id = self.next_id('abstractNum', 'abstractNumId', 0)
        self.num_id = self.next_id('num', 'numId', 1)

    def next_id(self, tag, attribute, first):
        ids = [node.getAttributeNS(self.namespace, attribute) for node in direct_children(self.root, self.namespace, tag)]
        return max((int(value) + 1 for value in ids if re.fullmatch('\\d{1,9}', value)), default=first)

    def element(self, parent, tag, attribute=None, value=None, before=None):
        ns = self.namespace
        element = self.xml.createElementNS(ns, word_name(self.root, tag))
        if attribute:
            prefix = self.root.prefix or 'w'
            if not self.root.prefix:
                element.setAttribute('xmlns:w', ns)
            element.setAttributeNS(ns, f'{prefix}:{attribute}', str(value))
        parent.insertBefore(element, before)
        return element

    def add(self, style):
        if style not in self.abstract:
            definition = self.element(self.root, 'abstractNum', 'abstractNumId', self.abstract_id, next(iter(direct_children(self.root, self.namespace, 'num') + direct_children(self.root, self.namespace, 'numIdMacAtCleanup')), None))
            self.abstract[style] = self.abstract_id
            self.abstract_id += 1
            self.element(definition, 'multiLevelType', 'val', 'multilevel')
            for index in range(9):
                level = self.element(definition, 'lvl', 'ilvl', index)
                pattern = ['•', '◦', '▪'][index % 3] if style == 'bullet' else f'%{index + 1}.'
                if style == 'outline':
                    pattern = '.'.join((f'%{depth + 1}' for depth in range(index + 1))) + '.'
                self.element(level, 'start', 'val', 1)
                self.element(level, 'numFmt', 'val', 'bullet' if style == 'bullet' else 'decimal')
                self.element(level, 'lvlText', 'val', pattern)
                self.element(level, 'lvlJc', 'val', 'left')
                properties = self.element(level, 'pPr')
                indent = self.element(properties, 'ind', 'left', 540 + 360 * index)
                indent.setAttributeNS(self.namespace, f'{self.root.prefix or 'w'}:hanging', '360')
                continue
        number = self.num_id
        self.num_id += 1
        cleanup = next(iter(direct_children(self.root, self.namespace, 'numIdMacAtCleanup')), None)
        instance = self.element(self.root, 'num', 'numId', number, cleanup)
        self.element(instance, 'abstractNumId', 'val', self.abstract[style])
        return number

    def parts(self):
        parts, _ = word_package_part(self.archive, self.namespace, self.path, 'numbering', self.xml.toxml(encoding='utf-8'), 'application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml', singleton=True)
        return parts


def word_package_xml(archive, path, default):
    if path not in archive.namelist():
        return minidom.parseString(default)
    xml_member(archive, path)
    return minidom.parseString(archive.read(path))

def word_relationship_ns(namespace):
    return 'http://purl.oclc.org/ooxml/officeDocument/relationships' if namespace == WORD_NAMESPACES[1] else OFFICE_REL_NS

def word_manifest(archive):
    path = '[Content_Types].xml'
    ns = 'http://schemas.openxmlformats.org/package/2006/content-types'
    return word_package_xml(archive, path, f'<Types xmlns="{ns}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')

def add_word_part_type(manifest, path, mime):
    root = manifest.documentElement
    if not any((item.getAttribute('PartName') == '/' + path for item in direct_children(root, root.namespaceURI, 'Override'))):
        rule = manifest.createElementNS(root.namespaceURI, word_name(root, 'Override'))
        rule.setAttribute('PartName', '/' + path)
        rule.setAttribute('ContentType', mime)
        root.appendChild(rule)

def word_package_part(archive, namespace, target, kind, data=None, mime=None, *, singleton=False, pending=None):
    path = 'word/_rels/document.xml.rels'
    rel_ns = 'http://schemas.openxmlformats.org/package/2006/relationships'
    output = {} if pending is None else dict(pending)
    relationships = minidom.parseString(output[path]) if path in output else word_package_xml(archive, path, f'<Relationships xmlns="{rel_ns}"/>')
    root = relationships.documentElement
    children = direct_children(root, root.namespaceURI, 'Relationship')
    relation_type = kind if kind.startswith('http://') else word_relationship_ns(namespace) + '/' + kind
    existing = next((item for item in children if singleton and item.getAttribute('Type') == relation_type
                     and item.getAttribute('TargetMode').lower() != 'external'), None)
    if existing is not None:
        ident = existing.getAttribute('Id')
    else:
        ids = {item.getAttribute('Id') for item in children}
        index = 1
        while f'rId{index}' in ids:
            index += 1
        ident = f'rId{index}'
        relation = relationships.createElementNS(root.namespaceURI, word_name(root, 'Relationship'))
        relative = target if data is None else posixpath.relpath(target, 'word')
        for name, value in {'Id': ident, 'Type': relation_type, 'Target': relative}.items():
            relation.setAttribute(name, value)
        if data is None:
            relation.setAttribute('TargetMode', 'External')
        root.appendChild(relation)
    output[path] = relationships.toxml(encoding='utf-8')
    if data is None:
        return output, ident
    manifest = minidom.parseString(output['[Content_Types].xml']) if '[Content_Types].xml' in output else word_manifest(archive)
    add_word_part_type(manifest, target, mime)
    output.update({target: data, '[Content_Types].xml': manifest.toxml(encoding='utf-8')})
    return output, ident

def set_word_properties(xml, parent, order, kind, attributes):
    ns = parent.namespaceURI
    matches = direct_children(parent, ns, kind)
    if matches:
        element = matches[0]
    else:
        element = xml.createElementNS(ns, word_name(parent, kind))
        following = set(order[order.index(kind) + 1:])
        successor = next((child for child in parent.childNodes if child.namespaceURI == ns if child.localName in following), None)
        parent.insertBefore(element, successor)
    prefix = parent.prefix or 'w'
    if not parent.prefix:
        element.setAttribute('xmlns:w', ns)
    for name, value in attributes.items():
        element.setAttributeNS(ns, f'{prefix}:{name}', str(value))
    return element

def format_word_paragraph(xml, paragraph, properties, layout):
    ns = paragraph.namespaceURI
    if properties:
        node = properties[0]
    else:
        node = xml.createElementNS(ns, word_name(paragraph, 'pPr'))
        paragraph.insertBefore(node, paragraph.firstChild)
    order = 'pStyle keepNext keepLines pageBreakBefore framePr widowControl numPr suppressLineNumbers pBdr shd tabs suppressAutoHyphens kinsoku wordWrap overflowPunct topLinePunct autoSpaceDE autoSpaceDN bidi adjustRightInd snapToGrid spacing ind contextualSpacing mirrorIndents suppressOverlap jc textDirection textAlignment textboxTightWrap outlineLvl divId cnfStyle rPr sectPr pPrChange'.split()
    if 'numberId' in layout or 'listLevel' in layout:
        level = layout.get('listLevel', 0)
        number = layout.get('numberId')
        if type(level) is not int or not 0 <= level <= 8 or (number is not None and (type(number) is not int or not 0 <= number <= 2147483647)):
            raise VaultError('Invalid Word list level.')
        existing = direct_children(node, ns, 'numPr')
        if number is not None or existing:
            group = set_word_properties(xml, node, order, 'numPr', {})
            fields = ['ilvl', 'numId', 'numberingChange', 'ins']
            set_word_properties(xml, group, fields, 'ilvl', {'val': level})
            if number is not None:
                set_word_properties(xml, group, fields, 'numId', {'val': number})
    for key, value in layout.items():
        if key in {'numberId', 'listLevel'}:
            continue
        if key == 'align' and isinstance(value, str) and value in {'left', 'right', 'center', 'justify'}:
            set_word_properties(xml, node, order, 'jc', {'val': 'both' if value == 'justify' else value})
            continue
        if key in {'left', 'after', 'right', 'before'} and type(value) in {int, float}:
            if 0 <= value <= 144:
                set_word_properties(xml, node, order, 'spacing' if key in {'after', 'before'} else 'ind', {key: round(value * 20)})
                continue
        if key == 'first' and type(value) in {int, float}:
            if -144 <= value <= 144:
                ind = set_word_properties(xml, node, order, 'ind', {'firstLine' if value >= 0 else 'hanging': round(abs(value) * 20)})
                for other in {'hanging', 'hangingChars', 'firstLineChars'} if value >= 0 else {'firstLine', 'hangingChars', 'firstLineChars'}:
                    if ind.hasAttributeNS(ns, other):
                        ind.removeAttributeNS(ns, other)
                continue
        if key == 'line' and type(value) in {float, int}:
            if 0.75 <= value <= 3:
                set_word_properties(xml, node, order, 'spacing', {'line': round(value * 240), 'lineRule': 'auto'})
                continue
        if key in {'keepNext', 'keepLines', 'pageBreak', 'widowControl'} and type(value) is bool:
            set_word_properties(xml, node, order, 'pageBreakBefore' if key == 'pageBreak' else key, {'val': int(value)})
            continue
        if key == 'shading':
            if value is None or isinstance(value, str) and re.fullmatch('#[a-fA-F0-9]{6}', value):
                element = set_word_properties(xml, node, order, 'shd', {'val': 'clear', 'color': 'auto', 'fill': value[1:].upper() if value else 'auto'})
                for attribute in ('themeFill', 'themeFillTint', 'themeFillShade'):
                    if element.hasAttributeNS(ns, attribute):
                        element.removeAttributeNS(ns, attribute)
                continue
        if key == 'border':
            choices = value if isinstance(value, list) else [value]
            if not 1 <= len(choices) <= 6 or not all(isinstance(choice, str) and choice in {'box', 'top', 'left', 'none', 'right', 'bottom'} for choice in choices):
                raise VaultError('Invalid Word paragraph border.')
            container = set_word_properties(xml, node, order, 'pBdr', {})
            sides = ['top', 'left', 'bottom', 'right', 'between', 'bar']
            for choice in choices:
                for side in sides if choice == 'none' else sides[:4] if choice == 'box' else [choice]:
                    attributes = {'val': 'nil'} if choice == 'none' else {'val': 'single', 'sz': '4', 'color': 'auto', 'space': '1'}
                    set_word_properties(xml, container, sides, side, attributes)
            continue
        raise VaultError('Invalid Word paragraph formatting.')
    return node

WORD_SECTION_ORDER = 'headerReference footerReference footnotePr endnotePr type pgSz pgMar paperSrc pgBorders lnNumType pgNumType cols formProt vAlign noEndnote titlePg textDirection bidi rtlGutter docGrid printerSettings sectPrChange'.split()

def editable_word_sections(xml, index=None):
    ns = xml.documentElement.namespaceURI
    body = direct_children(xml.documentElement, ns, 'body')
    if len(body) != 1:
        raise VaultError('This Word document does not have an editable body.', 415)
    body = body[0]
    sections = [section for paragraph in direct_children(body, ns, 'p') for props in direct_children(paragraph, ns, 'pPr') for section in direct_children(props, ns, 'sectPr')]
    final = direct_children(body, ns, 'sectPr')
    if not final:
        final = [body.appendChild(xml.createElementNS(ns, word_name(body, 'sectPr')))]
    sections.extend(final)
    if index is not None:
        if type(index) is not int or not 0 <= index < len(sections):
            raise VaultError('Choose an existing Word section.')
        sections = [sections[index]]
    return sections

def set_word_page_layout(xml, operation, archive):
    ns = xml.documentElement.namespaceURI
    sections = editable_word_sections(xml, operation.get('section'))
    sizes = {'letter': (12240, 15840), 'a4': (11906, 16838), 'a5': (8391, 11906), 'a3': (16838, 23811), 'legal': (12240, 20160)}
    margins = {'normal': 1440, 'narrow': 720, 'wide': 2160}
    size, direction, margin = (operation.get(key) for key in ('size', 'orientation', 'margins'))
    columns = operation.get('columns')
    lines = operation.get('lineNumbers')
    hyphenation = operation.get('hyphenation')
    if ((size is not None and (not isinstance(size, str) or size not in sizes))
            or (direction is not None and (not isinstance(direction, str) or direction not in {'portrait', 'landscape'}))
            or (margin is not None and (not isinstance(margin, str) or margin not in margins))
            or (columns is not None and (type(columns) is not int or not 1 <= columns <= 3))
            or (lines is not None and lines not in ('none', 'continuous', 'newPage', 'newSection'))
            or (hyphenation is not None and hyphenation not in ('on', 'off'))
            or all(value is None for value in (size, direction, margin, columns, lines, hyphenation))):
        raise VaultError('Choose valid page layout settings.')
    order = WORD_SECTION_ORDER
    for section in sections:
        if size or direction:
            papers = direct_children(section, ns, 'pgSz')
            values = [papers[0].getAttributeNS(ns, side) for side in ('w', 'h')] if papers else []
            width, height = [int(value) for value in values] if values and all(re.fullmatch('\\d{1,6}', v) for v in values) else sizes['letter']
            orientation = direction or ('landscape' if width > height else 'portrait')
            ordered = sorted(sizes[size] if size else (width, height), reverse=orientation == 'landscape')
            set_word_properties(xml, section, order, 'pgSz', {'w': ordered[0], 'h': ordered[1], 'orient': orientation})
        if margin:
            attributes = {side: margins[margin] for side in ('top', 'right', 'bottom', 'left')}
            if not direct_children(section, ns, 'pgMar'):
                attributes.update(header=720, footer=720, gutter=0)
            set_word_properties(xml, section, order, 'pgMar', attributes)
        if columns is not None:
            entry = set_word_properties(xml, section, order, 'cols', {'num': columns, 'equalWidth': 1, 'space': 720})
            for child in direct_children(entry, ns, 'col'):
                entry.removeChild(child)
        if lines == 'none':
            for entry in direct_children(section, ns, 'lnNumType'):
                section.removeChild(entry)
        elif lines:
            set_word_properties(xml, section, order, 'lnNumType', {'countBy': 1, 'restart': lines})
    if hyphenation is not None:
        return set_word_setting(archive, ns, 'autoHyphenation', hyphenation == 'on')

def set_word_setting(archive, ns, name, enabled, *, pending=None):
    relationship_path = 'word/_rels/document.xml.rels'
    kind = word_relationship_ns(ns) + '/settings'
    default_part = 'word/settings.xml'
    part = default_part
    if relationship_path in archive.namelist():
        relationships = xml_member(archive, relationship_path)
        relation = next((item for item in relationships if item.get('Type') == kind
                         and item.get('TargetMode', '').lower() != 'external'), None)
        if relation is not None:
            target = relation.get('Target', '')
            part = posixpath.normpath(target.lstrip('/') if target.startswith('/') else posixpath.join('word', target))
            if not part.startswith('word/') or part not in archive.namelist():
                raise VaultError('The existing Word settings part could not be resolved.', 422)
    settings = word_package_xml(archive, part, f'<w:settings xmlns:w="{ns}"/>')
    if settings.documentElement.namespaceURI != ns or settings.documentElement.localName != 'settings':
        raise VaultError('The existing Word settings format is unsupported.', 415)
    following = 'autoHyphenation consecutiveHyphenLimit hyphenationZone doNotHyphenateCaps showEnvelope summaryLength clickAndTypeStyle defaultTableStyle evenAndOddHeaders bookFoldRevPrinting bookFoldPrinting bookFoldPrintingSheets drawingGridHorizontalSpacing drawingGridVerticalSpacing displayHorizontalDrawingGridEvery displayVerticalDrawingGridEvery doNotUseMarginsForDrawingGrid drawingGridHorizontalOrigin drawingGridVerticalOrigin doNotShadeFormData noPunctuationKerning characterSpacingControl printTwoOnOne strictFirstAndLastChars noLineBreaksAfter noLineBreaksBefore savePreviewPicture doNotValidateAgainstSchema saveInvalidXml ignoreMixedContent alwaysShowPlaceholderText doNotDemarcateInvalidXml saveXmlDataOnly useXSLTWhenSaving saveThroughXslt showXMLTags alwaysMergeEmptyNamespace updateFields hdrShapeDefaults footnotePr endnotePr compat docVars rsids mathPr themeFontLang clrSchemeMapping shapeDefaults decimalSymbol listSeparator'.split()
    set_word_properties(settings, settings.documentElement, following, name, {'val': int(enabled)})
    parts, _ = word_package_part(archive, ns, part, 'settings', settings.toxml(encoding='utf-8'), 'application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml', singleton=True, pending=pending)
    return parts

def set_word_page_marks(xml, operation, archive):
    mark = operation.get('kind')
    label = operation.get('text', '')
    variant = operation.get('variant', 'default')
    mode = operation.get('mode', 'replace')
    if mark not in ('header', 'footer', 'numbers') or variant not in ('default', 'first', 'even') or mode not in ('replace', 'inherit', 'blank') or not valid_word_text(label) or len(label) > 200:
        raise VaultError('Choose a header, footer, or page number with up to 200 characters.')
    if mode == 'replace' and not label.strip() and mark != 'numbers':
        raise VaultError('Enter text for the header or footer.')
    kind = 'header' if mark == 'header' else 'footer'
    root_tag = 'hdr' if kind == 'header' else 'ftr'
    ns = xml.documentElement.namespaceURI
    rel_ns = word_relationship_ns(ns)
    content = minidom.parseString(f'<w:{root_tag} xmlns:w="{ns}"><w:p/></w:{root_tag}>')
    paragraph = content.documentElement.firstChild
    numbered = mark == 'numbers' and mode == 'replace'
    if numbered:
        props = paragraph.appendChild(content.createElementNS(ns, 'w:pPr'))
        align = props.appendChild(content.createElementNS(ns, 'w:jc'))
        align.setAttributeNS(ns, 'w:val', 'center')
    if label and mode == 'replace':
        run = paragraph.appendChild(content.createElementNS(ns, 'w:r'))
        text = run.appendChild(content.createElementNS(ns, 'w:t'))
        text.setAttributeNS(XML_NAMESPACE, 'xml:space', 'preserve')
        text.appendChild(content.createTextNode(label))
    if numbered:
        field = paragraph.appendChild(content.createElementNS(ns, 'w:fldSimple'))
        field.setAttributeNS(ns, 'w:instr', ' PAGE ')
        field.setAttributeNS(ns, 'w:dirty', 'true')
        run = field.appendChild(content.createElementNS(ns, 'w:r'))
        run.appendChild(content.createElementNS(ns, 'w:t')).appendChild(content.createTextNode('1'))
    parts = {}
    ident = None
    if mode != 'inherit':
        part = f'word/{kind}-mm-{uuid4().hex}.xml'
        parts, ident = word_package_part(archive, ns, part, kind, content.toxml(encoding='utf-8'), f'application/vnd.openxmlformats-officedocument.wordprocessingml.{kind}+xml')
    tag = kind + 'Reference'
    for section in editable_word_sections(xml, operation.get('section')):
        if variant == 'first':
            set_word_properties(xml, section, WORD_SECTION_ORDER, 'titlePg', {'val': 1})
        refs = [ref for ref in direct_children(section, ns, tag) if (ref.getAttributeNS(ns, 'type') or 'default') == variant]
        if mode == 'inherit':
            for reference in refs:
                section.removeChild(reference)
            continue
        reference = next(iter(refs), None)
        if reference is None:
            reference = xml.createElementNS(ns, word_name(section, tag))
            allowed = {'headerReference', 'footerReference'} if kind == 'footer' else {'headerReference'}
            successor = next((child for child in section.childNodes if child.namespaceURI == ns if child.localName not in allowed), None)
            section.insertBefore(reference, successor)
        prefix = section.prefix or 'w'
        if not section.prefix:
            reference.setAttribute('xmlns:w', ns)
        reference.setAttributeNS(ns, f'{prefix}:type', variant)
        reference.setAttribute('xmlns:r', rel_ns)
        reference.setAttributeNS(rel_ns, 'r:id', ident)
        continue
    if variant == 'even':
        return set_word_setting(archive, ns, 'evenAndOddHeaders', True, pending=parts)
    return parts

def update_word_structure(xml, operation, archive):
    if not isinstance(operation, dict):
        raise VaultError('Choose a Word structure and action.')
    action = operation.get('action')
    if not isinstance(action, str):
        raise VaultError('Choose a Word structure and action.')
    if action == 'page-layout':
        return set_word_page_layout(xml, operation, archive)
    if action == 'page-marks':
        return set_word_page_marks(xml, operation, archive)
    if action == 'sort-paragraphs':
        sort_word_paragraphs(xml, operation)
        return
    if action == 'insert-table':
        insert_word_table(xml, operation)
        return
    if action == 'insert-section-break':
        insert_word_section_break(xml, operation)
        return
    if action in {'insert-object', 'edit-object'}:
        return set_word_object(xml, operation, archive)
    if action == 'position-picture':
        position_word_picture(xml, operation, archive)
        return
    if action == 'group-drawings':
        group_word_drawings(xml, operation, archive)
        return
    if action in ('position-group', 'ungroup-drawing'):
        update_word_group(xml, operation, archive)
        return
    if action == 'layer-drawing':
        layer_word_drawing(xml, operation)
        return
    if action == 'edit-model3d':
        return revise_word_model(xml, operation, archive)
    if action in {'insert-link', 'insert-date', 'insert-symbol', 'insert-model3d', 'insert-picture', 'insert-equation', 'insert-blank-page', 'insert-page-break', 'insert-column-break'}:
        return insert_word_block(xml, operation, archive)
    if action in {'section-down', 'section-up'}:
        reorder_word_section(xml, operation.get('section'), -1 if action == 'section-up' else 1)
        return
    ns = xml.documentElement.namespaceURI
    tables = xml.getElementsByTagNameNS(ns, 'tbl')
    table_number, row_number, column = (operation.get(key) for key in ('table', 'row', 'column'))
    if any((type(value) is not int or value < 0 for value in (table_number, row_number, column))) or table_number >= len(tables):
        raise VaultError('Choose a table cell first.')
    table = tables[table_number]
    rows = direct_children(table, ns, 'tr')
    if row_number >= len(rows):
        raise VaultError('This table row could not be found.')
    row = rows[row_number]
    cells = direct_children(row, ns, 'tc')
    if column >= len(cells):
        raise VaultError('This table cell could not be found.')
    each_row = [direct_children(item, ns, 'tc') for item in rows]
    if any((direct_children(prop, ns, 'hMerge') for items in each_row for cell in items for prop in direct_children(cell, ns, 'tcPr'))):
        raise VaultError('Split legacy horizontal merges in Word before editing this table.', 415)
    def blank_cell(model, *, keep_span=False):
        cell = xml.createElementNS(ns, word_name(model, 'tc'))
        props = direct_children(model, ns, 'tcPr')
        if props:
            style = props[0].cloneNode(True)
            for attribute in direct_children(style, ns, 'tcW') + direct_children(style, ns, 'vMerge') + ([] if keep_span else direct_children(style, ns, 'gridSpan')):
                style.removeChild(attribute)
            cell.appendChild(style)
        cell.appendChild(xml.createElementNS(ns, word_name(model, 'p')))
        return cell

    def cell_span(cell):
        props = direct_children(cell, ns, 'tcPr')
        spans = direct_children(props[0], ns, 'gridSpan') if props else []
        value = spans[0].getAttributeNS(ns, 'val') if spans else '1'
        if not re.fullmatch('[0-9]{1,2}', value) or not 1 <= int(value) <= 30:
            raise VaultError('Invalid Word table grid.', 422)
        return int(value)

    def set_span(cell, count):
        props = direct_children(cell, ns, 'tcPr')
        style = props[0] if props else xml.createElementNS(ns, word_name(cell, 'tcPr'))
        if not props:
            cell.insertBefore(style, cell.firstChild)
        for attribute in direct_children(style, ns, 'tcW') + direct_children(style, ns, 'gridSpan'):
            style.removeChild(attribute)
        if count > 1:
            setting = xml.createElementNS(ns, word_name(cell, 'gridSpan'))
            if cell.prefix:
                setting.setAttributeNS(ns, word_name(cell, 'val'), str(count))
            else:
                setting.setAttribute('xmlns:w', ns)
                setting.setAttributeNS(ns, 'w:val', str(count))
            style.insertBefore(setting, style.firstChild)

    def merge_value(cell):
        properties = direct_children(cell, ns, 'tcPr') if cell is not None else []
        marker = direct_children(properties[0], ns, 'vMerge') if properties else []
        return (marker[0].getAttributeNS(ns, 'val') or 'continue') if marker else None

    def set_merge(cell, value):
        properties = direct_children(cell, ns, 'tcPr')
        if not properties:
            properties = [cell.insertBefore(xml.createElementNS(ns, word_name(cell, 'tcPr')), cell.firstChild)]
        style = properties[0]
        if value is None:
            for marker in direct_children(style, ns, 'vMerge'):
                style.removeChild(marker)
            return
        order = 'cnfStyle tcW gridSpan hMerge vMerge tcBorders shd noWrap tcMar textDirection tcFitText vAlign hideMark tcPrChange'.split()
        set_word_properties(xml, style, order, 'vMerge', {'val': value})

    def grid_row(item):
        props = direct_children(item, ns, 'trPr')
        before = direct_children(props[0], ns, 'gridBefore') if props else []
        value = before[0].getAttributeNS(ns, 'val') if before else '0'
        if not re.fullmatch('[0-9]{1,2}', value):
            raise VaultError('The Word table has an irregular column grid.', 415)
        start = int(value)
        output = {}
        for cell in direct_children(item, ns, 'tc'):
            width = cell_span(cell)
            output[start, width] = cell
            start += width
        return output

    def same_grid_span(index, key):
        return grid_row(rows[index]).get(key) if 0 <= index < len(rows) else None

    def move_blocks(source, destination, *, prepend=False):
        blocks = {'p', 'sdt', 'tbl', 'altChunk', 'customXml'}
        prior = next((part for part in destination.childNodes if part.namespaceURI == ns if part.localName in blocks), None)
        for child in list(source.childNodes):
            if child.namespaceURI == ns and child.localName in blocks:
                destination.insertBefore(child, prior if prepend else None)
        if not any((child.namespaceURI == ns and child.localName in blocks for child in source.childNodes)):
            source.appendChild(xml.createElementNS(ns, word_name(source, 'p')))

    selected = cells[column]
    if action == 'add-row':
        if len(rows) >= 100:
            raise VaultError('This editor supports up to 100 rows per table.', 413)
        next_row = xml.createElementNS(ns, word_name(row, 'tr'))
        props = direct_children(row, ns, 'trPr')
        offsets = [child for kind in ('gridBefore', 'gridAfter', 'wBefore', 'wAfter') for child in direct_children(props[0], ns, kind)] if props else []
        if offsets:
            placement = next_row.appendChild(xml.createElementNS(ns, word_name(row, 'trPr')))
            for item in offsets:
                placement.appendChild(item.cloneNode(True))
        for key, cell in grid_row(row).items():
            inserted = next_row.appendChild(blank_cell(cell, keep_span=True))
            if not merge_value(cell):
                continue
            if merge_value(same_grid_span(row_number + 1, key)) == 'continue':
                set_merge(inserted, 'continue')
        table.insertBefore(next_row, row.nextSibling)
        return
    if action == 'remove-row':
        if len(rows) == 1:
            raise VaultError('A Word table needs at least one row.')
        for key, cell in grid_row(row).items():
            successor = same_grid_span(row_number + 1, key)
            if merge_value(cell) == 'restart' and merge_value(successor) == 'continue':
                set_merge(successor, 'restart')
                move_blocks(cell, successor, prepend=True)
        table.removeChild(row)
        return
    if action in {'remove-column', 'add-column'}:
        grids = direct_children(table, ns, 'tblGrid')
        if len(grids) != 1 or any(list(grid_row(item)) != [(index, 1) for index in range(len(cells))] for item in rows):
            raise VaultError('Unmerge the cells before editing the complete column.', 415)
        grid = grids[0]
        widths = direct_children(grid, ns, 'gridCol')
        if len(widths) != len(cells):
            raise VaultError('The Word table has an irregular column grid.', 415)
        if action == 'add-column':
            if len(cells) >= 30:
                raise VaultError('This editor supports up to 30 columns per table.', 413)
            grid.insertBefore(widths[column].cloneNode(True), widths[column].nextSibling)
            for items in each_row:
                reference = items[column]
                reference.parentNode.insertBefore(blank_cell(reference), reference.nextSibling)
            return
        if len(cells) == 1:
            raise VaultError('A Word table needs at least one column.')
        grid.removeChild(widths[column])
        for items in each_row:
            items[column].parentNode.removeChild(items[column])
        return
    if action == 'merge-right':
        if column + 1 >= len(cells):
            raise VaultError('Choose a cell with another cell to its right.')
        following = cells[column + 1]
        if merge_value(selected) or merge_value(following):
            raise VaultError('Split the vertical merge before combining these cells horizontally.')
        set_span(selected, cell_span(selected) + cell_span(following))
        for child in list(following.childNodes):
            if child.namespaceURI == ns and child.localName != 'tcPr':
                selected.appendChild(child)
        row.removeChild(following)
        return
    if action == 'split-cell':
        count = cell_span(selected)
        if count == 1:
            raise VaultError('Choose a horizontally merged cell to split.')
        if merge_value(selected):
            raise VaultError('Split the vertical merge before splitting these columns.')
        set_span(selected, 1)
        following = selected.nextSibling
        for _ in range(count - 1):
            row.insertBefore(blank_cell(selected), following)
        return
    if action in {'merge-down', 'split-vertical'}:
        key = next((interval for interval, cell in grid_row(row).items() if cell is selected))
        start = row_number
        anchor = selected
        while merge_value(anchor) == 'continue' and start > 0:
            start -= 1
            anchor = same_grid_span(start, key)
        if anchor is None or (start != row_number and merge_value(anchor) != 'restart') or merge_value(anchor) == 'continue':
            raise VaultError('This merged cell has an invalid anchor.', 422)
        end = start
        while merge_value(same_grid_span(end + 1, key)) == 'continue':
            end += 1
        if action == 'split-vertical':
            if merge_value(anchor) != 'restart':
                raise VaultError('Choose a vertically merged cell to split.')
            for index in range(start, end + 1):
                set_merge(same_grid_span(index, key), None)
            return
        below = same_grid_span(end + 1, key)
        if below is None or merge_value(below):
            raise VaultError('Choose a cell with a matching unmerged cell below it.')
        set_merge(anchor, 'restart')
        set_merge(below, 'continue')
        move_blocks(below, anchor)
        return
    raise VaultError('Choose a Word table action.')

def word_insert_position(xml, index):
    ns = xml.documentElement.namespaceURI
    body = direct_children(xml.documentElement, ns, 'body')
    if len(body) != 1:
        raise VaultError('This Word document does not have an editable body.', 415)
    body = body[0]
    if index is None:
        return body, next(iter(direct_children(body, ns, 'sectPr')), None)
    paragraphs = list(xml.getElementsByTagNameNS(ns, 'p'))
    if type(index) is not int or not 0 <= index < len(paragraphs) or paragraphs[index].parentNode is not body:
        raise VaultError('Choose a paragraph in the document body.')
    return body, paragraphs[index].nextSibling

def insert_word_section_break(xml, operation):
    mode = operation.get('kind')
    if mode not in ('nextPage', 'continuous', 'evenPage', 'oddPage'):
        raise VaultError('Choose a supported Word section break.')
    body, successor = word_insert_position(xml, operation.get('after'))
    ns = body.namespaceURI
    anchor = None if operation.get('after') is None else successor.previousSibling if successor is not None else body.lastChild
    final = editable_word_sections(xml)[-1]
    successor = successor or final
    sibling = successor
    following_section = final
    while sibling is not None and sibling is not final:
        properties = direct_children(sibling, ns, 'pPr')
        boundary = direct_children(properties[0], ns, 'sectPr') if properties else []
        if boundary:
            following_section = boundary[0]
            break
        sibling = sibling.nextSibling
    properties = direct_children(anchor, ns, 'pPr') if anchor is not None else []
    if anchor is None or properties and direct_children(properties[0], ns, 'sectPr'):
        anchor = body.insertBefore(xml.createElementNS(ns, word_name(body, 'p')), successor)
        properties = []
    target = properties[0] if properties else anchor.insertBefore(xml.createElementNS(ns, word_name(body, 'pPr')), anchor.firstChild)
    change = next(iter(direct_children(target, ns, 'pPrChange')), None)
    target.insertBefore(following_section.cloneNode(True), change)
    set_word_properties(xml, following_section, WORD_SECTION_ORDER, 'type', {'val': mode})
    sibling = anchor.nextSibling
    while sibling is not None and sibling.namespaceURI != ns:
        sibling = sibling.nextSibling
    if sibling is final:
        body.insertBefore(xml.createElementNS(ns, word_name(body, 'p')), final)

def sort_word_paragraphs(xml, operation):
    ns = xml.documentElement.namespaceURI
    body, _ = word_insert_position(xml, None)
    all_paragraphs = list(xml.getElementsByTagNameNS(ns, 'p'))
    start, end = operation.get('first'), operation.get('last')
    order = operation.get('order')
    if type(start) is not int or type(end) is not int or not 0 <= start < end < len(all_paragraphs) or order not in ('ascending', 'descending'):
        raise VaultError('Choose a start and end paragraph and a sort direction.')
    paragraphs = all_paragraphs[start:end + 1]
    children = [node for node in body.childNodes if node.nodeType == Node.ELEMENT_NODE]
    if any((paragraph.parentNode is not body for paragraph in paragraphs)):
        raise VaultError('Choose consecutive paragraphs outside tables.')
    first = children.index(paragraphs[0])
    if children[first:first + len(paragraphs)] != paragraphs:
        raise VaultError('Choose consecutive paragraphs without tables or other blocks.')
    keys = {}
    for paragraph in paragraphs:
        if any((paragraph.getElementsByTagNameNS(ns, kind) for kind in ('br', 'sectPr', 'drawing', 'bookmarkStart', 'bookmarkEnd', 'commentRangeStart', 'commentRangeEnd'))):
            raise VaultError('The selected paragraphs contain a page break or an anchored object.', 415)
        text = ''.join((word_run_text(node) for node in paragraph.getElementsByTagNameNS(ns, 't')))
        if not text.strip():
            raise VaultError('Choose paragraphs with text to sort.')
        keys[id(paragraph)] = text.strip().casefold()
    marker = body.insertBefore(xml.createComment('sort position'), paragraphs[0])
    for paragraph in sorted(paragraphs, key=(lambda node: keys[id(node)]), reverse=order == 'descending'):
        body.insertBefore(paragraph, marker)
    body.removeChild(marker)

def insert_word_table(xml, operation):
    rows, columns = [operation.get(name) for name in ('rows', 'columns')]
    if type(rows) is not int or type(columns) is not int or not 1 <= rows <= 30 or not 1 <= columns <= 12:
        raise VaultError('Choose between 1–30 rows and 1–12 columns.')
    body, successor = word_insert_position(xml, operation.get('after'))
    ns = body.namespaceURI
    def add(parent, tag):
        return parent.appendChild(xml.createElementNS(ns, word_name(body, tag)))

    table = xml.createElementNS(ns, word_name(body, 'tbl'))
    properties = add(table, 'tblPr')
    set_word_properties(xml, properties, ['tblW', 'tblBorders'], 'tblW', {'w': 0, 'type': 'auto'})
    borders = add(properties, 'tblBorders')
    edges = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
    for edge in edges:
        set_word_properties(xml, borders, edges, edge, {'val': 'single', 'sz': 4, 'color': 'auto'})
    grid = add(table, 'tblGrid')
    for _ in range(columns):
        add(grid, 'gridCol')
    for _ in range(rows):
        row = add(table, 'tr')
        for _ in range(columns):
            add(add(row, 'tc'), 'p')
    body.insertBefore(table, successor)

def new_word_diagram(archive, data):
    from word_diagrams import (DIAGRAM_PARTS, diagram_parts, diagram_path)
    token = uuid4().hex
    rel_path = 'word/_rels/document.xml.rels'
    rel_ns = 'http://schemas.openxmlformats.org/package/2006/relationships'
    relationships = word_package_xml(archive, rel_path, f'<Relationships xmlns="{rel_ns}"/>')
    root = relationships.documentElement
    used = {node.getAttribute('Id') for node in direct_children(root, root.namespaceURI, 'Relationship')}
    ids = {}
    index = 1
    manifest = word_manifest(archive)
    for key, (kind, mime) in DIAGRAM_PARTS.items():
        while f'rId{index}' in used:
            index += 1
        ids[key] = (ident := f'rId{index}')
        index += 1
        path = diagram_path(token, key)
        relation = relationships.createElementNS(root.namespaceURI, word_name(root, 'Relationship'))
        relation.setAttribute('Id', ident)
        relation.setAttribute('Type', kind)
        relation.setAttribute('Target', posixpath.relpath(path, 'word'))
        root.appendChild(relation)
        add_word_part_type(manifest, path, mime)
    parts = diagram_parts(data, token, ids['drawing'])
    parts[rel_path] = relationships.toxml(encoding='utf-8')
    parts['[Content_Types].xml'] = manifest.toxml(encoding='utf-8')
    return parts, ids

def revise_word_diagram(archive, data, identifiers, rel_ns):
    from word_diagrams import (REL_FIELDS, diagram_parts, stored_diagram)
    rel_path = 'word/_rels/document.xml.rels'
    if rel_path not in archive.namelist():
        raise VaultError('The SmartArt relationships are missing.', 422)
    relationships = {node.get('Id'): node for node in xml_member(archive, rel_path)}
    attrs = {f'{{{rel_ns}}}{name}': identifiers.getAttributeNS(rel_ns, name) for name in REL_FIELDS.values()}
    stored = stored_diagram(attrs, relationships)
    if stored is None or any(path not in archive.namelist() for _, path in stored[1].values()):
        raise VaultError('The editable SmartArt data package is missing or unsupported.', 422)
    token, entries = stored
    return diagram_parts(data, token, entries['drawing'][0]), {key: ident for key, (ident, _) in entries.items()}

def set_word_object(xml, operation, archive):
    from word_diagrams import DGM_NS
    from word_objects import (CHART_NS, OBJECT_LABEL, chart_parts, object_data, word_drawing)
    ns = xml.documentElement.namespaceURI
    if ns != WORD_NAMESPACES[0]:
        raise VaultError('This Word format does not support these drawing objects.', 415)
    data = object_data(operation.get('object'))
    anchor = word_drawing_anchor(xml, operation, data.get('placement'))
    records = list(xml.getElementsByTagNameNS(INLINE_NS, 'docPr'))
    rel_ns = word_relationship_ns(ns)
    parts, chart_id, diagram_ids = {}, None, None
    if operation['action'] == 'edit-object':
        number = operation.get('id')
        if type(number) is not int or number < 1:
            raise VaultError('Choose a drawing object.')
        record = next((item for item in records if item.getAttribute('id') == str(number)
                       and item.getAttribute('name') == OBJECT_LABEL + str(number)), None)
        if record is None or record.parentNode.localName not in {'anchor', 'inline'}:
            raise VaultError('This drawing object is unavailable.', 404)
        previous = record.parentNode.parentNode
        if previous.namespaceURI != ns or previous.localName != 'drawing':
            raise VaultError('This drawing layout is unsupported.', 415)
        prior_chart = next(iter(previous.getElementsByTagNameNS(CHART_NS, 'chart')), None)
        prior_diagram = next(iter(previous.getElementsByTagNameNS(DGM_NS, 'relIds')), None)
        if bool(prior_chart) != (data['kind'] == 'chart') or bool(prior_diagram) != (data['kind'] == 'diagram'):
            raise VaultError('Choose a style for the existing object type.')
        if prior_chart is not None:
            chart_id = prior_chart.getAttributeNS(rel_ns, 'id')
            relationships = xml_member(archive, 'word/_rels/document.xml.rels')
            relation = next((link for link in relationships if link.get('Id') == chart_id and link.get('Type') == rel_ns + '/chart'
                             and link.get('TargetMode', '').lower() != 'external'), None)
            match = re.fullmatch('charts/mm-([a-f0-9]{32})\\.xml', relation.get('Target', '') if relation is not None else '')
            if match is None:
                raise VaultError('The editable chart data package is missing.', 422)
            token = match[1]
            parts = chart_parts(data, f'word/charts/mm-{token}.xml', f'word/embeddings/mm-{token}.xlsx')
        if prior_diagram is not None:
            parts, diagram_ids = revise_word_diagram(archive, data, prior_diagram, rel_ns)
        drawing = minidom.parseString(ElementTree.tostring(word_drawing(data, number, ns, rel_ns, chart_id, diagram_ids), encoding='utf-8'))
        run = previous.parentNode
        run.replaceChild(xml.importNode(drawing.documentElement, True), previous)
        if anchor is not None:
            move_word_drawing_run(anchor, run)
        return parts
    body, successor = word_insert_position(xml, operation.get('after'))
    number = next_word_drawing_id(xml)
    if data['kind'] == 'chart':
        token = uuid4().hex
        path, workbook = f'word/charts/mm-{token}.xml', f'word/embeddings/mm-{token}.xlsx'
        generated = chart_parts(data, path, workbook)
        mime = 'application/vnd.openxmlformats-officedocument.drawingml.chart+xml'
        parts, chart_id = word_package_part(archive, ns, path, 'chart', generated.pop(path), mime)
        parts.update(generated)
        manifest = minidom.parseString(parts['[Content_Types].xml'])
        add_word_part_type(manifest, workbook, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        parts['[Content_Types].xml'] = manifest.toxml(encoding='utf-8')
    elif data['kind'] == 'diagram':
        parts, diagram_ids = new_word_diagram(archive, data)
    run = xml.createElementNS(ns, word_name(body, 'r'))
    drawing = minidom.parseString(ElementTree.tostring(word_drawing(data, number, ns, rel_ns, chart_id, diagram_ids), encoding='utf-8'))
    run.appendChild(xml.importNode(drawing.documentElement, True))
    if anchor is not None:
        move_word_drawing_run(anchor, run)
        return parts
    paragraph = xml.createElementNS(ns, word_name(body, 'p'))
    paragraph.appendChild(run)
    body.insertBefore(paragraph, successor)
    return parts

def move_word_drawing_run(paragraph, run):
    ns = paragraph.namespaceURI
    if run.parentNode is paragraph:
        return
    if (run.namespaceURI != ns or run.localName != 'r'
            or any(child.nodeType == Node.ELEMENT_NODE and (child.namespaceURI != ns or child.localName not in {'rPr', 'drawing'})
                   for child in run.childNodes)
            or len(direct_children(run, ns, 'drawing')) != 1):
        raise VaultError('This drawing shares a run with other content and cannot be moved separately.', 415)
    properties = direct_children(paragraph, ns, 'pPr')
    paragraph.insertBefore(run, properties[0].nextSibling if properties else paragraph.firstChild)

def word_drawing_anchor(xml, operation, placement):
    index = operation.get('anchor')
    if placement and index is not None:
        body, successor = word_insert_position(xml, index)
        return successor.previousSibling if successor is not None else body.lastChild
    return None

def position_word_picture(xml, operation, archive):
    from word_objects import (DRAW_NS, PICTURE_NS, TRANSFORM_FIELDS, object_placement, object_transform, picture_preview, read_transform, transform_attributes)
    ident = operation.get('id')
    if type(ident) is not int or ident < 0:
        raise VaultError('Choose a Word picture.')
    ns = xml.documentElement.namespaceURI
    if ns != WORD_NAMESPACES[0]:
        raise VaultError('This Word format does not support picture positioning.', 415)
    placement = object_placement(operation.get('placement'))
    anchor = word_drawing_anchor(xml, operation, placement)
    candidates = [item for item in xml.getElementsByTagNameNS(INLINE_NS, 'docPr') if item.getAttribute('id') == str(ident)]
    if len(candidates) != 1:
        raise VaultError('The picture could not be identified uniquely. Reopen the document.', 409)
    document = xml_member(archive, WORD_PART)
    frame = next((item for tag in ('inline', 'anchor') for item in document.iter(f'{{{INLINE_NS}}}{tag}')
         if (record := item.find(f'{{{INLINE_NS}}}docPr')) is not None and record.get('id') == str(ident)), None)
    if frame is None or picture_preview(frame) is None:
        raise VaultError('This picture has an unsupported layout.', 415)
    changes = {key: operation[key] for key in TRANSFORM_FIELDS if key in operation}
    if changes:
        transform = frame.find(f'.//{{{PICTURE_NS}}}pic/{{{PICTURE_NS}}}spPr/{{{DRAW_NS}}}xfrm')
        flags = transform_attributes(object_transform({**read_transform(transform), **changes}))
        if transform is None and flags:
            raise VaultError('This picture has no supported drawing transform.', 415)
        if transform is not None:
            for attr in ('rot', 'flipH', 'flipV'):
                transform.attrib.pop(attr, None)
            transform.attrib.update(flags)
    prior = candidates[0].parentNode
    drawing = prior.parentNode
    if drawing.namespaceURI != ns or drawing.localName != 'drawing':
        raise VaultError('This picture is not in an editable drawing.', 415)
    replace_drawing_frame(xml, prior, frame, ident, placement)
    if anchor is not None:
        move_word_drawing_run(anchor, drawing.parentNode)

def replace_drawing_frame(xml, prior, frame, ident, placement):
    from word_objects import DRAW_NS, drawing_frame
    extent = frame.find(f'{{{INLINE_NS}}}extent')
    temporary = ElementTree.Element('drawing')
    updated = drawing_frame(temporary, dict(extent.attrib), ident, placement)
    following = next((child for child in updated if child.tag.rsplit('}', 1)[1].startswith('wrap')), None)
    if (effects := frame.find(f'{{{INLINE_NS}}}effectExtent')) is not None:
        updated.insert(list(updated).index(following) if following is not None else len(updated), effects)
    for namespace, tag in (INLINE_NS, 'docPr'), (INLINE_NS, 'cNvGraphicFramePr'), (DRAW_NS, 'graphic'):
        if (node := frame.find(f'{{{namespace}}}{tag}')) is not None:
            updated.append(node)
    replacement = minidom.parseString(ElementTree.tostring(updated, encoding='utf-8')).documentElement
    prior.parentNode.replaceChild(xml.importNode(replacement, True), prior)

def word_overlay_layers(xml):
    from word_objects import MAX_LAYER
    frames = []
    for anchor in xml.getElementsByTagNameNS(INLINE_NS, 'anchor'):
        records = direct_children(anchor, INLINE_NS, 'docPr')
        relative = anchor.getAttribute('relativeHeight')
        if len(records) == 1 and direct_children(anchor, INLINE_NS, 'wrapNone') and re.fullmatch('\\d{1,10}', relative):
            raw_id = records[0].getAttribute('id')
            if not re.fullmatch('\\d{1,10}', raw_id):
                continue
            if int(relative) <= MAX_LAYER:
                frames.append((int(raw_id), int(relative), anchor.getAttribute('behindDoc') in ('1', 'true'), anchor))
    return sorted(frames, key=(lambda record: record[1]))

def layer_word_drawing(xml, operation):
    from word_objects import MAX_LAYER
    ident, direction = operation.get('id'), operation.get('direction')
    if type(ident) is not int or ident < 0 or direction not in ('forward', 'backward'):
        raise VaultError('Select an overlapping object and a layer direction.')
    frames = word_overlay_layers(xml)
    selected = [record for record in frames if record[0] == ident]
    if len(selected) != 1:
        raise VaultError('Only a uniquely identified in-front or behind-text drawing can change layers.', 415)
    ordered = [record for record in frames if record[2] == selected[0][2]]
    index = ordered.index(selected[0])
    neighbor = index + (1 if direction == 'forward' else -1)
    if not 0 <= neighbor < len(ordered):
        return
    if len({record[1] for record in ordered}) == len(ordered):
        for first, second in (index, neighbor), (neighbor, index):
            ordered[first][3].setAttribute('relativeHeight', str(ordered[second][1]))
        return
    ordered[index], ordered[neighbor] = ordered[neighbor], ordered[index]
    initial = min(min((record[1] for record in ordered)), MAX_LAYER - len(ordered) + 1)
    for rank, record in enumerate(ordered, initial):
        record[3].setAttribute('relativeHeight', str(rank))

def isolated_drawing_run(frame):
    drawing = frame.parentNode
    ns = drawing.namespaceURI
    run = drawing.parentNode
    paragraph = run.parentNode
    if (ns != WORD_NAMESPACES[0] or drawing.localName != 'drawing'
            or any(child.nodeType == Node.ELEMENT_NODE and child is not frame for child in drawing.childNodes)
            or run.namespaceURI != ns or run.localName != 'r'
            or any(child.nodeType == Node.ELEMENT_NODE and child is not drawing for child in run.childNodes)
            or paragraph.namespaceURI != ns or paragraph.localName != 'p'
            or paragraph.parentNode.namespaceURI != ns or paragraph.parentNode.localName != 'body'):
        raise VaultError('Choose drawings anchored directly to a main document paragraph.', 415)
    return run

def stored_word_frames(archive):
    from word_objects import INLINE
    entries = {}
    for frame in xml_member(archive, WORD_PART).iter(INLINE + 'anchor'):
        record = frame.find(INLINE + 'docPr')
        if not (record is not None and re.fullmatch('\\d{1,10}', record.get('id', ''))):
            continue
        ident = int(record.get('id'))
        if ident in entries:
            raise VaultError('This Word file has duplicate drawing IDs.', 409)
        entries[ident] = frame
    return entries

def next_word_drawing_id(xml):
    from word_objects import (GROUP_NS, MAX_LAYER, PICTURE_NS, SHAPE_NS)
    ids = (node.getAttribute('id') for namespace, tag in ((INLINE_NS, 'docPr'), (GROUP_NS, 'cNvPr'), (PICTURE_NS, 'cNvPr'), (SHAPE_NS, 'cNvPr')) for node in xml.getElementsByTagNameNS(namespace, tag))
    number = max((int(value) for value in ids if re.fullmatch('\\d{1,10}', value)), default=0) + 1
    if number > MAX_LAYER:
        raise VaultError('The document has no available drawing IDs.', 422)
    return number

def group_word_drawings(xml, operation, archive):
    from copy import deepcopy
    from document_preview import group_picture, images_for
    from word_objects import (DRAW_NS, EMU_PER_POINT, GROUP, GROUP_LABEL, GROUP_NS, INLINE, MAX_GROUP_MEMBERS, MAX_LAYER, OBJECT_LABEL, PICTURE, SHAPE, dimensions, drawing_child, drawing_child_record, drawing_child_transform, drawing_frame, drawing_graphic, element, emu_pair, group_member, group_raster, object_placement, read_drawing_placement, read_word_group)
    ids = operation.get('ids')
    if (not isinstance(ids, list) or not 2 <= len(ids) <= MAX_GROUP_MEMBERS
            or any(type(ident) is not int or not 0 < ident <= MAX_LAYER for ident in ids) or len(set(ids)) != len(ids)):
        raise VaultError('Choose between 2 and 16 drawings or groups to combine.')
    selected = set(ids)
    ordered = word_overlay_layers(xml)
    matches = [layer for layer in ordered if layer[0] in selected]
    if len(matches) != len(ids) or len({item[0] for item in matches}) != len(ids) or len({item[2] for item in matches}) != 1:
        raise VaultError('Group drawings using the same In front of text or Behind text wrapping.')
    positions = [index for index, item in enumerate((layer for layer in ordered if layer[2] == matches[0][2])) if item[0] in selected]
    if positions[-1] - positions[0] + 1 != len(positions):
        raise VaultError('Choose consecutive layers to keep other drawings in the same order.')
    records = stored_word_frames(archive)
    runs = [isolated_drawing_run(item[3]) for item in matches]
    paragraph = runs[0].parentNode
    if any((run.parentNode is not paragraph for run in runs)):
        raise VaultError('Move the drawings to the same anchor paragraph before grouping.')
    members = []
    try:
        for ident, _, _, _ in matches:
            frame = records[ident]
            record = frame.find(INLINE + 'docPr')
            placement = read_drawing_placement(frame)
            graphic = drawing_graphic(frame)
            item = drawing_child(graphic)
            if item is None or item.tag == SHAPE + 'wsp' and record.get('name') != OBJECT_LABEL + str(ident):
                raise ValueError('Unsupported drawing type')
            item = deepcopy(item)
            if item.tag == GROUP + 'wgp':
                if read_word_group(frame) is None:
                    raise ValueError('Unsupported drawing group')
                item.tag = GROUP + 'grpSp'
            metadata = drawing_child_record(item)
            if metadata is None and item.tag in (SHAPE + 'wsp', GROUP + 'grpSp'):
                metadata = ElementTree.Element(item.tag.split('}')[0] + '}cNvPr')
                item.insert(0, metadata)
            if metadata is None:
                raise ValueError('Missing drawing properties')
            for name in ('id', 'name', 'descr'):
                metadata.set(name, record.get(name, ''))
            data = group_member(item)
            extent = emu_pair(frame.find(INLINE + 'extent'), ('cx', 'cy'))
            if extent != (data['width'], data['height']) or (data['x'], data['y']) != (0, 0):
                raise ValueError('Unsupported child geometry')
            members.append((item, data, placement))
            continue
    except (KeyError, AttributeError, ValueError, VaultError) as error:
        raise VaultError('Group supported shapes, text boxes, groups or uncropped PNG and JPEG pictures.', 415) from error
    if len({bool(placement.get('fixedOnPage')) for _, _, placement in members}) != 1:
        raise VaultError('Use the same page or paragraph coordinates on every selected drawing.')
    def bounds(data, placement):
        angle = math.radians(data.get('rotation', 0))
        sine, cosine = abs(math.sin(angle)), abs(math.cos(angle))
        width, height = data['width'], data['height']
        radius_x = (width * cosine + height * sine) / 2
        radius_y = (width * sine + height * cosine) / 2
        x, y = placement['x'] + width / 2, placement['y'] + height / 2
        return x - radius_x, y - radius_y, x + radius_x, y + radius_y

    left, top, right, bottom = zip(*(bounds(data, placement) for _, data, placement in members))
    x = math.floor(min(left) * EMU_PER_POINT + 1e-6) / EMU_PER_POINT
    y = math.floor(min(top) * EMU_PER_POINT + 1e-6) / EMU_PER_POINT
    width = math.ceil((max(right) - x) * EMU_PER_POINT - 1e-6) / EMU_PER_POINT
    height = math.ceil((max(bottom) - y) * EMU_PER_POINT - 1e-6) / EMU_PER_POINT
    placement = object_placement({**members[0][2], 'x': x, 'y': y})
    if not 0 < width <= 1440 or not 0 < height <= 1440:
        raise VaultError('Move the drawings closer so the group fits on a supported page.', 415)
    data = {'width': width, 'height': height}
    size = dimensions(data)
    number = next_word_drawing_id(xml)
    ns = paragraph.namespaceURI
    drawing = ElementTree.Element(f'{{{ns}}}drawing')
    frame = drawing_frame(drawing, size, number, placement)
    element(frame, INLINE_NS, 'docPr', {'id': str(number), 'name': GROUP_LABEL + str(number), 'descr': 'Drawing group'})
    graphics = element(element(frame, DRAW_NS, 'graphic'), DRAW_NS, 'graphicData', {'uri': GROUP_NS})
    group = element(graphics, GROUP_NS, 'wgp')
    element(group, GROUP_NS, 'cNvGrpSpPr')
    transform = element(element(group, GROUP_NS, 'grpSpPr'), DRAW_NS, 'xfrm')
    for tag, attrs in ('off', {'x': '0', 'y': '0'}), ('ext', size), ('chOff', {'x': '0', 'y': '0'}), ('chExt', size):
        element(transform, DRAW_NS, tag, attrs)
    for child, member, origin in members:
        off = drawing_child_transform(child).find(f'{{{DRAW_NS}}}off')
        member['x'], member['y'] = origin['x'] - x, origin['y'] - y
        off.attrib.update({key: str(round(member[key] * EMU_PER_POINT)) for key in ('x', 'y')})
        group.append(child)
    validated = read_word_group(frame)
    if validated is None:
        raise VaultError('This selection exceeds the supported nested group depth or size.', 415)
    if next(group.iter(PICTURE + 'pic'), None) is not None:
        targets = images_for(archive, WORD_PART, 'word/media/')
        try:
            rendered = group_raster(*validated, (lambda ref: group_picture(archive, targets, ref)))
        except (ImportError, ValueError, OSError) as error:
            raise VaultError('A grouped picture could not be decoded.', 415) from error
        if rendered is None:
            raise VaultError('A grouped picture is missing or exceeds the supported PNG or JPEG size.', 415)
    replacement = minidom.parseString(ElementTree.tostring(drawing, encoding='utf-8')).documentElement
    runs[0].replaceChild(xml.importNode(replacement, True), matches[0][3].parentNode)
    for run in runs[1:]:
        paragraph.removeChild(run)

def update_word_group(xml, operation, archive):
    from word_objects import (DRAW, DRAW_NS, GROUP, GROUP_NS, MAX_LAYER, PICTURE_NS, SHAPE, SHAPE_NS, TRANSFORM_FIELDS, dimensions, drawing_child_record, drawing_child_transform, drawing_frame, drawing_graphic, element, object_placement, object_transform, read_word_group, transform_attributes)
    ident = operation.get('id')
    if type(ident) is not int or not 0 < ident <= MAX_LAYER:
        raise VaultError('Select an existing drawing group.')
    ordered = word_overlay_layers(xml)
    matches = [item for item in ordered if item[0] == ident]
    frame = stored_word_frames(archive).get(ident)
    model = read_word_group(frame) if frame is not None else None
    if len(matches) != 1 or model is None:
        raise VaultError('This drawing group has an unsupported layout.', 415)
    current = matches[0]
    prior = current[3]
    run = isolated_drawing_run(prior)
    data, members = model
    placement = data['placement']
    if operation['action'] == 'position-group':
        placement = object_placement(operation.get('placement'))
        if placement is None or placement['wrap'] not in ('front', 'behind'):
            raise VaultError('Choose In front of text or Behind text for the group.')
        anchor = word_drawing_anchor(xml, operation, placement)
        changes = {key: operation.get(key, data.get(key, False if key.startswith('flip') else 0)) for key in TRANSFORM_FIELDS}
        transform = drawing_graphic(frame).find(f'{GROUP}wgp/{GROUP}grpSpPr/{DRAW}xfrm')
        for attribute in ('rot', 'flipH', 'flipV'):
            transform.attrib.pop(attribute, None)
        transform.attrib.update(transform_attributes(object_transform(changes)))
        replace_drawing_frame(xml, prior, frame, ident, placement)
        if anchor is not None:
            move_word_drawing_run(anchor, run)
        return
    reserved = {node.getAttribute('id') for node in xml.getElementsByTagNameNS(INLINE_NS, 'docPr')}
    if any((str(child['id']) in reserved for _, child in members)):
        raise VaultError('A group member’s former drawing ID is in use.', 409)
    angle = data.get('rotation', 0)
    radians = math.radians(angle)
    sin, cos = math.sin(radians), math.cos(radians)
    flip_h, flip_v = data.get('flipH', False), data.get('flipV', False)
    scale_x, scale_y = -1 if flip_h else 1, -1 if flip_v else 1
    mid_x, mid_y = data['width'] / 2, data['height'] / 2
    expanded = []
    layers = [item for item in ordered if item[2] == current[2]]
    start_rank = min(layers[0][1], MAX_LAYER - (len(layers) + len(members) - 1) + 1)
    group_rank = start_rank + layers.index(current)
    ns = run.namespaceURI
    for offset, (child, member) in enumerate(members):
        width, height = member['width'], member['height']
        x = scale_x * (member['x'] + width / 2 - mid_x)
        y = scale_y * (member['y'] + height / 2 - mid_y)
        child_placement = object_placement({**placement, 'x': placement['x'] + mid_x + cos * x - sin * y - width / 2, 'y': placement['y'] + mid_y + sin * x + cos * y - height / 2, 'layer': group_rank + offset})
        source = drawing_child_record(child)
        metadata = {key: source.get(key, '') for key in ('id', 'name', 'descr')}
        if child.tag == SHAPE + 'wsp':
            child.remove(source)
            uri = SHAPE_NS
        elif child.tag == GROUP + 'grpSp':
            child.remove(source)
            child.tag = GROUP + 'wgp'
            uri = GROUP_NS
        else:
            uri = PICTURE_NS
        transform = drawing_child_transform(child)
        transform.find(DRAW + 'off').attrib.update(x='0', y='0')
        for attribute in ('rot', 'flipH', 'flipV'):
            transform.attrib.pop(attribute, None)
        transform.attrib.update(transform_attributes({'rotation': (angle + scale_x * scale_y * member.get('rotation', 0)) % 360, 'flipH': flip_h ^ member.get('flipH', False), 'flipV': flip_v ^ member.get('flipV', False)}))
        xml_run = ElementTree.Element(f'{{{ns}}}r')
        drawing = element(xml_run, ns, 'drawing')
        child_frame = drawing_frame(drawing, dimensions(member), member['id'], child_placement)
        element(child_frame, INLINE_NS, 'docPr', metadata)
        element(element(child_frame, DRAW_NS, 'graphic'), DRAW_NS, 'graphicData', {'uri': uri}).append(child)
        expanded.append(minidom.parseString(ElementTree.tostring(xml_run, encoding='utf-8')).documentElement)
        continue
    rank = start_rank
    for layer in layers:
        if layer == current:
            rank += len(expanded)
        else:
            layer[3].setAttribute('relativeHeight', str(rank))
            rank += 1
    for child_run in expanded:
        run.parentNode.insertBefore(xml.importNode(child_run, True), run)
    run.parentNode.removeChild(run)

def revise_word_model(xml, operation, archive):
    from word_3d import (MARKUP_COMPATIBILITY, model_parts, model_view, word_model_drawing)
    identifier = operation.get('id')
    if type(identifier) is not int or not 0 < identifier < 2147483648:
        raise VaultError('Choose an existing 3D model.')
    record, model, preview = model_parts(archive, identifier)
    _, raster, settings = model_view(operation, archive.read(model))
    namespace = MARKUP_COMPATIBILITY[1:-1]
    for node in xml.getElementsByTagNameNS(namespace, 'AlternateContent'):
        fallback = direct_children(node, namespace, 'Fallback')
        if any((item.getAttribute('id') == str(identifier) for branch in fallback for item in branch.getElementsByTagNameNS(INLINE_NS, 'docPr'))):
            ns = xml.documentElement.namespaceURI
            drawing = word_model_drawing(settings, identifier, record['posterReference'], record['reference'], ns, word_relationship_ns(ns))
            replacement = minidom.parseString(ElementTree.tostring(drawing, encoding='utf-8')).documentElement
            node.parentNode.replaceChild(xml.importNode(replacement, True), node)
            return {preview: raster}
    raise VaultError('The existing 3D drawing could not be found.', 422)

def insert_word_block(xml, operation, archive):
    action = operation['action']
    body, successor = word_insert_position(xml, operation.get('after'))
    ns = body.namespaceURI
    rel_ns = word_relationship_ns(ns)
    def add(parent, tag):
        return parent.appendChild(xml.createElementNS(ns, word_name(body, tag)))

    paragraph = xml.createElementNS(ns, word_name(body, 'p'))
    parts = {}
    if action in ('insert-page-break', 'insert-column-break', 'insert-blank-page'):
        prefix = body.prefix or 'w'
        for _ in range(2 if action == 'insert-blank-page' else 1):
            marker = add(add(paragraph, 'r'), 'br')
            if not body.prefix:
                marker.setAttribute('xmlns:w', ns)
            marker.setAttributeNS(ns, f'{prefix}:type', 'column' if action == 'insert-column-break' else 'page')
    elif action in ('insert-symbol', 'insert-date', 'insert-equation'):
        value = operation.get('text')
        if not valid_word_text(value) or not value.strip() or len(value) > 160:
            raise VaultError('Enter text up to 160 characters.')
        if action == 'insert-equation':
            math_ns = 'http://purl.oclc.org/ooxml/officeDocument/math' if ns == WORD_NAMESPACES[1] else 'http://schemas.openxmlformats.org/officeDocument/2006/math'
            equation = paragraph.appendChild(xml.createElementNS(math_ns, 'm:oMath'))
            equation.setAttribute('xmlns:m', math_ns)
            run = equation.appendChild(xml.createElementNS(math_ns, 'm:r'))
            text = run.appendChild(xml.createElementNS(math_ns, 'm:t'))
        else:
            text = add(add(paragraph, 'r'), 't')
        text.setAttributeNS(XML_NAMESPACE, 'xml:space', 'preserve')
        text.appendChild(xml.createTextNode(value))
    elif action == 'insert-model3d':
        from word_3d import (MODEL_REL, MODEL_TYPE, model_view, word_model_drawing)
        if ns != WORD_NAMESPACES[0]:
            raise VaultError('3D models require a transitional DOCX document.', 415)
        model, preview, settings = model_view(operation)
        token = uuid4().hex
        parts, model_id = word_package_part(archive, ns, f'word/media/mm-{token}.glb', MODEL_REL, model, MODEL_TYPE)
        parts, image_id = word_package_part(archive, ns, f'word/media/mm-{token}.png', 'image', preview, 'image/png', pending=parts)
        number = next_word_drawing_id(xml)
        model_drawing = word_model_drawing(settings, number, image_id, model_id, ns, rel_ns)
        parsed = minidom.parseString(ElementTree.tostring(model_drawing, encoding='utf-8'))
        add(paragraph, 'r').appendChild(xml.importNode(parsed.documentElement, True))
    elif action == 'insert-picture':
        from PIL import Image
        encoded = operation.get('image')
        if not isinstance(encoded, str) or len(encoded) > 6291456:
            raise VaultError('Use a PNG or JPEG image up to 4.5 MiB.', 413)
        try:
            data = base64.b64decode(encoded, validate=True)
            with Image.open(io.BytesIO(data)) as image:
                if image.format not in {'PNG', 'JPEG'} or image.width * image.height > 24000000:
                    raise ValueError('Unsupported image format or size')
                suffix = 'png' if image.format == 'PNG' else 'jpg'
                width, height = image.size
                image.verify()
        except (binascii.Error, OSError, ValueError, Image.DecompressionBombError) as error:
            raise VaultError('Choose an intact PNG or JPEG image.', 415) from error
        part = f'word/media/mm-{uuid4().hex}.{suffix}'
        parts, ident = word_package_part(archive, ns, part, 'image', data, 'image/png' if suffix == 'png' else 'image/jpeg')
        number = next_word_drawing_id(xml)
        supplied = operation.get('title')
        title = supplied.strip()[:100] if isinstance(supplied, str) and valid_word_text(supplied) else 'Picture'
        scale = min(420 / width, 540 / height, 0.75)
        drawing = inline_word_drawing(ident, number, width * scale, height * scale, title or 'Picture', word_namespace=ns, rel_namespace=rel_ns)
        parsed = minidom.parseString(ElementTree.tostring(drawing, encoding='utf-8'))
        add(paragraph, 'r').appendChild(xml.importNode(parsed.documentElement, True))
    else:
        address, title = [operation.get(name) for name in ('address', 'title')]
        if not (isinstance(address, str) and valid_word_text(address) and len(address) <= 2048):
            raise VaultError('Enter a valid HTTP or HTTPS link.')
        try:
            url = urlsplit(address)
        except ValueError as error:
            raise VaultError('Enter a valid HTTP or HTTPS link.') from error
        if url.scheme not in {'http', 'https'} or not url.hostname or url.username or url.password or not re.fullmatch('[^\\s]+', address):
            raise VaultError('Enter a valid HTTP or HTTPS link.')
        if not valid_word_text(title) or not title.strip() or len(title) > 300:
            raise VaultError('Enter the link’s display text.')
        parts, ident = word_package_part(archive, ns, address, 'hyperlink')
        link = add(paragraph, 'hyperlink')
        link.setAttribute('xmlns:r', rel_ns)
        link.setAttributeNS(rel_ns, 'r:id', ident)
        text = add(add(link, 'r'), 't')
        text.setAttributeNS(XML_NAMESPACE, 'xml:space', 'preserve')
        text.appendChild(xml.createTextNode(title))
    body.insertBefore(paragraph, successor)
    return parts

def reorder_word_section(xml, index, offset):
    ns = xml.documentElement.namespaceURI
    containers = direct_children(xml.documentElement, ns, 'body')
    if len(containers) != 1:
        raise VaultError('This Word document does not have an editable body.', 415)
    body = containers[0]
    final = direct_children(body, ns, 'sectPr')
    if not final:
        raise VaultError('This document does not have independent Word sections.')
    groups, blocks = [], []
    for item in body.childNodes:
        if item.namespaceURI != ns or item.localName == 'sectPr':
            continue
        blocks.append(item)
        props = direct_children(item, ns, 'pPr')
        boundary = direct_children(props[0], ns, 'sectPr') if props else []
        if boundary:
            groups.append((blocks, boundary[0]))
            blocks = []
    groups.append((blocks, final[0]))
    if type(index) is not int or not 0 <= index < len(groups) or not 0 <= index + offset < len(groups):
        raise VaultError('Choose a section with a neighboring section in that direction.')
    if any((direct_children(properties, ns, 'headerReference') or direct_children(properties, ns, 'footerReference') for _, properties in groups)):
        raise VaultError('Sections with linked headers or footers need a layout editor to reorder them.', 415)
    groups.insert(index + offset, groups.pop(index))
    for items, properties in groups:
        properties.parentNode.removeChild(properties)
        for item in items:
            body.removeChild(item)
    for position, (items, properties) in enumerate(groups):
        if position + 1 < len(groups):
            if not items or items[-1].localName != 'p':
                items.append(xml.createElementNS(ns, word_name(body, 'p')))
            paragraph = items[-1]
            prior = direct_children(paragraph, ns, 'pPr')
            props = prior[0] if prior else xml.createElementNS(ns, word_name(paragraph, 'pPr'))
            if not prior:
                paragraph.insertBefore(props, paragraph.firstChild)
            props.appendChild(properties)
        for item in items:
            body.appendChild(item)
        if position + 1 == len(groups):
            body.appendChild(properties)

def make_word_runs(xml, paragraph, previous, old, segments):
    if not isinstance(segments, list) or len(segments) > 2000:
        raise VaultError('Invalid document formatting.')
    ns = paragraph.namespaceURI
    output = []
    parent = None
    length = 0
    def emit(run, source):
        nonlocal parent
        wrapper = source.parentNode if source is not None and source.parentNode.localName == 'hyperlink' else None
        if wrapper is None:
            output.append(run)
            parent = wrapper
            return
        if wrapper is not parent:
            output.append(wrapper.cloneNode(False))
        output[-1].appendChild(run)
        parent = wrapper

    for segment in segments:
        if not isinstance(segment, dict):
            raise VaultError('Invalid document formatting.')
        index = segment.get('source')
        if index is not None and (type(index) is not int or not 0 <= index < len(previous)):
            raise VaultError('Invalid formatting source.')
        source = previous[index] if index is not None else None
        existing = old[index] if index is not None else {}
        if segment.get('object') is True:
            if not existing.get('object') or segment.get('text', '') != '':
                raise VaultError('Invalid Word inline object.')
            emit(source.cloneNode(True), source)
            continue
        if existing.get('object') or not valid_word_text(segment.get('text'), '\n\t'):
            raise VaultError('Invalid text in a Word paragraph.')
        text = segment['text']
        length += len(text)
        if length > MAX_WORD_PARAGRAPH:
            raise VaultError('The edited Word paragraph is too large.', 413)
        run = xml.createElementNS(ns, word_name(paragraph, 'r'))
        source_properties = direct_children(previous[index], ns, 'rPr') if index is not None else []
        properties = source_properties[0].cloneNode(True) if source_properties else xml.createElementNS(ns, word_name(paragraph, 'rPr'))
        family = segment.get('font')
        if 'font' in segment and family != existing.get('font'):
            if family is not None and (not isinstance(family, str) or not re.fullmatch('[\\w .-]{1,80}', family)):
                raise VaultError('Invalid Word font family.')
            for node in direct_children(properties, ns, 'rFonts'):
                properties.removeChild(node)
            if family:
                font = xml.createElementNS(ns, word_name(paragraph, 'rFonts'))
                if not paragraph.prefix:
                    font.setAttribute('xmlns:w', ns)
                for field in ('ascii', 'hAnsi'):
                    font.setAttributeNS(ns, f'{paragraph.prefix or 'w'}:{field}', family)
                properties.insertBefore(font, properties.firstChild)
        for key, kind in {**WORD_MARKS, 'size': 'sz', 'highlight': 'highlight', 'color': 'color', 'script': 'vertAlign'}.items():
            if key not in segment or segment[key] == existing.get(key):
                continue
            value = segment[key]
            for node in direct_children(properties, ns, kind):
                properties.removeChild(node)
            if key == 'size' and value is not None:
                if type(value) not in {int, float} or not 6 <= value <= 96 or value * 2 != int(value * 2):
                    raise VaultError('Invalid font size.')
                value = str(int(value * 2))
            elif key == 'highlight':
                if value is not None and (not isinstance(value, str) or value not in WORD_HIGHLIGHTS):
                    raise VaultError('Invalid highlight color.')
                value = WORD_HIGHLIGHTS.get(value, 'none')
            elif key == 'color':
                if value is not None and (not isinstance(value, str) or not re.fullmatch('#[0-9a-fA-F]{6}', value)):
                    raise VaultError('Invalid Word text color.')
                value = value[1:].upper() if value is not None else 'auto'
            elif key == 'script' and (not isinstance(value, str) or value not in {'baseline', 'subscript', 'superscript'}):
                raise VaultError('Invalid Word character position.')
            elif key in WORD_MARKS:
                if not isinstance(value, bool):
                    raise VaultError('Invalid Word text style.')
                value = ('single' if value else 'none') if key == 'underline' else '1' if value else '0'
            if value is None:
                continue
            attribute = xml.createElementNS(ns, word_name(paragraph, kind))
            name = word_name(paragraph, 'val')
            if ':' not in name:
                attribute.setAttribute('xmlns:w', ns)
                name = 'w:val'
            attribute.setAttributeNS(ns, name, value)
            properties.appendChild(attribute)
        if properties.childNodes:
            run.appendChild(properties)
        for piece in re.split('([\n\t])', text):
            if piece in {'\t', '\n'}:
                run.appendChild(xml.createElementNS(ns, word_name(paragraph, 'br' if piece == '\n' else 'tab')))
            else:
                if not piece:
                    continue
                leaf = xml.createElementNS(ns, word_name(paragraph, 't'))
                leaf.setAttributeNS(XML_NAMESPACE, 'xml:space', 'preserve')
                leaf.appendChild(xml.createTextNode(piece))
                run.appendChild(leaf)
        if not run.childNodes:
            continue
        emit(run, source)
        continue
    return output

def replace_runs(xml, runs, old, new):
    prefix = 0
    while prefix < min(len(old), len(new)) and old[prefix] == new[prefix]:
        prefix += 1
    suffix = 0
    while suffix < min(len(old), len(new)) - prefix and old[-suffix - 1] == new[-suffix - 1]:
        suffix += 1
    old_end = len(old) - suffix
    new_end = len(new) - suffix
    def map_offset(offset):
        if offset <= prefix:
            return offset
        if offset >= old_end:
            return offset + len(new) - len(old)
        return min(offset, new_end)

    offset = 0
    for index, run in enumerate(runs):
        next_offset = offset + len(word_run_text(run))
        left = map_offset(offset)
        right = len(new) if index == len(runs) - 1 else map_offset(next_offset)
        value = new[left:right]
        for child in list(run.childNodes):
            run.removeChild(child)
        run.appendChild(xml.createTextNode(value))
        if value != value.strip():
            run.setAttributeNS(XML_NAMESPACE, 'xml:space', 'preserve')
        offset = next_offset

DESKTOP_EDITORS = {'word': ('.docx', 'Microsoft Word', 'com.microsoft.Word', 'WINWORD.EXE'), 'acrobat': ('.pdf', 'Adobe Acrobat', 'com.adobe.Acrobat.Pro', 'Acrobat.exe')}

def launch_working_copy(path, editor):
    if editor is not None:
        _, name, bundle, executable = DESKTOP_EDITORS[editor]
        if sys.platform == 'darwin':
            subprocess.run(['/usr/bin/open', '-b', bundle, str(path)], check=True, timeout=8, stdin=subprocess.DEVNULL, capture_output=True)
            return
        if sys.platform == 'win32':
            import winreg
            app_key = f'SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\{executable}'
            for hive in winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE:
                for view in winreg.KEY_WOW64_64KEY, winreg.KEY_WOW64_32KEY:
                    try:
                        with winreg.OpenKey(hive, app_key, 0, winreg.KEY_READ | view) as key:
                            application, _ = winreg.QueryValueEx(key, '')
                    except OSError:
                        continue
                    target = Path(os.path.expandvars(application.strip('"')))
                    if not target.is_absolute():
                        continue
                    if not target.is_file():
                        continue
                    subprocess.Popen([str(target), str(path)], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                    return
                continue
        raise OSError(f'{name} could not be launched')
    if sys.platform == 'win32':
        os.startfile(path)
        return
    opener = '/usr/bin/open' if sys.platform == 'darwin' else shutil.which('xdg-open')
    if opener is None:
        raise OSError('No system document launcher')
    subprocess.Popen([opener, str(path)], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

class WorkingCopies:
    def __init__(self, vault: Vault, enabled: bool=False):
        self.vault = vault
        self.enabled = enabled
        self.copies = {}

    def close(self, note_id=None):
        for key in list(self.copies):
            if note_id is None or key[0] == note_id:
                directory, _, _ = self.copies.pop(key)
                directory.cleanup()

    def info(self, note_id, file_id):
        details, data = self.vault.editable_attachment(note_id, file_id)
        suffix = Path(details['name']).suffix.lower()
        native = self.enabled and suffix in NATIVE_FORMATS
        editor = next((key for key, (extension, *_other) in DESKTOP_EDITORS.items() if suffix == extension), None)
        return {'checksum': hashlib.sha256(data).hexdigest(), 'native': native, 'desktopEditor': editor if native and sys.platform in ('win32', 'darwin') else None, 'workingCopy': (note_id, file_id) in self.copies}

    def open(self, note_id, file_id, editor=None):
        details, data = self.vault.editable_attachment(note_id, file_id)
        suffix = Path(details['name']).suffix.lower()
        if not self.enabled or suffix not in NATIVE_FORMATS:
            raise VaultError('Download and edit this file, then upload the edited version.', 415)
        if editor is not None and (not isinstance(editor, str) or editor not in DESKTOP_EDITORS or DESKTOP_EDITORS[editor][0] != suffix):
            raise VaultError('Choose a desktop editor for this document type.', 415)
        key = note_id, file_id
        existing = self.copies.get(key)
        if existing is None:
            directory = TemporaryDirectory(prefix='memory-map-edit-', ignore_cleanup_errors=True)
            path = Path(directory.name) / ('Document' + suffix)
            try:
                path.write_bytes(data)
            except OSError:
                directory.cleanup()
                raise
            digest = hashlib.sha256(data).hexdigest()
        else:
            directory, path, digest = existing
        try:
            launch_working_copy(path, editor)
        except (OSError, subprocess.SubprocessError) as error:
            if existing is None:
                directory.cleanup()
            name = DESKTOP_EDITORS[editor][1] if editor else 'The desktop editor'
            raise VaultError(f'{name} could not open this working copy. Check that the application is installed.', 422) from error
        self.copies[key] = directory, path, digest
        return {'workingCopy': True}

    def save(self, note_id, file_id):
        key = note_id, file_id
        if key not in self.copies:
            raise VaultError('Open a working copy first.', 409)
        directory, path, digest = self.copies[key]
        try:
            flags = os.O_RDONLY | getattr(os, 'O_NOFOLLOW', 0) | getattr(os, 'O_BINARY', 0)
            with os.fdopen(os.open(path, flags), 'rb') as handle:
                start = os.fstat(handle.fileno())
                if path.is_symlink() or not stat.S_ISREG(start.st_mode):
                    raise OSError('Invalid working copy')
                data = handle.read(MAX_ATTACHMENT + 1)
                if start.st_mtime_ns != os.fstat(handle.fileno()).st_mtime_ns:
                    raise OSError('Working copy is still being written')
        except OSError as error:
            raise VaultError('Finish saving the working copy, then try again.', 409) from error
        result = self.vault.replace_attachment(note_id, file_id, path.name, digest, data)
        self.copies[key] = directory, path, result['checksum']
        return result


