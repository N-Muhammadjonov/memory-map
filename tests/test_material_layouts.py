import io
import tempfile
import shutil
import sys
import unittest
from contextlib import closing
from xml.etree import ElementTree
from zipfile import ZipFile
from hashlib import sha256
from pathlib import Path
from unittest.mock import patch

from document_edit import edit_word
from document_preview import preview_office
from pdf_content import FONT_DIRECTORY, edit_pdf_content, edit_pdf_pages, pdf_editor_page
from vault import Vault, VaultError
import markdown_mirror


def complex_docx():
    from PIL import Image

    image = io.BytesIO()
    Image.new("RGB", (36, 20), (38, 114, 87)).save(image, "PNG")
    document = b'''<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
        xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
        xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
        xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
        <w:body><w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="240" w:line="480"/></w:pPr>
        <w:r><w:t>The opening text</w:t></w:r><w:r><w:drawing><wp:inline><a:blip r:embed="rImage"/></wp:inline></w:drawing></w:r>
        <w:hyperlink r:id="rLink"><w:r><w:t>Read the source</w:t></w:r></w:hyperlink></w:p>
        <w:tbl><w:tr><w:tc><w:tcPr><w:gridSpan w:val="2"/><w:vMerge w:val="restart"/></w:tcPr>
        <w:p><w:r><w:t>Merged heading</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>First row</w:t></w:r></w:p></w:tc></w:tr>
        <w:tr><w:tc><w:tcPr><w:gridSpan w:val="2"/><w:vMerge/></w:tcPr><w:p/></w:tc>
        <w:tc><w:p><w:r><w:t>Second row</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
        <w:p><w:pPr><w:sectPr><w:pgSz w:w="12240" w:h="15840"/></w:sectPr></w:pPr><w:r><w:t>Section ending</w:t></w:r></w:p>
        <w:p><w:r><w:t>Landscape appendix</w:t></w:r></w:p>
        <w:sectPr><w:pgSz w:w="16840" w:h="11900"/><w:pgMar w:left="1440" w:right="1440"/></w:sectPr></w:body></w:document>'''
    relationships = b'''<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rImage" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image.png"/>
        <Relationship Id="rLink" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.org/" TargetMode="External"/>
        </Relationships>'''
    result = io.BytesIO()
    with ZipFile(result, "w") as archive:
        archive.writestr("word/document.xml", document)
        archive.writestr("word/_rels/document.xml.rels", relationships)
        archive.writestr("word/media/image.png", image.getvalue())
    return result.getvalue()


def scanned_pdf():
    from PIL import Image, ImageDraw, ImageFont

    image = Image.new("RGB", (1400, 1800), (248, 246, 238))
    draw = ImageDraw.Draw(image)
    font = ImageFont.truetype(str(FONT_DIRECTORY / "LiberationSans-Regular.ttf"), 68)
    draw.text((145, 202), "Memory Map scan original", fill=(26, 24, 21), font=font)
    draw.text((145, 365), "The next line stays unchanged.", fill=(26, 24, 21), font=font)
    draw.rectangle((90, 850, 1100, 950), fill=(78, 124, 82))
    buffer = io.BytesIO()
    image.save(buffer, "PDF", resolution=144, save_all=True, append_images=[image])
    return buffer.getvalue()


class MaterialLayoutTests(unittest.TestCase):
    def test_word_table_commands_and_sections_keep_document_objects(self):
        package = io.BytesIO()
        with ZipFile(package, "w") as archive:
            archive.writestr("word/document.xml", '''<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
              <w:body><w:tbl><w:tblGrid><w:gridCol w:w="1440"/><w:gridCol w:w="1440"/></w:tblGrid>
              <w:tr><w:tc><w:p><w:r><w:t>First</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Second</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
              <w:p><w:pPr><w:sectPr><w:pgSz w:w="12240" w:h="15840"/></w:sectPr></w:pPr><w:r><w:t>Portrait</w:t></w:r></w:p>
              <w:p><w:r><w:t>Landscape</w:t></w:r></w:p><w:sectPr><w:pgSz w:w="15840" w:h="12240"/></w:sectPr></w:body></w:document>''')
        content = package.getvalue()

        for action in ("add-row", "add-column", "merge-right"):
            content = edit_word(content, None, structure={"action": action, "table": 0, "row": 0, "column": 0})
        sheet, = preview_office("table.docx", content, detailed=True)["sections"]
        table = sheet["blocks"][0]
        self.assertEqual(len(table["rows"]), 2)
        self.assertEqual(table["spans"][0][0]["colSpan"], 2)
        for action, row, column in (("split-cell", 0, 0), ("remove-column", 0, 1), ("remove-row", 1, 0)):
            content = edit_word(content, None, structure={"action": action, "table": 0, "row": row, "column": column})
        content = edit_word(content, None, structure={"action": "section-up", "section": 1})
        sheet, = preview_office("table.docx", content, detailed=True)["sections"]
        self.assertEqual(sheet["blocks"][0]["text"], "Landscape")
        self.assertEqual([item["layout"]["width"] for item in sheet["sheets"]], [792, 612])
        self.assertIn("First", sheet["blocks"][1]["rows"][0][0])

    def test_pdf_pages_and_snapshot_restore_keep_page_annotations_associated(self):
        try:
            import pypdfium2 as pdf
        except ImportError:
            self.skipTest("Desktop PDF support is not installed")
        data = io.BytesIO()
        with pdf.PdfDocument.new() as seed:
            for width, height in [(310, 450), (320, 460), (330, 470)]:
                seed.new_page(width, height).close()
            seed.save(data)
        initial = data.getvalue()
        output, page_map = edit_pdf_pages(initial, [{"page": 3, "rotate": 90}, {"page": 1}], [initial])
        with pdf.PdfDocument(output) as result:
            self.assertEqual(len(result), 5)
            with closing(result[0]) as first:
                self.assertEqual(first.get_rotation(), 90)
                self.assertEqual(tuple(first.get_size()), (470, 330))
            self.assertEqual(tuple(result.get_page_size(1)), (310, 450))
        exported, _ = edit_pdf_pages(initial, [{"page": 2}], extract=True)
        with pdf.PdfDocument(exported) as result:
            self.assertEqual(len(result), 1)
            self.assertEqual(tuple(result.get_page_size(0)), (320, 460))
        with tempfile.TemporaryDirectory() as folder:
            vault = Vault(Path(folder) / "archive.xotira")
            vault.unlock("fixture archive passphrase", create=True)
            note, = vault.create_notes([{"title": "Reference", "body": "PDF"}])
            original = vault.store_attachment(note, "original.pdf", initial)
            mark = {"kind": "text", "color": "#333333", "size": 16, "point": [.25, .4], "text": "Third page"}
            vault.attachment_markup(note, original["id"], 3, {"revision": 0, "marks": [mark]})
            result = vault.replace_attachment(note, original["id"], "original.pdf", sha256(initial).hexdigest(), output, page_map=page_map)
            self.assertEqual(vault.attachment_markup(note, original["id"], 1)["marks"][0]["point"], [.6, .25])
            revision, = vault.attachment_versions(note, original["id"])
            recovery = vault.generate_recovery_key()
            vault.unlock_with_recovery(recovery, "fixture changed passphrase")
            name, previous, markup = vault.attachment_version(note, original["id"], revision["revision"])
            self.assertEqual(previous, initial)
            vault.replace_attachment(note, original["id"], name, result["checksum"], previous, restore_markup=markup)
            self.assertEqual(vault.attachment_markup(note, original["id"], 3)["marks"], [mark])
            self.assertEqual(len(vault.attachment_versions(note, original["id"])), 2)

    def test_open_workspace_recovers_interrupted_publish_and_exports_standard_files(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            vault = Vault(root / "archive.xotira")
            vault.unlock("fixture archive passphrase", create=True)
            one, two = vault.create_notes([{"title": "One", "body": "Before"}, {"title": "Two", "body": "Before"}])
            path = root / "Obsidian Vault"
            path.mkdir()
            path = path.resolve()
            (path / "MOC-Reference.md").write_text("External file")
            markdown_mirror.set_config(vault, str(path), True)
            markdown_mirror.sync_mirror(vault)
            for ident, title in ((one, "One"), (two, "Two")):
                vault.update_note(ident, {"revision": 1, "title": title, "tags": [], "body": "After"})
            replace = markdown_mirror.os.replace

            def interrupt(src, dst):
                if dst == path / "Two.md":
                    raise OSError("interrupted")
                replace(src, dst)

            with patch.object(markdown_mirror.os, "replace", side_effect=interrupt), self.assertRaises(OSError):
                markdown_mirror.sync_mirror(vault)
            self.assertEqual((path / "One.md").read_text(), "After")
            self.assertEqual((path / "Two.md").read_text(), "Before")
            markdown_mirror.sync_mirror(vault)
            self.assertEqual((path / "Two.md").read_text(), "After")
            self.assertEqual((path / "MOC-Reference.md").read_text(), "External file")
            asset = vault.store_attachment(one, "pages.pdf", b"%PDF-1.7 sample")
            with ZipFile(io.BytesIO(), "w") as archive:
                markdown_mirror.add_ai_workspace(vault, archive)
                self.assertIn("assets/" + asset["id"] + "/pages.pdf", archive.namelist())
                self.assertIn("_meta/MemoryMap AI Index.json", archive.namelist())
                self.assertFalse(any(name.endswith((".xotira", ".lock", ".xotira-mirror.json")) for name in archive.namelist()))

    def test_docx_mixed_runs_tables_and_section_roundtrip(self):
        try:
            original = complex_docx()
        except ImportError:
            self.skipTest("Desktop image support is not installed")
        layout, = preview_office("layout.docx", original, detailed=True)["sections"]
        self.assertEqual(layout["layout"], {"width": 842, "height": 595, "right": 72, "left": 72})
        first, table, section, appendix = layout["blocks"]
        self.assertEqual(appendix["text"], "Landscape appendix")
        self.assertEqual([sheet["layout"]["width"] for sheet in layout["sheets"]], [612, 842])
        self.assertEqual([(sheet["start"], sheet["end"]) for sheet in layout["sheets"]], [(0, 3), (3, 4)])
        self.assertEqual(first["layout"], {"align": "center", "before": 12, "line": 2})
        self.assertTrue(first["runs"][1]["images"][0]["image"].startswith("data:image/png;base64,"))
        self.assertTrue(first["runs"][2]["link"])
        self.assertEqual(table["spans"][0][0], {"colSpan": 2, "rowSpan": 2})
        self.assertEqual(table["rows"][1], ["Second row"])
        with self.assertRaises(VaultError):
            edit_word(original, [{"id": 0, "runs": [{"text": "Object missing"}]}], rich=True)
        changed = edit_word(original, [
            {"id": 0, "runs": [{"source": 0, "text": "Updated opening"}, {"source": 1, "object": True},
                                {"source": 2, "text": "Updated link", "bold": True}]},
            {"id": table["cells"][1][0][0]["wordId"], "runs": [{"text": "Updated row"}]},
            {"id": section["wordId"], "runs": [{"text": "Section starts"}], "after": [[{"text": "Section finishes"}]]},
        ], rich=True)
        with ZipFile(io.BytesIO(original)) as source, ZipFile(io.BytesIO(changed)) as edited:
            for member in ("word/media/image.png", "word/_rels/document.xml.rels"):
                self.assertEqual(source.read(member), edited.read(member))
            document = ElementTree.fromstring(edited.read("word/document.xml"))
        self.assertEqual(document.findtext(".//{*}hyperlink/{*}r/{*}t"), "Updated link")
        self.assertEqual(len(document.findall(".//{*}drawing")), 1)
        paragraph = next(node for node in document.findall(".//{*}p") if node.findtext("{*}r/{*}t") == "Section finishes")
        self.assertIsNotNone(paragraph.find("{*}pPr/{*}sectPr"))
        self.assertIn("Updated row", list(document.itertext()))

    @unittest.skipUnless(sys.platform == "darwin" or shutil.which("tesseract"), "Local OCR is not installed")
    def test_ocr_edits_actual_pdf_and_preserves_other_scan_pixels(self):
        try:
            import pypdfium2 as pdf
            original = scanned_pdf()
        except ImportError:
            self.skipTest("Desktop PDF support is not installed")
        self.assertEqual(pdf_editor_page(original, 1)["runs"], [])
        recognized = pdf_editor_page(original, 1, scan=True)
        line = next(run for run in recognized["runs"] if "scan original" in run["text"])
        changes = [{"id": line["id"], "runs": [{"text": "Memory Map scan corrected", "bold": True}]}]
        with self.assertRaises(VaultError):
            edit_pdf_content(original, 1, changes, scan=True, recognition="stale")
        updated = edit_pdf_content(original, 1, changes, scan=True, recognition=recognized["recognition"])
        self.assertIn("scan corrected", pdf_editor_page(updated, 1)["runs"][0]["text"])
        remaining = pdf_editor_page(updated, 1, scan=True)["runs"]
        self.assertTrue(any("stays unchanged" in row["text"] for row in remaining))
        self.assertFalse(any("scan original" in row["text"] for row in remaining))
        with pdf.PdfDocument(original) as source, pdf.PdfDocument(updated) as edited:
            self.assertEqual(len(edited), 2)
            self.assertEqual(source[1].render().to_pil().tobytes(), edited[1].render().to_pil().tobytes())
