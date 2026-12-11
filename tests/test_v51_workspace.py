"""V51 offline spelling, expanded cover validation, and reversible group trash."""
import re
import tempfile
import unittest
from pathlib import Path
from urllib.error import HTTPError

from entity_fields import clean_field
from spelling import misspelled_words, spelling_known, one_letter_correction, spelling_suggestions
from test_vault import LocalApp, PASSWORD
from vault import VaultError


class WorkspaceV51Tests(unittest.TestCase):
    def test_offline_dictionary_and_request_limits(self):
        self.assertEqual(misspelled_words(['speling', 'the', 'recieve', 'organisation', 'speling', "teacher's"]), ['speling', 'recieve'])
        for bad in (None, ['space here'], ['a' * 65], ['one'] * 257, [3]):
            with self.assertRaises(VaultError):
                misspelled_words(bad)
        self.assertEqual(misspelled_words(["hello", "world", "receive", "spelling", "colour", "can't", "refactoring"]), [])

    def test_ranked_local_suggestions(self):
        for typo, best in (("recieve", "receive"), ("speling", "spelling"), ("definately", "definitely"),
                           ("spelingg", "spelling"), ("acommodte", "accommodate")):
            with self.subTest(typo=typo):
                suggestions = spelling_suggestions(typo)
                self.assertEqual(suggestions[0], best)
                self.assertTrue(all(spelling_known(word) for word in suggestions))
        self.assertEqual(spelling_suggestions("qzxqzxqz"), [])
        self.assertEqual(spelling_suggestions("receive"), [])
        for bad in (None, "space here", "A" * 65, ["speling"]):
            with self.assertRaises(VaultError):
                spelling_suggestions(bad)

    def test_confident_single_letter_corrections(self):
        for typo, expected in (("speling", "spelling"), ("librery", "library"), ("documemt", "document"),
                               ("foood", "food"), ("recieve", None), ("spelingg", None),
                               ("bugun", None), ("countr", None), ("colour", None)):
            with self.subTest(typo=typo):
                self.assertEqual(one_letter_correction(typo), expected)

    def test_covers_validation(self):
        root = Path(__file__).resolve().parents[1]
        app = (root / "web/app.js").read_text(encoding="utf-8")
        ids = re.findall(r'id: "cov-(\d+)"', app)
        self.assertEqual([int(i) for i in ids], list(range(1, 41)))
        images = set()
        for i in range(1, 41):
            self.assertEqual(clean_field('cover', f'cov-{i}'), f'cov-{i}')
            image = (root / "web/assets/covers" / f"cov-{i}.webp").read_bytes()
            self.assertEqual((image[:4], image[8:12]), (b"RIFF", b"WEBP"))
            images.add(image)
        self.assertEqual(len(images), 40)
        with self.assertRaises(ValueError):
            clean_field('cover', 'cov-41')

    def test_local_spelling_and_atomic_group_trash(self):
        with tempfile.TemporaryDirectory() as folder, LocalApp(Path(folder) / 'v51.xotira') as app:
            app.call('/api/create', {'password': PASSWORD})
            self.assertEqual(app.call('/api/spelling', {'words': ['word', 'speling', 'recieve']}, timeout=30), {'misspelled': ['speling', 'recieve']})
            suggestion = {'action': 'suggest', 'word': 'recieve'}
            completion = {'action': 'complete', 'word': 'speling'}
            self.assertEqual(app.call('/api/spelling', suggestion)['suggestions'][0], 'receive')
            self.assertEqual(app.call('/api/spelling', completion), {'correction': 'spelling'})
            self.assertEqual(app.call('/api/spelling', {**completion, 'word': 'recieve'}), {'correction': None})
            self.assertEqual(app.call('/assets/covers/cov-4.webp', raw=True)[8:12], b'WEBP')
            for body in ({'words': ['word']}, suggestion, completion):
                with self.assertRaises(HTTPError):
                    app.call('/api/spelling', body, auth=False)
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
            for body in ({'words': ['word']}, suggestion, completion):
                with self.assertRaises(HTTPError) as error:
                    app.call('/api/spelling', body)
                self.assertEqual(error.exception.code, 423)
