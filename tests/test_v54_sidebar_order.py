"""Real HTTP API + encrypted vault persistence regressions."""
import tempfile
import unittest
from pathlib import Path
from urllib.error import HTTPError
from test_vault import LocalApp, PASSWORD


class SidebarOrderTest(unittest.TestCase):
    def test_order_and_pins_survive_restart(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "test.xotira"
            with LocalApp(path) as app:
                app.call("/api/create", {"password": PASSWORD})
                a, b, c, d = app.call("/api/notes", {"notes": [{"title": name} for name in ("Alpha", "Beta", "Gamma", "Delta")]})["ids"]
                for ident in (a, b):
                    app.call(f"/api/notes/{ident}/pin", {"pinned": True})
                app.call("/api/sidebar-order", {"id": a, "target": b, "before": True})
                app.call("/api/sidebar-order", {"id": c, "target": d, "before": False})
                expected = {"pinned": [a, b], "notes": [d, c]}
                self.assertEqual(app.call("/api/graph")["noteOrder"], expected)
                with self.assertRaises(HTTPError) as error:
                    app.call("/api/sidebar-order", {"id": c, "target": a, "before": True})
                self.assertEqual(error.exception.code, 409)
                self.assertEqual(app.call("/api/sidebar-order")["order"], expected)
            with LocalApp(path) as app:
                app.call("/api/unlock", {"password": PASSWORD})
                self.assertEqual(app.call("/api/graph")["noteOrder"], expected)
                app.call(f"/api/notes/{a}/pin", {"pinned": False})
                self.assertEqual(app.call("/api/graph")["noteOrder"]["pinned"], [b])
                self.assertIn(a, app.call("/api/sidebar-order")["order"]["notes"])
                app.call(f"/api/notes/{c}", {"revision": 1, "trashed": True})
                self.assertNotIn(c, app.call("/api/sidebar-order")["order"]["notes"])
                self.assertEqual(app.call("/api/graph?trash=1").get("noteOrder"), None)

    def test_folder_boundary(self):
        with tempfile.TemporaryDirectory() as temp, LocalApp(Path(temp) / "test.xotira") as app:
            app.call("/api/create", {"password": PASSWORD})
            app.import_folder("Study", {"A/one.md": b"First", "B/two.md": b"Second", "A/three.md": b"Third"})
            notes = {n["path"]: n["id"] for n in app.call("/api/graph")["nodes"]}
            a, b, c = (notes[name] for name in ("A/one.md", "B/two.md", "A/three.md"))
            with self.assertRaises(HTTPError) as error:
                app.call("/api/sidebar-order", {"id": a, "target": b, "before": True})
            self.assertEqual(error.exception.code, 409)
            app.call("/api/sidebar-order", {"id": a, "target": c, "before": True})
            ids = app.call("/api/sidebar-order")["order"]["notes"]
            self.assertLess(ids.index(a), ids.index(c))
            self.assertEqual({n["path"]: n["id"] for n in app.call("/api/graph")["nodes"]}, notes)
