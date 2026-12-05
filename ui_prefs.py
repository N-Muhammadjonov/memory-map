"""Small, non-secret interface preferences kept beside the vault.

The desktop window opens on a fresh loopback port every launch and uses a private WebView, so browser
storage (theme, language, spelling, accessibility, review schedule) used to reset on every start.
Only the whitelisted keys below are stored. Note text, flashcard text and anything encrypted never are.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from tempfile import NamedTemporaryFile
from threading import Lock
from typing import Any

ALLOWED_KEYS = frozenset({
    "xotira-theme", "xotira-lang", "xotira-a11y", "memorymap-spell-en", "xotira-word-goal",
    "xotira-graph-pill", "xotira-home-dismissed", "xotira-fsrs-v1", "memorymap-note-wide", "memorymap-spell-language",
})
MAX_VALUE = 200_000
MAX_TOTAL = 400_000
MAX_REQUEST = 2 * MAX_TOTAL
_write_lock = Lock()


def load(path: Path) -> dict[str, str]:
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    if not isinstance(raw, dict):
        return {}
    return {key: value for key, value in raw.items()
            if key in ALLOWED_KEYS and isinstance(value, str) and len(value) <= MAX_VALUE}


def save(path: Path, changes: Any, removals: Any) -> dict[str, str]:
    """Merge validated changes into the stored preferences and return the result."""
    if changes is not None and not isinstance(changes, dict):
        raise ValueError("Invalid preferences.")
    if removals is not None and not (isinstance(removals, list) and all(isinstance(key, str) for key in removals)):
        raise ValueError("Invalid preferences.")
    with _write_lock:
        current = load(path)
        for key, value in (changes or {}).items():
            if key not in ALLOWED_KEYS:
                continue
            if not isinstance(value, str) or len(value) > MAX_VALUE:
                raise ValueError("Invalid preference value.")
            current[key] = value
        for key in removals or []:
            current.pop(key, None)
        if sum(len(key) + len(value) for key, value in current.items()) > MAX_TOTAL:
            raise ValueError("Preferences are too large.")
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = None
        try:
            with NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, prefix=path.name + ".",
                                    suffix=".tmp", delete=False) as file:
                temporary = Path(file.name)
                json.dump(current, file, ensure_ascii=False, separators=(",", ":"))
            os.replace(temporary, path)
        finally:
            if temporary is not None:
                temporary.unlink(missing_ok=True)
        return current
