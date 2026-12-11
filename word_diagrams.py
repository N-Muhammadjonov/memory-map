# Copyright (c) 2026 Nurmuhammad Muhammadjonov. All rights reserved.
# Unauthorized copying, modification, redistribution or derivative works are prohibited
# except as permitted by applicable law, existing licenses or written authorization

'''Store editable SmartArt diagram models and their cached DrawingML layouts.'''

from __future__ import annotations
import math
import posixpath
import re
from uuid import (NAMESPACE_URL, uuid4, uuid5)
from xml.etree import ElementTree as ET
from academic_export import OFFICE_REL_NS
from vault import VaultError
from word_objects import (DRAW_NS, EMU_PER_POINT, FONT_PATH, clean_label, dimensions, element, emu_pair, png_bytes, xml_bytes)
DGM_NS = 'http://schemas.openxmlformats.org/drawingml/2006/diagram'
DSP_NS = 'http://schemas.microsoft.com/office/drawing/2008/diagram'
DRAWING_REL = 'http://schemas.microsoft.com/office/2007/relationships/diagramDrawing'
DIAGRAM_URI = 'urn:memory-map:smartart:'
LAYOUTS = {'process': 'Process', 'hierarchy': 'Hierarchy', 'cycle': 'Cycle'}
MAX_NODES = 8
MIN_WIDTH, MIN_HEIGHT = 170, 92
DGM = f'{{{DGM_NS}}}'
DRAW = f'{{{DRAW_NS}}}'
REL = f'{{{OFFICE_REL_NS}}}'
DIAGRAM_PARTS = {'data': (OFFICE_REL_NS + '/diagramData', 'application/vnd.openxmlformats-officedocument.drawingml.diagramData+xml'), 'layout': (OFFICE_REL_NS + '/diagramLayout', 'application/vnd.openxmlformats-officedocument.drawingml.diagramLayout+xml'), 'style': (OFFICE_REL_NS + '/diagramQuickStyle', 'application/vnd.openxmlformats-officedocument.drawingml.diagramStyle+xml'), 'colors': (OFFICE_REL_NS + '/diagramColors', 'application/vnd.openxmlformats-officedocument.drawingml.diagramColors+xml'), 'drawing': (DRAWING_REL, 'application/vnd.ms-office.drawingml.diagramDrawing+xml')}
REL_FIELDS = {'data': 'dm', 'layout': 'lo', 'style': 'qs', 'colors': 'cs'}
ACCENT_SHIFT = (0, 0.12, 0.24, 0.09, 0.18, 0.3, 0.16, 0.28)

def validate_nodes(style, value):
    if not isinstance(value, list) or not 2 <= len(value) <= MAX_NODES:
        raise VaultError('Add between 2 and 8 diagram nodes.')
    nodes, identities = [], set()
    for index, item in enumerate(value):
        if not isinstance(item, dict):
            raise VaultError('Enter a label for each diagram node.')
        label, identifier = item.get('label'), item.get('id')
        if not (clean_label(label, 64) and label.strip()):
            raise VaultError('Enter a diagram label of 1 to 64 characters for each node.')
        if identifier is None:
            identifier = uuid4().hex
        if not isinstance(identifier, str) or not re.fullmatch('[0-9a-f]{32}', identifier) or identifier in identities:
            raise VaultError('The diagram contains duplicate or invalid node IDs.')
        identities.add(identifier)
        depth = item.get('depth', int(index > 0 and style == 'hierarchy'))
        if style != 'hierarchy':
            depth = 0
        if (type(depth) is not int or (index == 0 and depth != 0)
                or (style == 'hierarchy' and index > 0 and not 1 <= depth <= min(2, nodes[-1]['depth'] + 1))):
            raise VaultError('Keep one hierarchy root and indent each child at most one level at a time.')
        nodes.append({'id': identifier, 'label': label.strip(), 'depth': depth})
        continue
    return nodes

def diagram_path(token, key):
    return f'word/diagrams/mm-{token}-{key}.xml'

def guid(value):
    return '{' + str(uuid5(NAMESPACE_URL, value)).upper() + '}'

def node_guid(identifier):
    return '{' + '-'.join((identifier[:8], identifier[8:12], identifier[12:16], identifier[16:20], identifier[20:])).upper() + '}'

def diagram_tree(nodes):
    parents, children, stack = [], [[] for _ in nodes], []
    for index, node in enumerate(nodes):
        depth = node['depth']
        del stack[depth:]
        parent = stack[-1] if stack else None
        parents.append(parent)
        if parent is not None:
            children[parent].append(index)
        stack.append(index)
    return parents, children

def palette(base, index):
    shade = ACCENT_SHIFT[index]
    return tuple((round(channel * (1 - shade) + 255 * shade) for channel in bytes.fromhex(base[1:])))

def hex_color(rgb):
    return bytes(rgb).hex().upper()

def ink_color(rgb):
    return (19, 34, 57) if sum((channel * factor for channel, factor in zip(rgb, (0.213, 0.715, 0.072)))) >= 153 else (255, 255, 255)

def diagram_geometry(data):
    '''Return the same point-space nodes and connectors for the DOCX cache and previews.'''

    nodes, style = data['nodes'], data['style']
    width, height = data['width'], data['height']
    count = len(nodes)
    inset = 9
    if style == 'hierarchy':
        parents, children = diagram_tree(nodes)
        weights = [1] * count
        for index in reversed(range(count)):
            if children[index]:
                weights[index] = sum((weights[child] for child in children[index]))
        levels = max((node['depth'] for node in nodes)) + 1
        step = (height - 2 * inset) / levels
        box_h = min(49, step * 0.63)
        box_w = min(width * 0.45, (width - 2 * inset) / weights[0] - 9)
        intervals = {0: (inset, width - inset)}
        boxes = []
        for index, node in enumerate(nodes):
            left, right = intervals[index]
            cx = (left + right) / 2
            boxes.append((cx - box_w / 2, inset + step * (node['depth'] + 0.5) - box_h / 2, box_w, box_h))
            start = left
            for child in children[index]:
                end = start + (right - left) * weights[child] / weights[index]
                intervals[child] = start, end
                start = end
        edges = []
        for index, parent in enumerate(parents):
            if parent is not None:
                ax, ay, aw, ah = boxes[parent]
                bx, by, bw, _ = boxes[index]
                first, last = ax + aw / 2, bx + bw / 2
                middle = (ay + ah + by) / 2
                edges.append([(first, ay + ah), (first, middle), (last, middle), (last, by)])
        return boxes, edges
    if style == 'cycle':
        box_w = min(95, (width - 2 * inset) / (3 if count < 5 else 4.25))
        box_h = min(48, (height - 2 * inset) / (3 if count < 5 else 4.25))
        radius_x = (width - 2 * inset - box_w) / 2
        radius_y = (height - 2 * inset - box_h) / 2
        boxes = []
        for index in range(count):
            angle = -math.pi / 2 + math.tau * index / count
            cx, cy = width / 2 + radius_x * math.cos(angle), height / 2 + radius_y * math.sin(angle)
            boxes.append((cx - box_w / 2, cy - box_h / 2, box_w, box_h))
        targets = [boxes[(index + 1) % count] for index in range(count)]
    else:
        step = (width - 2 * inset) / count
        box_w, box_h = step - 12, min(76, height * 0.61)
        boxes = [(inset + step * index + 6, (height - box_h) / 2, box_w, box_h) for index in range(count)]
        targets = boxes[1:]
    edges = []
    for start, end in zip(boxes, targets):
        ax, ay, aw, ah = start
        bx, by, bw, bh = end
        x, y = ax + aw / 2, ay + ah / 2
        goal_x, goal_y = bx + bw / 2, by + bh / 2
        dx, dy = goal_x - x, goal_y - y
        length = math.hypot(dx, dy)
        leave = 1 / max(abs(dx) / (aw / 2), abs(dy) / (ah / 2)) + 2 / length
        arrive = 1 - 1 / max(abs(dx) / (bw / 2), abs(dy) / (bh / 2)) - 2 / length
        if arrive > leave:
            edges.append([(x + dx * leave, y + dy * leave), (x + dx * arrive, y + dy * arrive)])
    return boxes, edges

def split_label(label, font, max_width):
    lines = []
    for word in label.split():
        candidate = f'{lines[-1]} {word}' if lines else word
        if lines and font.getlength(candidate) <= max_width:
            lines[-1] = candidate
            continue
        while font.getlength(word) > max_width and len(word) > 1:
            count = max(1, int(len(word) * max_width / font.getlength(word)))
            while count > 1 and font.getlength(word[:count]) > max_width:
                count -= 1
            lines.append(word[:count])
            word = word[count:]
        if not word:
            continue
        lines.append(word)
        continue
    return lines

def formatted_labels(data, boxes):
    try:
        from PIL import ImageFont
    except ImportError as error:
        raise VaultError('SmartArt rendering is available in the desktop app.', 415) from error
    path = FONT_PATH.with_name('LiberationSans-Bold.ttf')
    fonts = {}
    for node, (_, _, width, height) in zip(data['nodes'], boxes, strict=True):
        if width < 17 or height < 14:
            raise VaultError('Increase the diagram dimensions to fit its nodes.')
        for size in range(15, 4, -1):
            if size not in fonts:
                fonts[size] = ImageFont.truetype(str(path), size * 3)
            lines = split_label(node['label'], fonts[size], max(6, width - 9) * 3)
            if len(lines) * size * 1.2 <= height - 6 and all(fonts[size].getlength(line) <= (width - 5) * 3 for line in lines):
                yield size, lines
                break
        else:
            raise VaultError('Increase the diagram dimensions or shorten its longest node label.')

def diagram_text(node, namespace, tag, label, size=15, color='FFFFFF'):
    body = element(node, namespace, tag)
    element(body, DRAW_NS, 'bodyPr', {'anchor': 'ctr', 'wrap': 'none', 'lIns': '25400', 'rIns': '25400', 'tIns': '25400', 'bIns': '25400'})
    element(body, DRAW_NS, 'lstStyle')
    for line in label:
        paragraph = element(body, DRAW_NS, 'p')
        element(paragraph, DRAW_NS, 'pPr', {'algn': 'ctr'})
        run = element(paragraph, DRAW_NS, 'r')
        properties = element(run, DRAW_NS, 'rPr', {'sz': str(size * 100), 'b': '1'})
        element(element(properties, DRAW_NS, 'solidFill'), DRAW_NS, 'srgbClr', {'val': color})
        element(properties, DRAW_NS, 'latin', {'typeface': 'Arial'})
        element(run, DRAW_NS, 't', text=line)
    return body

def diagram_drawing(data, boxes, edges, styles, ids):
    drawing = ET.Element(f'{{{DSP_NS}}}drawing')
    tree = element(drawing, DSP_NS, 'spTree')
    element(tree, DSP_NS, 'nvGrpSpPr')
    element(tree, DSP_NS, 'grpSpPr')
    def shape(number, model, label, x, y, width, height, preset, flip=None):
        node = element(tree, DSP_NS, 'sp', {'modelId': model})
        record = element(node, DSP_NS, 'nvSpPr')
        element(record, DSP_NS, 'cNvPr', {'id': str(number), 'name': label})
        element(record, DSP_NS, 'cNvSpPr')
        prop = element(node, DSP_NS, 'spPr')
        trans = element(prop, DRAW_NS, 'xfrm', flip)
        element(trans, DRAW_NS, 'off', {'x': str(round(x * EMU_PER_POINT)), 'y': str(round(y * EMU_PER_POINT))})
        element(trans, DRAW_NS, 'ext', dimensions({'width': width, 'height': height}))
        geometry = element(prop, DRAW_NS, 'prstGeom', {'prst': preset})
        element(geometry, DRAW_NS, 'avLst')
        return node, prop

    number = 0
    for index, path in enumerate(edges):
        connector_ids = ids['connectors'].get(index, ())
        for segment, ((x, y), (to_x, to_y)) in enumerate(zip(path, path[1:])):
            if math.hypot(to_x - x, to_y - y) < 0.1:
                continue
            number += 1
            flip = {key: '1' for key, backward in (('flipH', to_x < x), ('flipV', to_y < y)) if backward}
            model = connector_ids[segment] if segment < len(connector_ids) else guid(f'{ids['root']}:extra:{number}')
            _, props = shape(number, model, 'Connector', min(x, to_x), min(y, to_y),
                             abs(to_x - x), abs(to_y - y), 'line', flip)
            line = element(props, DRAW_NS, 'ln', {'w': '19050'})
            element(element(line, DRAW_NS, 'solidFill'), DRAW_NS, 'srgbClr', {'val': '68788C'})
            if data['style'] != 'hierarchy' and segment == len(path) - 2:
                element(line, DRAW_NS, 'tailEnd', {'type': 'triangle'})
    for index, ((x, y, width, height), (size, lines)) in enumerate(zip(boxes, styles, strict=True)):
        fill = palette(data['color'], index)
        node, props = shape(number + index + 1, ids['presentation'][index], data['nodes'][index]['label'], x, y, width, height, 'roundRect')
        element(element(props, DRAW_NS, 'solidFill'), DRAW_NS, 'srgbClr', {'val': hex_color(fill)})
        element(element(props, DRAW_NS, 'ln'), DRAW_NS, 'noFill')
        diagram_text(node, DSP_NS, 'txBody', lines, size, hex_color(ink_color(fill)))
    return drawing

def diagram_parts(data, token, cache_relationship):
    nodes = data['nodes']
    identity = DIAGRAM_URI + data['style']
    model = ET.Element(DGM + 'dataModel')
    points, connections = element(model, DGM_NS, 'ptLst'), element(model, DGM_NS, 'cxnLst')
    root_id, presentation_root = guid(token + ':root'), guid(token + ':root-presentation')
    parents, _ = diagram_tree(nodes)
    ids = {'root': root_id, 'presentation': [guid(token + ':presentation:' + node['id']) for node in nodes], 'connectors': {}}
    if {node_guid(node['id']) for node in nodes} & {root_id, presentation_root, *ids['presentation']}:
        raise VaultError('The diagram contains a reserved node ID.')
    boxes, edges = diagram_geometry(data)
    def point(model_id, point_type=None, props=None):
        item = element(points, DGM_NS, 'pt', {'modelId': model_id, **({'type': point_type} if point_type else {})})
        if props:
            element(item, DGM_NS, 'prSet', props)
        return item

    def connect(name, kind, source, target, index=0):
        return element(connections, DGM_NS, 'cxn', {'modelId': guid(token + ':connection:' + name), 'type': kind, 'srcId': source, 'destId': target, 'srcOrd': str(index), 'destOrd': '0'})

    point(root_id, 'doc', {'loTypeId': identity, 'qsTypeId': identity, 'csTypeId': identity})
    point(presentation_root, 'pres', {'presAssocID': root_id, 'presName': 'diagram'})
    connect('root-presentation', 'presOf', root_id, presentation_root)
    positions = {}
    for index, (node, parent) in enumerate(zip(nodes, parents, strict=True)):
        node_id = node_guid(node['id'])
        drawing_id = ids['presentation'][index]
        diagram_text(point(node_id), DGM_NS, 't', [node['label']], color='FFFFFF')
        point(drawing_id, 'pres', {'presAssocID': node_id, 'presName': 'item', 'presStyleLbl': 'item'})
        root_parent = root_id if parent is None else node_guid(nodes[parent]['id'])
        drawing_parent = presentation_root if parent is None else ids['presentation'][parent]
        order = positions.get(parent, 0)
        positions[parent] = order + 1
        connect('node-' + node['id'], 'parOf', root_parent, node_id, order)
        connect('model-' + node['id'], 'presOf', node_id, drawing_id)
        connect('display-' + node['id'], 'presParOf', drawing_parent, drawing_id, order)
    for index, path in enumerate(edges):
        connector_ids = [guid(f'{token}:connector:{index}:{segment}') for segment in range(len(path) - 1)]
        ids['connectors'][index] = connector_ids
        for connector in connector_ids:
            point(connector, 'pres', {'presAssocID': root_id, 'presName': 'connector'})
    element(model, DGM_NS, 'bg')
    element(model, DGM_NS, 'whole')
    ext = element(element(model, DGM_NS, 'extLst'), DRAW_NS, 'ext', {'uri': DSP_NS})
    element(ext, DSP_NS, 'dataModelExt', {'relId': cache_relationship, 'minVer': DSP_NS})
    layout = ET.Element(DGM + 'layoutDef', {'uniqueId': identity, 'minVer': DSP_NS})
    element(layout, DGM_NS, 'title', {'val': LAYOUTS[data['style']]})
    top = element(layout, DGM_NS, 'layoutNode', {'name': 'diagram'})
    element(top, DGM_NS, 'alg', {'type': {'process': 'lin', 'cycle': 'cycle', 'hierarchy': 'hierRoot'}[data['style']]})
    element(top, DGM_NS, 'presOf', {'axis': 'self'})
    each = element(top, DGM_NS, 'forEach', {'axis': 'des' if data['style'] == 'hierarchy' else 'ch', 'ptType': 'node'})
    item = element(each, DGM_NS, 'layoutNode', {'name': 'item', 'styleLbl': 'item'})
    element(item, DGM_NS, 'alg', {'type': 'tx'})
    element(item, DGM_NS, 'shape', {'type': 'roundRect'})
    element(item, DGM_NS, 'presOf', {'axis': 'self'})
    quick = ET.Element(DGM + 'styleDef', {'uniqueId': identity})
    element(quick, DGM_NS, 'title', {'val': LAYOUTS[data['style']]})
    element(quick, DGM_NS, 'styleLbl', {'name': 'item'})
    colors = ET.Element(DGM + 'colorsDef', {'uniqueId': identity})
    element(colors, DGM_NS, 'title', {'val': LAYOUTS[data['style']]})
    style = element(colors, DGM_NS, 'styleLbl', {'name': 'item'})
    fill = element(style, DGM_NS, 'fillClrLst', {'meth': 'repeat', 'hueDir': 'cw'})
    for index in range(len(nodes)):
        element(fill, DRAW_NS, 'srgbClr', {'val': hex_color(palette(data['color'], index))})
    cached = diagram_drawing(data, boxes, edges, list(formatted_labels(data, boxes)), ids)
    return {diagram_path(token, key): xml_bytes(part) for key, part in (('data', model), ('layout', layout), ('style', quick), ('colors', colors), ('drawing', cached))}

def stored_diagram(identifiers, relationships):
    '''Resolve the five same-package parts of a Memory Map diagram.'''

    found = {}
    token = None
    for key, attr in REL_FIELDS.items():
        ident = identifiers.get(REL + attr)
        relation = relationships.get(ident)
        if relation is None or relation.get('Type') != DIAGRAM_PARTS[key][0] or relation.get('TargetMode', '').lower() == 'external':
            return
        path = posixpath.normpath(posixpath.join('word', relation.get('Target', '')))
        match = re.fullmatch(f'word/diagrams/mm-([0-9a-f]{{32}})-{key}\\.xml', path)
        if not match or (token is not None and token != match[1]):
            return None
        token = match[1]
        found[key] = ident, path
    cache = [relation for relation in relationships.values() if relation.get('Type') == DRAWING_REL
             and relation.get('TargetMode', '').lower() != 'external'
             and posixpath.normpath(posixpath.join('word', relation.get('Target', ''))) == diagram_path(token, 'drawing')]
    if len(cache) != 1 or not cache[0].get('Id'):
        return
    found['drawing'] = cache[0].get('Id'), diagram_path(token, 'drawing')
    return token, found

def read_diagram(identifiers, relationships, load_part, size):
    resolved = stored_diagram(identifiers, relationships)
    if not resolved:
        return
    _, entries = resolved
    model = load_part(entries['data'][1])
    layout = load_part(entries['layout'][1])
    colors = load_part(entries['colors'][1])
    layout_id = layout.get('uniqueId', '')
    style = layout_id.removeprefix(DIAGRAM_URI)
    cached = model.find(f'{DGM}extLst/{DRAW}ext/{{{DSP_NS}}}dataModelExt')
    if layout_id != DIAGRAM_URI + style or style not in LAYOUTS or cached is None or cached.get('relId') != entries['drawing'][0]:
        return
    width, height = emu_pair(size, ('cx', 'cy'))
    if not MIN_WIDTH <= width <= 450 or not MIN_HEIGHT <= height <= 450:
        return None
    pts = model.find(DGM + 'ptLst')
    root = pts.find(f"{DGM}pt[@type='doc']")
    labels = {point.get('modelId'): ''.join((node.text or '' for node in point.findall(f'{DGM}t//{DRAW}t'))) 
              for point in pts.findall(DGM + 'pt') if point.get('type', 'node') == 'node'}
    links = {}
    for connection in model.findall(f"{DGM}cxnLst/{DGM}cxn[@type='parOf']"):
        order = connection.get('srcOrd', '')
        if not re.fullmatch('\\d{1,2}', order):
            return
        links.setdefault(connection.get('srcId'), []).append((int(order), connection.get('destId')))
    seen, nodes = set(), []
    def walk(parent, depth):
        for _, ident in sorted(links.get(parent, ()), key=(lambda entry: entry[0])):
            if ident in seen or ident not in labels or depth > 2 or len(seen) >= MAX_NODES:
                raise ValueError('Invalid SmartArt data tree')
            seen.add(ident)
            nodes.append({'id': ident.strip('{}').replace('-', '').lower(), 'label': labels[ident], 'depth': depth})
            walk(ident, depth + 1)

    walk(root.get('modelId'), 0)
    if len(seen) != len(labels):
        return
    accent = colors.find(f'{DGM}styleLbl/{DGM}fillClrLst/{DRAW}srgbClr').get('val', '')
    if not re.fullmatch('[0-9a-fA-F]{6}', accent):
        return
    return {'kind': 'diagram', 'style': style, 'color': '#' + accent.lower(), 'width': width, 'height': height, 'nodes': validate_nodes(style, nodes)}

def raster_diagram(data, transparent=False):
    from PIL import (Image, ImageDraw, ImageFont)
    width, height = round(data['width'] * 3), round(data['height'] * 3)
    image = Image.new('RGBA', (width, height), (0, 0, 0, 0) if transparent else 'white')
    pen = ImageDraw.Draw(image)
    boxes, paths = diagram_geometry(data)
    for path in paths:
        pen.line([(x * 3, y * 3) for x, y in path], fill='#68788c', width=5, joint='curve')
        if data['style'] != 'hierarchy':
            (x, y), (end_x, end_y) = path[-2:]
            angle = math.atan2(end_y - y, end_x - x)
            sides = [(end_x - 4.8 * math.cos(angle + offset), end_y - 4.8 * math.sin(angle + offset)) for offset in (-0.55, 0.55)]
            pen.polygon([(end_x * 3, end_y * 3), *((a * 3, b * 3) for a, b in sides)], fill='#68788c')
    for index, ((x, y, w, h), (size, lines)) in enumerate(zip(boxes, formatted_labels(data, boxes), strict=True)):
        fill = palette(data['color'], index)
        pen.rounded_rectangle((x * 3, y * 3, (x + w) * 3, (y + h) * 3), radius=min(w, h) / 3, fill=fill)
        font = ImageFont.truetype(str(FONT_PATH.with_name('LiberationSans-Bold.ttf')), size * 3)
        step = size * 3 * 1.2
        center = (y + h / 2) * 3
        for row, label in enumerate(lines):
            pen.text(((x + w / 2) * 3, center + step * (row - (len(lines) - 1) / 2)), label, font=font, fill=ink_color(fill), anchor='mm')
    return png_bytes(image)

