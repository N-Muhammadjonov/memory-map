"""Round-trip supported attachments through the system document editor."""

from __future__ import annotations

import hashlib
import io
import os
import shutil
import stat
import subprocess
import sys
import re
from pathlib import Path
from tempfile import TemporaryDirectory
from xml.dom import Node, minidom
from xml.parsers.expat import ExpatError
from zipfile import BadZipFile, ZipFile

from document_preview import WORD_HIGHLIGHTS, WORD_MARKS, word_runs, xml_member
from vault import MAX_ATTACHMENT, Vault, VaultError


NATIVE_FORMATS = frozenset(".pdf .docx .doc .rtf .odt .xlsx .xls .ods .pptx .ppt .odp .txt .md .csv .tsv".split())
WORD_PART = "word/document.xml"
WORD_NAMESPACES = (
    "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
    "http://purl.oclc.org/ooxml/wordprocessingml/main",
)
XML_NAMESPACE = "http://www.w3.org/XML/1998/namespace"
MAX_WORD_PARAGRAPH = 12_000


def word_paragraphs(archive):
    try:
        xml_member(archive, WORD_PART)
        xml = minidom.parseString(archive.read(WORD_PART))
    except (KeyError, ValueError, OSError, SyntaxError, ExpatError) as error:
        raise VaultError("The DOCX text could not be opened.", 422) from error
    namespace = xml.documentElement.namespaceURI
    if namespace not in WORD_NAMESPACES:
        raise VaultError("This DOCX uses an unsupported document format.", 415)
    paragraphs = {}
    for index, paragraph in enumerate(xml.getElementsByTagNameNS(namespace, "p")):
        runs = list(paragraph.getElementsByTagNameNS(namespace, "t"))
        if not runs or any(item.localName in {"tab", "br", "cr", "fldSimple", "fldChar", "drawing", "object", "p", "ins", "del"}
                           for item in paragraph.getElementsByTagNameNS(namespace, "*")):
            continue
        text = "".join(word_run_text(run) for run in runs)
        if len(text) <= MAX_WORD_PARAGRAPH:
            paragraphs[index] = (text, runs)
    return xml, paragraphs


def word_run_text(run):
    return "".join(child.data for child in run.childNodes if child.nodeType == Node.TEXT_NODE)


def word_text(data: bytes):
    try:
        with ZipFile(io.BytesIO(data)) as archive:
            _, paragraphs = word_paragraphs(archive)
    except BadZipFile as error:
        raise VaultError("The DOCX file is damaged.", 422) from error
    return [{"id": index, "text": value[0]} for index, value in paragraphs.items()]


def edit_word(data: bytes, changes, *, rich=False, lock_layout=False, structure=None):
    if structure is None and (not isinstance(changes, list) or not 0 < len(changes) <= 2000):
        raise VaultError("Choose the Word paragraphs to update.")
    output = io.BytesIO()
    try:
        with ZipFile(io.BytesIO(data)) as original:
            total_size = sum(member.file_size for member in original.infolist())
            if total_size > MAX_ATTACHMENT * 4 or len(original.namelist()) != len(set(original.namelist())):
                raise VaultError("Open this large or unsupported Word package in a desktop editor.", 413)
            xml, paragraphs = word_paragraphs(original)
            if structure is not None:
                update_word_structure(xml, structure)
            elif rich:
                update_word_runs(original, xml, changes, lock_layout=lock_layout)
            else:
                seen = set()
                for change in changes:
                    if not isinstance(change, dict) or type(change.get("id")) is not int:
                        raise VaultError("Invalid Word paragraph.")
                    index, text = change["id"], change.get("text")
                    if index not in paragraphs or index in seen or not valid_word_text(text):
                        raise VaultError("Enter plain text for each Word paragraph.")
                    seen.add(index)
                    old, runs = paragraphs[index]
                    if text != old:
                        replace_runs(xml, runs, old, text)
            with ZipFile(output, "w") as edited:
                for member in original.infolist():
                    if member.filename == WORD_PART:
                        edited.writestr(member, xml.toxml(encoding="utf-8"))
                    else:
                        if member.file_size > MAX_ATTACHMENT:
                            raise VaultError("A Word document component exceeds the attachment limit.", 413)
                        with original.open(member) as source, edited.open(member, "w") as target:
                            shutil.copyfileobj(source, target)
            if output.tell() > MAX_ATTACHMENT:
                raise VaultError("The edited document exceeds the attachment limit.", 413)
    except BadZipFile as error:
        raise VaultError("The DOCX file is damaged.", 422) from error
    return output.getvalue()


def valid_word_text(value, whitespace=""):
    return isinstance(value, str) and len(value) <= MAX_WORD_PARAGRAPH and not any(
        (ord(char) < 32 and char not in whitespace) or 0xD800 <= ord(char) <= 0xDFFF or ord(char) in {0xFFFE, 0xFFFF}
        for char in value
    )


def update_word_runs(archive, xml, changes, *, lock_layout=False):
    source = xml_member(archive, WORD_PART)
    originals = list(source.iterfind(".//{*}p"))
    ns = xml.documentElement.namespaceURI
    paragraphs = list(xml.getElementsByTagNameNS(ns, "p"))
    seen = set()
    total = 0
    for change in changes:
        index = change.get("id") if isinstance(change, dict) else None
        if type(index) is not int or not 0 <= index < len(paragraphs) or index in seen:
            raise VaultError("Invalid Word paragraph.")
        seen.add(index)
        paragraph = paragraphs[index]
        old = word_runs(originals[index])
        if old is None:
            raise VaultError("This Word paragraph contains an object that needs a desktop editor.", 415)
        items = [child for child in paragraph.childNodes if child.namespaceURI == ns and child.localName in {"r", "hyperlink"}]
        previous = [run for item in items for run in (direct_children(item, ns, "r") if item.localName == "hyperlink" else [item])]
        protected = [entry["source"] for entry in old if entry.get("object")]
        properties = direct_children(paragraph, ns, "pPr")
        section = direct_children(properties[0], ns, "sectPr") if properties else []
        after = change.get("after", [])
        if not isinstance(after, list) or len(after) > 200:
            raise VaultError("Too many new paragraphs.")
        if lock_layout and (after or change.get("remove") is True):
            raise VaultError("Unlock the Word layout before adding or removing blocks.", 422)
        can_remove = paragraph.parentNode.localName in {"body", "tc"}
        if change.get("remove") is True and can_remove:
            if protected or section:
                raise VaultError("Keep inline objects and section breaks in the document.", 422)
            if paragraph.parentNode.localName == "tc" and len(direct_children(paragraph.parentNode, ns, "p")) == 1:
                raise VaultError("A Word table cell needs a paragraph.")
            paragraph.parentNode.removeChild(paragraph)
            continue
        groups = [change.get("runs"), *after]
        for runs in groups:
            if not isinstance(runs, list) or not all(isinstance(segment, dict) for segment in runs):
                raise VaultError("Invalid document formatting.")
        protected_edit = [entry.get("source") for runs in groups for entry in runs if entry.get("object") is True]
        if protected_edit != protected:
            raise VaultError("Keep inline objects in their original order.", 422)
        rewritten = [make_word_runs(xml, paragraph, previous, old, runs) for runs in groups]
        total += sum(len(segment.get("text", "")) for runs in groups for segment in runs)
        if total > 500000:
            raise VaultError("The edited text exceeds the document edit limit.", 413)
        for item in items:
            paragraph.removeChild(item)
        for run in rewritten[0]:
            paragraph.appendChild(run)
        last = paragraph
        for runs in rewritten[1:]:
            sibling = xml.createElementNS(ns, word_name(paragraph, "p"))
            if properties:
                inherited = properties[0].cloneNode(True)
                for section_properties in direct_children(inherited, ns, "sectPr"):
                    inherited.removeChild(section_properties)
                sibling.appendChild(inherited)
            for run in runs:
                sibling.appendChild(run)
            paragraph.parentNode.insertBefore(sibling, last.nextSibling)
            last = sibling
        if section and last is not paragraph:
            properties[0].removeChild(section[0])
            direct_children(last, ns, "pPr")[0].appendChild(section[0])


def direct_children(node, namespace, local):
    return [child for child in node.childNodes if child.namespaceURI == namespace and child.localName == local]


def word_name(node, local):
    return f"{node.prefix}:{local}" if node.prefix else local


def update_word_structure(xml, operation):
    if not isinstance(operation, dict):
        raise VaultError("Choose a Word structure and action.")
    action = operation.get("action")
    if not isinstance(action, str):
        raise VaultError("Choose a Word structure and action.")
    if action in {"section-up", "section-down"}:
        reorder_word_section(xml, operation.get("section"), -1 if action == "section-up" else 1)
        return
    ns = xml.documentElement.namespaceURI
    tables = xml.getElementsByTagNameNS(ns, "tbl")
    table_number, row_number, column = (operation.get(key) for key in ("table", "row", "column"))
    if any(type(value) is not int or value < 0 for value in (table_number, row_number, column)) or table_number >= len(tables):
        raise VaultError("Choose a table cell first.")
    table = tables[table_number]
    rows = direct_children(table, ns, "tr")
    if row_number >= len(rows):
        raise VaultError("This table row could not be found.")
    row = rows[row_number]
    cells = direct_children(row, ns, "tc")
    if column >= len(cells):
        raise VaultError("This table cell could not be found.")
    if table.getElementsByTagNameNS(ns, "vMerge") or table.getElementsByTagNameNS(ns, "hMerge"):
        raise VaultError("Structural edits are unavailable for tables with legacy or vertical merges.", 415)

    def blank_cell(model, *, keep_span=False):
        cell = xml.createElementNS(ns, word_name(model, "tc"))
        props = direct_children(model, ns, "tcPr")
        if props:
            style = props[0].cloneNode(True)
            for attribute in direct_children(style, ns, "tcW") + ([] if keep_span else direct_children(style, ns, "gridSpan")):
                style.removeChild(attribute)
            cell.appendChild(style)
        cell.appendChild(xml.createElementNS(ns, word_name(model, "p")))
        return cell

    def cell_span(cell):
        props = direct_children(cell, ns, "tcPr")
        spans = direct_children(props[0], ns, "gridSpan") if props else []
        value = spans[0].getAttributeNS(ns, "val") if spans else "1"
        if not re.fullmatch(r"[0-9]{1,2}", value) or not 1 <= int(value) <= 30:
            raise VaultError("Invalid Word table grid.", 422)
        return int(value)

    def set_span(cell, count):
        props = direct_children(cell, ns, "tcPr")
        style = props[0] if props else xml.createElementNS(ns, word_name(cell, "tcPr"))
        if not props:
            cell.insertBefore(style, cell.firstChild)
        for attribute in direct_children(style, ns, "tcW") + direct_children(style, ns, "gridSpan"):
            style.removeChild(attribute)
        if count > 1:
            setting = xml.createElementNS(ns, word_name(cell, "gridSpan"))
            if cell.prefix:
                setting.setAttributeNS(ns, word_name(cell, "val"), str(count))
            else:
                setting.setAttribute("xmlns:w", ns)
                setting.setAttributeNS(ns, "w:val", str(count))
            style.insertBefore(setting, style.firstChild)

    selected = cells[column]
    if action == "add-row":
        if len(rows) >= 100:
            raise VaultError("This editor supports up to 100 rows per table.", 413)
        next_row = xml.createElementNS(ns, word_name(row, "tr"))
        for cell in cells:
            next_row.appendChild(blank_cell(cell, keep_span=True))
        table.insertBefore(next_row, row.nextSibling)
    elif action == "remove-row":
        if len(rows) == 1:
            raise VaultError("A Word table needs at least one row.")
        table.removeChild(row)
    elif action in {"add-column", "remove-column"}:
        each_row = [direct_children(item, ns, "tc") for item in rows]
        grids = direct_children(table, ns, "tblGrid")
        if len(grids) != 1 or any(len(items) != len(cells) or any(cell_span(cell) != 1 for cell in items) for items in each_row):
            raise VaultError("Unmerge the cells before editing the complete column.", 415)
        grid = grids[0]
        widths = direct_children(grid, ns, "gridCol")
        if len(widths) != len(cells):
            raise VaultError("The Word table has an irregular column grid.", 415)
        if action == "add-column":
            if len(cells) >= 30:
                raise VaultError("This editor supports up to 30 columns per table.", 413)
            grid.insertBefore(widths[column].cloneNode(True), widths[column].nextSibling)
            for items in each_row:
                reference = items[column]
                reference.parentNode.insertBefore(blank_cell(reference), reference.nextSibling)
        else:
            if len(cells) == 1:
                raise VaultError("A Word table needs at least one column.")
            grid.removeChild(widths[column])
            for items in each_row:
                items[column].parentNode.removeChild(items[column])
    elif action == "merge-right":
        if column + 1 >= len(cells):
            raise VaultError("Choose a cell with another cell to its right.")
        following = cells[column + 1]
        set_span(selected, cell_span(selected) + cell_span(following))
        for child in list(following.childNodes):
            if child.namespaceURI == ns and child.localName != "tcPr":
                selected.appendChild(child)
        row.removeChild(following)
    elif action == "split-cell":
        count = cell_span(selected)
        if count == 1:
            raise VaultError("Choose a horizontally merged cell to split.")
        set_span(selected, 1)
        following = selected.nextSibling
        for _ in range(count - 1):
            row.insertBefore(blank_cell(selected), following)
    else:
        raise VaultError("Choose a Word table action.")


def reorder_word_section(xml, index, offset):
    ns = xml.documentElement.namespaceURI
    containers = direct_children(xml.documentElement, ns, "body")
    if len(containers) != 1:
        raise VaultError("This Word document does not have an editable body.", 415)
    body = containers[0]
    final = direct_children(body, ns, "sectPr")
    if not final:
        raise VaultError("This document does not have independent Word sections.")
    groups, blocks = [], []
    for item in body.childNodes:
        if item.namespaceURI != ns or item.localName == "sectPr":
            continue
        blocks.append(item)
        props = direct_children(item, ns, "pPr")
        boundary = direct_children(props[0], ns, "sectPr") if props else []
        if boundary:
            groups.append((blocks, boundary[0]))
            blocks = []
    groups.append((blocks, final[0]))
    if type(index) is not int or not 0 <= index < len(groups) or not 0 <= index + offset < len(groups):
        raise VaultError("Choose a section with a neighboring section in that direction.")
    if any(direct_children(properties, ns, "headerReference") or direct_children(properties, ns, "footerReference") for _, properties in groups):
        raise VaultError("Sections with linked headers or footers need a layout editor to reorder them.", 415)
    groups.insert(index + offset, groups.pop(index))
    for items, properties in groups:
        properties.parentNode.removeChild(properties)
        for item in items:
            body.removeChild(item)
    for position, (items, properties) in enumerate(groups):
        if position + 1 < len(groups):
            if not items or items[-1].localName != "p":
                items.append(xml.createElementNS(ns, word_name(body, "p")))
            paragraph = items[-1]
            prior = direct_children(paragraph, ns, "pPr")
            props = prior[0] if prior else xml.createElementNS(ns, word_name(paragraph, "pPr"))
            if not prior:
                paragraph.insertBefore(props, paragraph.firstChild)
            props.appendChild(properties)
        for item in items:
            body.appendChild(item)
        if position + 1 == len(groups):
            body.appendChild(properties)


def make_word_runs(xml, paragraph, previous, old, segments):
    if not isinstance(segments, list) or len(segments) > 2000:
        raise VaultError("Invalid document formatting.")
    ns = paragraph.namespaceURI
    output = []
    parent = None
    length = 0

    def emit(run, source):
        nonlocal parent
        wrapper = source.parentNode if source is not None and source.parentNode.localName == "hyperlink" else None
        if wrapper is None:
            output.append(run)
        else:
            if wrapper is not parent:
                output.append(wrapper.cloneNode(False))
            output[-1].appendChild(run)
        parent = wrapper

    for segment in segments:
        if not isinstance(segment, dict):
            raise VaultError("Invalid document formatting.")
        index = segment.get("source")
        if index is not None and (type(index) is not int or not 0 <= index < len(previous)):
            raise VaultError("Invalid formatting source.")
        source = previous[index] if index is not None else None
        existing = old[index] if index is not None else {}
        if segment.get("object") is True:
            if not existing.get("object") or segment.get("text", "") != "":
                raise VaultError("Invalid Word inline object.")
            emit(source.cloneNode(True), source)
            continue
        if existing.get("object") or not valid_word_text(segment.get("text"), "\n\t"):
            raise VaultError("Invalid text in a Word paragraph.")
        text = segment["text"]
        length += len(text)
        if length > MAX_WORD_PARAGRAPH:
            raise VaultError("The edited Word paragraph is too large.", 413)
        run = xml.createElementNS(ns, word_name(paragraph, "r"))
        source_properties = direct_children(previous[index], ns, "rPr") if index is not None else []
        properties = source_properties[0].cloneNode(True) if source_properties else xml.createElementNS(ns, word_name(paragraph, "rPr"))
        family = segment.get("font")
        if family is not None and family != existing.get("font"):
            if not isinstance(family, str) or not re.fullmatch(r"[\w .-]{1,80}", family):
                raise VaultError("Invalid Word font family.")
            for node in direct_children(properties, ns, "rFonts"):
                properties.removeChild(node)
            font = xml.createElementNS(ns, word_name(paragraph, "rFonts"))
            if not paragraph.prefix:
                font.setAttribute("xmlns:w", ns)
            for field in ("ascii", "hAnsi"):
                font.setAttributeNS(ns, f"{paragraph.prefix or 'w'}:{field}", family)
            properties.insertBefore(font, properties.firstChild)
        for key, kind in {**WORD_MARKS, "size": "sz", "highlight": "highlight", "color": "color"}.items():
            if key not in segment or segment[key] == existing.get(key):
                continue
            value = segment[key]
            for node in direct_children(properties, ns, kind):
                properties.removeChild(node)
            if key == "size" and value is not None:
                if type(value) not in {int, float} or not 6 <= value <= 96 or value * 2 != int(value * 2):
                    raise VaultError("Invalid font size.")
                value = str(int(value * 2))
            elif key == "highlight":
                if value is not None and (not isinstance(value, str) or value not in WORD_HIGHLIGHTS):
                    raise VaultError("Invalid highlight color.")
                value = WORD_HIGHLIGHTS.get(value, "none")
            elif key == "color":
                if value is not None and (not isinstance(value, str) or not re.fullmatch(r"#[0-9a-fA-F]{6}", value)):
                    raise VaultError("Invalid Word text color.")
                value = value[1:].upper() if value is not None else "auto"
            elif key in WORD_MARKS:
                if not isinstance(value, bool):
                    raise VaultError("Invalid Word text style.")
                value = ("single" if value else "none") if key == "underline" else ("1" if value else "0")
            if value is not None:
                attribute = xml.createElementNS(ns, word_name(paragraph, kind))
                name = word_name(paragraph, "val")
                if ":" not in name:
                    attribute.setAttribute("xmlns:w", ns)
                    name = "w:val"
                attribute.setAttributeNS(ns, name, value)
                properties.appendChild(attribute)
        if properties.childNodes:
            run.appendChild(properties)
        for piece in re.split("([\n\t])", text):
            if piece in {"\n", "\t"}:
                run.appendChild(xml.createElementNS(ns, word_name(paragraph, "br" if piece == "\n" else "tab")))
            elif piece:
                leaf = xml.createElementNS(ns, word_name(paragraph, "t"))
                leaf.setAttributeNS(XML_NAMESPACE, "xml:space", "preserve")
                leaf.appendChild(xml.createTextNode(piece))
                run.appendChild(leaf)
        if run.childNodes:
            emit(run, source)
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
            run.setAttributeNS(XML_NAMESPACE, "xml:space", "preserve")
        offset = next_offset


class WorkingCopies:
    def __init__(self, vault: Vault, enabled: bool = False):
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
        return {"checksum": hashlib.sha256(data).hexdigest(),
                "native": self.enabled and Path(details["name"]).suffix.lower() in NATIVE_FORMATS,
                "workingCopy": (note_id, file_id) in self.copies}

    def open(self, note_id, file_id):
        details, data = self.vault.editable_attachment(note_id, file_id)
        suffix = Path(details["name"]).suffix.lower()
        if not self.enabled or suffix not in NATIVE_FORMATS:
            raise VaultError("Download and edit this file, then upload the edited version.", 415)
        key = (note_id, file_id)
        if key in self.copies:
            directory, path, digest = self.copies[key]
        else:
            directory = TemporaryDirectory(prefix="memory-map-edit-", ignore_cleanup_errors=True)
            path = Path(directory.name) / ("Document" + suffix)
            try:
                path.write_bytes(data)
            except OSError:
                directory.cleanup()
                raise
            digest = hashlib.sha256(data).hexdigest()
            self.copies[key] = directory, path, digest
        try:
            if sys.platform == "win32":
                os.startfile(path)
            else:
                opener = "/usr/bin/open" if sys.platform == "darwin" else shutil.which("xdg-open")
                if opener is None:
                    raise OSError("No system document launcher")
                subprocess.Popen([opener, str(path)], stdin=subprocess.DEVNULL,
                                 stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except OSError as error:
            raise VaultError("The desktop editor could not open. Download the file and upload the edited version.", 422) from error
        return {"workingCopy": True}

    def save(self, note_id, file_id):
        key = (note_id, file_id)
        if key not in self.copies:
            raise VaultError("Open a working copy first.", 409)
        directory, path, digest = self.copies[key]
        try:
            flags = os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_BINARY", 0)
            with os.fdopen(os.open(path, flags), "rb") as handle:
                start = os.fstat(handle.fileno())
                if path.is_symlink() or not stat.S_ISREG(start.st_mode):
                    raise OSError("Invalid working copy")
                data = handle.read(MAX_ATTACHMENT + 1)
                if start.st_mtime_ns != os.fstat(handle.fileno()).st_mtime_ns:
                    raise OSError("Working copy is still being written")
        except OSError as error:
            raise VaultError("Finish saving the working copy, then try again.", 409) from error
        result = self.vault.replace_attachment(note_id, file_id, path.name, digest, data)
        self.copies[key] = directory, path, result["checksum"]
        return result
