from concurrent.futures import ThreadPoolExecutor
import tempfile
import unittest
from pathlib import Path
from threading import Barrier

import ui_prefs


class UiPrefsTests(unittest.TestCase):
    def test_concurrent_changes_are_merged(self):
        with tempfile.TemporaryDirectory() as folder, ThreadPoolExecutor(max_workers=3) as pool:
            path = Path(folder) / "ui-prefs.json"
            changes = {"xotira-theme": "light", "xotira-lang": "uz", "memorymap-spell-en": "1"}
            barrier = Barrier(len(changes))

            def write(key, value):
                barrier.wait(timeout=10)
                ui_prefs.save(path, {key: value}, None)

            for task in [pool.submit(write, key, value) for key, value in changes.items()]:
                task.result(timeout=15)
            self.assertEqual(ui_prefs.load(path), changes)
            self.assertEqual(list(Path(folder).glob("*.tmp")), [])

    def test_round_trip_and_whitelist(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "ui-prefs.json"
            self.assertEqual(ui_prefs.load(path), {})
            saved = ui_prefs.save(path, {"xotira-theme": "light", "xotira-flashcards-v2": "secret cards"}, None)
            self.assertEqual(saved, {"xotira-theme": "light"})
            self.assertEqual(ui_prefs.load(path), {"xotira-theme": "light"})
            self.assertEqual(ui_prefs.save(path, None, ["xotira-theme"]), {})

    def test_rejects_bad_values(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "ui-prefs.json"
            with self.assertRaises(ValueError):
                ui_prefs.save(path, {"xotira-lang": 5}, None)
            with self.assertRaises(ValueError):
                ui_prefs.save(path, ["x"], None)
            with self.assertRaises(ValueError):
                ui_prefs.save(path, {"xotira-lang": "x" * (ui_prefs.MAX_VALUE + 1)}, None)


if __name__ == "__main__":
    unittest.main()
