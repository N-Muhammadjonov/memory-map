"""Create a verified compressed macOS image with bounded transient-error recovery."""
import os
from pathlib import Path
import subprocess
import tempfile
import time


def create_verified_dmg(staging, package):
    staging, package = Path(staging).resolve(), Path(package).resolve()
    # Never publish a partial image. Each attempt has a fresh output path.
    # Retry only a temporary DiskImages resource conflict, not invalid input,
    # disk-space exhaustion, signature errors, or a corrupt verified image.
    delays = (0, 5, 10, 20)
    for attempt, delay in enumerate(delays, 1):
        if delay:
            time.sleep(delay)
        with tempfile.TemporaryDirectory(prefix=".dmg-attempt-", dir=package.parent) as tmp:
            candidate = Path(tmp) / package.name
            result = subprocess.run(
                ["hdiutil", "create", "-volname", "Memory Map", "-srcfolder", str(staging),
                 "-fs", "HFS+", "-format", "UDZO", str(candidate)],
                capture_output=True, text=True, timeout=300,
            )
            if result.stdout:
                print(result.stdout, end="", flush=True)
            if result.stderr:
                print(result.stderr, end="", flush=True)
            if result.returncode:
                transient = "resource busy" in (result.stdout + result.stderr).lower()
                if not transient or attempt == len(delays):
                    result.check_returncode()
                print(f"DiskImages resource busy; retry {attempt + 1}/{len(delays)} with a fresh image path.", flush=True)
                continue
            if not candidate.is_file() or candidate.stat().st_size == 0:
                raise RuntimeError("hdiutil did not produce a nonempty disk image")
            subprocess.run(["hdiutil", "verify", str(candidate)], check=True, timeout=300)
            os.replace(candidate, package)
            return
