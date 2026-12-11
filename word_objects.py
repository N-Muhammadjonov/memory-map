# Copyright (c) 2026 Nurmuhammad Muhammadjonov. All rights reserved.
# Unauthorized copying, modification, redistribution or derivative works are prohibited
# except as permitted by applicable law, existing licenses or written authorization

'''Build and render editable DrawingML shapes, WordArt, charts and groups.'''

from __future__ import annotations
import io
import math
import re
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile
from academic_export import (DRAW_NS, INLINE_NS, OFFICE_REL_NS, PICTURE_NS, XML_NS, package_xml)
from vault import VaultError
SHAPE_NS = 'http://schemas.microsoft.com/office/word/2010/wordprocessingShape'
GROUP_NS = 'http://schemas.microsoft.com/office/word/2010/wordprocessingGroup'
CHART_NS = 'http://schemas.openxmlformats.org/drawingml/2006/chart'
SHEET_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
WORD_ART_NS = 'http://schemas.microsoft.com/office/word/2010/wordml'
MC_NS = 'http://schemas.openxmlformats.org/markup-compatibility/2006'
PACKAGE_REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships'
TYPES_NS = 'http://schemas.openxmlformats.org/package/2006/content-types'
SHAPES = {'line', 'rect', 'ellipse', 'textBox', 'wordArt', 'triangle', 'roundRect', 'rightArrow'}
CHARTS = {'column', 'line'}
WORD_ART_WARPS = {'straight': 'textNoShape', 'arch-up': 'textArchUpPour', 'arch-down': 'textArchDownPour'}
OBJECT_LABEL = 'Memory Map Drawing '
GROUP_LABEL = 'Memory Map Group '
FONT_PATH = Path(__file__).resolve().parent / 'web' / 'pdf' / 'standard_fonts' / 'LiberationSans-Regular.ttf'
EMU_PER_POINT = 12700
ANGLE_UNITS = 60000
OVERLAYS = ('front', 'behind')
DEFAULT_LAYER = 251658240
MAX_LAYER = 4294967295
TRANSFORM_FIELDS = ('rotation', 'flipH', 'flipV')
MAX_GROUP_MEMBERS = 16
MAX_GROUP_NESTING = 4
MAX_GROUP_DRAWINGS = 64
DRAW = f'{{{DRAW_NS}}}'
INLINE = f'{{{INLINE_NS}}}'
PICTURE = f'{{{PICTURE_NS}}}'
SHAPE = f'{{{SHAPE_NS}}}'
GROUP = f'{{{GROUP_NS}}}'
WORD_ART = f'{{{WORD_ART_NS}}}'
ET.register_namespace('w14', WORD_ART_NS)

def element(parent, namespace, tag, attrs=None, text=None):
    node = ET.SubElement(parent, f'{{{namespace}}}{tag}', attrs or {})
    node.text = text
    return node

def xml_bytes(node):
    return ET.tostring(node, encoding='utf-8', xml_declaration=True)

def clean_label(value, limit):
    return isinstance(value, str) and len(value) <= limit and all((char.isprintable() for char in value))

def drawing_color(value):
    return isinstance(value, str) and re.fullmatch('#[\\da-fA-F]{6}', value, flags=re.ASCII) is not None

def word_art_data(value, label):
    if not (isinstance(value, dict) and label.strip()):
        raise VaultError('Enter text and choose a WordArt style.')
    warp = value.get('warp', 'straight')
    size = value.get('size', 32)
    outline = value.get('outline')
    shadow = value.get('shadow', False)
    if not isinstance(warp, str) or warp not in WORD_ART_WARPS or type(size) not in (float, int) or not 10 <= size <= 72:
        raise VaultError('Choose a WordArt shape and a font size between 10 and 72 points.')
    if (outline is not None and not drawing_color(outline)) or type(shadow) is not bool:
        raise VaultError('Choose a valid WordArt outline color and shadow setting.')
    return {'warp': warp, 'size': round(size * 2) / 2, 'outline': outline.lower() if outline else None, 'shadow': shadow}

def object_placement(value):
    if value is None:
        return
    if not isinstance(value, dict):
        raise VaultError('Choose text wrapping and an object position.')
    wrap, align = value.get('wrap'), value.get('align')
    fixed = value.get('fixedOnPage', False)
    if type(fixed) is not bool or fixed and wrap not in OVERLAYS:
        raise VaultError('Choose In front of text or Behind text for a fixed page position.')
    if wrap == 'inline':
        return
    if wrap in OVERLAYS:
        x, y = value.get('x', 0), value.get('y', 0)
        if any((type(point) not in (int, float) or not -1440 <= point <= 1440 for point in (x, y))):
            raise VaultError('Enter horizontal and vertical offsets between −1440 and 1440 points.')
        result = {'wrap': wrap, 'x': x, 'y': y}
        if fixed:
            result['fixedOnPage'] = True
        if 'layer' in value:
            if type(value['layer']) is not int or not 0 <= value['layer'] <= MAX_LAYER:
                raise VaultError('Choose a valid object layer.')
            result['layer'] = value['layer']
        return result
    gap = value.get('gap', 8)
    if (wrap not in ('square', 'top-bottom') or align not in ('left', 'center', 'right')
            or (wrap == 'square' and align == 'center') or type(gap) not in (int, float) or not 0 <= gap <= 36):
        raise VaultError('Choose a position and a text distance from 0 to 36 points. Square wrapping uses either side.')
    return {'wrap': wrap, 'align': align, 'gap': gap}

def object_rotation(value):
    if type(value) not in (int, float) or not -360 <= value <= 360:
        raise VaultError('Enter a rotation between −360 and 360 degrees.')
    return round(value * ANGLE_UNITS) % (360 * ANGLE_UNITS) / ANGLE_UNITS

def object_transform(value):
    flags = {}
    if (rotation := object_rotation(value.get('rotation', 0))):
        flags['rotation'] = rotation
    for name in ('flipH', 'flipV'):
        flip = value.get(name, False)
        if type(flip) is not bool:
            raise VaultError('Choose a valid image or shape flip.')
        if flip:
            flags[name] = True
    return flags

def read_transform(transform):
    if transform is None:
        return {}
    angle = transform.get('rot', '0')
    rotation = int(angle) % (360 * ANGLE_UNITS) / ANGLE_UNITS if re.fullmatch('-?\\d{1,10}', angle) else 0
    flags = {name: True for name in ('flipH', 'flipV') if transform.get(name) in ('1', 'true')}
    if rotation:
        flags['rotation'] = rotation
    return flags

def transform_attributes(data):
    flags = {name: '1' for name in ('flipH', 'flipV') if data.get(name)}
    if data.get('rotation'):
        flags['rot'] = str(round(data['rotation'] * ANGLE_UNITS))
    return flags

def object_data(value):
    if not isinstance(value, dict):
        raise VaultError('Choose a shape, chart or SmartArt diagram.')
    kind = value.get('kind')
    style = value.get('style')
    allowed = SHAPES if kind == 'shape' else CHARTS if kind == 'chart' else ()
    if kind == 'diagram':
        from word_diagrams import LAYOUTS
        allowed = LAYOUTS
    if not isinstance(style, str) or style not in allowed:
        raise VaultError('Choose a supported shape, chart or SmartArt layout.')
    width, height = value.get('width'), value.get('height')
    if any((type(number) not in (float, int) or not 12 <= number <= 450 for number in (width, height))):
        raise VaultError('Use dimensions between 12 and 450 points.')
    ink = value.get('color', '#3868a5')
    if not drawing_color(ink):
        raise VaultError('Choose a valid drawing color.')
    label = value.get('label', '')
    if not clean_label(label, 120):
        raise VaultError('Enter a drawing label up to 120 characters.')
    if kind == 'diagram' and not label.strip():
        label = f'{LAYOUTS[style]} diagram'
    result = {'kind': kind, 'style': style, 'width': width, 'height': height, 'color': ink.lower(), 'label': label}
    if style == 'wordArt':
        result['wordArt'] = word_art_data(value.get('wordArt'), label)
    if (transform := object_transform(value)):
        if kind != 'shape':
            raise VaultError('Select a shape or picture to rotate or flip.')
        result.update(transform)
    if (placement := object_placement(value.get('placement'))):
        result['placement'] = placement
    if kind == 'chart':
        rows = value.get('rows')
        if (not isinstance(rows, list) or not 2 <= len(rows) <= 20
                or any(not isinstance(row, list) or len(row) != 2 or not clean_label(row[0], 60) or not row[0].strip()
                       or type(row[1]) not in (float, int) or not -1000000000 <= row[1] <= 1000000000 for row in rows)):
            raise VaultError('Add 2 to 20 chart categories with numeric values.')
        result['rows'] = rows
    if kind == 'diagram':
        from word_diagrams import (MIN_HEIGHT, MIN_WIDTH, validate_nodes)
        if width < MIN_WIDTH or height < MIN_HEIGHT:
            raise VaultError(f'Use a SmartArt width of at least {MIN_WIDTH} points and a height of at least {MIN_HEIGHT} points.')
        result['nodes'] = validate_nodes(style, value.get('nodes'))
    return result

def dimensions(data):
    return {key: str(round(data[name] * EMU_PER_POINT)) for key, name in (('cx', 'width'), ('cy', 'height'))}

def drawing_frame(drawing, size, number, placement):
    if placement:
        overlay = placement['wrap'] in OVERLAYS
        fixed = placement.get('fixedOnPage', False)
        distance = str(round(placement.get('gap', 0) * EMU_PER_POINT))
        layer = placement.get('layer', DEFAULT_LAYER + number % 16777216)
        frame = element(drawing, INLINE_NS, 'anchor', {'distT': '0', 'distB': distance, 'distL': distance, 'distR': distance, 'simplePos': '0', 'relativeHeight': str(layer), 'behindDoc': str(int(placement['wrap'] == 'behind')), 'locked': '0', 'layoutInCell': '0' if fixed else '1', 'allowOverlap': str(int(overlay))})
        element(frame, INLINE_NS, 'simplePos', {'x': '0', 'y': '0'})
        horizontal = element(frame, INLINE_NS, 'positionH', {'relativeFrom': 'page' if fixed else 'column'})
        vertical = element(frame, INLINE_NS, 'positionV', {'relativeFrom': 'page' if fixed else 'paragraph'})
        if overlay:
            element(horizontal, INLINE_NS, 'posOffset', text=str(round(placement['x'] * EMU_PER_POINT)))
            element(vertical, INLINE_NS, 'posOffset', text=str(round(placement['y'] * EMU_PER_POINT)))
        else:
            element(horizontal, INLINE_NS, 'align', text=placement['align'])
            element(vertical, INLINE_NS, 'posOffset', text='0')
    else:
        frame = element(drawing, INLINE_NS, 'inline')
    element(frame, INLINE_NS, 'extent', size)
    if placement:
        if overlay:
            element(frame, INLINE_NS, 'wrapNone')
            return frame
        if placement['wrap'] == 'square':
            facing = 'right' if placement['align'] == 'left' else 'left'
            element(frame, INLINE_NS, 'wrapSquare', {'wrapText': facing})
            return frame
        element(frame, INLINE_NS, 'wrapTopAndBottom')
    return frame

def read_drawing_placement(frame):
    if frame.tag != f'{{{INLINE_NS}}}anchor':
        return
    horizontal = frame.find(f'{{{INLINE_NS}}}positionH')
    vertical = frame.find(f'{{{INLINE_NS}}}positionV')
    if horizontal is None or vertical is None or frame.get('simplePos') not in (None, '0', 'false'):
        raise ValueError('Unsupported drawing coordinates')
    origin = horizontal.get('relativeFrom'), vertical.get('relativeFrom')
    if origin not in (('column', 'paragraph'), ('page', 'page')):
        raise ValueError('Unsupported drawing coordinates')
    vertical_offset = vertical.findtext(f'{{{INLINE_NS}}}posOffset')
    if frame.find(f'{{{INLINE_NS}}}wrapNone') is not None:
        horizontal_offset = horizontal.findtext(f'{{{INLINE_NS}}}posOffset')
        if vertical_offset is None or horizontal_offset is None:
            raise ValueError('Unsupported overlay alignment')
        values = {'wrap': 'behind' if frame.get('behindDoc') in ('1', 'true') else 'front', 'x': int(horizontal_offset) / EMU_PER_POINT, 'y': int(vertical_offset) / EMU_PER_POINT, 'layer': int(frame.get('relativeHeight', '0')), 'fixedOnPage': origin == ('page', 'page')}
        return object_placement(values)
    if vertical_offset != '0' or origin != ('column', 'paragraph'):
        raise ValueError('Unsupported wrapping offset')
    align = horizontal.findtext(f'{{{INLINE_NS}}}align')
    wrap = 'top-bottom' if frame.find(f'{{{INLINE_NS}}}wrapTopAndBottom') is not None else None
    square = frame.find(f'{{{INLINE_NS}}}wrapSquare')
    if square is not None:
        if square.get('wrapText') == {'left': 'right', 'right': 'left'}.get(align):
            wrap = 'square'
    return object_placement({'wrap': wrap, 'align': align, 'gap': int(frame.get('distB', '0')) / EMU_PER_POINT})

def picture_preview(frame):
    record = frame.find(f'{{{INLINE_NS}}}docPr')
    extent = frame.find(f'{{{INLINE_NS}}}extent')
    picture = frame.find(f'./{{{DRAW_NS}}}graphic/{{{DRAW_NS}}}graphicData/{{{PICTURE_NS}}}pic')
    if picture is None or record is None or extent is None:
        return
    ident = record.get('id', '')
    limits = [extent.get(key, '') for key in ('cx', 'cy')]
    if not re.fullmatch('\\d{1,10}', ident) or not all(re.fullmatch('[0-9]{1,10}', value) and int(value) > 0 for value in limits):
        return None
    try:
        layout = read_drawing_placement(frame)
    except (ValueError, VaultError):
        return
    width, height = (int(value) / EMU_PER_POINT for value in limits)
    transform = picture.find(f'./{{{PICTURE_NS}}}spPr/{{{DRAW_NS}}}xfrm')
    return {'id': int(ident), 'kind': 'picture', 'label': record.get('descr') or record.get('name') or 'Picture',
            'width': width, 'height': height, **read_transform(transform), **({'placement': layout} if layout else {})}

def drawing_graphic(frame):
    return frame.find(f'{DRAW}graphic/{DRAW}graphicData')

def drawing_child(graphic):
    if graphic is None or len(graphic) != 1:
        return
    child = graphic[0]
    return child if child.tag in (SHAPE + 'wsp', PICTURE + 'pic', GROUP + 'wgp') else None

def drawing_child_transform(child):
    if child.tag in (GROUP + 'wgp', GROUP + 'grpSp'):
        return child.find(f'{GROUP}grpSpPr/{DRAW}xfrm')
    namespace = SHAPE if child.tag == SHAPE + 'wsp' else PICTURE
    return child.find(f'{namespace}spPr/{DRAW}xfrm')

def drawing_child_record(child):
    if child.tag == SHAPE + 'wsp':
        return child.find(SHAPE + 'cNvPr')
    if child.tag == GROUP + 'grpSp':
        return child.find(GROUP + 'cNvPr')
    return child.find(f'{PICTURE}nvPicPr/{PICTURE}cNvPr')

def emu_pair(node, keys):
    if node is None:
        raise ValueError('Drawing coordinates are missing')
    values = [node.get(key, '') for key in keys]
    if not all((re.fullmatch('-?\\d{1,10}', value) for value in values)):
        raise ValueError('Invalid drawing coordinates')
    return tuple((int(value) / EMU_PER_POINT for value in values))

def child_picture_ref(child):
    picture = child.find(PICTURE + 'blipFill')
    props = child.find(PICTURE + 'spPr')
    blip = picture.find(DRAW + 'blip') if picture is not None else None
    rect = picture.find(DRAW + 'srcRect') if picture is not None else None
    fill = picture.find(f'{DRAW}stretch/{DRAW}fillRect') if picture is not None else None
    geom = props.find(DRAW + 'prstGeom') if props is not None else None
    if (blip is None or len(blip) or blip.get(f'{{{OFFICE_REL_NS}}}link')
            or (rect is not None and any(value != '0' for value in rect.attrib.values()))
            or (fill is not None and any(value != '0' for value in fill.attrib.values()))
            or any(node.tag not in (DRAW + 'blip', DRAW + 'srcRect', DRAW + 'stretch') for node in picture)
            or geom is None or geom.get('prst') != 'rect'
            or any(node.tag not in (DRAW + 'xfrm', DRAW + 'prstGeom') for node in props)):
        return None
    return blip.get(f'{{{OFFICE_REL_NS}}}embed')

def read_shape_data(shape, data):
    props = shape.find(SHAPE + 'spPr')
    textbox = shape.find(SHAPE + 'txbx')
    warp = shape.find(f'{SHAPE}bodyPr/{DRAW}prstTxWarp')
    if textbox is not None and warp is not None:
        shape_name = next((name for name, preset in WORD_ART_WARPS.items() if preset == warp.get('prst')), None)
        properties = textbox.find('.//{*}rPr')
        if shape_name is not None and properties is not None:
            fill = properties.find(f'{WORD_ART}textFill/{WORD_ART}solidFill/{WORD_ART}srgbClr')
            outline = properties.find(f'{WORD_ART}textOutline/{WORD_ART}solidFill/{WORD_ART}srgbClr')
            size = properties.find('{*}sz')
            color = properties.find('{*}color')
            ns = properties.tag.rsplit('}', 1)[0] + '}'
            ink = color.get(ns + 'val', '') if color is not None else ''
            if fill is not None:
                ink = fill.get(WORD_ART + 'val', '')
            label = ''.join((node.text or '' for node in textbox.findall('.//{*}t')))
            return object_data({**data, 'kind': 'shape', 'style': 'wordArt', 'label': label, 'color': '#' + ink, 'wordArt': {'warp': shape_name, 'size': int(size.get(ns + 'val', '64')) / 2 if size is not None else 32, 'outline': '#' + outline.get(WORD_ART + 'val', '') if outline is not None else None, 'shadow': properties.find(WORD_ART + 'shadow') is not None}, **read_transform(props.find(DRAW + 'xfrm'))})
    geom = props.find(DRAW + 'prstGeom')
    style = 'textBox' if textbox is not None else geom.get('prst', '')
    tone = props.find(f'.//{DRAW}srgbClr')
    data = {**data, 'kind': 'shape', 'style': style, 'color': '#' + tone.get('val', ''), **read_transform(props.find(DRAW + 'xfrm'))}
    if style == 'textBox':
        data['label'] = ' '.join((node.text or '' for node in shape.findall('.//{*}t')))
    return object_data(data)

def group_members(group, transform, size, *, level=1, ids=None):
    if (level > MAX_GROUP_NESTING or any(not 0 < value <= 1440 for value in size)
            or emu_pair(transform.find(DRAW + 'chOff'), ('x', 'y')) != (0, 0)
            or emu_pair(transform.find(DRAW + 'chExt'), ('cx', 'cy')) != size):
        raise ValueError('Unsupported group geometry')
    children = [child for child in group if child.tag not in (GROUP + 'cNvPr', GROUP + 'cNvGrpSpPr', GROUP + 'grpSpPr')]
    if not 2 <= len(children) <= MAX_GROUP_MEMBERS:
        raise ValueError('Unsupported group size')
    ids = set() if ids is None else ids
    return [(child, group_member(child, level=level, ids=ids)) for child in children]

def group_member(child, *, level=0, ids=None):
    if child.tag not in (SHAPE + 'wsp', PICTURE + 'pic', GROUP + 'grpSp'):
        raise ValueError('Unsupported group member')
    record = drawing_child_record(child)
    transform = drawing_child_transform(child)
    if record is None or not re.fullmatch('\\d{1,10}', record.get('id', '')) or transform is None:
        raise ValueError('Invalid group member')
    number = int(record.get('id'))
    if ids is not None:
        if number in ids or len(ids) >= MAX_GROUP_DRAWINGS:
            raise ValueError('Invalid or overly complex drawing group')
        ids.add(number)
    x, y = emu_pair(transform.find(DRAW + 'off'), ('x', 'y'))
    width, height = emu_pair(transform.find(DRAW + 'ext'), ('cx', 'cy'))
    data = {'width': width, 'height': height, 'label': record.get('descr', ''), **read_transform(transform)}
    if child.tag == SHAPE + 'wsp':
        data = read_shape_data(child, data)
    elif child.tag == PICTURE + 'pic':
        reference = child_picture_ref(child)
        if not reference or not 0 < width <= 1440 or not 0 < height <= 1440:
            raise ValueError('Unsupported group picture')
        data.update(kind='picture', picture=reference)
    else:
        if record.get('name') != GROUP_LABEL + str(number):
            raise ValueError('Unsupported nested group')
        data.update(kind='group', members=group_members(child, transform, (width, height), level=level + 1, ids=ids))
    return {'id': number, 'x': x, 'y': y, **data}

def read_word_group(frame):
    record = frame.find(INLINE + 'docPr')
    ident = record.get('id', '') if record is not None else ''
    if not re.fullmatch('\\d{1,10}', ident) or record.get('name') != GROUP_LABEL + ident:
        return
    graphic = drawing_graphic(frame)
    group = graphic.find(GROUP + 'wgp') if graphic is not None else None
    try:
        if group is None:
            return
        transform = drawing_child_transform(group)
        if transform is None:
            return
        size = emu_pair(frame.find(INLINE + 'extent'), ('cx', 'cy'))
        if emu_pair(transform.find(DRAW + 'ext'), ('cx', 'cy')) != size or emu_pair(transform.find(DRAW + 'off'), ('x', 'y')) != (0, 0) or group.find(GROUP + 'cNvPr') is not None:
            return
        placement = read_drawing_placement(frame)
        if not placement or placement['wrap'] not in OVERLAYS:
            return
        members = group_members(group, transform, size, ids={int(ident)})
        return {'id': int(ident), 'kind': 'group', 'label': 'Drawing group', 'width': size[0], 'height': size[1], 'placement': placement, 'count': len(members), **read_transform(transform)}, members
    except (ValueError, AttributeError, VaultError):
        return

def group_raster(data, members, load_picture):
    from PIL import Image, ImageOps
    scale = min(3, 3600 / max(data['width'], data['height']))
    size = tuple((max(1, round(data[key] * scale)) for key in ('width', 'height')))
    result = Image.new('RGBA', size)
    for _, member in members:
        width, height = (max(1, round(member[key] * scale)) for key in ('width', 'height'))
        if member['kind'] == 'picture':
            source = load_picture(member['picture'])
            if source is None:
                return
            try:
                with Image.open(io.BytesIO(source), formats=('PNG', 'JPEG')) as original:
                    if original.width * original.height > 24000000:
                        return
                    child = ImageOps.exif_transpose(original).convert('RGBA')
            except (OSError, Image.DecompressionBombError):
                return
        else:
            pixels = group_raster(member, member['members'], load_picture) if member['kind'] == 'group' else object_raster(member, transparent=True)
            if pixels is None:
                return
            with Image.open(io.BytesIO(pixels)) as original:
                child = original.convert('RGBA')
        child = child.resize((width, height), Image.Resampling.LANCZOS)
        if member.get('flipH'):
            child = ImageOps.mirror(child)
        if member.get('flipV'):
            child = ImageOps.flip(child)
        if (angle := member.get('rotation')):
            child = child.rotate(-angle, Image.Resampling.BICUBIC, expand=True)
        left = round(member['x'] * scale + (width - child.width) / 2)
        top = round(member['y'] * scale + (height - child.height) / 2)
        result.alpha_composite(child, (left, top))
        continue
    return png_bytes(result)

def word_art_text(paragraph, run, ns, data):
    art = data['wordArt']
    def attrs(**values):
        return {f'{{{ns}}}{key}': value for key, value in values.items()}

    settings = ET.Element(f'{{{ns}}}pPr')
    paragraph.insert(0, settings)
    element(settings, ns, 'jc', attrs(val='center'))
    properties = element(run, ns, 'rPr', {f'{{{MC_NS}}}Ignorable': 'w14'})
    element(properties, ns, 'rFonts', attrs(ascii='Arial', hAnsi='Arial', eastAsia='Arial', cs='Arial'))
    element(properties, ns, 'b')
    ink = data['color'][1:].upper()
    element(properties, ns, 'color', attrs(val=ink))
    element(properties, ns, 'sz', attrs(val=str(round(art['size'] * 2))))
    def solid_fill(parent, color):
        element(element(parent, WORD_ART_NS, 'solidFill'), WORD_ART_NS, 'srgbClr', {WORD_ART + 'val': color})

    if art['shadow']:
        shadow = element(properties, WORD_ART_NS, 'shadow', {WORD_ART + 'blurRad': '25400', WORD_ART + 'dist': '38100', WORD_ART + 'dir': '2700000', WORD_ART + 'algn': 'ctr'})
        pigment = element(shadow, WORD_ART_NS, 'srgbClr', {WORD_ART + 'val': '101E38'})
        element(pigment, WORD_ART_NS, 'alpha', {WORD_ART + 'val': '40000'})
    if art['outline']:
        solid_fill(element(properties, WORD_ART_NS, 'textOutline', {WORD_ART + 'w': '12700'}), art['outline'][1:].upper())
    solid_fill(element(properties, WORD_ART_NS, 'textFill'), ink)

def word_drawing(data, number, word_ns, rel_ns, chart_id=None, diagram_ids=None):
    drawing = ET.Element(f'{{{word_ns}}}drawing')
    size = dimensions(data)
    frame = drawing_frame(drawing, size, number, data.get('placement'))
    element(frame, INLINE_NS, 'docPr', {'id': str(number), 'name': OBJECT_LABEL + str(number), 'descr': data['label']})
    graphic = element(frame, DRAW_NS, 'graphic')
    if chart_id:
        graphic_data = element(graphic, DRAW_NS, 'graphicData', {'uri': CHART_NS})
        element(graphic_data, CHART_NS, 'chart', {f'{{{rel_ns}}}id': chart_id})
        return drawing
    if diagram_ids:
        from word_diagrams import DGM_NS, REL_FIELDS
        graphic_data = element(graphic, DRAW_NS, 'graphicData', {'uri': DGM_NS})
        element(graphic_data, DGM_NS, 'relIds', {f'{{{rel_ns}}}{field}': diagram_ids[key] for key, field in REL_FIELDS.items()})
        return drawing
    graphic_data = element(graphic, DRAW_NS, 'graphicData', {'uri': SHAPE_NS})
    shape = element(graphic_data, SHAPE_NS, 'wsp')
    art = data['style'] == 'wordArt'
    textbox = data['style'] == 'textBox' or art
    element(shape, SHAPE_NS, 'cNvSpPr', {'txBox': '1'} if textbox else {})
    properties = element(shape, SHAPE_NS, 'spPr')
    transform = element(properties, DRAW_NS, 'xfrm', transform_attributes(data))
    element(transform, DRAW_NS, 'off', {'x': '0', 'y': '0'})
    element(transform, DRAW_NS, 'ext', size)
    geometry = element(properties, DRAW_NS, 'prstGeom', {'prst': 'rect' if textbox else data['style']})
    element(geometry, DRAW_NS, 'avLst')
    fill = element(properties, DRAW_NS, 'noFill' if textbox else 'solidFill')
    if not textbox:
        element(fill, DRAW_NS, 'srgbClr', {'val': data['color'][1:]})
    line = element(properties, DRAW_NS, 'ln', {'w': '12700'})
    if art:
        element(line, DRAW_NS, 'noFill')
    else:
        element(element(line, DRAW_NS, 'solidFill'), DRAW_NS, 'srgbClr', {'val': data['color'][1:]})
    if textbox:
        box = element(element(shape, SHAPE_NS, 'txbx'), word_ns, 'txbxContent')
        paragraph = element(box, word_ns, 'p')
        run = element(paragraph, word_ns, 'r')
        if art:
            word_art_text(paragraph, run, word_ns, data)
        element(run, word_ns, 't', {f'{{{XML_NS}}}space': 'preserve'}, data['label'])
    body = element(shape, SHAPE_NS, 'bodyPr', {'anchor': 'ctr', 'wrap': 'none'} if art else {})
    if art:
        preset = element(body, DRAW_NS, 'prstTxWarp', {'prst': WORD_ART_WARPS[data['wordArt']['warp']]})
        element(preset, DRAW_NS, 'avLst')
        element(body, DRAW_NS, 'normAutofit')
    return drawing

def chart_parts(data, chart_path, workbook_path):
    chart = ET.Element(f'{{{CHART_NS}}}chartSpace')
    def c(parent, tag, value=None, text=None):
        return element(parent, CHART_NS, tag, {'val': str(value)} if value is not None else None, text)

    area = c(chart, 'chart')
    if data['label']:
        rich = c(c(c(area, 'title'), 'tx'), 'rich')
        element(rich, DRAW_NS, 'bodyPr')
        element(rich, DRAW_NS, 'lstStyle')
        element(element(element(rich, DRAW_NS, 'p'), DRAW_NS, 'r'), DRAW_NS, 't', text=data['label'])
    plot = c(area, 'plotArea')
    c(plot, 'layout')
    column = data['style'] == 'column'
    graph = c(plot, 'barChart' if column else 'lineChart')
    if column:
        c(graph, 'barDir', 'col')
    c(graph, 'grouping', 'clustered' if column else 'standard')
    c(graph, 'varyColors', 0)
    series = c(graph, 'ser')
    c(series, 'idx', 0)
    c(series, 'order', 0)
    style = c(series, 'spPr')
    fill = element(style, DRAW_NS, 'solidFill') if column else element(element(style, DRAW_NS, 'ln', {'w': '28575'}), DRAW_NS, 'solidFill')
    element(fill, DRAW_NS, 'srgbClr', {'val': data['color'][1:]})
    if not column:
        c(c(series, 'marker'), 'symbol', 'circle')
    rows = data['rows']
    for index, tags in enumerate((('cat', 'strRef', 'strCache'), ('val', 'numRef', 'numCache'))):
        container, reference, cache = tags
        ref = c(c(series, container), reference)
        letter = 'AB'[index]
        c(ref, 'f', text=f'Chart!${letter}$2:${letter}${len(rows) + 1}')
        values = c(ref, cache)
        if index:
            c(values, 'formatCode', text='General')
        c(values, 'ptCount', len(rows))
        for row_index, row in enumerate(rows):
            point = element(values, CHART_NS, 'pt', {'idx': str(row_index)})
            c(point, 'v', text=str(row[index]))
    for axis_id in (101, 102):
        c(graph, 'axId', axis_id)
    for horizontal, axis_id in ((True, 101), (False, 102)):
        axis = c(plot, 'catAx' if horizontal else 'valAx')
        c(axis, 'axId', axis_id)
        c(c(axis, 'scaling'), 'orientation', 'minMax')
        c(axis, 'delete', 0)
        c(axis, 'axPos', 'b' if horizontal else 'l')
        c(axis, 'tickLblPos', 'nextTo')
        c(axis, 'crossAx', 102 if horizontal else 101)
        c(axis, 'crosses', 'autoZero')
        if horizontal:
            continue
        c(axis, 'crossBetween', 'between')
    c(area, 'plotVisOnly', 1)
    sheet = element(chart, CHART_NS, 'externalData', {f'{{{OFFICE_REL_NS}}}id': 'rId1'})
    c(sheet, 'autoUpdate', 0)
    rels = ET.Element(f'{{{PACKAGE_REL_NS}}}Relationships')
    element(rels, PACKAGE_REL_NS, 'Relationship', {'Id': 'rId1', 'Type': OFFICE_REL_NS + '/package', 'Target': '../embeddings/' + workbook_path.rsplit('/', 1)[-1]})
    folder, filename = chart_path.rsplit('/', 1)
    return {chart_path: xml_bytes(chart), f'{folder}/_rels/{filename}.rels': package_xml(rels), workbook_path: chart_workbook(rows)}

def chart_workbook(rows):
    types = ET.Element(f'{{{TYPES_NS}}}Types')
    element(types, TYPES_NS, 'Default', {'Extension': 'rels', 'ContentType': 'application/vnd.openxmlformats-package.relationships+xml'})
    element(types, TYPES_NS, 'Default', {'Extension': 'xml', 'ContentType': 'application/xml'})
    for filename, mime in (('/xl/workbook.xml', 'spreadsheetml.sheet.main'), ('/xl/worksheets/sheet1.xml', 'spreadsheetml.worksheet')):
        element(types, TYPES_NS, 'Override', {'PartName': filename, 'ContentType': f'application/vnd.openxmlformats-officedocument.{mime}+xml'})
    workbook = ET.Element(f'{{{SHEET_NS}}}workbook')
    element(element(workbook, SHEET_NS, 'sheets'), SHEET_NS, 'sheet', {'name': 'Chart', 'sheetId': '1', f'{{{OFFICE_REL_NS}}}id': 'rId1'})
    sheet = ET.Element(f'{{{SHEET_NS}}}worksheet')
    table = element(sheet, SHEET_NS, 'sheetData')
    for index, (label, number) in enumerate([('Category', 'Value'), *rows], 1):
        row = element(table, SHEET_NS, 'row', {'r': str(index)})
        for letter, value in zip('AB', (label, number)):
            attrs = {'r': f'{letter}{index}'}
            if isinstance(value, str):
                cell = element(row, SHEET_NS, 'c', {**attrs, 't': 'inlineStr'})
                element(element(cell, SHEET_NS, 'is'), SHEET_NS, 't', text=value)
            else:
                element(element(row, SHEET_NS, 'c', attrs), SHEET_NS, 'v', text=str(value))
    output = io.BytesIO()
    with ZipFile(output, 'w', ZIP_DEFLATED) as archive:
        for name, target, kind in (('_rels/.rels', 'xl/workbook.xml', 'officeDocument'), ('xl/_rels/workbook.xml.rels', 'worksheets/sheet1.xml', 'worksheet')):
            rels = ET.Element(f'{{{PACKAGE_REL_NS}}}Relationships')
            element(rels, PACKAGE_REL_NS, 'Relationship', {'Id': 'rId1', 'Target': target, 'Type': OFFICE_REL_NS + '/' + kind})
            archive.writestr(name, package_xml(rels))
        for name, node in ('[Content_Types].xml', types), ('xl/workbook.xml', workbook), ('xl/worksheets/sheet1.xml', sheet):
            archive.writestr(name, package_xml(node))
    return output.getvalue()

def read_word_drawing(drawing, load_chart, load_diagram):
    from word_diagrams import DGM
    frame = drawing.find(f'{{{INLINE_NS}}}inline')
    if frame is None:
        frame = drawing.find(f'{{{INLINE_NS}}}anchor')
    if frame is None:
        return
    record = frame.find(f'{{{INLINE_NS}}}docPr')
    size = frame.find(f'{{{INLINE_NS}}}extent')
    if record is None or size is None:
        return
    ident = record.get('id', '')
    if not re.fullmatch('\\d{1,10}', ident) or record.get('name') != OBJECT_LABEL + ident:
        return
    try:
        data = {'width': int(size.get('cx', '')) / EMU_PER_POINT, 'height': int(size.get('cy', '')) / EMU_PER_POINT, 'label': record.get('descr', ''), 'placement': read_drawing_placement(frame)}
        graphic = drawing_graphic(frame)
        shape = graphic.find(SHAPE + 'wsp') if graphic is not None else None
        if shape is not None:
            return {'id': int(ident), **read_shape_data(shape, data)}
        rels = graphic.find(DGM + 'relIds') if graphic is not None else None
        if rels is not None:
            model = load_diagram(rels.attrib, size)
            return {'id': int(ident), **object_data({**data, **model})} if model is not None else None
        link = frame.find(f'.//{{{CHART_NS}}}chart')
        if link is None:
            return
        source = load_chart(link.get(f'{{{OFFICE_REL_NS}}}id'))
        if source is None:
            return
        plot = source.find(f'.//{{{CHART_NS}}}plotArea')
        graph = plot.find(f'{{{CHART_NS}}}barChart')
        style = 'column'
        if graph is None:
            graph = plot.find(f'{{{CHART_NS}}}lineChart')
            style = 'line'
        series = graph.find(f'{{{CHART_NS}}}ser')
        tone = series.find(f'.//{{{DRAW_NS}}}srgbClr')
        labels = [point.text or '' for point in series.findall('./{*}cat/{*}strRef/{*}strCache/{*}pt/{*}v')]
        values = [float(point.text or '') for point in series.findall('./{*}val/{*}numRef/{*}numCache/{*}pt/{*}v')]
        data.update(kind='chart', style=style, color='#' + tone.get('val', ''), rows=list(map(list, zip(labels, values, strict=True))))
        return {'id': int(ident), **object_data(data)}
    except (ValueError, AttributeError, VaultError):
        return

def png_bytes(image):
    output = io.BytesIO()
    image.save(output, 'PNG')
    return output.getvalue()

def word_art_raster(data, width, height):
    from PIL import (Image, ImageDraw, ImageFilter, ImageFont)
    art = data['wordArt']
    font = ImageFont.truetype(str(FONT_PATH.with_name('LiberationSans-Bold.ttf')), round(art['size'] * 3))
    stroke = 3 if art['outline'] else 0
    label = data['label']
    left, top, right, bottom = font.getbbox(label, stroke_width=stroke)
    letters = Image.new('RGBA', (max(1, right - left), max(1, bottom - top)))
    ImageDraw.Draw(letters).text((-left, -top), label, font=font, fill=data['color'], stroke_width=stroke, stroke_fill=art['outline'])
    pad = min(22 if art['shadow'] else 12, width // 6, height // 6)
    available_width, available_height = width - pad * 2, height - pad * 2
    arched = art['warp'] != 'straight'
    rise = round(available_height * 0.35) if arched else 0
    letters.thumbnail((available_width, available_height - rise), Image.Resampling.LANCZOS)
    if arched and letters.width > 1:
        rise = min(rise, max(1, letters.width // 4))
        high = letters.height + rise
        cuts = range(0, letters.width, max(1, letters.width // 32))
        curve_up = art['warp'] == 'arch-up'
        def shift(x):
            bend = (2 * x / letters.width - 1) ** 2
            return rise * (bend if curve_up else 1 - bend)

        mesh = []
        for start in cuts:
            end = min(start + cuts.step, letters.width)
            first, last = shift(start), shift(end)
            mesh.append(((start, 0, end, high), (start, -first, start, high - first, end, high - last, end, -last)))
        letters = letters.transform((letters.width, high), Image.Transform.MESH, mesh, Image.Resampling.BICUBIC)
    position = (width - letters.width) // 2, (height - letters.height) // 2
    image = Image.new('RGBA', (width, height))
    if art['shadow']:
        offset = min(6, max(1, pad // 3))
        blur = min(5, max(1, pad // 4))
        alpha = Image.new('L', image.size)
        alpha.paste(letters.getchannel('A'), (position[0] + offset, position[1] + offset))
        shade = Image.new('RGBA', image.size, (16, 30, 56, 0))
        shade.putalpha(alpha.filter(ImageFilter.GaussianBlur(blur)).point((lambda opacity: round(opacity * 0.4))))
        image.alpha_composite(shade)
    image.alpha_composite(letters, position)
    return png_bytes(image)

def object_raster(data, *, transparent=False):
    from PIL import (Image, ImageDraw, ImageFont)
    width, height = round(data['width'] * 3), round(data['height'] * 3)
    if data['kind'] == 'diagram':
        from word_diagrams import raster_diagram
        return raster_diagram(data, transparent=bool(transparent or data.get('placement')))
    if data['style'] == 'wordArt':
        return word_art_raster(data, width, height)
    transparent = transparent or data.get('placement') or any((data.get(field) for field in TRANSFORM_FIELDS))
    image = Image.new('RGBA' if transparent else 'RGB', (width, height), (255, 255, 255, 0) if transparent else 'white')
    draw = ImageDraw.Draw(image)
    fill = data['color']
    label = data['label']
    if data['kind'] == 'shape':
        half_x, half_y = width // 2, height // 2
        bounds = 2, 2, width - 3, height - 3
        style = data['style']
        if style == 'ellipse':
            draw.ellipse(bounds, fill=fill)
            return png_bytes(image)
        if style == 'roundRect':
            draw.rounded_rectangle(bounds, radius=min(width, height) // 5, fill=fill)
            return png_bytes(image)
        if style == 'triangle':
            draw.polygon([(half_x, 2), (width - 3, height - 3), (2, height - 3)], fill=fill)
            return png_bytes(image)
        if style == 'rightArrow':
            draw.polygon([(2, height // 3), (half_x, height // 3), (half_x, 2), (width - 3, half_y), (half_x, height - 3), (half_x, 2 * height // 3), (2, 2 * height // 3)], fill=fill)
            return png_bytes(image)
        if style == 'line':
            draw.line((3, 3, width - 4, height - 4), fill=fill, width=4)
            return png_bytes(image)
        if style == 'textBox':
            draw.rectangle(bounds, outline=fill, width=3)
            size = max(10, min(30, int((width - 18) / max(1, len(label)) * 1.7)))
            font = ImageFont.truetype(str(FONT_PATH), size)
            draw.text((8, half_y), label, font=font, fill='#182233', anchor='lm')
            return png_bytes(image)
        draw.rectangle(bounds, fill=fill)
        return png_bytes(image)
    rows = data['rows']
    font = ImageFont.truetype(str(FONT_PATH), max(10, min(26, width // 28, height // 10)))
    low, high = min(0, *(value for _, value in rows)), max(0, *(value for _, value in rows))
    scale = high - low or 1
    left, right = width * 0.12, width * 0.95
    top, bottom = height * 0.2, height * 0.8
    origin = bottom - (bottom - top) * (-low / scale)
    draw.line((left, top, left, bottom), fill='#44515e', width=2)
    draw.line((left, origin, right, origin), fill='#44515e', width=2)
    draw.text((width // 2, max(2, height // 16)), label, font=font, fill='#182233', anchor='mt')
    step = (right - left) / len(rows)
    points = []
    for index, (name, value) in enumerate(rows):
        x, y = left + step * (index + 0.5), bottom - (value - low) / scale * (bottom - top)
        points.append((x, y))
        if data['style'] == 'column':
            draw.rectangle((x - step * 0.28, min(y, origin), x + step * 0.28, max(y, origin)), fill=fill)
        if index % max(1, math.ceil(len(rows) / 8)) == 0:
            short = name[:max(1, min(11, int(step / max(5, font.size * 0.55))))]
            draw.text((x, bottom + 5), short, font=font, fill='#182233', anchor='mt')
    if data['style'] == 'line':
        draw.line(points, fill=fill, width=5)
        for x, y in points:
            draw.ellipse((x - 5, y - 5, x + 5, y + 5), fill=fill)
    return png_bytes(image)

