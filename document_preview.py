"""Read bounded Office Open XML and OpenDocument previews without extracting any files."""

from __future__ import annotations

import base64
import io
import posixpath
import re
from pathlib import Path
from xml.etree import ElementTree
from zipfile import BadZipFile, ZipFile

from vault import VaultError

MAX_XML = 3 * 1024 * 1024
MAX_TEXT = 120_000
MAX_SECTIONS = 50
MAX_ROWS = 100
MAX_COLUMNS = 30
MAX_IMAGE_BYTES = 700_000
MAX_PREVIEW_IMAGE_BYTES = 2_100_000
IMAGE_FORMATS = {".png": "png", ".jpg": "jpeg", ".jpeg": "jpeg", ".gif": "gif", ".webp": "webp"}
PRESENTATION_SLIDE = re.compile(r"ppt/slides/slide(\d+)\.xml")
WORKSHEET = re.compile(r"xl/worksheets/sheet(\d+)\.xml")
OFFICE_FORMATS = {
    ".docx": "word", ".docm": "word", ".pptx": "slides", ".pptm": "slides",
    ".xlsx": "sheets", ".xlsm": "sheets", ".odt": "odf", ".ods": "odf", ".odp": "odf",
}


def validate_document_replacement(name: str, data: bytes) -> None:
    suffix = Path(name).suffix.lower()
    if suffix == ".pdf" and not re.search(br"%PDF-[0-9]+\.[0-9]+", data[:1024]):
        raise VaultError("The edited file does not contain a valid PDF header.", 415)
    if suffix in OFFICE_FORMATS:
        required = {
            "word": "word/document.xml", "slides": "ppt/presentation.xml",
            "sheets": "xl/workbook.xml", "odf": "content.xml",
        }[OFFICE_FORMATS[suffix]]
        try:
            with ZipFile(io.BytesIO(data)) as package:
                if required not in package.namelist():
                    raise VaultError("The edited file does not match the original document format.", 415)
        except BadZipFile as error:
            raise VaultError("The edited file is not a valid Office or OpenDocument package.", 415) from error


def xml_member(archive: ZipFile, name: str) -> ElementTree.Element:
    try:
        member = archive.getinfo(name)
    except KeyError as error:
        raise VaultError("Part of the document is missing.", 422) from error
    if member.file_size > MAX_XML:
        raise VaultError("Part of the document is too large to preview.", 422)
    with archive.open(member) as handle:
        content = handle.read(MAX_XML + 1)
    if len(content) > MAX_XML or b"\x00" in content or re.search(br"<!\s*(?:DOCTYPE|ENTITY)\b", content, re.I):
        raise VaultError("The document XML cannot be previewed.", 422)
    return ElementTree.fromstring(content)


def local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def paragraph_text(paragraph: ElementTree.Element) -> str:
    pieces = []
    for item in paragraph.iter():
        kind = local_name(item.tag)
        if kind == "t":
            pieces.append(item.text or "")
        elif kind in ("br", "cr"):
            pieces.append("\n")
        elif kind == "tab":
            pieces.append("\t")
    return "".join(pieces)


def paragraphs(root: ElementTree.Element) -> str:
    return "\n".join(paragraph_text(item) for item in root.iterfind(".//{*}p"))[:MAX_TEXT].strip()


WORD_RUN_TEXT = frozenset(("t", "tab", "br", "cr"))
WORD_RUN_IMAGES = frozenset(("drawing", "pict"))
WORD_MARKS = {"bold": "b", "italic": "i", "underline": "u", "strike": "strike"}
WORD_HIGHLIGHTS = {"yellow": "yellow", "green": "green", "blue": "cyan", "pink": "magenta"}


def word_run_entries(paragraph):
    entries = []
    for child in paragraph:
        kind = local_name(child.tag)
        if kind == "r":
            entries.append((child, False))
        elif kind == "hyperlink" and len(child) and all(local_name(run.tag) == "r" for run in child):
            entries.extend((run, True) for run in child)
        elif kind != "pPr":
            return None
    return entries


def word_runs(paragraph, *, previews=None):
    """Return text and protected inline objects for structures we can round-trip."""
    entries = word_run_entries(paragraph)
    if entries is None:
        return None
    result = []
    for index, (run, link) in enumerate(entries):
        kinds = {local_name(node.tag) for node in run} - {"rPr"}
        if kinds and kinds <= WORD_RUN_IMAGES:
            result.append({"source": index, "text": "", "object": True,
                           **({"images": previews(run)} if previews is not None else {})})
            continue
        if not kinds <= WORD_RUN_TEXT:
            return None
        if any(node.attrib for node in run.findall("{*}br")):
            return None
        properties = run.find("{*}rPr")
        attributes = {}
        if properties is not None:
            fonts = properties.find("{*}rFonts")
            family = word_value(fonts, "ascii") or word_value(fonts, "hAnsi", "")
            if re.fullmatch(r"[\w .-]{1,80}", family):
                attributes["font"] = family
            for key, tag in {**WORD_MARKS, "size": "sz", "highlight": "highlight", "color": "color"}.items():
                child = properties.find(f"{{*}}{tag}")
                if child is not None:
                    value = next(iter(child.attrib.values()), "true")
                    if key == "size" and len(value) <= 3 and value.isascii() and value.isdecimal():
                        attributes[key] = int(value) / 2
                    elif key == "highlight":
                        attributes[key] = next((tone for tone, name in WORD_HIGHLIGHTS.items() if value == name), None)
                    elif key == "color" and re.fullmatch(r"[a-fA-F0-9]{6}", word_value(child, "val", "")):
                        attributes[key] = "#" + word_value(child, "val").lower()
                    elif key in WORD_MARKS:
                        attributes[key] = value not in {"0", "false", "none", "off"}
        result.append({"source": index, "text": paragraph_text(run), **attributes, **({"link": True} if link else {})})
    return result


def images_for(archive: ZipFile, path: str, media_prefix: str) -> dict[str, str]:
    directory, name = posixpath.split(path)
    relation_path = posixpath.join(directory, "_rels", name + ".rels")
    if relation_path not in archive.namelist():
        return {}
    relationships = xml_member(archive, relation_path)
    targets = {}
    for relation in relationships:
        if not relation.get("Type", "").endswith("/image") or relation.get("TargetMode", "").lower() == "external":
            continue
        target = posixpath.normpath(posixpath.join(directory, relation.get("Target", "")))
        if target.startswith(media_prefix):
            targets[relation.get("Id", "")] = target
    return targets


def image_blocks(archive: ZipFile, container: ElementTree.Element, targets: dict[str, str],
                 budget: list[int]) -> list[dict]:
    output = []
    for node in container.iter():
        if local_name(node.tag) not in ("blip", "imagedata") or not budget[0]:
            continue
        ident = next((value for key, value in node.attrib.items() if local_name(key) in ("embed", "id")), "")
        target = targets.get(ident, "")
        mime = IMAGE_FORMATS.get(Path(target).suffix.lower())
        if not mime:
            continue
        try:
            file = archive.getinfo(target)
        except KeyError:
            continue
        if not 0 < file.file_size <= min(MAX_IMAGE_BYTES, budget[0]):
            continue
        with archive.open(file) as image:
            data = image.read(MAX_IMAGE_BYTES + 1)
        if len(data) != file.file_size:
            continue
        budget[0] -= len(data)
        block = {"image": f"data:image/{mime};base64," + base64.b64encode(data).decode("ascii")}
        extent = container.find(".//{*}extent")
        width = word_value(extent, "cx", "")
        if re.fullmatch(r"[0-9]{1,10}", width):
            block["width"] = min(1440, int(width) / 12700)
        output.append(block)
    return output


def word_value(node, field, default=None):
    return next((value for key, value in node.attrib.items() if local_name(key) == field), default) if node is not None else default


def word_points(node, name, low, high):
    value = word_value(node, name, "")
    if re.fullmatch(r"-?\d{1,7}", value):
        return min(high, max(low, int(value) / 20))
    return None


def word_paragraph_layout(paragraph):
    properties = paragraph.find("{*}pPr")
    if properties is None:
        return {}
    alignment = word_value(properties.find("{*}jc"), "val")
    spacing = properties.find("{*}spacing")
    indent = properties.find("{*}ind")
    lines = word_points(spacing, "line", 0, 100)
    page_break = properties.find("{*}pageBreakBefore")
    output = {"align": {"both": "justify", "center": "center", "right": "right", "left": "left", "start": "start", "end": "end"}.get(alignment),
              "before": word_points(spacing, "before", 0, 144), "after": word_points(spacing, "after", 0, 144),
              "left": word_points(indent, "left", -72, 288), "right": word_points(indent, "right", -72, 288),
              "first": word_points(indent, "firstLine", 0, 288), "hanging": word_points(indent, "hanging", 0, 144),
              "line": lines / 12 if lines and word_value(spacing, "lineRule", "auto") == "auto" else None,
              "linePt": lines if lines and word_value(spacing, "lineRule") in {"exact", "atLeast"} else None,
              "pageBreak": True if page_break is not None and word_value(page_break, "val") not in {"0", "false", "off"} else None,
              "rtl": True if properties.find("{*}bidi") is not None and word_value(properties.find("{*}bidi"), "val") not in {"0", "false", "off"} else None}
    return {key: value for key, value in output.items() if value is not None}


def word_sheet_layout(section):
    if section is None:
        return {}
    paper = section.find("{*}pgSz")
    margins = section.find("{*}pgMar")
    width, height = (word_points(paper, side, 240, 1440) for side in ("w", "h"))
    result = {"width": width, "height": height}
    for side in ("top", "right", "bottom", "left"):
        result[side] = word_points(margins, side, 0, 288)
    return {key: value for key, value in result.items() if value is not None}


def word_sections(archive: ZipFile, root: ElementTree.Element, budget: list[int], detailed: bool) -> list[dict]:
    targets = images_for(archive, "word/document.xml", "word/media/")
    container = root.find("{*}body")
    if container is None:
        return []
    blocks = []
    sheets = []
    sheet_start = 0
    text = []
    size = 0
    ids = {paragraph: index for index, paragraph in enumerate(root.iterfind(".//{*}p"))} if detailed else {}
    table_ids = {table: index for index, table in enumerate(root.iterfind(".//{*}tbl"))} if detailed else {}

    def content(paragraph, value):
        properties = paragraph.find("./{*}pPr/{*}pStyle")
        style = "" if properties is None else next(iter(properties.attrib.values()), "")
        heading = re.fullmatch(r"heading([1-6])", style.replace(" ", ""), re.I)
        block = {"text": value, "level": int(heading[1]) if heading else 0}
        if detailed:
            block["wordId"] = ids[paragraph]
            runs = word_runs(paragraph, previews=lambda run: image_blocks(archive, run, targets, budget))
            if runs is not None and len(value) <= 12000 and sum(len(run["text"]) for run in runs) == len(value):
                block["runs"] = runs
            block["layout"] = word_paragraph_layout(paragraph)
            run = paragraph.find("./{*}r/{*}rPr")
            if run is not None:
                block["bold"] = run.find("{*}b") is not None
                block["italic"] = run.find("{*}i") is not None
                font_size = run.find("{*}sz")
                value = "" if font_size is None else next(iter(font_size.attrib.values()), "")
                if len(value) <= 3 and value.isascii() and value.isdecimal():
                    block["size"] = min(48, max(8, int(value) / 2))
        return block

    def table_content(item, depth=0):
        nonlocal size
        rows, table, spans = [], [], []
        previous = {}
        for row in item.findall("{*}tr")[:MAX_ROWS]:
            cells, cell_blocks, row_spans = [], [], []
            current = {}
            column = 0
            for cell in row.findall("{*}tc")[:MAX_COLUMNS]:
                props = cell.find("{*}tcPr")
                raw_span = word_value(props.find("{*}gridSpan") if props is not None else None, "val", "1")
                span = min(MAX_COLUMNS, max(1, int(raw_span))) if re.fullmatch(r"[0-9]{1,2}", raw_span) else 1
                merge = props.find("{*}vMerge") if props is not None else None
                prior = previous.get(column)
                earlier_merge = merge is not None and word_value(merge, "val", "continue") == "continue"
                if detailed and earlier_merge and prior and prior["colSpan"] == span and not paragraphs(cell):
                    prior["rowSpan"] += 1
                    current[column] = prior
                    column += span
                    continue
                dims = {"colSpan": span, "rowSpan": 1}
                if merge is not None:
                    current[column] = dims
                column += span
                value = paragraphs(cell)[:min(1000, MAX_TEXT - size)]
                cells.append(value)
                row_spans.append(dims)
                size += len(value) + 1
                if detailed:
                    remaining = len(value) + 1
                    parts = []
                    for entry in list(cell)[:31]:
                        tag = local_name(entry.tag)
                        if tag == "p":
                            line = paragraph_text(entry)[:max(0, remaining)]
                            parts.append(content(entry, line))
                            remaining -= len(line) + 1
                        elif tag == "tbl" and depth < 2 and size < MAX_TEXT:
                            parts.append(table_content(entry, depth + 1))
                    cell_blocks.append(parts)
                if size >= MAX_TEXT:
                    break
            rows.append(cells)
            table.append(cell_blocks)
            spans.append(row_spans)
            previous = current
            if size >= MAX_TEXT:
                break
        return {"rows": rows, **({"cells": table, "spans": spans, "wordTable": table_ids[item]} if detailed else {})}

    for item in container:
        tag = local_name(item.tag)
        if tag == "p":
            paragraph = paragraph_text(item)[:MAX_TEXT - size]
            block = content(item, paragraph)
            blocks.append(block)
            if targets and "runs" not in block:
                blocks.extend(image_blocks(archive, item, targets, budget))
            section = item.find("{*}pPr/{*}sectPr") if detailed else None
            if section is not None:
                sheets.append({"start": sheet_start, "end": len(blocks), "layout": word_sheet_layout(section),
                               "continuous": word_value(section.find("{*}type"), "val") == "continuous"})
                sheet_start = len(blocks)
            text.append(paragraph)
            size += len(paragraph) + 1
        elif tag == "tbl":
            block = table_content(item)
            blocks.append(block)
            text.extend(" | ".join(row) for row in block["rows"])
        if size >= MAX_TEXT or len(blocks) >= 2500:
            break
    result = {"text": "\n".join(text)}
    if detailed:
        final_section = container.find("{*}sectPr")
        result["layout"] = word_sheet_layout(final_section)
        if sheets:
            if sheet_start < len(blocks):
                sheets.append({"start": sheet_start, "end": len(blocks), "layout": result["layout"],
                               "continuous": final_section is not None and word_value(final_section.find("{*}type"), "val") == "continuous"})
            inherited = result["layout"]
            for sheet in reversed(sheets):
                if sheet["continuous"]:
                    sheet["layout"] = {**inherited, **sheet["layout"]}
                inherited = sheet["layout"]
            result["sheets"] = sheets
    if detailed or any("rows" in block or "image" in block or block.get("level") for block in blocks):
        result["blocks"] = blocks
    return [result]


def odf_content(root: ElementTree.Element, suffix: str) -> list[dict]:
    remaining = MAX_TEXT

    def lines(container: ElementTree.Element) -> str:
        nonlocal remaining
        output = []
        for item in container.iter():
            if local_name(item.tag) in ("p", "h"):
                text = "".join(item.itertext())[:remaining]
                output.append(text)
                remaining -= len(text) + 1
                if remaining <= 0:
                    break
        return "\n".join(output)

    if suffix == ".odt":
        return [{"text": lines(root)}]
    tag = "page" if suffix == ".odp" else "table"
    output = []
    for index, document in enumerate(root.findall(f".//{{*}}{tag}")[:MAX_SECTIONS], 1):
        name = next((value for key, value in document.attrib.items() if local_name(key) == "name"), "")
        title = name[:120] or f"{'Slide' if tag == 'page' else 'Sheet'} {index}"
        if tag == "page":
            output.append({"title": title, "text": lines(document)})
        else:
            rows = []
            for row in document.findall(".//{*}table-row")[:MAX_ROWS]:
                values = [lines(cell) if remaining > 0 else "" for cell in list(row)[:MAX_COLUMNS]]
                if any(values):
                    rows.append(values)
                if remaining <= 0:
                    break
            output.append({"title": title, "rows": rows})
        if remaining <= 0:
            break
    return output


def numbered_members(archive: ZipFile, pattern: re.Pattern[str]) -> list[tuple[int, str]]:
    members = ((pattern.fullmatch(name), name) for name in archive.namelist())
    return sorted((int(match[1]), name) for match, name in members if match)[:MAX_SECTIONS]


def workbook(archive: ZipFile) -> list[dict]:
    shared = []
    if "xl/sharedStrings.xml" in archive.namelist():
        root = xml_member(archive, "xl/sharedStrings.xml")
        shared = ["".join(text.text or "" for text in item.iterfind(".//{*}t"))
                  for item in root.findall("{*}si")]
    sections = []
    remaining = MAX_TEXT
    for number, path in numbered_members(archive, WORKSHEET):
        root = xml_member(archive, path)
        rows = []
        for source in root.findall(".//{*}row")[:MAX_ROWS]:
            cells = []
            for cell in source.findall("{*}c")[:MAX_COLUMNS]:
                value = cell.findtext("{*}v", "")
                kind = cell.get("t")
                if kind == "s" and value.isdigit() and int(value) < len(shared):
                    value = shared[int(value)]
                elif kind == "inlineStr":
                    value = "".join(text.text or "" for text in cell.iterfind(".//{*}t"))
                address = cell.get("r", "")[:10]
                if value and remaining > 0:
                    value = value[:min(1000, remaining)]
                    cells.append(f"{address}: {value}" if address else value)
                    remaining -= len(value) + 12
            if cells:
                rows.append(cells)
            if remaining <= 0:
                break
        sections.append({"title": f"Varaq {number}", "rows": rows})
        if remaining <= 0:
            break
    return sections


def preview_office(name: str, data: bytes, *, detailed: bool = False) -> dict:
    suffix = Path(name).suffix.lower()
    kind = OFFICE_FORMATS.get(suffix)
    if kind is None:
        raise VaultError("This document format does not support a preview.", 415)
    try:
        with ZipFile(io.BytesIO(data)) as archive:
            image_budget = [MAX_PREVIEW_IMAGE_BYTES]
            if kind == "word":
                sections = word_sections(archive, xml_member(archive, "word/document.xml"), image_budget, detailed)
            elif kind == "odf":
                sections = odf_content(xml_member(archive, "content.xml"), suffix)
            elif kind == "slides":
                sections = []
                remaining = MAX_TEXT
                for number, path in numbered_members(archive, PRESENTATION_SLIDE):
                    root = xml_member(archive, path)
                    text = paragraphs(root)[:remaining]
                    section = {"title": f"Slayd {number}", "text": text}
                    targets = images_for(archive, path, "ppt/media/")
                    figures = image_blocks(archive, root, targets, image_budget) if targets else []
                    if figures:
                        section["blocks"] = [{"text": text}, *figures]
                    sections.append(section)
                    remaining -= len(text)
                    if remaining <= 0:
                        break
            else:
                sections = workbook(archive)
    except (BadZipFile, ElementTree.ParseError, OSError, RuntimeError, NotImplementedError) as error:
        raise VaultError("Memory map could not read the document.", 422) from error
    return {"sections": sections}
