"""Test retry policy without replacing actual native DMG verification."""
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from scripts.macos_disk_image import create_verified_dmg


class DiskImageRetryTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.staging = self.root / "staging"
        self.staging.mkdir()
        self.package = self.root / "test.dmg"
        self.candidates = []
        self.verifications = []

    def fake_run(self, failures=(), verification_fails=False):
        def run(args, **kwargs):
            candidate = Path(args[-1])
            if args[1] == "create":
                self.candidates.append(candidate)
                self.assertNotIn(candidate, self.candidates[:-1])
                self.assertFalse(self.package.exists())
                self.assertFalse(candidate.exists())
                index = len(self.candidates) - 1
                if index < len(failures):
                    candidate.write_bytes(b"partial")
                    return subprocess.CompletedProcess(args, 1, "", failures[index])
                candidate.write_bytes(b"verified image fixture")
                return subprocess.CompletedProcess(args, 0, "", "")
            self.assertEqual(args[1], "verify")
            self.assertEqual(candidate.read_bytes(), b"verified image fixture")
            self.assertFalse(self.package.exists())
            self.verifications.append(candidate)
            if verification_fails:
                raise subprocess.CalledProcessError(1, args)
            return subprocess.CompletedProcess(args, 0)
        return run

    def test_busy_retries_with_fresh_paths_and_publishes_only_verified_image(self):
        with patch("scripts.macos_disk_image.subprocess.run", side_effect=self.fake_run(["Resource busy", "resource busy"])), patch("scripts.macos_disk_image.time.sleep") as sleep:
            create_verified_dmg(self.staging, self.package)
        self.assertEqual(self.package.read_bytes(), b"verified image fixture")
        self.assertEqual(len(self.candidates), 3)
        self.assertEqual(self.verifications, self.candidates[-1:])
        self.assertEqual([call.args[0] for call in sleep.call_args_list], [5, 10])
        self.assertTrue(all(not path.parent.exists() for path in self.candidates))

    def test_permanent_error_is_not_retried(self):
        with patch("scripts.macos_disk_image.subprocess.run", side_effect=self.fake_run(["No space left on device"])), patch("scripts.macos_disk_image.time.sleep") as sleep:
            with self.assertRaises(subprocess.CalledProcessError):
                create_verified_dmg(self.staging, self.package)
        sleep.assert_not_called()
        self.assertEqual(len(self.candidates), 1)
        self.assertFalse(self.package.exists())

    def test_busy_retry_budget_is_bounded(self):
        with patch("scripts.macos_disk_image.subprocess.run", side_effect=self.fake_run(["Resource busy"] * 4)), patch("scripts.macos_disk_image.time.sleep") as sleep:
            with self.assertRaises(subprocess.CalledProcessError):
                create_verified_dmg(self.staging, self.package)
        self.assertEqual(len(self.candidates), 4)
        self.assertEqual([call.args[0] for call in sleep.call_args_list], [5, 10, 20])
        self.assertFalse(self.package.exists())

    def test_verification_failure_cannot_publish(self):
        with patch("scripts.macos_disk_image.subprocess.run", side_effect=self.fake_run(verification_fails=True)), patch("scripts.macos_disk_image.time.sleep") as sleep:
            with self.assertRaises(subprocess.CalledProcessError):
                create_verified_dmg(self.staging, self.package)
        sleep.assert_not_called()
        self.assertFalse(self.package.exists())
