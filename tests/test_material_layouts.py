import io
import shutil
import sys
import unittest
from xml.etree import ElementTree
from zipfile import ZipFile

from document_edit import edit_word
from document_preview import preview_office
from pdf_content import FONT_DIRECTORY, edit_pdf_content, pdf_editor_page
from vault import VaultError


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
