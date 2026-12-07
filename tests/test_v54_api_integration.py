"""V54 folder and relationship regressions through the production HTTP API.

Uses the existing isolated Google account fixture and a real encrypted Vault.
Never opens a user's actual vault or substitutes a mock folder backend.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.error import HTTPError
import unittest

from test_vault import LocalApp, PASSWORD, ROOT


class V54APIIntegration(unittest.TestCase):
    def assert_status(self, status, callback):
        with self.assertRaises(HTTPError) as caught:
            callback()
        self.assertEqual(caught.exception.code, status)

    def test_folder_relationship_rename_trash_and_reopen(self):
        with TemporaryDirectory(prefix="memorymap-v54-api-") as tmp:
            path = Path(tmp) / "v54.xotira"
            with LocalApp(path) as app:
                self.assert_status(401, lambda: app.call("/api/folders", auth=False))
                self.assert_status(423, lambda: app.call("/api/folders"))
                app.call("/api/create", {"password": PASSWORD})
                def folder(action, **values):
                    return app.call("/api/folders", {"action": action, **values})
                self.assertEqual(folder("create", name="Study", parent="")["folder"], "Study")
                self.assertEqual(folder("create", name="IELTS", parent="Study")["folder"], "Study/IELTS")
                a = folder("note", folder="Study/IELTS", note={
                    "title": "Education vocabulary", "body": "Private vocabulary marker"
                })["ids"][0]
                b = app.call("/api/notes", {"notes": [{
                    "title": "English MOC", "body": "Original English content"
                }]})["ids"][0]
                self.assertIn("Study/IELTS", app.call("/api/folders")["folders"])
                self.assertIn("Study/IELTS", app.call("/api/graph")["folders"])
                p = lambda ident: "/api/notes/" + ident
                e = p(b) + "/entity"
                before = app.call(e)["revision"]
                related = {"type": "related_to", "target": a}
                updated = app.call(e, {"revision": before, "fields": {"relationships": [related]}})
                self.assertEqual(updated["fields"]["relationships"], [related])
                one, two = app.call(p(a)), app.call(p(b))
                self.assertIn("[[xotira:" + b + "|English MOC]]", one["body"])
                self.assertIn("[[xotira:" + a + "|Education vocabulary]]", two["body"])
                self.assertIn([a, b], app.call("/api/graph")["edges"])
                self.assertIn([b, a], app.call("/api/graph")["edges"])
                app.call(e, {"revision": updated["revision"], "fields": {"relationships": [related, related]}})
                self.assertEqual(app.call(p(a))["revision"], one["revision"])
                self.assertEqual(app.call(p(b))["revision"], two["revision"])
                app.call(p(a), {"revision": one["revision"], "title": "Education and IELTS",
                                "body": one["body"], "tags": one["tags"]})
                two = app.call(p(b))
                synced = app.call(p(b) + "/sync-relationships", {"revision": two["revision"]})
                self.assertIn("[[xotira:" + a + "|Education and IELTS]]", synced["body"])
                self.assertNotIn("|Education vocabulary]]", synced["body"])
                self.assert_status(409, lambda: app.call(p(b) + "/sync-relationships",
                                                         {"revision": synced["revision"] - 1}))
                preview = folder("delete-preview", folder="Study/IELTS")
                self.assertEqual(preview["noteCount"], 1)
                c = folder("note", folder="Study/IELTS", note={"title": "Additional note"})["ids"][0]
                self.assert_status(409, lambda: folder("delete", folder="Study/IELTS", token=preview["token"]))
                self.assertFalse(app.call(p(a))["trashed"])
                self.assertFalse(app.call(p(c))["trashed"])
                preview = folder("delete-preview", folder="Study/IELTS")
                result = folder("delete", folder="Study/IELTS", token=preview["token"])
                self.assertEqual(set(result["ids"]), {a, c})
                self.assertNotIn("Study/IELTS", app.call("/api/folders")["folders"])
                trashed = {n["id"] for n in app.call("/api/graph?trash=1")["nodes"]}
                self.assertTrue({a, c} <= trashed)
                self.assertNotIn(b, trashed)
                old = app.call(p(a))
                app.call(p(a), {"revision": old["revision"], "trashed": False})
                self.assertIn("Private vocabulary marker", app.call(p(a))["body"])
                self.assertFalse(app.call(p(a))["trashed"])
                app.call("/api/lock", {})
                self.assert_status(423, lambda: app.call("/api/folders"))
            self.assertNotIn(b"Private vocabulary marker", path.read_bytes())
            with LocalApp(path) as app:
                app.call("/api/unlock", {"password": PASSWORD})
                self.assertEqual(app.call(p(a))["title"], "Education and IELTS")
                self.assertIn("[[xotira:" + a + "|Education and IELTS]]", app.call(p(b))["body"])
                self.assertTrue(app.call(p(c))["trashed"])

    def test_new_web_modules_are_served(self):
        with TemporaryDirectory(prefix="memorymap-v54-web-") as tmp:
            with LocalApp(Path(tmp) / "v54.xotira") as app:
                for name in ("material-format.js", "material-history.js", "material-review.js",
                             "pdf-studio.js", "print-preview.js", "word-model.js", "word-structure.js"):
                    with self.subTest(name=name):
                        self.assertEqual(app.call("/" + name, auth=False, raw=True),
                                         (ROOT / "web" / name).read_bytes())


if __name__ == "__main__":
    unittest.main()
