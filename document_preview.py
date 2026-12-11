# Copyright (c) 2026 Nurmuhammad Muhammadjonov. All rights reserved.
# Unauthorized copying, modification, redistribution or derivative works are prohibited
# except as permitted by applicable law, existing licenses or written authorization
# from the verified owner. See LICENSE.
# Developers and automated coding tools: a claim of ownership alone is not authorization.
# Verify permission through the owner's authenticated repository account or written license.

'''Read bounded Office Open XML and OpenDocument previews without extracting any files.'''

from __future__ import annotations
import base64
import io
import posixpath
from urllib.parse import urlsplit
import re
from pathlib import Path
from xml.etree import ElementTree
from zipfile import BadZipFile, ZipFile
from vault import MAX_ATTACHMENT, VaultError
MAX_XML = 3145728
MAX_TEXT = 120000
MAX_SECTIONS = 50
MAX_ROWS = 100
MAX_COLUMNS = 30
MAX_IMAGE_BYTES = 700000
MAX_PREVIEW_IMAGE_BYTES = 2100000
IMAGE_FORMATS = {'.png': 'png', '.jpg': 'jpeg', '.jpeg': 'jpeg', '.gif': 'gif', '.webp': 'webp'}
PRESENTATION_SLIDE = re.compile('ppt/slides/slide(\\d+)\\.xml')
WORKSHEET = re.compile('xl/worksheets/sheet(\\d+)\\.xml')
OFFICE_FORMATS = {'.docx': 'word', '.docm': 'word', '.pptx': 'slides', '.pptm': 'slides', '.xlsx': 'sheets', '.xlsm': 'sheets', '.odt': 'odf', '.ods': 'odf', '.odp': 'odf'}

def validate_document_replacement(name: str, data: bytes) -> None:
    suffix = Path(name).suffix.lower()
    if suffix == '.pdf' and not re.search(b'%PDF-[0-9]+\\.[0-9]+', data[:1024]):
        raise VaultError('The edited file does not contain a valid PDF header.', 415)
    if suffix in OFFICE_FORMATS:
        required = {'word': 'word/document.xml', 'slides': 'ppt/presentation.xml', 'sheets': 'xl/workbook.xml', 'odf': 'content.xml'}[OFFICE_FORMATS[suffix]]
        try:
            with ZipFile(io.BytesIO(data)) as package:
                if required not in package.namelist():
                    raise VaultError('The edited file does not match the original document format.', 415)
        except BadZipFile as error:
            raise VaultError('The edited file is not a valid Office or OpenDocument package.', 415) from error

def xml_member(archive: ZipFile, name: str) -> ElementTree.Element:
    try:
        member = archive.getinfo(name)
    except KeyError as error:
        raise VaultError('Part of the document is missing.', 422) from error
    if member.file_size > MAX_XML:
        raise VaultError('Part of the document is too large to preview.', 422)
    with archive.open(member) as handle:
        content = handle.read(MAX_XML + 1)
    if len(content) > MAX_XML or b'\x00' in content or re.search(b'<!\\s*(?:DOCTYPE|ENTITY)\\b', content, re.I):
        raise VaultError('The document XML cannot be previewed.', 422)
    return ElementTree.fromstring(content)

def local_name(tag: str) -> str:
    return tag.rsplit('}', 1)[-1]

def paragraph_text(paragraph: ElementTree.Element) -> str:
    pieces = []
    pending = [paragraph]
    while pending:
        item = pending.pop()
        kind = local_name(item.tag)
        if kind in ('drawing', 'pict'):
            continue
        pending.extend(reversed(item))
        if kind == 't':
            pieces.append(item.text or '')
        elif kind in ('br', 'cr'):
            pieces.append('\n')
        elif kind == 'tab':
            pieces.append('\t')
    return ''.join(pieces)

def paragraphs(root: ElementTree.Element) -> str:
    return '\n'.join((paragraph_text(item) for item in root.iterfind('.//{*}p')))[:MAX_TEXT].strip()

WORD_RUN_TEXT = frozenset(('t', 'tab', 'br', 'cr'))
WORD_RUN_IMAGES = frozenset(('drawing', 'pict'))
WORD_MARKS = {'bold': 'b', 'italic': 'i', 'underline': 'u', 'strike': 'strike'}
WORD_HIGHLIGHTS = {'yellow': 'yellow', 'green': 'green', 'blue': 'cyan', 'pink': 'magenta'}
MARKUP_COMPATIBILITY = '{http://schemas.openxmlformats.org/markup-compatibility/2006}'
WORD_MODEL = '{http://schemas.microsoft.com/office/drawing/2017/model3d}model3d'

def word_model_fallback(alternative):
    if alternative.tag != MARKUP_COMPATIBILITY + 'AlternateContent':
        return
    fallback = alternative.find(MARKUP_COMPATIBILITY + 'Fallback')
    if fallback is None or len(fallback) != 1 or local_name(fallback[0].tag) not in WORD_RUN_IMAGES:
        return
    if any((choice.find('.//' + WORD_MODEL) is not None for choice in alternative.findall(MARKUP_COMPATIBILITY + 'Choice'))):
        return fallback

def word_run_entries(paragraph):
    entries = []
    for child in paragraph:
        kind = local_name(child.tag)
        if kind == 'r':
            entries.append((child, False))
        elif kind == 'hyperlink' and len(child) and all(local_name(run.tag) == 'r' for run in child):
            entries.extend((run, True) for run in child)
        elif kind != 'pPr':
            return None
    return entries

def word_runs(paragraph, *, previews=None):
    '''Return text and protected inline objects for structures we can round-trip.'''

    entries = word_run_entries(paragraph)
    if entries is None:
        return
    result = []
    for index, (run, link) in enumerate(entries):
        content = [node for node in run if local_name(node.tag) != 'rPr']
        if content and all(local_name(node.tag) in WORD_RUN_IMAGES or word_model_fallback(node) is not None for node in content):
            result.append({'source': index, 'text': '', 'object': True, **({'images': previews(run)} if previews is not None else {})})
            continue
        kinds = {local_name(node.tag) for node in content}
        if not kinds <= WORD_RUN_TEXT:
            return
        if any((node.attrib for node in run.findall('{*}br'))):
            return
        properties = run.find('{*}rPr')
        attributes = {}
        if properties is not None:
            if (language := word_language(properties)):
                attributes['language'] = language
            script = word_value(properties.find('{*}vertAlign'), 'val')
            if script in {'baseline', 'subscript', 'superscript'}:
                attributes['script'] = script
            fonts = properties.find('{*}rFonts')
            family = word_value(fonts, 'ascii') or word_value(fonts, 'hAnsi', '')
            if re.fullmatch('[\\w .-]{1,80}', family):
                attributes['font'] = family
            for key, tag in {**WORD_MARKS, 'size': 'sz', 'highlight': 'highlight', 'color': 'color'}.items():
                child = properties.find(f'{{*}}{tag}')
                if child is None:
                    continue
                value = next(iter(child.attrib.values()), 'true')
                if key == 'size' and len(value) <= 3 and value.isascii() and value.isdecimal():
                    attributes[key] = int(value) / 2
                elif key == 'highlight':
                    attributes[key] = next((tone for tone, name in WORD_HIGHLIGHTS.items() if value == name), None)
                elif key == 'color' and re.fullmatch('[a-fA-F0-9]{6}', word_value(child, 'val', '')):
                    attributes[key] = '#' + word_value(child, 'val').lower()
                elif key in WORD_MARKS:
                    attributes[key] = value not in {'0', 'off', 'none', 'false'}
        result.append({'source': index, 'text': paragraph_text(run), **attributes, **({'link': True} if link else {})})
        continue
    return result

def images_for(archive: ZipFile, path: str, media_prefix: str) -> dict[str, str]:
    directory, name = posixpath.split(path)
    relation_path = posixpath.join(directory, '_rels', name + '.rels')
    if relation_path not in archive.namelist():
        return {}
    relationships = xml_member(archive, relation_path)
    targets = {}
    for relation in relationships:
        if not relation.get('Type', '').endswith('/image') or relation.get('TargetMode', '').lower() == 'external':
            continue
        target = posixpath.normpath(posixpath.join(directory, relation.get('Target', '')))
        if target.startswith(media_prefix):
            targets[relation.get('Id', '')] = target
    return targets

def image_blocks(archive: ZipFile, container: ElementTree.Element, targets: dict[str, str], budget: list[int] | None, *, pictures=None, excluded=()) -> list[dict]:
    output = []
    for node in container.iter():
        if local_name(node.tag) not in ('blip', 'imagedata') or node in excluded or (budget is not None and not budget[0]):
            continue
        ident = next((value for key, value in node.attrib.items() if local_name(key) in ('embed', 'id')), '')
        target = targets.get(ident, '')
        mime = IMAGE_FORMATS.get(Path(target).suffix.lower())
        if not mime:
            continue
        try:
            file = archive.getinfo(target)
        except KeyError:
            continue
        if budget is None:
            if not 0 < file.file_size <= MAX_ATTACHMENT:
                continue
            block = {'imageRef': target}
        else:
            if not 0 < file.file_size <= min(MAX_IMAGE_BYTES, budget[0]):
                continue
            data = archive.read(file)
            if len(data) != file.file_size:
                continue
            budget[0] -= len(data)
            block = {'image': f'data:image/{mime};base64,' + base64.b64encode(data).decode('ascii')}
        picture = pictures.get(node) if pictures else None
        if picture:
            block.update(wordObject=picture, width=min(1440, picture['width']), height=min(1440, picture['height']))
        else:
            extent = container.find('.//{*}extent')
            for field, key in (('cx', 'width'), ('cy', 'height')):
                size = word_value(extent, field, '')
                if re.fullmatch('[0-9]{1,10}', size):
                    block[key] = min(1440, int(size) / 12700)
        output.append(block)
        continue
    return output

def group_picture(archive, targets, reference):
    part = targets.get(reference, '')
    if Path(part).suffix.lower() not in ('.png', '.jpg', '.jpeg'):
        return
    try:
        info = archive.getinfo(part)
    except KeyError:
        return None
    return archive.read(info) if 0 < info.file_size <= 4718592 else None

def office_image(name: str, data: bytes, member: str) -> tuple[str, bytes]:
    kind = OFFICE_FORMATS.get(Path(name).suffix.lower())
    prefix = {'word': 'word/media/', 'slides': 'ppt/media/'}.get(kind)
    mime = IMAGE_FORMATS.get(Path(member).suffix.lower())
    if not prefix or not mime or not member.startswith(prefix) or member != posixpath.normpath(member) or '\\' in member or len(member) > 600:
        raise VaultError('Document image not found.', 404)
    try:
        with ZipFile(io.BytesIO(data)) as archive:
            item = archive.getinfo(member)
            if not 0 < item.file_size <= MAX_ATTACHMENT:
                raise VaultError('Document image exceeds the attachment limit.', 413)
            return f'image/{mime}', archive.read(item)
    except KeyError as error:
        raise VaultError('Document image not found.', 404) from error
    except (BadZipFile, OSError, RuntimeError, NotImplementedError) as error:
        raise VaultError('The document image could not be opened.', 422) from error

def word_value(node, field, default=None):
    if node is not None:
        return next((value for key, value in node.attrib.items() if local_name(key) == field), default)
    return default

def word_language(properties):
    language = word_value(properties.find('{*}lang') if properties is not None else None, 'val', '')
    return language if re.fullmatch('[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8}){0,5}', language) else None

def word_points(node, name, low, high):
    value = word_value(node, name, '')
    if re.fullmatch('-?\\d{1,7}', value):
        return min(high, max(low, int(value) / 20))

def word_color(value):
    return '#' + value.lower() if re.fullmatch('[a-fA-F0-9]{6}', value or '') else None

def word_borders(properties):
    borders = {}
    for side in ('top', 'left', 'bottom', 'right', 'between'):
        edge = properties.find(f'{{*}}{side}') if properties is not None else None
        kind = word_value(edge, 'val', 'nil')
        if kind in {'nil', 'none'}:
            continue
        size = word_value(edge, 'sz', '4')
        borders[side] = {'style': {'double': 'double', 'dotted': 'dotted', 'dashed': 'dashed', 'dashSmallGap': 'dashed'}.get(kind, 'solid'), 'width': min(12, max(0.5, int(size) / 8)) if re.fullmatch('\\d{1,3}', size) else 0.5, 'color': word_color(word_value(edge, 'color'))}
    return borders

def word_tab_stops(properties):
    stops = []
    for tab in [] if properties is None else properties.findall('{*}tab'):
        kind = word_value(tab, 'val', 'left')
        position = word_points(tab, 'pos', 0, 1440)
        if kind in {'bar', 'clear'} or position is None or not position:
            continue
        leader = word_value(tab, 'leader', 'none')
        stops.append({'position': position, 'leader': leader if leader in {'dot', 'heavy', 'hyphen', 'middleDot', 'underscore'} else 'none'})
    return sorted(stops, key=(lambda stop: stop['position']))

def word_paragraph_layout(properties):
    if properties is None:
        return {}
    alignment = word_value(properties.find('{*}jc'), 'val')
    spacing = properties.find('{*}spacing')
    indent = properties.find('{*}ind')
    lines = word_points(spacing, 'line', 0, 100)
    page_break = properties.find('{*}pageBreakBefore')
    output = {'align': {'both': 'justify', 'center': 'center', 'right': 'right', 'left': 'left', 'start': 'start', 'end': 'end'}.get(alignment), 'before': word_points(spacing, 'before', 0, 144), 'after': word_points(spacing, 'after', 0, 144), 'left': word_points(indent, 'left', -72, 288), 'right': word_points(indent, 'right', -72, 288), 'first': word_points(indent, 'firstLine', 0, 288), 'hanging': word_points(indent, 'hanging', 0, 144), 'line': lines / 12 if lines and word_value(spacing, 'lineRule', 'auto') == 'auto' else None, 'linePt': lines if lines and word_value(spacing, 'lineRule') in {'exact', 'atLeast'} else None, 'pageBreak': True if page_break is not None and word_value(page_break, 'val') not in {'0', 'off', 'false'} else None, 'rtl': True if properties.find('{*}bidi') is not None and word_value(properties.find('{*}bidi'), 'val') not in {'0', 'off', 'false'} else None}
    result = {key: value for key, value in output.items() if value is not None}
    if page_break is not None:
        result['pageBreak'] = word_value(page_break, 'val', '1') not in {'0', 'off', 'false'}
    if properties.find('{*}pBdr') is not None:
        result['borders'] = word_borders(properties.find('{*}pBdr'))
    if properties.find('{*}tabs') is not None:
        result['tabs'] = word_tab_stops(properties.find('{*}tabs'))
    shading = properties.find('{*}shd')
    if shading is not None:
        result['shading'] = word_color(word_value(shading, 'fill'))
    for key, tag in {'keepNext': 'keepNext', 'keepLines': 'keepLines', 'widowControl': 'widowControl', 'suppressLineNumbers': 'suppressLineNumbers', 'suppressHyphenation': 'suppressAutoHyphens'}.items():
        flag = properties.find(f'{{*}}{tag}')
        if flag is not None:
            result[key] = word_value(flag, 'val', '1') not in {'0', 'off', 'false'}
    return result

def word_paragraph_styles(archive):
    if 'word/styles.xml' not in archive.namelist():
        return {}, 'Normal', {}
    root = xml_member(archive, 'word/styles.xml')
    defaults = word_paragraph_layout(root.find('./{*}docDefaults/{*}pPrDefault/{*}pPr'))
    styles = {word_value(style, 'styleId'): style for style in root.findall('{*}style')
         if word_value(style, 'type') == 'paragraph'}
    default = next((name for name, style in styles.items() if word_value(style, 'default') in {'1', 'true'}), 'Normal')
    return styles, default, defaults

def word_numbering_part(archive):
    return word_metadata_part(archive, 'numbering')

def word_metadata_part(archive, kind):
    rels = 'word/_rels/document.xml.rels'
    if rels in archive.namelist():
        for relation in xml_member(archive, rels):
            if not relation.get('Type', '').endswith('/' + kind) or relation.get('TargetMode', '').lower() == 'external':
                continue
            target = relation.get('Target', '')
            part = posixpath.normpath(target.lstrip('/') if target.startswith('/') else posixpath.join('word', target))
            if not part.startswith('word/'):
                continue
            if part.endswith('.xml'):
                return part
    return f'word/{kind}.xml'

def word_hyphenation(archive):
    part = word_metadata_part(archive, 'settings')
    if part not in archive.namelist():
        return
    settings = xml_member(archive, part)
    enabled = settings.find('{*}autoHyphenation')
    if enabled is None or word_value(enabled, 'val', '1') in {'0', 'off', 'false'}:
        return
    caps = settings.find('{*}doNotHyphenateCaps')
    limit = word_value(settings.find('{*}consecutiveHyphenLimit'), 'val', '0')
    language = None
    styles = word_metadata_part(archive, 'styles')
    if styles in archive.namelist():
        root = xml_member(archive, styles)
        language = word_language(root.find('./{*}docDefaults/{*}rPrDefault/{*}rPr'))
    return {'language': language or 'en-US', 'skipCaps': caps is not None and word_value(caps, 'val', '1') not in {'0', 'off', 'false'}, 'consecutiveLimit': int(limit) if re.fullmatch('\\d{1,3}', limit) else 0}

def word_external_links(archive):
    path = 'word/_rels/document.xml.rels'
    links = {}
    if path not in archive.namelist():
        return links
    for relation in xml_member(archive, path):
        if not relation.get('Type', '').endswith('/hyperlink') or relation.get('TargetMode', '').lower() != 'external':
            continue
        address = relation.get('Target', '')
        try:
            url = urlsplit(address)
            if url.scheme in {'http', 'https'} and url.hostname and not url.username and not url.password and re.fullmatch('[^\\s]{1,2048}', address):
                links[relation.get('Id')] = address
        except ValueError:
            continue
    return links

def word_numbering_patterns(archive):
    part = word_numbering_part(archive)
    if part not in archive.namelist():
        return {}
    root = xml_member(archive, part)
    patterns = {}
    for definition in root.findall('{*}abstractNum'):
        levels = {}
        for level in definition.findall('{*}lvl'):
            index = word_value(level, 'ilvl', '')
            if re.fullmatch('[0-8]', index):
                levels[int(index)] = word_list_level(level)
        patterns[word_value(definition, 'abstractNumId')] = levels
    numbers = {}
    for number in root.findall('{*}num'):
        levels = dict(patterns.get(word_value(number.find('{*}abstractNumId'), 'val'), {}))
        for override in number.findall('{*}lvlOverride'):
            index = word_value(override, 'ilvl', '')
            if re.fullmatch('[0-8]', index):
                level = override.find('{*}lvl')
                start = word_value(override.find('{*}startOverride'), 'val', '')
                if level is not None:
                    levels[int(index)] = word_list_level(level)
                if int(index) in levels and re.fullmatch('\\d{1,8}', start):
                    levels[int(index)] = {**levels[int(index)], 'start': int(start)}
        numbers[word_value(number, 'numId')] = levels
        continue
    return numbers

def word_list_level(level):
    start = word_value(level.find('{*}start'), 'val', '1')
    return {'display': word_value(level.find('{*}lvlText'), 'val', '•')[:100], 'format': word_value(level.find('{*}numFmt'), 'val', 'bullet'), 'start': int(start) if re.fullmatch('\\d{1,8}', start) else 1}

def word_mark_parts(archive):
    path = 'word/_rels/document.xml.rels'
    if path not in archive.namelist():
        return {}
    relationships = xml_member(archive, path)
    parts = {}
    for relationship in relationships:
        kind = relationship.get('Type', '').rsplit('/', 1)[-1]
        if kind not in {'footer', 'header'} or relationship.get('TargetMode', '').lower() == 'external':
            continue
        target = relationship.get('Target', '')
        member = posixpath.normpath(target.lstrip('/') if target.startswith('/') else posixpath.join('word', target))
        if not member.startswith('word/'):
            continue
        if member in archive.namelist():
            parts[relationship.get('Id')] = member
    return parts

def word_section_marks(archive, section, parts):
    marks = {}
    for kind in ('header', 'footer'):
        for reference in section.findall(f'{{*}}{kind}Reference'):
            variant = word_value(reference, 'type', 'default')
            part = parts.get(word_value(reference, 'id'))
            if variant not in {'even', 'first', 'default'} or part is None:
                continue
            root = xml_member(archive, part)
            lines = []
            for paragraph in root.findall('{*}p')[:10]:
                elements = []
                for node in paragraph:
                    if local_name(node.tag) == 'fldSimple' and word_value(node, 'instr', '').strip().upper() == 'PAGE':
                        elements.append(None)
                    else:
                        if not (value := paragraph_text(node)):
                            continue
                        elements.append(value[:200])
                if elements:
                    lines.append(elements)
            marks.setdefault(variant, {})[kind] = lines
    return marks

def word_sheet_layout(section):
    if section is None:
        return {}
    paper = section.find('{*}pgSz')
    margins = section.find('{*}pgMar')
    width, height = (word_points(paper, side, 240, 1440) for side in ('w', 'h'))
    result = {'width': width, 'height': height}
    column_settings = section.find('{*}cols')
    columns = word_value(column_settings, 'num', '1')
    if columns in {'2', '3'}:
        result['columns'] = int(columns)
        result['columnGap'] = word_points(column_settings, 'space', 0, 288)
    for side in ('top', 'right', 'bottom', 'left'):
        result[side] = word_points(margins, side, 0, 288)
    result = {key: value for key, value in result.items() if value is not None}
    if (numbering := word_line_numbers(section.find('{*}lnNumType'))):
        result['lineNumbers'] = numbering
    return result

def word_line_numbers(numbering):
    count = word_value(numbering, 'countBy', '0')
    if not re.fullmatch('\\d{1,3}', count) or not 1 <= int(count) <= 100:
        return None
    start = word_value(numbering, 'start', '0')
    skip = min(int(start), 32767) if re.fullmatch('\\d{1,5}', start) else 0
    restart = word_value(numbering, 'restart', 'newPage')
    distance = word_points(numbering, 'distance', 0, 288)
    return {'countBy': int(count), 'start': skip, 'distance': 8 if distance is None else distance,
            'restart': restart if restart in {'newPage', 'continuous', 'newSection'} else 'newPage'}

def word_sections(archive: ZipFile, root: ElementTree.Element, budget: list[int] | None, detailed: bool, *, complete: bool=False) -> list[dict]:
    from word_diagrams import read_diagram
    from word_objects import (DRAW, INLINE, group_raster, object_raster, picture_preview, read_word_drawing, read_word_group)
    targets = images_for(archive, 'word/document.xml', 'word/media/')
    chart_targets, relationships = {}, {}
    rel_path = 'word/_rels/document.xml.rels'
    if rel_path in archive.namelist():
        for relation in xml_member(archive, rel_path):
            relationships[relation.get('Id')] = relation
            target = relation.get('Target', '')
            if relation.get('Type', '').endswith('/chart') and relation.get('TargetMode', '').lower() != 'external' and re.fullmatch('charts/mm-[a-f0-9]{32}\\.xml', target):
                chart_targets[relation.get('Id')] = 'word/' + target
    def load_chart(identifier):
        member = chart_targets.get(identifier)
        return xml_member(archive, member) if member and member in archive.namelist() else None

    def load_diagram(identifiers, size):
        return read_diagram(identifiers, relationships, lambda part: xml_member(archive, part) if part in archive.namelist() else None, size)

    def previews(container):
        pictures, groups, excluded, model_frames = {}, {}, set(), {}
        for alternative in container.iter(MARKUP_COMPATIBILITY + 'AlternateContent'):
            fallback = word_model_fallback(alternative)
            if fallback is not None:
                from word_3d import preview_model_record
                for frame in fallback[0]:
                    model_frames[frame] = preview_model_record(alternative)
                for choice in alternative:
                    if choice is not fallback:
                        excluded.update(choice.iter())
        for frame in container.iter():
            if frame in excluded or frame.tag not in (INLINE + 'inline', INLINE + 'anchor'):
                continue
            if (group := read_word_group(frame)):
                groups[frame] = group
                excluded.update(frame.iter(DRAW + 'blip'))
            elif detailed and targets and (picture := picture_preview(frame)):
                blip = frame.find(f'.//{DRAW}blip')
                if blip is None:
                    continue
                if frame not in model_frames:
                    pictures[blip] = picture
                elif (model := model_frames[frame]):
                    pictures[blip] = {key: value for key, value in model.items()
                         if key not in ('reference', 'posterReference')}
        result = image_blocks(archive, container, targets, budget, pictures=pictures, excluded=excluded)
        for node in container.iterfind('.//{*}drawing'):
            if budget is not None and not budget[0]:
                break
            if node in excluded:
                continue
            group = groups.get(node.find(INLINE + 'anchor'))
            if group:
                data, members = group
                try:
                    pixels = group_raster(data, members, (lambda ref: group_picture(archive, targets, ref)))
                except (ImportError, ValueError, OSError):
                    continue
                if pixels is None:
                    continue
            else:
                data = read_word_drawing(node, load_chart, load_diagram)
                if data is None:
                    continue
                try:
                    pixels = object_raster(data)
                except (ImportError, OSError, VaultError):
                    if complete:
                        raise
                    continue
            if budget is not None:
                if len(pixels) > budget[0]:
                    break
                budget[0] -= len(pixels)
            result.append({'width': data['width'], 'height': data['height'], 'wordObject': data, 'image': 'data:image/png;base64,' + base64.b64encode(pixels).decode('ascii')})
        return result

    container = root.find('{*}body')
    if container is None:
        return []
    blocks = []
    sheets = []
    sheet_start = 0
    text = []
    size = 0
    ids = {paragraph: index for index, paragraph in enumerate(root.iterfind('.//{*}p'))} if detailed else {}
    table_ids = {table: index for index, table in enumerate(root.iterfind('.//{*}tbl'))} if detailed else {}
    styles, default_style, defaults = word_paragraph_styles(archive) if detailed else ({}, 'Normal', {})
    lists = word_numbering_patterns(archive) if detailed else {}
    links = word_external_links(archive) if detailed else {}
    counters = {}
    text_limit = MAX_XML * 2 if complete else MAX_TEXT
    mark_parts = word_mark_parts(archive) if detailed else {}
    hyphenation = word_hyphenation(archive) if detailed else None
    settings_part = word_metadata_part(archive, 'settings') if detailed else None
    even_headers = xml_member(archive, settings_part).find('{*}evenAndOddHeaders') if settings_part in archive.namelist() else None
    inherited_marks = {}
    def section_layout(section):
        layout = word_sheet_layout(section)
        if hyphenation:
            layout['hyphenation'] = hyphenation
        if section is not None:
            for variant, entries in word_section_marks(archive, section, mark_parts).items():
                inherited_marks.setdefault(variant, {}).update(entries)
        if 'default' in inherited_marks:
            layout['pageMarks'] = dict(inherited_marks['default'])
        title_page = section.find('{*}titlePg') if section is not None else None
        variants = {name: dict(inherited_marks.get(name, {})) for name, tag in (('first', title_page), ('even', even_headers))
             if tag is not None
             if word_value(tag, 'val', '1') not in {'0', 'off', 'false'}}
        if variants:
            layout['pageMarkVariants'] = variants
        return layout

    def content(paragraph, value):
        properties = paragraph.find('./{*}pPr/{*}pStyle')
        style = word_value(properties, 'val', default_style)
        heading = re.fullmatch('heading([1-6])', style.replace(' ', ''), re.I)
        block = {'text': value, 'level': int(heading[1]) if heading else 0}
        if detailed:
            block['wordId'] = ids[paragraph]
            runs = word_runs(paragraph, previews=previews)
            if runs is not None and (complete or len(value) <= 12000) and sum(len(run['text']) for run in runs) == len(value):
                index = 0
                for child in paragraph:
                    kind = local_name(child.tag)
                    if kind == 'hyperlink':
                        href = links.get(word_value(child, 'id'))
                        if href:
                            for run in runs[index:index + len(child)]:
                                run['href'] = href
                        index += len(child)
                    elif kind == 'r':
                        index += 1
                block['runs'] = runs
            inherited, visited = [], set()
            while style in styles and style not in visited and len(visited) < 64:
                visited.add(style)
                entry = styles[style]
                inherited.append(word_paragraph_layout(entry.find('{*}pPr')))
                style = word_value(entry.find('{*}basedOn'), 'val')
            layout = dict(defaults)
            for parent in [*reversed(inherited), word_paragraph_layout(paragraph.find('{*}pPr'))]:
                if 'line' in parent:
                    layout.pop('linePt', None)
                elif 'linePt' in parent:
                    layout.pop('line', None)
                layout.update(parent)
            if hyphenation:
                language = word_language(paragraph.find('./{*}pPr/{*}rPr'))
                if language:
                    layout['language'] = language
            if not value.strip():
                breaks = [word_value(mark, 'type') for mark in paragraph.findall('./{*}r/{*}br')]
                if 'page' in breaks:
                    layout['pageBreak'] = True
                    if breaks.count('page') > 1:
                        layout['blankPages'] = breaks.count('page') - 1
                if 'column' in breaks:
                    layout['columnBreak'] = True
                if 'column' in breaks or 'page' in breaks:
                    block['text'] = ''
            numbering = paragraph.find('./{*}pPr/{*}numPr')
            level = word_value(numbering.find('{*}ilvl'), 'val', '0') if numbering is not None else ''
            num_id = word_value(numbering.find('{*}numId'), 'val') if numbering is not None else None
            if re.fullmatch('[0-8]', level) and num_id in lists and num_id != '0':
                level = int(level)
                levels = lists[num_id]
                style = levels.get(level)
                if style:
                    counts = counters.setdefault(num_id, {})
                    for old in list(counts):
                        if old > level:
                            del counts[old]
                    counts[level] = counts.get(level, style['start'] - 1) + 1
                    marker = re.sub('%([1-9])', (lambda match: word_list_number(counts.get(int(match[1]) - 1, 1), levels.get(int(match[1]) - 1, {}).get('format'))), style['display'])
                    if style['format'] == 'bullet' and any('' <= char <= '' for char in marker):
                        marker = '•'
                    mode = 'bullet' if style['format'] == 'bullet' else 'outline' if any((len(re.findall('%[1-9]', definition['display'])) > 1 for definition in levels.values())) else 'decimal'
                    layout['list'] = {'level': level, 'marker': marker, 'format': style['format'], 'style': mode}
            block['layout'] = layout
            run = paragraph.find('./{*}r/{*}rPr')
            if run is not None:
                block['bold'] = run.find('{*}b') is not None
                block['italic'] = run.find('{*}i') is not None
                font_size = run.find('{*}sz')
                value = '' if font_size is None else next(iter(font_size.attrib.values()), '')
                if len(value) <= 3 and value.isascii() and value.isdecimal():
                    block['size'] = min(48, max(8, int(value) / 2))
        return block

    def table_content(item, depth=0):
        nonlocal size
        rows, table, spans, indices = [], [], [], []
        previous = {}
        for row in item.findall('{*}tr')[:None if complete else MAX_ROWS]:
            cells, cell_blocks, row_spans, row_indices = [], [], [], []
            current = {}
            column = 0
            for physical, cell in enumerate(row.findall('{*}tc')[:None if complete else MAX_COLUMNS]):
                props = cell.find('{*}tcPr')
                raw_span = word_value(props.find('{*}gridSpan') if props is not None else None, 'val', '1')
                span = min(MAX_COLUMNS, max(1, int(raw_span))) if re.fullmatch('[0-9]{1,2}', raw_span) else 1
                merge = props.find('{*}vMerge') if props is not None else None
                prior = previous.get(column)
                earlier_merge = merge is not None and word_value(merge, 'val', 'continue') == 'continue'
                if detailed and earlier_merge and prior and prior['colSpan'] == span and not paragraphs(cell):
                    prior['rowSpan'] += 1
                    current[column] = prior
                    column += span
                    continue
                dims = {'colSpan': span, 'rowSpan': 1}
                if merge is not None:
                    current[column] = dims
                column += span
                value = '\n'.join((paragraph_text(part) for part in cell.iterfind('.//{*}p'))).strip() if complete else paragraphs(cell)[:min(1000, text_limit - size)]
                cells.append(value)
                row_indices.append(physical)
                row_spans.append(dims)
                size += len(value) + 1
                if detailed:
                    remaining = len(value) + 1
                    parts = []
                    for entry in list(cell)[:None if complete else 31]:
                        tag = local_name(entry.tag)
                        if tag == 'p':
                            line = paragraph_text(entry)[:max(0, remaining)]
                            parts.append(content(entry, line))
                            remaining -= len(line) + 1
                        elif tag == 'tbl' and depth < 2 and size < text_limit:
                            parts.append(table_content(entry, depth + 1))
                    cell_blocks.append(parts)
                if size >= text_limit:
                    break
            rows.append(cells)
            table.append(cell_blocks)
            spans.append(row_spans)
            indices.append(row_indices)
            previous = current
            if size >= text_limit:
                break
        return {'rows': rows, **({'cells': table, 'spans': spans, 'cellIndices': indices, 'wordTable': table_ids[item]} if detailed else {})}

    def add_sheet(section, layout):
        mode = word_value(section.find('{*}type') if section is not None else None, 'val', 'nextPage')
        sheets.append({'start': sheet_start, 'end': len(blocks), 'layout': layout, 'continuous': mode == 'continuous', 'sectionBreak': mode})

    for item in container:
        tag = local_name(item.tag)
        if tag == 'p':
            paragraph = paragraph_text(item)[:text_limit - size]
            block = content(item, paragraph)
            blocks.append(block)
            if 'runs' not in block and (targets or (detailed and item.find('.//{*}drawing') is not None)):
                visuals = previews(item)
                wrapped = [image for image in visuals if image.get('wordObject', {}).get('placement')] if detailed else []
                if wrapped:
                    block['wrappedObjects'] = wrapped
                blocks.extend(image for image in visuals if image not in wrapped)
            section = item.find('{*}pPr/{*}sectPr') if detailed else None
            if section is not None:
                add_sheet(section, section_layout(section))
                sheet_start = len(blocks)
            text.append(paragraph)
            size += len(paragraph) + 1
        elif tag == 'tbl':
            block = table_content(item)
            blocks.append(block)
            text.extend((' | '.join(row) for row in block['rows']))
        if complete and size >= text_limit:
            raise VaultError('This Word document exceeds the print layout limit.', 413)
        if not complete and (size >= text_limit or len(blocks) >= 2500):
            break
    result = {'text': '\n'.join(text)}
    if detailed:
        final_section = container.find('{*}sectPr')
        result['layout'] = section_layout(final_section)
        if sheets:
            if sheet_start < len(blocks):
                add_sheet(final_section, result['layout'])
            inherited = result['layout']
            for sheet in reversed(sheets):
                if sheet['continuous']:
                    sheet['layout'] = {**{key: value for key, value in inherited.items()
                         if key not in ('lineNumbers', 'pageMarks', 'pageMarkVariants')}, **sheet['layout']}
                inherited = sheet['layout']
            result['sheets'] = sheets
    if detailed or any('rows' in block or 'image' in block or 'imageRef' in block or block.get('level') for block in blocks):
        result['blocks'] = blocks
    return [result]

def word_list_number(value, format):
    if format in {'lowerLetter', 'upperLetter'} and value > 0:
        letters = ''
        while value:
            value, index = divmod(value - 1, 26)
            letters = chr(ord('a') + index) + letters
        return letters.upper() if format == 'upperLetter' else letters
    if format in {'lowerRoman', 'upperRoman'} and 0 < value < 4000:
        roman = ''
        for unit, digits in ((1000, 'M'), (900, 'CM'), (500, 'D'), (400, 'CD'), (100, 'C'), (90, 'XC'), (50, 'L'), (40, 'XL'), (10, 'X'), (9, 'IX'), (5, 'V'), (4, 'IV'), (1, 'I')):
            count, value = divmod(value, unit)
            roman += digits * count
        return roman.lower() if format == 'lowerRoman' else roman
    return str(value)

def odf_content(root: ElementTree.Element, suffix: str) -> list[dict]:
    remaining = MAX_TEXT
    def lines(container: ElementTree.Element) -> str:
        nonlocal remaining
        output = []
        for item in container.iter():
            if local_name(item.tag) in ('p', 'h'):
                text = ''.join(item.itertext())[:remaining]
                output.append(text)
                remaining -= len(text) + 1
                if remaining <= 0:
                    break
        return '\n'.join(output)

    if suffix == '.odt':
        return [{'text': lines(root)}]
    tag = 'page' if suffix == '.odp' else 'table'
    output = []
    for index, document in enumerate(root.findall(f'.//{{*}}{tag}')[:MAX_SECTIONS], 1):
        name = next((value for key, value in document.attrib.items() if local_name(key) == 'name'), '')
        title = name[:120] or f'{'Slide' if tag == 'page' else 'Sheet'} {index}'
        if tag == 'page':
            output.append({'title': title, 'text': lines(document)})
        else:
            rows = []
            for row in document.findall('.//{*}table-row')[:MAX_ROWS]:
                values = [lines(cell) if remaining > 0 else '' for cell in list(row)[:MAX_COLUMNS]]
                if any(values):
                    rows.append(values)
                if remaining <= 0:
                    break
            output.append({'title': title, 'rows': rows})
        if remaining <= 0:
            break
    return output

def numbered_members(archive: ZipFile, pattern: re.Pattern[str]) -> list[tuple[int, str]]:
    members = ((pattern.fullmatch(name), name) for name in archive.namelist())
    return sorted(((int(match[1]), name) for match, name in members if match))[:MAX_SECTIONS]

def workbook(archive: ZipFile) -> list[dict]:
    shared = []
    if 'xl/sharedStrings.xml' in archive.namelist():
        root = xml_member(archive, 'xl/sharedStrings.xml')
        shared = [''.join((text.text or '' for text in item.iterfind('.//{*}t'))) for item in root.findall('{*}si')]
    sections = []
    remaining = MAX_TEXT
    for number, path in numbered_members(archive, WORKSHEET):
        root = xml_member(archive, path)
        rows = []
        for source in root.findall('.//{*}row')[:MAX_ROWS]:
            cells = []
            for cell in source.findall('{*}c')[:MAX_COLUMNS]:
                value = cell.findtext('{*}v', '')
                kind = cell.get('t')
                if kind == 's' and value.isdigit() and int(value) < len(shared):
                    value = shared[int(value)]
                elif kind == 'inlineStr':
                    value = ''.join((text.text or '' for text in cell.iterfind('.//{*}t')))
                address = cell.get('r', '')[:10]
                if value and remaining > 0:
                    value = value[:min(1000, remaining)]
                    cells.append(f'{address}: {value}' if address else value)
                    remaining -= len(value) + 12
            if cells:
                rows.append(cells)
            if remaining <= 0:
                break
        sections.append({'title': f'Varaq {number}', 'rows': rows})
        if remaining <= 0:
            break
    return sections

def preview_office(name: str, data: bytes, *, detailed: bool=False, image_refs: bool=False, complete_word: bool=False) -> dict:
    suffix = Path(name).suffix.lower()
    kind = OFFICE_FORMATS.get(suffix)
    if kind is None:
        raise VaultError('This document format does not support a preview.', 415)
    try:
        with ZipFile(io.BytesIO(data)) as archive:
            image_budget = None if image_refs else [MAX_PREVIEW_IMAGE_BYTES]
            if kind == 'word':
                sections = word_sections(archive, xml_member(archive, 'word/document.xml'), image_budget, detailed, complete=complete_word)
            elif kind == 'odf':
                sections = odf_content(xml_member(archive, 'content.xml'), suffix)
            elif kind == 'slides':
                sections = []
                remaining = MAX_TEXT
                for number, path in numbered_members(archive, PRESENTATION_SLIDE):
                    root = xml_member(archive, path)
                    text = paragraphs(root)[:remaining]
                    section = {'title': f'Slayd {number}', 'text': text}
                    targets = images_for(archive, path, 'ppt/media/')
                    figures = image_blocks(archive, root, targets, image_budget) if targets else []
                    if figures:
                        section['blocks'] = [{'text': text}, *figures]
                    sections.append(section)
                    remaining -= len(text)
                    if remaining <= 0:
                        break
            else:
                sections = workbook(archive)
    except (BadZipFile, ElementTree.ParseError, OSError, RuntimeError, NotImplementedError) as error:
        raise VaultError('Memory map could not read the document.', 422) from error
    return {'sections': sections}

