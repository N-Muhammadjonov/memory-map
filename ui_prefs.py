"""Small, non-secret interface preferences kept beside the vault.

The desktop window opens on a fresh loopback port every launch and uses a private WebView, so browser
storage (theme, language, spelling, accessibility, review schedule) used to reset on every start.
Only the whitelisted keys below are stored. Note text, flashcard text and anything encrypted never are.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

ALLOWED_KEYS = frozenset({
    "xotira-theme", "xotira-lang", "xotira-a11y", "memorymap-spell-en", "xotira-word-goal",
    "xotira-graph-pill", "xotira-home-dismissed", "xotira-fsrs-v1", "memorymap-note-wide",
})
MAX_VALUE = 200_000
MAX_TOTAL = 400_000
MAX_REQUEST = 2 * MAX_TOTAL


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
    current = load(path)
    if changes is not None and not isinstance(changes, dict):
        raise ValueError("Invalid preferences.")
    if removals is not None and not (isinstance(removals, list) and all(isinstance(key, str) for key in removals)):
        raise ValueError("Invalid preferences.")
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
    temporary = path.with_name(path.name + ".tmp")
    temporary.write_text(json.dumps(current, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    try:
        os.chmod(temporary, 0o600)
    except OSError:
        pass
    os.replace(temporary, path)
    return current
