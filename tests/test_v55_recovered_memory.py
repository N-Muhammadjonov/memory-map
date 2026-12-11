"""Verify the restored memory review API with a real encrypted fixture vault."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from urllib.error import HTTPError

from brain_sdk import XotiraBrain
from test_vault import LocalApp, PASSWORD


class RecoveredMemoryTests(unittest.TestCase):
    def test_memory_fact_requires_owner_review(self) -> None:
        with TemporaryDirectory(prefix="mm-v55-memory-") as tmp:
            path = Path(tmp) / "test.xotira"
            with LocalApp(path) as app:
                app.call("/api/create", {"password": PASSWORD})
                config = app.call("/api/agent/config", {"enabled": True, "proposals": True})
                agent = XotiraBrain(config["url"], config["key"])
                fact = "Confidential test about keyboard focus"
                pending = agent.retain(fact)
                self.assertEqual(pending["status"], "pendingApproval")
                self.assertEqual(agent.recall("keyboard")["facts"], [])
                self.assertEqual(app.call("/api/review-agent")["proposals"][0]["id"], pending["proposalId"])
                app.call("/api/review-agent", {"id": pending["proposalId"], "decision": "approve"})
                self.assertEqual(agent.recall("keyboard")["facts"][0]["text"], fact)
                app.call("/api/lock", {})
                with self.assertRaises(HTTPError) as denied:
                    app.call("/api/memory")
                self.assertEqual(denied.exception.code, 423)
                denied.exception.close()
            self.assertNotIn(fact.encode(), path.read_bytes())
