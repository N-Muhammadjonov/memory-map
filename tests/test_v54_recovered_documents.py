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

    def test_word_preview_edit_and_version_survive_password_recovery(self):
        from hashlib import sha256

        with TemporaryDirectory(prefix="mm-v55-word-") as tmp:
            vault = Path(tmp) / "test.xotira"
            with LocalApp(vault) as app:
                app.call("/api/create", {"password": PASSWORD})
                note = app.call("/api/notes", {"notes": [
                    {"title": "Word recovery", "body": "Original confidential Word paragraph"}
                ]})["ids"][0]
                note_route = f"/api/notes/{note}"
                original = app.call(note_route + "/export?format=docx", raw=True)
                attachment = app.upload(note, "draft.docx", original)["id"]
                route = f"{note_route}/files/{attachment}"
                preview = app.call(route + "?view=document&layout=page&images=refs")
                self.assertTrue(any(block.get("runs") for block in preview["sections"][0]["blocks"]))
                paragraphs = app.call(route + "?view=docx-edit")["paragraphs"]
                paragraph = next(p for p in paragraphs if "Original confidential" in p["text"])
                edit = {"checksum": sha256(original).hexdigest(),
                        "paragraphs": [{"id": paragraph["id"], "text": "Edited Word paragraph"}]}
                edited = app.call(route + "?view=docx-edit", edit)
                self.assertTrue(edited["changed"])
                with self.assertRaises(HTTPError) as stale:
                    app.call(route + "?view=docx-edit", edit)
                self.assertEqual(stale.exception.code, 409)
                stale.exception.close()
                self.assertEqual(app.call(route + "?view=file-versions")["versions"][0]["revision"], 1)
                recovery_key = app.call("/api/recovery-key", {})["recoveryKey"]
                app.call("/api/lock", {})
                with self.assertRaises(HTTPError) as locked:
                    app.call(route + "?view=file-versions")
                self.assertEqual(locked.exception.code, 423)
                locked.exception.close()
                app.call("/api/recover", {"recoveryKey": recovery_key, "newPassword": PASSWORD + " new"})
                app.call(route + "?view=file-versions", {"revision": 1, "checksum": edited["checksum"]})
                self.assertEqual(app.call(route, raw=True), original)
            self.assertNotIn(b"Original confidential Word paragraph", vault.read_bytes())

    def test_pdf_radio_controls_save_and_move(self):
        from hashlib import sha256

        with TemporaryDirectory(prefix="mm-v55-pdf-") as tmp, LocalApp(Path(tmp) / "test.xotira") as app:
            app.call("/api/create", {"password": PASSWORD})
            note = app.call("/api/notes", {"notes": [{"title": "PDF test", "body": "Form fixture"}]})["ids"][0]
            note_route = f"/api/notes/{note}"
            original = app.call(note_route + "/export?format=pdf", raw=True)
            attachment = app.upload(note, "test.pdf", original)["id"]
            route = f"{note_route}/files/{attachment}?view=pdf-form-field"
            self.assertEqual(app.call(route)["radioGroups"], [])
            updated = app.call(route, {"checksum": sha256(original).hexdigest(), "field": {
                "kind": "radio", "page": 1, "name": "Choice", "options": ["O‘zbekiston", "English"],
                "default": "English", "rectangle": [.1, .15, .75, .35],
            }})
            self.assertTrue(updated["changed"])
            before = app.call(route)["radioGroups"][0]
            self.assertEqual((before["name"], before["page"]), ("Choice", 1))
            app.call(route, {"checksum": updated["checksum"], "field": {
                "action": "move-radio", "name": "Choice", "page": 1, "rectangle": [.2, .40, .9, .60],
            }})
            after = app.call(route)["radioGroups"][0]
            self.assertGreater(after["rectangle"][1], before["rectangle"][1])
