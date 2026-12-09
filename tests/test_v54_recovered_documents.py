"""Real export/API acceptance checks for the recovered V54 candidate."""
import io
import unittest
import zipfile
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.error import HTTPError
from test_vault import LocalApp, PASSWORD


class RecoveredV54Documents(unittest.TestCase):
    def test_real_document_and_print_exports(self):
        with TemporaryDirectory(prefix="mm-v54-document-") as tmp:
            vault = Path(tmp) / "test.xotira"
            with LocalApp(vault) as app:
                app.call("/api/create", {"password": PASSWORD})
                note = app.call("/api/notes", {"notes": [{"title": "Native document QA", "body": "# Document check\n\n**Private export fixture**\n\n- First item"}]})["ids"][0]
                route = "/api/notes/" + note
                with self.assertRaises(HTTPError) as denied:
                    app.call(route + "/export?format=docx", auth=False, raw=True)
                self.assertEqual(denied.exception.code, 401)
                data = app.call(route + "/export?format=docx", raw=True)
                with zipfile.ZipFile(io.BytesIO(data)) as doc:
                    self.assertIsNone(doc.testzip())
                    self.assertIn(b"Private export fixture", doc.read("word/document.xml"))
                import pypdfium2 as pdfium
                pdf = app.call(route + "/export?format=pdf", raw=True)
                printed = app.call(route + "/print", {"paper":"a4","orientation":"portrait","width":210,"height":297,"margin":12,"pagesPerSheet":1,"pages":""}, raw=True)
                for raw in (pdf, printed):
                    self.assertTrue(raw.startswith(b"%PDF-"))
                    document = pdfium.PdfDocument(raw)
                    try:
                        self.assertGreater(len(document), 0)
                    finally:
                        document.close()
                app.call("/api/lock", {})
                with self.assertRaises(HTTPError) as locked:
                    app.call(route + "/export?format=pdf", raw=True)
                self.assertEqual(locked.exception.code, 423)
            self.assertNotIn(b"Private export fixture", vault.read_bytes())
