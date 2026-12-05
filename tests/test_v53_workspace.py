from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Event, Thread
from unittest import TestCase, mock
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from zipfile import ZipFile
import io
import json

from account_fixture import fixture_account
from account_session import DesktopSessionStore
from ai.context import configure_visibility
from ai.provider import AIMessage, LocalModelProvider, ProviderConfig
from app import Server, migrate_default_vault
from brain_sdk import XotiraBrain
from document_edit import WorkingCopies, word_text
from private_mcp import serve_private_mcp
from test_vault import LocalApp, PASSWORD
from vault import Vault, VaultError
import memory_bank
import settings
import ui_prefs


def word_file():
    buffer = io.BytesIO()
    with ZipFile(buffer, "w") as package:
        package.writestr("word/document.xml", '''<?xml version="1.0" encoding="UTF-8"?>
        <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
          xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"
          xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" mc:Ignorable="w14">
          <w:body><w:p><w:r><w:t xml:space="preserve">The </w:t></w:r>
          <w:r><w:rPr><w:b/></w:rPr><w:t>page</w:t></w:r></w:p>
          <w:p><w:r><w:br/><w:t>Layout</w:t></w:r></w:p></w:body>
        </w:document>''')
        package.writestr("word/styles.xml", "<preserved/>")
    return buffer.getvalue()


@contextmanager
def running(server):
    with server:
        worker = Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            yield server
        finally:
            server.shutdown()
            worker.join(timeout=5)


class WorkspaceV53(TestCase):
    def test_login_slot_survives_migration_and_sign_out_clears_both(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            store = DesktopSessionStore("https://auth.example", root / "new.xotira", root / "old.xotira")
            saved = {(store.previous_service, store.name): "old-session"}
            backend = mock.Mock()
            backend.get_password.side_effect = lambda service, name: saved.get((service, name))
            backend.set_password.side_effect = lambda service, name, value: saved.update({(service, name): value})
            backend.delete_password.side_effect = lambda service, name: saved.pop((service, name))
            with mock.patch.object(store, "_backend", return_value=backend):
                self.assertEqual(store.read(), "old-session")
                store.write("refreshed-session")
                self.assertEqual(store.read(), "refreshed-session")
                store.clear()
                self.assertIsNone(store.read())

    def test_location_migration_preserves_encrypted_data_and_prefs(self):
        with TemporaryDirectory() as folder:
            base = Path(folder)
            source = Vault(base / "old.xotira")
            source.unlock(PASSWORD, create=True)
            [note] = source.create_notes([{"title": "My notes", "body": "Private note from the earlier version"}])
            document = source.store_attachment(note, "report.docx", word_file())
            settings.save(source, "ai_config", {"local": True})
            ui_prefs.save(base / "ui-prefs.json", {"memorymap-spell-en": "1"}, [])
            target = Vault(base / "Documents" / "Memory Map Vaults" / "Xotira.xotira")
            with target.process_lock():
                migrate_default_vault(target, source.path)
                original = source.attachment(note, document["id"])[1]
                target.unlock(PASSWORD, create=False)
                self.assertEqual(target.get_note(note)["title"], "My notes")
                self.assertEqual(target.attachment(note, document["id"])[1], original)
                self.assertEqual(settings.load(target, "ai_config", {}), {"local": True})
                self.assertEqual(ui_prefs.load(target.path.with_name("ui-prefs.json"))["memorymap-spell-en"], "1")
                target.create_notes([{"title": "New note"}])
                migrate_default_vault(target, source.path)
                self.assertEqual(len(target.notes), 2)
            self.assertTrue(source.exists)
            self.assertNotIn(b"Private note from the earlier version", target.path.read_bytes())

    def test_daily_snapshot_retention_leaves_manual_backups(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            vault = Vault(root / "vault.xotira")
            vault.unlock(PASSWORD, create=True)
            backups = root / "backups"
            backups.mkdir()
            for day in range(1, 16):
                (backups / f"MemoryMap-daily-200001{day:02}.xotira").touch()
            manual = backups / "manual.xotira"
            vault.backup(manual)
            with Server(vault, backups, daily_backups=True, account=fixture_account()) as app:
                app.service_actions()
                snapshots = sorted(backups.glob("MemoryMap-daily-*.xotira"))
                self.assertEqual(len(snapshots), 14)
                self.assertTrue(snapshots[-1].read_bytes().startswith(b"SQLite format 3"))
                self.assertTrue(manual.is_file())
                app.backup_at = 0
                app.service_actions()
                self.assertEqual(sorted(backups.glob("MemoryMap-daily-*.xotira")), snapshots)

    def test_verified_word_edit_keeps_identity_and_unedited_xml(self):
        with TemporaryDirectory() as folder, LocalApp(Path(folder) / "vault.xotira") as app:
            app.call("/api/create", {"password": PASSWORD})
            [note] = app.call("/api/notes", {"notes": [{"title": "Word editor"}]})["ids"]
            attachment = app.upload(note, "report.docx", word_file())["id"]
            path = f"/api/notes/{note}/files/{attachment}"
            original = app.call(path + "?view=edit")["checksum"]
            paragraphs = app.call(path + "?view=docx-edit")["paragraphs"]
            self.assertEqual(paragraphs, [{"id": 0, "text": "The page"}])
            change = {"checksum": original, "paragraphs": [{"id": 0, "text": "The updated page"}]}
            self.assertTrue(app.call(path + "?view=docx-edit", change)["changed"])
            data = app.call(path, raw=True)
            self.assertEqual(word_text(data), [{"id": 0, "text": "The updated page"}])
            with ZipFile(io.BytesIO(data)) as package:
                xml = package.read("word/document.xml")
                self.assertIn(b"<w:b/>", xml)
                self.assertIn(b'mc:Ignorable="w14"', xml)
                self.assertIn(b"<w:br/>", xml)
                self.assertEqual(package.read("word/styles.xml"), b"<preserved/>")
            with self.assertRaises(HTTPError) as stale:
                app.call(path + "?view=docx-edit", change)
            self.assertEqual(stale.exception.code, 409)

    def test_native_working_copy_reuses_attachment_and_cleans_up(self):
        with TemporaryDirectory() as folder:
            vault = Vault(Path(folder) / "vault.xotira")
            vault.unlock(PASSWORD, create=True)
            [note] = vault.create_notes([{"title": "Document"}])
            attachment = vault.store_attachment(note, "draft.txt", b"old")["id"]
            copies = WorkingCopies(vault, enabled=True)
            with mock.patch("document_edit.sys.platform", "linux"), mock.patch("document_edit.shutil.which", return_value="/usr/bin/xdg-open"), \
                    mock.patch("document_edit.subprocess.Popen") as launch:
                copies.open(note, attachment)
                path = Path(launch.call_args.args[0][1])
                self.assertEqual(path.read_bytes(), b"old")
                path.write_bytes(b"edited text")
                self.assertTrue(copies.save(note, attachment)["changed"])
                self.assertEqual(vault.attachment(note, attachment), ("draft.txt", b"edited text"))
                copies.close(note)
                self.assertFalse(path.exists())
            self.assertRaises(VaultError, copies.save, note, attachment)

    def test_shared_memory_review_mcp_and_visibility(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            vault = Vault(root / "vault.xotira")
            vault.unlock(PASSWORD, create=True)
            [note] = vault.create_notes([{"title": "Project Atlas"}])
            with running(Server(vault, None, account=fixture_account())) as app:
                app.agent_enabled = app.agent_proposals_enabled = True
                brain = XotiraBrain(app.origin, app.agent_key)
                proposal = brain.retain("Atlas meets on Monday", note)
                self.assertEqual(brain.recall("Atlas"), {"facts": []})
                approval = Request(app.origin + "/api/review-agent", json.dumps({
                    "id": proposal["proposalId"], "decision": "approve"}).encode(), {
                    "Content-Type": "application/json", "Origin": app.origin, "Authorization": f"Bearer {app.token}"})
                with urlopen(approval, timeout=5) as response:
                    self.assertEqual(json.load(response)["fact"]["noteId"], note)
                with app.mutex:
                    memory_bank.update_brief(vault, datetime.now(timezone.utc) + timedelta(days=1))
                self.assertEqual(brain.brief()["facts"][0]["noteTitle"], "Project Atlas")
                origin = "https://desk.example-tailnet.ts.net"
                with serve_private_mcp(app, 0, origin) as relay:
                    endpoint = f"http://127.0.0.1:{relay.server_port}/mcp"
                    rpc = {"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                           "params": {"name": "memory_recall", "arguments": {"query": "Monday"}}}
                    headers = {"Authorization": f"Bearer {app.agent_key}", "Content-Type": "application/json"}
                    encoded = json.dumps(rpc).encode()
                    with urlopen(Request(endpoint, encoded, headers), timeout=5) as response:
                        self.assertIn("Atlas meets on Monday", json.load(response)["result"]["content"][0]["text"])
                    for path, extra, status in [(endpoint, {"Origin": "https://public.example"}, 403),
                                                (endpoint, {"Authorization": "Bearer wrong"}, 401),
                                                (endpoint.replace("/mcp", "/api/status"), {}, 404)]:
                        with self.assertRaises(HTTPError) as denied:
                            urlopen(Request(path, encoded, {**headers, **extra}), timeout=5)
                        self.assertEqual(denied.exception.code, status)
                    with app.mutex:
                        configure_visibility(vault, note, "never")
                    self.assertEqual(brain.recall("Atlas"), {"facts": []})
                    self.assertEqual(brain.brief()["facts"], [])
                    with app.mutex:
                        vault.lock()
                    with self.assertRaises(HTTPError) as locked:
                        urlopen(Request(endpoint, encoded, headers), timeout=5)
                    self.assertEqual(locked.exception.code, 401)
            self.assertNotIn(b"Atlas meets on Monday", vault.path.read_bytes())

    def test_model_transport_uses_loopback_streaming(self):
        class Model(BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_response(200)
                self.end_headers()
                self.wfile.write(b'{"data":[{"id":"tiny-model"}]}')

            def do_POST(self):
                record = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                self.server.received = record
                self.send_response(200)
                self.end_headers()
                self.wfile.write(b'data: {"choices":[{"delta":{"content":"Local reply"}}]}\n\n'
                                 b'data: {"choices":[],"usage":{"completion_tokens":3}}\n\n'
                                 b'data: [DONE]\n\n')

            def log_message(self, *_args):
                pass

        with running(ThreadingHTTPServer(("127.0.0.1", 0), Model)) as model:
            url = f"http://127.0.0.1:{model.server_port}/v1"
            provider = LocalModelProvider(ProviderConfig("local_model", "tiny-model", url))
            self.assertTrue(provider.test_connection())
            events = list(provider.stream([AIMessage("user", "Hello")], [], cancel_token=Event(), max_output_tokens=10))
            self.assertEqual([(event.type, event.text) for event in events], [("text_delta", "Local reply"), ("done", "")])
            self.assertEqual(events[-1].usage, {"output_tokens": 3})
            self.assertEqual(model.received["messages"], [{"role": "user", "content": "Hello"}])
            self.assertFalse(LocalModelProvider(ProviderConfig("local_model", "tiny-model", "https://example.com")).is_configured())
