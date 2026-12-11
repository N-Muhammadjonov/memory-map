# Copyright (c) 2026 Nurmuhammad Muhammadjonov. All rights reserved.
# Unauthorized copying, modification, redistribution or derivative works are prohibited
# except as permitted by applicable law, existing licenses or written authorization

"""Offline OCR for image-only pages, in the scan's original coordinates."""

import csv
import io
import math
import shutil
import subprocess
import sys
from collections import defaultdict
from statistics import median_low
from vault import VaultError

def text_boxes(image):
    buffer = io.BytesIO()
    image.save(buffer, format='PNG')
    if sys.platform == 'darwin':
        return vision_boxes(buffer.getvalue(), image.size)
    return tesseract_boxes(buffer.getvalue())

def vision_boxes(png, size):
    try:
        import Vision
        from Foundation import NSData
        request = Vision.VNRecognizeTextRequest.alloc().init()
        request.setRecognitionLevel_(Vision.VNRequestTextRecognitionLevelAccurate)
        request.setUsesLanguageCorrection_(False)
        if hasattr(request, 'setAutomaticallyDetectsLanguage_'):
            request.setAutomaticallyDetectsLanguage_(True)
        source = NSData.dataWithBytes_length_(png, len(png))
        handler = Vision.VNImageRequestHandler.alloc().initWithData_options_(source, {})
        success, _ = handler.performRequests_error_([request], None)
        if not success:
            raise VaultError('macOS could not recognize the scanned page.', 422)
        width, height = size
        boxes = []
        for observation in request.results() or []:
            candidates = observation.topCandidates_(1)
            if not candidates or candidates[0].confidence() < 0.45:
                continue
            rectangle = observation.boundingBox()
            x, y = rectangle.origin
            w, h = rectangle.size
            boxes.append((str(candidates[0].string()), (round(x * width), round((1 - y - h) * height), round((x + w) * width), round((1 - y) * height))))
        return boxes
    except (ImportError, AttributeError, TypeError) as error:
        raise VaultError('Offline scan recognition is unavailable in this macOS build.', 415) from error

def tesseract_boxes(png):
    executable = shutil.which('tesseract')
    if executable is None:
        raise VaultError('Scan recognition requires the local Tesseract OCR engine on this platform.', 415)
    try:
        output = subprocess.run([executable, 'stdin', 'stdout', '--psm', '3', 'tsv'], input=png, capture_output=True, check=True, timeout=30)
    except (OSError, subprocess.SubprocessError) as error:
        raise VaultError('The local OCR engine could not recognize this page.', 422) from error
    lines = defaultdict(list)
    try:
        for word in csv.DictReader(io.StringIO(output.stdout.decode('utf-8')), delimiter='\t', quoting=csv.QUOTE_NONE):
            text = word['text'].strip()
            if word['level'] != '5' or not text or float(word['conf']) < 35:
                continue
            key = tuple(word[field] for field in ('block_num', 'par_num', 'line_num'))
            left, top, width, height = (int(word[field]) for field in ('left', 'top', 'width', 'height'))
            lines[key].append((text, left, top, left + width, top + height))
    except (KeyError, ValueError, AttributeError) as error:
        raise VaultError('The local OCR engine returned unreadable page coordinates.', 422) from error
    return [(' '.join((word[0] for word in words)), (min((word[1] for word in words)), min((word[2] for word in words)), max((word[3] for word in words)), max((word[4] for word in words)))) for words in lines.values()]

def solid_surroundings(image, box):
    '''Only erase lines with a sufficiently uniform paper colour around them.'''

    left, top, right, bottom = box
    horizontal = max(1, (right - left) // 45)
    vertical = max(1, (bottom - top) // 15)
    pixels = image.load()
    border = [pixels[x, y] for x in range(left, right, horizontal) for y in (top, bottom - 1)]
    border += [pixels[x, y] for y in range(top, bottom, vertical) for x in (left, right - 1)]
    color = tuple((median_low(channel) for channel in zip(*border)))
    if sum((max((abs(a - b) for a, b in zip(pixel, color))) > 29 for pixel in border)) <= 0.12 * len(border):
        return color

def recognized_lines(image):
    region = image.copy()
    region.thumbnail((2100, 2800))
    sx, sy = image.width / region.width, image.height / region.height
    normalized = []
    for text, (left, top, right, bottom) in text_boxes(region):
        text = ' '.join(text.split())
        if not text or len(text) > 4000 or right <= left or bottom <= top:
            continue
        pad = max(2, round((bottom - top) * 0.13))
        box = max(0, math.floor((left - pad) * sx)), max(0, math.floor((top - pad) * sy)), min(image.width, math.ceil((right + pad) * sx)), min(image.height, math.ceil((bottom + pad) * sy))
        if box[2] <= box[0] or box[3] <= box[1]:
            continue
        color = solid_surroundings(image, box)
        if color is None:
            continue
        normalized.append((text, box, color, (left * sx, top * sy, right * sx, bottom * sy)))
    return sorted(normalized, key=(lambda line: (line[1][1], line[1][0], line[0])))

