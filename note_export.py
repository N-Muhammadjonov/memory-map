# Copyright (c) 2026 Nurmuhammad Muhammadjonov. All rights reserved.
# Unauthorized copying, modification, redistribution or derivative works are prohibited
# except as permitted by applicable law, existing licenses or written authorization

'''Build portable note documents, resolving attachments at their saved anchors.'''

from __future__ import annotations
import base64
import ctypes
import io
import math
import re
from contextlib import closing
from functools import lru_cache
from pathlib import Path
from document_preview import (OFFICE_FORMATS, office_image, preview_office)
from vault import VaultError
ANCHOR = re.compile('!?\\[([^\\]\\r\\n]*)\\]\\(attachment:([a-f0-9]{32})(?: \\"Mind map\\")?\\)')
FRONTMATTER = re.compile('^---\\r?\\n[\\s\\S]*?\\r?\\n---\\r?\\n*')
TABLE_RULE = re.compile(':?-{3,}:?')
RASTER = {'.bmp', '.gif', '.jpg', '.png', '.tif', '.avif', '.jpeg', '.tiff', '.webp'}
HYPHENATED_WORD = re.compile('([^\\w]*)([^\\W\\d_]{5,64})([^\\w]*)\\Z')
INLINE = re.compile('(?P<size><span data-mm-size="(?P<points>\\d{1,2})">(?P<sized>.*?)</span>)|(?P<color><span data-mm-color="(?P<ink>#[0-9a-fA-F]{6})">(?P<colored>.*?)</span>)|(?P<marker><mark data-mm-hl="(?P<tone>yellow|green|blue|pink)">(?P<marked>.*?)</mark>)|\\*\\*(?P<bold>.+?)\\*\\*|\\*(?P<italic>.+?)\\*|~~(?P<strike>.+?)~~|==(?P<highlight>.+?)==|`(?P<mono>[^`]+)`|\\[\\[(?P<wiki>[^\\]]+)\\]\\]|\\[(?P<link>[^\\]]+)\\]\\((?P<destination>[^)]*)\\)')

def inline_runs(text, style=None):
    style = {} if style is None else style
    offset = 0
    for match in INLINE.finditer(text):
        if match.start() > offset:
            yield {'text': text[offset:match.start()], **style}
        if match['sized']:
            yield from inline_runs(match['sized'], {**style, 'size': max(6, int(match['points']))})
        elif match['colored']:
            yield from inline_runs(match['colored'], {**style, 'color': match['ink']})
        elif match['marked']:
            yield from inline_runs(match['marked'], {**style, 'highlight': match['tone']})
        elif match['wiki'] or match['link']:
            label = match['link'] or match['wiki'].split('|')[-1]
            yield from inline_runs(label, {**style, 'color': '#215cab', 'underline': True})
        elif match['mono']:
            yield {'text': match['mono'], **style, 'font': 'Courier New'}
        else:
            key = match.lastgroup
            value = 'yellow' if key == 'highlight' else True
            yield from inline_runs(match[key], {**style, key: value})
        offset = match.end()
        continue
    if offset < len(text):
        yield {'text': text[offset:], **style}

def note_export_blocks(note):
    yield {'text': note.title, 'level': 1, 'runs': [{'text': note.title, 'bold': True, 'size': 22}]}
    if note.tags:
        yield {'text': 'Tags: ' + ', '.join((f'#{tag}' for tag in note.tags))}
    lines = FRONTMATTER.sub('', note.body, count=1).splitlines()
    index = 0
    code = False
    while index < len(lines):
        line = lines[index]
        index += 1
        if re.match('^ {0,3}(?:`{3,}|~{3,})', line):
            code = not code
        elif code:
            yield {'text': line, 'runs': [{'text': line, 'font': 'Courier New', 'size': 9.5}]}
        elif (anchor := ANCHOR.fullmatch(line.strip())):
            yield {'attachment': anchor[2], 'text': anchor[1]}
        elif line.lstrip().startswith('|') and index < len(lines) and is_table_rule(lines[index]):
            rows = [table_cells(line)]
            index += 1
            while index < len(lines) and lines[index].lstrip().startswith('|'):
                rows.append(table_cells(lines[index]))
                index += 1
            yield {'rows': rows}
        elif line.strip():
            heading = re.match('^(#{1,6})\\s+(.*)$', line)
            level = len(heading[1]) if heading else 0
            text = heading[2] if heading else re.sub('^\\s*[-+*]\\s+', '• ', line)
            yield {'text': text, 'level': level}

def table_cells(line):
    return [cell.replace('\\|', '|').strip() for cell in re.split('(?<!\\\\)\\|', line.strip().strip('|'))]

def is_table_rule(line):
    cells = table_cells(line)
    return all((TABLE_RULE.fullmatch(cell) for cell in cells))

def resolved_attachment(block, resolve):
    if resolve is None:
        return
    try:
        return resolve(block['attachment'])
    except VaultError as error:
        if error.status not in (404, 423):
            raise

def document_blocks(name, data, *, complete_word=False):
    print_word = complete_word and Path(name).suffix.lower() in {'.docm', '.docx'}
    def resolve_images(block):
        if isinstance(block, list):
            return [resolve_images(item) for item in block]
        if not isinstance(block, dict):
            return block
        if (ref := block.get('imageRef')):
            mime, original = office_image(name, data, ref)
            return {**block, 'image': f'data:{mime};base64,' + base64.b64encode(original).decode('ascii')}
        return {key: resolve_images(value) for key, value in block.items()}

    for section in preview_office(name, data, detailed=True, image_refs=True, complete_word=complete_word)['sections']:
        if section.get('title'):
            yield {'text': section['title'], 'level': 2}
        if 'blocks' in section:
            sheets = section.get('sheets', [])
            starts = {sheet['start']: sheet for sheet in sheets}
            for index, block in enumerate(section['blocks']):
                if (sheet := starts.get(index)) and index and not sheet['continuous']:
                    yield {'layout': {'pageBreak': True, 'sectionBreak': sheet.get('sectionBreak')}}
                if index == 0 or sheet:
                    layout = sheet['layout'] if sheet else section.get('layout', {})
                    if print_word:
                        yield {'wordSection': layout, 'firstSection': index == 0}
                    elif 'pageMarks' in layout:
                        yield {'pageMarks': layout['pageMarks']}
                yield resolve_images(block)
            continue
        elif 'rows' in section:
            yield {'rows': section['rows']}
        elif section.get('text'):
            yield from ({'text': line} for line in section['text'].splitlines() if line.strip())

def image_data(uri):
    return base64.b64decode(uri.split(',', 1)[1], validate=True)

def raster_image(data, *, transparent=False):
    from PIL import Image, ImageOps
    try:
        with Image.open(io.BytesIO(data)) as image:
            return ImageOps.exif_transpose(image).convert('RGBA' if transparent else 'RGB')
    except (OSError, ValueError, Image.DecompressionBombError) as error:
        raise VaultError('An image in the note could not be exported.', 422) from error

def rotated_size(width, height, angle):
    radians = math.radians(angle)
    cosine, sine = abs(math.cos(radians)), abs(math.sin(radians))
    return width * cosine + height * sine, width * sine + height * cosine

@lru_cache(maxsize=32)
def hyphenation_dictionary(language):
    import pyphen
    if (supported := pyphen.language_fallback(language)):
        return pyphen.Pyphen(lang=supported)

def render_pdf_pages(data):
    try:
        import pypdfium2 as pdf
        from pdf_content import PDF_LOCK
    except ImportError as error:
        raise VaultError('PDF pages can be included in Word using the desktop app.', 415) from error
    try:
        with PDF_LOCK:
            with pdf.PdfDocument(data) as document:
                for index in range(len(document)):
                    with closing(document[index]) as page:
                        width, height = page.get_size()
                        scale = min(2.5, 4096 / max(width, height))
                        with closing(page.render(scale=scale)) as bitmap:
                            yield bitmap.to_pil().convert('RGB')
    except pdf.PdfiumError as error:
        raise VaultError('A PDF in the note could not be inserted in Word.', 422) from error

def export_document_pdf(name, data, *, paper=None, margin=None):
    suffix = Path(name).suffix.lower()
    if suffix in OFFICE_FORMATS:
        blocks = document_blocks(name, data, complete_word=True)
    elif suffix in RASTER:
        blocks = [{'image': 'data:;base64,' + base64.b64encode(data).decode('ascii')}]
    elif suffix in {'.md', '.csv', '.tsv', '.txt'}:
        blocks = ({'text': line} for line in data.decode('utf-8-sig', errors='replace').splitlines())
    else:
        raise VaultError('This file type cannot be printed from the document workspace.', 415)
    return export_note_pdf(None, paper=paper, margin=margin, blocks=blocks)

def export_note_pdf(note, resolve=None, *, paper=None, margin=None, blocks=None):
    try:
        import pypdfium2 as pdf
        from pdf_content import (PDF_LOCK, append_rect, build_text, marked_font)
    except ImportError as error:
        raise VaultError('PDF export is available in the desktop app.', 415) from error
    width, height = paper or (595.28, 841.89)
    margin = 46 if margin is None else margin
    with PDF_LOCK, pdf.PdfDocument.new() as output:
        fonts = {}
        page = None
        cursor = 0
        marks = {}
        mark_variants = {}
        document_page_start = 0
        section_page_start = 0
        line_numbers = None
        line_number = 0
        hyphenation = None
        columns = 1
        column_gap = 36
        column = 0
        column_top = column_bottom = 0
        overlays = {'behind': [], 'front': []}
        def active_marks():
            number = len(output) - section_page_start + int(page is None)
            if number == 1 and 'first' in mark_variants:
                return mark_variants['first']
            if number % 2 == 0 and 'even' in mark_variants:
                return mark_variants['even']
            return marks

        def mark_space(kind):
            lines = active_marks().get(kind, [])
            return min(height / 6, len(lines) * 11 + 5) if lines else 0

        def finish_page():
            nonlocal page
            if page is not None:
                for kind in ('header', 'footer'):
                    lines = active_marks().get(kind, [])[:int(mark_space(kind) / 11)]
                    for index, fragments in enumerate(lines):
                        value = ''.join((str(len(output) - document_page_start) if part is None else part for part in fragments))
                        if not value.strip():
                            continue
                        baseline = height - 12 - index * 11 if kind == 'header' else 5 + (len(lines) - index - 1) * 11
                        size = min(9, (width - 2 * margin - 3) / len(value))
                        measured = text_width(value, size, False, False)
                        x = max(margin, (width - measured) / 2) if None in fragments else margin
                        build_text(pdf.raw, output, page, {'x': x, 'baseline': baseline, 'size': size, 'color': '#182233'}, [{'text': value}], fonts)
                for kind, drawings in overlays.items():
                    for index, (_, args) in enumerate(sorted(drawings, key=(lambda entry: entry[0]))):
                        draw_word_picture(*args, index=index if kind == 'behind' else None)
                    drawings.clear()
                page.gen_content()
                page.close()
                page = None

        def next_column(required=0):
            nonlocal column_bottom, column, cursor, page, column_top, line_number
            if page is not None and column + 1 < columns and column_top - required >= max(margin, mark_space('footer')):
                column_bottom = min(column_bottom, cursor)
                column += 1
                cursor = column_top
                return
            finish_page()
            page = output.new_page(width, height)
            column = 0
            cursor = column_top = column_bottom = height - max(margin, mark_space('header'))
            if line_numbers:
                if line_numbers['restart'] == 'newPage':
                    line_number = line_numbers['start']

        def ensure_space(required):
            if page is None or cursor - required < max(margin, mark_space('footer')):
                next_column(required)

        def column_geometry():
            space = width - 2 * margin
            gap = min(column_gap, space / (2 * columns))
            column_width = (space - gap * (columns - 1)) / columns
            return margin + column * (column_width + gap), column_width

        @lru_cache(maxsize=8192)
        def text_width(text, size, bold, italic):
            font = marked_font(pdf.raw, output, fonts, bold, italic)
            obj = pdf.raw.FPDFPageObj_CreateTextObj(output, font, size)
            if not obj:
                raise VaultError('Could not measure note text for PDF export.', 422)
            try:
                encoded = (text + '\x00').encode('utf-16-le')
                value = (ctypes.c_ushort * (len(encoded) // 2)).from_buffer_copy(encoded)
                bounds = [ctypes.c_float() for _ in range(4)]
                if not pdf.raw.FPDFText_SetText(obj, value) or not pdf.raw.FPDFPageObj_GetBounds(obj, *bounds):
                    raise VaultError('Could not measure note text for PDF export.', 422)
                return max(bounds[2].value, size * 0.25 if text.isspace() else 0)
            finally:
                pdf.raw.FPDFPageObj_Destroy(obj)

        def measure(run, text):
            return text_width(text, run['size'], bool(run.get('bold')), bool(run.get('italic')))

        def number_line(*, visible=True):
            nonlocal line_number
            if not line_numbers:
                return
            line_number += 1
            if visible:
                if line_number % line_numbers['countBy'] == 0:
                    label = str(line_number)
                    start, _ = column_geometry()
                    x = max(2, start + max(0, 24 - margin) - line_numbers['distance'] - text_width(label, 8, False, False))
                    build_text(pdf.raw, output, page, {'x': x, 'baseline': cursor, 'size': 8, 'color': '#182233'}, [{'text': label}], fonts)

        def wrap(runs, max_width, language=None, *, line_width=None):
            line, used = [], 0
            consecutive = 0
            if line_width:
                max_width = line_width()
            def matches_style(run):
                return line and all((run.get(key) == line[-1].get(key) for key in ('size', 'bold', 'italic', 'underline', 'strike', 'highlight', 'color')))

            def added_width(run, token):
                if line_width and matches_style(run):
                    prefix = line[-1]['text']
                    return measure(run, prefix + token) - measure(run, prefix)
                return measure(run, token)

            for run in runs:
                for token in re.findall('\\n|[^\\S\\n]+|\\S+', run['text']):
                    if token == '\n':
                        yield (line or [{**run, 'text': ''}])
                        if line_width:
                            max_width = line_width()
                        line, used, consecutive = [], 0, 0
                        continue
                    if not line and token.isspace() and not (run.get('underline') or run.get('preserveSpace')):
                        continue
                    if used + added_width(run, token) > max_width and line:
                        split = None
                        if language and (not hyphenation['consecutiveLimit'] or consecutive < hyphenation['consecutiveLimit']):
                            if (match := HYPHENATED_WORD.fullmatch(token)):
                                opening, word, ending = match.groups()
                                if not hyphenation['skipCaps'] or not word.isupper():
                                    dictionary = hyphenation_dictionary(run.get('language') or language)
                                    if dictionary:
                                        for start, end in dictionary.iterate(word):
                                            prefix = opening + start + '-'
                                            if measure(run, prefix) <= max_width - used:
                                                split = prefix, end + ending
                                                break
                        if split:
                            prefix, token = split
                            yield (line + [{**run, 'text': prefix}])
                            consecutive += 1
                        else:
                            yield line
                            consecutive = 0
                        if line_width:
                            max_width = line_width()
                        line, used = [], 0
                        if token.isspace() and not (run.get('underline') or run.get('preserveSpace')):
                            continue
                    while token and measure(run, token) > max_width:
                        cut = max(1, int(len(token) * max_width / measure(run, token)))
                        while cut > 1 and measure(run, token[:cut]) > max_width:
                            cut -= 1
                        yield [{**run, 'text': token[:cut]}]
                        token = token[cut:]
                        if line_width:
                            max_width = line_width()
                    if token:
                        used += added_width(run, token)
                        if matches_style(run):
                            line[-1]['text'] += token
                        else:
                            line.append({**run, 'text': token})
            if line:
                yield line

        def paragraph(block, wrapped_objects=()):
            nonlocal cursor
            layout = block.get('layout', {})
            fixed, flowing = [], []
            for drawing in wrapped_objects:
                (fixed if drawing['wordObject']['placement'].get('fixedOnPage') else flowing).append(drawing)
            if layout.get('pageBreak'):
                finish_page()
                parity = {'evenPage': 0, 'oddPage': 1}.get(layout.get('sectionBreak'))
                if parity is not None and (len(output) - document_page_start + 1) % 2 != parity:
                    output.new_page(width, height).close()
                for _ in range(layout.get('blankPages', 0)):
                    ensure_space(1)
                    finish_page()
            if layout.get('columnBreak'):
                if not block.get('text', '').strip():
                    if page is None:
                        ensure_space(1)
                    next_column()
                    for drawing in fixed:
                        queue_word_overlay(drawing, 0, height)
                    return
            level = block.get('level') or 0
            size = max(12, 23 - level * 2) if level else 11
            runs = block.get('runs')
            if runs is None:
                runs = list(inline_runs(block.get('text', ''), {'bold': bool(level)}))
            _, column_width = column_geometry()
            number_gutter = max(0, 24 - margin) if line_numbers else 0
            max_width = column_width - number_gutter - 3
            left = min(max(0, layout.get('left', 0)), max_width / 3)
            right = min(max(0, layout.get('right', 0)), max_width / 3)
            first_indent = max(-left, min(layout.get('first', 0) - layout.get('hanging', 0), max_width / 6))
            available = max_width - left - right - max(0, first_indent)
            if flowing:
                ensure_space(min(height - 2 * margin, size * 1.34 + layout.get('before', 0)))
            floats = place_wrapped_objects(flowing, available, number_gutter + left, layout.get('before', 0)) if flowing else []
            float_page, float_column = len(output), column
            def float_gaps():
                if len(output) != float_page or column != float_column:
                    return (0, 0)
                active = [(edge, space) for edge, space, bottom in floats if cursor > bottom]
                return tuple((max((space for edge, space in active if edge == side), default=0) for side in ('left', 'right')))

            prepared, position = [], 0
            if (marker := layout.get('list', {}).get('marker')):
                prepared.append({'text': marker + '  ', 'size': size})
            for source in runs:
                run = {**source, 'size': min(source.get('size') or size, available / 2, (height - 2 * margin) / 3)}
                value = re.sub('[\\x00-\\x08\\x0b-\\x1f]', ' ', run.get('text', ''))
                parts = value.split('\t')
                for index, part in enumerate(parts):
                    if index:
                        stop = next((stop for stop in layout.get('tabs', []) if stop['position'] > position), None)
                        to = stop['position'] if stop else (int(position / 36) + 1) * 36
                        char = {'dot': '.', 'hyphen': '-', 'underscore': '_', 'heavy': '_', 'middleDot': '·'}.get(stop['leader'] if stop else '', ' ')
                        spacing = char * max(1, int((min(to, available) - position) / max(0.5, measure(run, char))))
                        prepared.append({**run, 'text': spacing, 'preserveSpace': True})
                        position += measure(run, spacing)
                    if part:
                        prepared.append({**run, 'text': part})
                        position = (0 if '\n' in part else position) + measure(run, part.rsplit('\n', 1)[-1])
            language = (layout.get('language') or hyphenation['language']) if hyphenation and not layout.get('suppressHyphenation') else None
            if floats:
                lines = wrap(prepared, available, language, line_width=(lambda: available - sum(float_gaps())))
            else:
                lines = list(wrap(prepared, available, language))
            border = layout.get('borders', {}).get('bottom')
            if not lines and not wrapped_objects:
                if border or 'layout' in block and not layout.get('pageBreak'):
                    lines = [[{'text': '', 'size': size}]]
            has_lines = False
            for index, line in enumerate(lines):
                has_lines = True
                base = max((run['size'] for run in line))
                leading = min(height - 2 * margin, max(base, layout.get('linePt') or base * layout.get('line', 1.34)))
                before = min(layout.get('before', 0), height - 2 * margin - leading) if index == 0 else 0
                ensure_space(leading + before)
                if index == 0:
                    for drawing in fixed:
                        queue_word_overlay(drawing, 0, height)
                left_inset, right_inset = float_gaps()
                cursor -= before
                cursor -= leading
                remaining = max(0, available - left_inset - right_inset - sum((measure(run, run['text']) for run in line if run['text'])))
                align = {'center': 0.5, 'right': 1, 'end': 1}.get(layout.get('align'), 0)
                start, _ = column_geometry()
                x = start + number_gutter + left + left_inset + (first_indent if index == 0 else 0) + remaining * align
                if not layout.get('suppressLineNumbers'):
                    number_line(visible=not layout.get('columnBreak'))
                build_text(pdf.raw, output, page, {'x': x, 'baseline': cursor, 'size': size, 'color': '#182233'}, line, fonts)
                continue
            if fixed:
                if not has_lines:
                    ensure_space(min(height - 2 * margin, size * 1.34 + layout.get('before', 0)))
                    for drawing in fixed:
                        queue_word_overlay(drawing, 0, height)
            if floats and len(output) == float_page and column == float_column:
                cursor = min(cursor, min((bottom for _, _, bottom in floats)))
            if has_lines:
                if border:
                    color = border.get('color') or '#182233'
                    rgb = tuple((int(color[index:index + 2], 16) for index in (1, 3, 5)))
                    append_rect(pdf.raw, page, start + number_gutter + left, max(margin * 0.5, cursor - 3), available, max(0.5, border.get('width', 0.5)), rgb)
                cursor -= layout.get('after', 6)

        def merged_table(rows, spans):
            nonlocal cursor
            occupied = {}
            cells = []
            heights = [17] * len(rows)
            width_count = 0
            for index, row in enumerate(rows):
                start = 0
                for cell, dimensions in zip(row, spans[index]):
                    colspan = dimensions['colSpan']
                    rowspan = min(dimensions['rowSpan'], len(rows) - index)
                    while occupied.get(start, 0) > index:
                        start += 1
                    end = start + colspan
                    for grid in range(start, end):
                        occupied[grid] = index + rowspan
                    cells.append((index, start, colspan, rowspan, cell))
                    width_count = max(width_count, end)
                    start = end
            if not width_count:
                return True
            _, available = column_geometry()
            unit = available / width_count
            fitted = []
            for index, start, colspan, rowspan, cell in cells:
                runs = [{**run, 'size': 9.5, 'bold': run.get('bold', index == 0)} for run in inline_runs(cell)]
                lines = list(wrap(runs, max(4, unit * colspan - 12)))
                difference = 17 * len(lines) - sum(heights[index:index + rowspan])
                if difference > 0:
                    heights[index + rowspan - 1] += difference
                fitted.append((index, start, colspan, rowspan, lines))
            groups = []
            for item in fitted:
                index, _, _, rowspan, _ = item
                if not groups or index >= groups[-1][1]:
                    groups.append((index, index + rowspan, [item]))
                else:
                    first, end, items = groups[-1]
                    items.append(item)
                    groups[-1] = first, max(end, index + rowspan), items
            if any((sum(heights[first:end]) > height - 2 * margin for first, end, _ in groups)):
                return False
            for first, end, items in groups:
                total = sum(heights[first:end])
                ensure_space(total)
                origin, _ = column_geometry()
                if first == 0:
                    number_line(visible=False)
                for index, start, colspan, rowspan, lines in items:
                    x = origin + start * unit
                    top = cursor - sum(heights[first:index])
                    wide = unit * colspan
                    tall = sum(heights[index:index + rowspan])
                    if index == 0:
                        append_rect(pdf.raw, page, x, top - tall, wide, tall, (232, 238, 248))
                    for line_index, line in enumerate(lines):
                        build_text(pdf.raw, output, page, {'x': x + 5, 'baseline': top - 11 - line_index * 17, 'size': 9.5, 'color': '#182233'}, line, fonts)
                    border = (180, 191, 208)
                    append_rect(pdf.raw, page, x, top - tall, wide, 0.5, border)
                    append_rect(pdf.raw, page, x + wide - 0.5, top - tall, 0.5, tall, border)
                cursor -= total
                continue
            cursor -= 7
            return True

        def table(rows, spans=None):
            nonlocal cursor
            if spans:
                if any((cell['colSpan'] > 1 or cell['rowSpan'] > 1 for row in spans for cell in row)) and merged_table(rows, spans):
                    return
            columns = max(map(len, rows), default=0)
            if not columns:
                return
            _, available = column_geometry()
            cell_width = available / columns
            for row_index, row in enumerate(rows):
                lines = [list(wrap([{**run, 'size': 9.5, 'bold': run.get('bold', row_index == 0)} for run in inline_runs(cell)], max(4, cell_width - 12))) for cell in row]
                for line_index in range(max(1, max(map(len, lines), default=0))):
                    ensure_space(17)
                    start, _ = column_geometry()
                    if row_index == 0 and line_index == 0:
                        number_line(visible=False)
                    for pos, cell_lines in enumerate(lines):
                        x = start + cell_width * pos
                        if row_index == 0:
                            append_rect(pdf.raw, page, x, cursor - 17, cell_width, 17, (232, 238, 248))
                        if line_index < len(cell_lines):
                            build_text(pdf.raw, output, page, {'x': x + 5, 'baseline': cursor - 11, 'size': 9.5, 'color': '#182233'}, cell_lines[line_index], fonts)
                        append_rect(pdf.raw, page, x, cursor - 17, cell_width, 0.5, (180, 191, 208))
                    cursor -= 17
                continue
            cursor -= 7

        def draw_picture(image, left, bottom, image_width, image_height, angle=0, flip_h=False, flip_v=False, *, index=None):
            if angle or flip_h or flip_v:
                wide, high = rotated_size(image_width, image_height, angle)
                matrix = pdf.PdfMatrix().translate(-0.5, -0.5).scale(image_width, image_height)
                matrix = matrix.mirror(invert_x=flip_h, invert_y=flip_v).rotate(angle, ccw=False)
                matrix = matrix.translate(left + wide / 2, bottom + high / 2)
            else:
                matrix = pdf.PdfMatrix().scale(image_width, image_height).translate(left, bottom)
            raw = pdf.raw
            obj = raw.FPDFPageObj_NewImageObj(output)
            if not obj:
                raise VaultError('Could not prepare a PDF image.', 422)
            attached = False
            try:
                with closing(pdf.PdfBitmap.from_pil(image)) as bitmap:
                    if not raw.FPDFImageObj_SetBitmap(None, 0, obj, bitmap) or not raw.FPDFPageObj_SetMatrix(obj, matrix.to_raw()):
                        raise VaultError('Could not render a PDF image.', 422)
                attached = raw.FPDFPage_InsertObject(page, obj) if index is None else raw.FPDFPage_InsertObjectAtIndex(page, obj, index)
                if not attached:
                    raise VaultError('Could not add a PDF image to the page.', 422)
            finally:
                if not attached:
                    raw.FPDFPageObj_Destroy(obj)

        def draw_word_picture(encoded, *geometry, index=None):
            draw_picture(raster_image(image_data(encoded), transparent=True), *geometry, index=index)

        def queue_word_overlay(block, left, top):
            data = block['wordObject']
            placement = data['placement']
            natural_width, natural_height = block['width'], block['height']
            angle = data.get('rotation', 0)
            wide, high = rotated_size(natural_width, natural_height, angle)
            x = left + placement['x'] + (natural_width - wide) / 2
            y = top - placement['y'] - (natural_height + high) / 2
            geometry = block['image'], x, y, natural_width, natural_height, angle, data.get('flipH', False), data.get('flipV', False)
            overlays[placement['wrap']].append((placement['layer'], geometry))

        def place_wrapped_objects(objects, available, left, before):
            nonlocal cursor
            floating = {'left': [], 'right': []}
            max_height = height - max(margin, mark_space('header')) - max(margin, mark_space('footer'))
            for block in objects:
                data = block['wordObject']
                placement = data['placement']
                if placement['wrap'] in overlays:
                    start, _ = column_geometry()
                    queue_word_overlay(block, start, cursor - before)
                    continue
                encoded = block['image']
                original_width, original_height = block['width'], block['height']
                angle = data.get('rotation', 0)
                flip_h, flip_v = data.get('flipH', False), data.get('flipV', False)
                wide, high = rotated_size(original_width, original_height, angle)
                ratio = high / wide
                actual = encoded, original_width, original_height, angle, flip_h, flip_v
                gap = min(placement['gap'], available / 9)
                if placement['wrap'] == 'square':
                    floating[placement['align']].append((actual, wide, ratio, gap))
                    continue
                image_width = min(wide, available, (max_height - gap) / ratio)
                image_height = image_width * ratio
                ensure_space(image_height + gap)
                start, _ = column_geometry()
                offset = (available - image_width) * {'left': 0, 'center': 0.5, 'right': 1}[placement['align']]
                draw_word_picture(encoded, start + left + offset, cursor - image_height, original_width * image_width / wide, original_height * image_width / wide, angle, flip_h, flip_v)
                number_line(visible=False)
                cursor -= image_height + gap
                continue
            spans = {}
            for side, pictures in floating.items():
                fraction = 0.35 if all(floating.values()) else 0.65
                entries = [(actual, min(wide, available * fraction - gap), wide, ratio, gap) for actual, wide, ratio, gap in pictures]
                total = sum((fitted * ratio + gap for _, fitted, _, ratio, gap in entries))
                scale = min(1, max_height / total) if total else 1
                spans[side] = [(actual, fitted * scale, fitted * ratio * scale, fitted * scale / wide, gap * scale) for actual, fitted, wide, ratio, gap in entries]
            if not any(spans.values()):
                return []
            ensure_space(max((sum((high + gap for _, _, high, _, gap in items)) for items in spans.values())))
            start, _ = column_geometry()
            floats = []
            for side, pictures in spans.items():
                top = cursor
                for image_geometry, wide, high, scale, gap in pictures:
                    encoded, original_width, original_height, angle, flip_h, flip_v = image_geometry
                    x = start + left + (available - wide if side == 'right' else 0)
                    draw_word_picture(encoded, x, top - high, original_width * scale, original_height * scale, angle, flip_h, flip_v)
                    top -= high + gap
                    floats.append((side, wide + gap, top))
            return floats

        def picture(image, available=None, *, geometry=None):
            nonlocal cursor
            _, column_width = column_geometry()
            data = geometry or {}
            angle, flip_h, flip_v = data.get('rotation', 0), data.get('flipH', False), data.get('flipV', False)
            transformed = angle or flip_h or flip_v
            original_width, original_height = (data['width'], data['height']) if transformed else image.size
            wide, high = rotated_size(original_width, original_height, angle)
            maximum = min(width if transformed else available or width, column_width)
            scale = min(maximum / wide, (height - margin * 2 - 12) / high, 1)
            image_height = high * scale
            ensure_space(image_height + 10)
            number_line(visible=False)
            cursor -= image_height
            start, _ = column_geometry()
            draw_picture(image, start, cursor, original_width * scale, original_height * scale, angle, flip_h, flip_v)
            cursor -= 10

        def add(block):
            nonlocal marks, mark_variants, section_page_start, cursor, column_top, column_bottom, column, columns, column_gap, document_page_start, line_number, line_numbers, hyphenation
            if 'wordSection' in block:
                section = block['wordSection']
                new_marks = section.get('pageMarks', {})
                new_variants = section.get('pageMarkVariants', {})
                if marks != new_marks or mark_variants != new_variants:
                    finish_page()
                    marks = new_marks
                    mark_variants = new_variants
                section_page_start = len(output) - int(page is not None)
                new_columns = section.get('columns', 1)
                new_gap = section.get('columnGap', 36)
                if (columns, column_gap) != (new_columns, new_gap):
                    if page is not None:
                        cursor = column_top = column_bottom = min(cursor, column_bottom)
                        column = 0
                    columns, column_gap = new_columns, new_gap
                numbering = section.get('lineNumbers')
                if block['firstSection']:
                    document_page_start = len(output) - int(page is not None)
                if numbering and (block['firstSection'] or line_numbers is None or numbering['restart'] == 'newSection'):
                    line_number = numbering['start']
                line_numbers = numbering
                hyphenation = section.get('hyphenation')
                return
            if 'pageMarks' in block:
                if marks != block['pageMarks']:
                    finish_page()
                    if not marks:
                        document_page_start = len(output)
                    marks = block['pageMarks']
                    return
                return
            if block.get('rows') is not None:
                table(block['rows'], block.get('spans'))
                return
            if block.get('image'):
                data = block.get('wordObject')
                transparent = bool(data and any((data.get(key) for key in ('rotation', 'flipH', 'flipV'))))
                picture(raster_image(image_data(block['image']), transparent=transparent), block.get('width'), geometry=data)
                return
            if block.get('wrappedObjects'):
                paragraph(block, block['wrappedObjects'])
                return
            if any((run.get('images') for run in block.get('runs', []))):
                images = [image for run in block['runs'] for image in run.get('images', [])]
                wrapped = [image for image in images if image.get('wordObject', {}).get('placement')]
                if block.get('text') or wrapped:
                    paragraph(block, wrapped)
                for image in images:
                    if image.get('wordObject', {}).get('placement'):
                        continue
                    add(image)
                return
            paragraph(block)

        try:
            for block in note_export_blocks(note) if blocks is None else blocks:
                if 'attachment' not in block:
                    add(block)
                    continue
                stored = resolved_attachment(block, resolve)
                if not stored:
                    paragraph(block)
                    continue
                name, data = stored
                suffix = Path(name).suffix.lower()
                if suffix == '.pdf':
                    finish_page()
                    with pdf.PdfDocument(data) as document:
                        output.import_pages(document)
                elif suffix in RASTER:
                    picture(raster_image(data))
                elif suffix in OFFICE_FORMATS:
                    for part in document_blocks(name, data, complete_word=True):
                        add(part)
                    if marks or mark_variants:
                        finish_page()
                        marks = {}
                        mark_variants = {}
                    line_numbers = None
                    hyphenation = None
                    if columns != 1:
                        finish_page()
                        columns, column_gap, column = 1, 36, 0
                elif suffix in {'.md', '.csv', '.tsv', '.txt'}:
                    lines = data.decode('utf-8-sig', errors='replace').splitlines()
                    for line in lines:
                        paragraph({'text': line, 'runs': [{'text': line}]})
                else:
                    paragraph({'text': name})
            if not len(output):
                ensure_space(1)
            finish_page()
            result = io.BytesIO()
            output.save(result)
            return result.getvalue()
        except pdf.PdfiumError as error:
            raise VaultError('A PDF in the note could not be exported. Check whether it opens and requires a password.', 422) from error
        finally:
            if page is not None:
                page.close()
            for font in fonts.values():
                pdf.raw.FPDFFont_Close(font)
