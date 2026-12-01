"""V51 offline spelling, expanded cover validation, and reversible group trash."""
import re
import tempfile
import unittest
from pathlib import Path
from urllib.error import HTTPError

from entity_fields import clean_field
from spelling import misspelled_words
from test_vault import LocalApp, PASSWORD
from vault import VaultError


class WorkspaceV51Tests(unittest.TestCase):
    def test_offline_dictionary_and_request_limits(self):
        self.assertEqual(misspelled_words(['speling', 'the', 'recieve', 'organisation', 'speling', "teacher's"]), ['speling', 'recieve'])
        for bad in (None, ['space here'], ['a' * 65], ['one'] * 257, [3]):
            with self.assertRaises(VaultError):
                misspelled_words(bad)

    def test_covers_validation(self):
        root = Path(__file__).resolve().parents[1]
        app = (root / "web/app.js").read_text(encoding="utf-8")
        css = (root / "web/styles.css").read_text(encoding="utf-8")
        ids = re.findall(r'id: "cov-(\d+)"', app)
        self.assertEqual([int(i) for i in ids], list(range(1, 41)))
        for i in range(1, 41):
            self.assertRegex(css, rf"\.cov-{i}\s*\{{")
            self.assertEqual(clean_field('cover', f'cov-{i}'), f'cov-{i}')
        with self.assertRaises(ValueError):
            clean_field('cover', 'cov-41')

    def test_local_spelling_and_atomic_group_trash(self):
        with tempfile.TemporaryDirectory() as folder, LocalApp(Path(folder) / 'v51.xotira') as app:
            app.call('/api/create', {'password': PASSWORD})
            self.assertEqual(app.call('/api/spelling', {'words': ['word', 'speling', 'recieve']}), {'misspelled': ['speling', 'recieve']})
            with self.assertRaises(HTTPError):
                app.call('/api/spelling', {'words': ['word']}, auth=False)
            a, b = app.call('/api/notes', {'notes': [{'title': 'Folder one'}, {'title': 'Folder two'}]})['ids']
            entity = app.call(f'/api/notes/{a}/entity')
            for index in range(1, 41):
                cover = f'cov-{index}'
                entity = app.call(f'/api/notes/{a}/entity', {'revision': entity['revision'], 'fields': {'cover': cover}})
                self.assertEqual(entity['fields']['cover'], cover)
            app.call('/api/lock', {})
            app.call('/api/unlock', {'password': PASSWORD})
            self.assertEqual(app.call(f'/api/notes/{a}/entity')['fields']['cover'], 'cov-40')
            with self.assertRaises(HTTPError):
                app.call('/api/trash', {'action': 'move-notes', 'ids': [a, 'f' * 32]})
            self.assertEqual({n['id'] for n in app.call('/api/graph')['nodes']}, {a, b})
            file = app.upload(a, 'Note file.txt', b'attachment')
            app.call('/api/trash', {'action': 'move', 'file': {'noteId': a, 'id': file['id']}})
            self.assertEqual(app.call(f'/api/notes/{a}')['attachments'], [])
            app.call('/api/trash', {'action': 'restore', 'file': {'noteId': a, 'id': file['id']}})
            self.assertEqual(app.call(f'/api/notes/{a}/files/{file["id"]}', raw=True), b'attachment')
            self.assertEqual(app.call('/api/trash', {'action': 'move-notes', 'ids': [a, b, a]})['ids'], [a, b])
            self.assertEqual(app.call('/api/graph')['nodes'], [])
            self.assertEqual({n['id'] for n in app.call('/api/graph?trash=1')['nodes']}, {a, b})
            app.call('/api/lock', {})
            with self.assertRaises(HTTPError) as error:
                app.call('/api/spelling', {'words': ['word']})
            self.assertEqual(error.exception.code, 423)
