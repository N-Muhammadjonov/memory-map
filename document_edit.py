"""Round-trip supported attachments through the system document editor."""

from __future__ import annotations

import hashlib
import io
import os
import shutil
import stat
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from xml.dom import Node, minidom
from xml.parsers.expat import ExpatError
from zipfile import BadZipFile, ZipFile

from document_preview import xml_member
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


def edit_word(data: bytes, changes):
    if not isinstance(changes, list) or not 0 < len(changes) <= 2000:
        raise VaultError("Choose the Word paragraphs to update.")
    output = io.BytesIO()
    try:
        with ZipFile(io.BytesIO(data)) as original:
            total_size = sum(member.file_size for member in original.infolist())
            if total_size > MAX_ATTACHMENT * 4 or len(original.namelist()) != len(set(original.namelist())):
                raise VaultError("Open this large or unsupported Word package in a desktop editor.", 413)
            xml, paragraphs = word_paragraphs(original)
            seen = set()
            for change in changes:
                if not isinstance(change, dict) or type(change.get("id")) is not int:
                    raise VaultError("Invalid Word paragraph.")
                index, text = change["id"], change.get("text")
                if index not in paragraphs or index in seen or not isinstance(text, str) or len(text) > MAX_WORD_PARAGRAPH or any(
                    ord(char) < 32 or 0xD800 <= ord(char) <= 0xDFFF or ord(char) in {0xFFFE, 0xFFFF} for char in text
                ):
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
