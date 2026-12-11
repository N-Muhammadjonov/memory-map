# Copyright (c) 2026 Nurmuhammad Muhammadjonov. All rights reserved.
# Unauthorized copying, modification, redistribution or derivative works are prohibited
# except as permitted by applicable law, existing licenses or written authorization

'''Create portable 3D models with printable views in Word documents.'''

from __future__ import annotations
import base64
import binascii
import copy
import io
import json
import posixpath
import re
import struct
from fractions import Fraction
from xml.etree import ElementTree
from zipfile import BadZipFile, ZipFile
from academic_export import (INLINE_NS, OFFICE_REL_NS, inline_word_drawing)
from document_preview import (MARKUP_COMPATIBILITY, WORD_MODEL, word_model_fallback, xml_member)
from vault import VaultError
from word_objects import (DRAW_NS, EMU_PER_POINT, clean_label, element)
MODEL_NS = WORD_MODEL.split('}')[0][1:]
MODEL_REL = 'http://schemas.microsoft.com/office/2017/06/relationships/model3d'
MODEL_TYPE = 'model/gltf-binary'
MODEL_ANIMATION_NS = 'http://schemas.microsoft.com/office/drawing/2018/animation/model3d'
POSTER_EXT = 'urn:memorymap:drawing:3d-poster-frame'
MAX_MODEL_BYTES = 8388608
MAX_PREVIEW_BYTES = 1048576
ASSET_URI = re.compile('^data:(?:image/(?:png|jpeg|webp)|application/(?:gltf-buffer|octet-stream));base64,', re.I)
MODEL = f'{{{MODEL_NS}}}'
REL = f'{{{OFFICE_REL_NS}}}'

def binary_payload(value, maximum, name):
    if not isinstance(value, str) or len(value) > 4 * ((maximum + 2) // 3):
        raise VaultError(f'The {name} exceeds its file size limit.', 413)
    try:
        data = base64.b64decode(value, validate=True)
    except binascii.Error as error:
        raise VaultError(f'The {name} is damaged.', 415) from error
    if not data or len(data) > maximum:
        raise VaultError(f'Choose a valid {name} within the file size limit.', 415)
    return data

def validate_glb(data: bytes):
    try:
        magic, version, length, size, chunk = struct.unpack_from('<4sIII4s', data)
        if magic != b'glTF' or version != 2 or length != len(data) or chunk != b'JSON' or size > 2097152 or size % 4 or 20 + size > length:
            raise ValueError('Invalid GLB container')
        model = json.loads(data[20:20 + size].decode('utf-8'))
        if model['asset']['version'] != '2.0' or not model.get('meshes'):
            raise ValueError('No GLB v2 mesh')
        for asset in *model.get('buffers', ()), *model.get('images', ()):
            uri = asset.get('uri')
            if uri is not None and not (isinstance(uri, str) and ASSET_URI.match(uri)):
                raise ValueError('External model resource')
        offset = size + 20
        while offset < length:
            size, _ = struct.unpack_from('<I4s', data, offset)
            if size % 4:
                raise ValueError('Misaligned GLB chunk')
            offset += size + 8
        if offset != length:
            raise ValueError('Incomplete GLB chunk')
        return model
    except (struct.error, UnicodeDecodeError, ValueError, TypeError, AttributeError, KeyError, RecursionError) as error:
        raise VaultError('Choose a complete glTF 2.0 binary model with embedded resources.', 415) from error

def model_view(operation, model=None):
    if model is None:
        model = binary_payload(operation.get('model'), MAX_MODEL_BYTES, 'GLB model')
    definition = validate_glb(model)
    preview = binary_payload(operation.get('preview'), MAX_PREVIEW_BYTES, '3D preview')
    try:
        from PIL import Image
        with Image.open(io.BytesIO(preview)) as image:
            if image.format != 'PNG' or image.size != (480, 480):
                raise ValueError('3D preview size')
            raster = image.convert('RGBA')
            if raster.getchannel('A').getbbox() is None:
                raise ValueError('Empty 3D preview')
            sanitized = io.BytesIO()
            raster.save(sanitized, format='PNG')
    except (ImportError, OSError, ValueError) as error:
        raise VaultError('The 3D preview could not be opened.', 415) from error
    values = {}
    for key, low, high in (('pitch', -90, 90), ('yaw', -180, 180), ('zoom', 0.5, 1.5), ('size', 72, 432), ('radius', 1e-6, 100000)):
        value = operation.get(key)
        if type(value) not in (int, float) or not low <= value <= high:
            raise VaultError('Choose valid 3D view settings.')
        values[key] = float(value)
    center = operation.get('center')
    if not isinstance(center, list) or len(center) != 3 or not all(
        type(axis) in (int, float) and abs(axis) <= 100000 for axis in center
    ):
        raise VaultError('The 3D model dimensions are unsupported.')
    values['center'] = center
    title = operation.get('title')
    values['label'] = title.strip() if clean_label(title, 100) and title.strip() else '3D model'
    if (poster := operation.get('poster')) is not None:
        clips = definition.get('animations', [])
        if (not isinstance(poster, dict) or not isinstance(clips, list)
                or type(clip := poster.get('clip')) is not int or not 0 <= clip < len(clips)
                or type(frame := poster.get('frame')) is not int or not 0 <= frame <= 100000):
            raise VaultError('Choose an animation and a frame between 0% and 100%.')
        values['poster'] = {'clip': clip, 'frame': frame}
    return model, sanitized.getvalue(), values

def preview_model_record(alternate):
    fallback = word_model_fallback(alternate)
    if fallback is None:
        return
    model = next((node for choice in alternate.findall(MARKUP_COMPATIBILITY + 'Choice')
                 if (node := choice.find('.//' + WORD_MODEL)) is not None), None)
    raster = model.find(MODEL + 'raster')
    drawing = fallback.find(f'.//{{{INLINE_NS}}}inline')
    if raster is None or raster.get('rName') != 'Memory Map' or drawing is None:
        return
    try:
        record = drawing.find(f'{{{INLINE_NS}}}docPr')
        extent = drawing.find(f'{{{INLINE_NS}}}extent')
        camera = model.find(MODEL + 'camera')
        coordinates = camera.find(MODEL + 'pos')
        projection = camera.find(f'{MODEL}orthographic/{MODEL}sz')
        rotate = model.find(f'{MODEL}trans/{MODEL}rot')
        side = int(extent.get('cx')) / EMU_PER_POINT
        radius = int(coordinates.get('z')) / 144000000
        zoom = radius * 2.24 * int(projection.get('d')) / int(projection.get('n'))
        angles = {key: int(rotate.get(axis)) / 60000 for key, axis in (('pitch', 'ax'), ('yaw', 'ay'))}
        if not 72 <= side <= 432 or not 0.49 <= zoom <= 1.51:
            return None
        image = raster.find(MODEL + 'blip').get(REL + 'embed')
        blip = fallback.find(f'.//{{{DRAW_NS}}}blip')
        if not image or blip is None or blip.get(REL + 'embed') != image:
            return
        view = {**angles, 'zoom': round(100 * zoom)}
        poster = model.find(f"{MODEL}extLst/{{{DRAW_NS}}}ext[@uri='{POSTER_EXT}']/{{{MODEL_ANIMATION_NS}}}posterFrame")
        if poster is not None:
            clip, frame = int(poster.get('animId')), int(poster.get('frame', '0'))
            if 0 <= clip < 4294967296 and 0 <= frame <= 100000:
                view['poster'] = {'clip': clip, 'frame': frame}
        return {'id': int(record.get('id')), 'kind': 'model3d', 'label': record.get('descr') or '3D model', 'width': side, 'height': side, 'modelView': view, 'reference': model.get(REL + 'embed'), 'posterReference': image}
    except (AttributeError, TypeError, ValueError, ZeroDivisionError, OverflowError):
        return

def model_parts(archive, identifier):
    document = xml_member(archive, 'word/document.xml')
    records = [data for alternate in document.iter(MARKUP_COMPATIBILITY + 'AlternateContent')
         if (data := preview_model_record(alternate)) is not None
         if data['id'] == identifier]
    if len(records) != 1:
        raise VaultError('Choose a 3D model inserted in Memory Map.', 404)
    record = records[0]
    links = xml_member(archive, 'word/_rels/document.xml.rels')
    def resolve(reference, relation_type, extension):
        matches = [link for link in links if link.get('Id') == reference and link.get('Type') == relation_type
                   and link.get('TargetMode', '').lower() != 'external']
        if len(matches) != 1:
            raise VaultError('The model package is incomplete.', 422)
        target = posixpath.normpath(posixpath.join('word', matches[0].get('Target', '')))
        if not re.fullmatch(f'word/media/mm-[0-9a-f]{{32}}\\.{extension}', target) or target not in archive.namelist():
            raise VaultError('The model package is incomplete.', 422)
        return target

    model = resolve(record['reference'], MODEL_REL, 'glb')
    preview = resolve(record['posterReference'], OFFICE_REL_NS + '/image', 'png')
    if model[:-3] != preview[:-3] or not 0 < archive.getinfo(model).file_size <= MAX_MODEL_BYTES:
        raise VaultError('The model package is incomplete or too large.', 422)
    if sum((item.get('embed') == record['posterReference'] or item.get(REL + 'embed') == record['posterReference'] for item in document.iter())) != 2:
        raise VaultError('The 3D preview is shared by another drawing.', 409)
    return record, model, preview

def attached_word_model(content, identifier):
    try:
        with ZipFile(io.BytesIO(content)) as archive:
            _, member, _ = model_parts(archive, identifier)
            data = archive.read(member)
            validate_glb(data)
            return data
    except BadZipFile as error:
        raise VaultError('The DOCX file is damaged.', 422) from error

def word_model_drawing(view, number, image_id, model_id, word_namespace, rel_namespace):
    side = view['size']
    picture = inline_word_drawing(image_id, number, side, side, view['label'], word_namespace=word_namespace, rel_namespace=rel_namespace)
    drawing = copy.deepcopy(picture)
    graphic = drawing.find(f'.//{{{DRAW_NS}}}graphicData')
    graphic.clear()
    graphic.set('uri', MODEL_NS)
    record = element(graphic, MODEL_NS, 'model3d', {f'{{{rel_namespace}}}embed': model_id})
    props = element(record, MODEL_NS, 'spPr')
    transform = element(props, DRAW_NS, 'xfrm')
    dimension = str(round(side * EMU_PER_POINT))
    element(transform, DRAW_NS, 'off', {'x': '0', 'y': '0'})
    element(transform, DRAW_NS, 'ext', {'cx': dimension, 'cy': dimension})
    element(element(props, DRAW_NS, 'prstGeom', {'prst': 'rect'}), DRAW_NS, 'avLst')
    camera = element(record, MODEL_NS, 'camera')
    radius = view['radius']
    meter = 36000000
    element(camera, MODEL_NS, 'pos', {'x': '0', 'y': '0', 'z': str(round(radius * meter * 4))})
    element(camera, MODEL_NS, 'up', {'dx': '0', 'dy': str(meter), 'dz': '0'})
    element(camera, MODEL_NS, 'lookAt', {'x': '0', 'y': '0', 'z': '0'})
    ratio = Fraction(radius * 2.24 / view['zoom']).limit_denominator(10000000)
    element(element(camera, MODEL_NS, 'orthographic'), MODEL_NS, 'sz', {'n': str(ratio.numerator), 'd': str(ratio.denominator)})
    transform = element(record, MODEL_NS, 'trans')
    element(transform, MODEL_NS, 'meterPerModelUnit', {'n': '1', 'd': '1'})
    element(transform, MODEL_NS, 'preTrans', {key: str(round(-axis * meter)) for key, axis in zip(('dx', 'dy', 'dz'), view['center'])})
    element(transform, MODEL_NS, 'rot', {'ax': str(round(view['pitch'] * 60000)), 'ay': str(round(view['yaw'] * 60000)), 'az': '0'})
    raster = element(record, MODEL_NS, 'raster', {'rName': 'Memory Map', 'rVer': '53.0'})
    element(raster, MODEL_NS, 'blip', {f'{{{rel_namespace}}}embed': image_id})
    if (poster := view.get('poster')):
        extensions = element(record, MODEL_NS, 'extLst')
        extension = element(extensions, DRAW_NS, 'ext', {'uri': POSTER_EXT})
        element(extension, MODEL_ANIMATION_NS, 'posterFrame', {'animId': str(poster['clip']), 'frame': str(poster['frame'])})
    element(record, MODEL_NS, 'objViewport', {'viewportSz': dimension})
    ambient = element(record, MODEL_NS, 'ambientLight')
    element(element(ambient, MODEL_NS, 'clr'), DRAW_NS, 'srgbClr', {'val': 'FFFFFF'})
    element(ambient, MODEL_NS, 'illuminance', {'n': '1', 'd': '1'})
    alternate = ElementTree.Element(MARKUP_COMPATIBILITY + 'AlternateContent')
    ElementTree.SubElement(alternate, MARKUP_COMPATIBILITY + 'Choice', {'Requires': 'am3d', 'xmlns:am3d': MODEL_NS}).append(drawing)
    ElementTree.SubElement(alternate, MARKUP_COMPATIBILITY + 'Fallback').append(picture)
    return alternate

