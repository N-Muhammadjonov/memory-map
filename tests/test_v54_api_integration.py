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
                self.assert_status(409, lambda: folder("delete", folder="Study/IELTS", token=preview["token"], deleteContents=True))
                self.assertFalse(app.call(p(a))["trashed"])
                self.assertFalse(app.call(p(c))["trashed"])
                preview = folder("delete-preview", folder="Study/IELTS")
                result = folder("delete", folder="Study/IELTS", token=preview["token"], deleteContents=True)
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

    def test_delete_container_keep_contents_and_reset_positions(self):
        with TemporaryDirectory(prefix="memorymap-v54-keep-") as tmp:
            path = Path(tmp) / "v54.xotira"
            with LocalApp(path) as app:
                app.call("/api/create", {"password": PASSWORD})
                app.import_folder("Study", {
                    "Container/First.md": b"Private body\n[[Sub/Child]]\n[photo](photo.png)",
                    "Container/Sub/Child.md": b"[[../First]]",
                    "Container/photo.png": b"sample image bytes",
                    "Outside.md": b"[[Container/First]]",
                })
                graph = app.call("/api/graph")
                by_path = {n["path"]: n for n in graph["nodes"]}
                first = by_path["Container/First.md"]["id"]
                child = by_path["Container/Sub/Child.md"]["id"]
                outside = by_path["Outside.md"]["id"]
                file = next(f for f in graph["files"] if f["path"] == "Container/photo.png")
                def folder(action, **values):
                    return app.call("/api/folders", {"action": action, **values})
                def note(ident):
                    return app.call("/api/notes/" + ident)
                preview = folder("delete-preview", folder="Study/Container")
                self.assertEqual(preview["noteCount"], 2)
                self.assertEqual(preview["fileCount"], 1)
                self.assert_status(400, lambda: folder("delete", folder="Study/Container",
                                                       token=preview["token"], deleteContents="true"))
                result = folder("delete", folder="Study/Container", token=preview["token"],
                                deleteContents=False)
                self.assertFalse(result["deleteContents"])
                self.assertEqual(result["ids"], [])
                self.assertEqual(result["fileIds"], [])
                self.assertEqual(note(first)["path"], "First.md")
                self.assertEqual(note(child)["path"], "Sub/Child.md")
                self.assertIn("Private body", note(first)["body"])
                self.assertFalse(note(first)["trashed"])
                self.assertIn(first, note(outside)["links"].values())
                self.assertIn(child, note(first)["links"].values())
                self.assertIn(first, note(child)["links"].values())
                graph = app.call("/api/graph")
                self.assertEqual(next(f for f in graph["files"] if f["id"] == file["id"])["path"],
                                 "photo.png")
                self.assertNotIn("Study/Container", graph["folders"])
                self.assertIn("Study/Sub", graph["folders"])
                app.call("/api/graph/position", {"id": first, "position": [1, 2, 3]})
                self.assertEqual(app.call("/api/graph")["positions"][first], [1, 2, 3])
                self.assert_status(400, lambda: app.call("/api/graph/positions/reset"))
                self.assert_status(401, lambda: app.call("/api/graph/positions/reset", {}, auth=False))
                self.assertEqual(app.call("/api/graph/positions/reset", {}), {"ok": True})
                self.assertEqual(app.call("/api/graph")["positions"], {})
                app.call("/api/graph/position", {"id": first, "position": [3, 2, 1]})
                self.assertEqual(app.call("/api/graph")["positions"][first], [3, 2, 1])
            with LocalApp(path) as app:
                app.call("/api/unlock", {"password": PASSWORD})
                self.assertEqual(app.call("/api/notes/" + first)["path"], "First.md")
                self.assertEqual(app.call("/api/graph")["positions"][first], [3, 2, 1])

    def test_reserved_root_names_keep_contents(self):
        with TemporaryDirectory(prefix="memorymap-v54-root-") as tmp:
            path = Path(tmp) / "v54.xotira"
            with LocalApp(path) as app:
                app.call("/api/create", {"password": PASSWORD})
                app.import_folder("Second-Brain-Enriched", {
                    "Main.md": b"[[content/Reading]]\n[photo](assets/Images/photo.png)",
                    "content/Reading.md": b"[[../Main]]",
                    "assets/Images/photo.png": b"preserved image bytes",
                    "_meta/Metadata.md": b"metadata note",
                    "xotira/Archive.md": b"archive note",
                })
                def folder(action, **values):
                    return app.call("/api/folders", {"action": action, **values})
                graph = app.call("/api/graph")
                ids = {n["path"]: n["id"] for n in graph["nodes"]}
                main, reading = ids["Main.md"], ids["content/Reading.md"]
                file = next(f for f in graph["files"] if f["path"] == "assets/Images/photo.png")
                note = lambda ident: app.call("/api/notes/" + ident)
                before = {ident: set(note(ident)["links"].values()) for ident in (main, reading)}
                self.assertIn(reading, before[main])
                self.assertIn(file["id"], before[main])
                self.assertIn(main, before[reading])
                folder("create", name="content (2)", parent="")
                preview = folder("delete-preview", folder="Second-Brain-Enriched")
                self.assertEqual(preview["renamedFolders"], {
                    "content": "content (3)", "assets": "assets (2)",
                    "_meta": "_meta (2)", "xotira": "xotira (2)"})
                folder("create", name="content (3)", parent="")
                self.assert_status(409, lambda: folder("delete", folder="Second-Brain-Enriched",
                                                       token=preview["token"], deleteContents=False))
                preview = folder("delete-preview", folder="Second-Brain-Enriched")
                result = folder("delete", folder="Second-Brain-Enriched", token=preview["token"],
                                deleteContents=False)
                self.assertEqual(result["renamedFolders"]["content"], "content (4)")
                self.assertEqual(result["ids"], [])
                self.assertEqual(result["fileIds"], [])
                self.assertFalse(note(main)["trashed"])
                self.assertFalse(note(reading)["trashed"])
                self.assertEqual(note(reading)["source"], "content (4)")
                self.assertEqual(note(reading)["path"], "Reading.md")
                self.assertEqual({ident: set(note(ident)["links"].values()) for ident in (main, reading)}, before)
                self.assertEqual(app.call(f"/api/notes/{file['noteId']}/files/{file['id']}", raw=True), b"preserved image bytes")
                self.assertNotIn("Second-Brain-Enriched", app.call("/api/folders")["folders"])
            with LocalApp(path) as app:
                app.call("/api/unlock", {"password": PASSWORD})
                self.assertIn("content (4)", app.call("/api/folders")["folders"])
                self.assertFalse(app.call("/api/notes/" + reading)["trashed"])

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
