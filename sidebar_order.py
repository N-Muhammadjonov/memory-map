"""Persistent manual sidebar ordering, stored in the encrypted vault."""
from __future__ import annotations

import posixpath
import settings
from vault import VaultError

KEY = "sidebar_note_order_v1"


def _folder(note):
    return posixpath.join(note.source, posixpath.dirname(note.path)).rstrip("/") if note.path else ""


def _active(vault):
    vault.require_unlocked()
    return {note.id: note for note in vault.notes.values() if not note.trashed and not note.storage_only}


def get_order(vault):
    active = _active(vault)
    pinned = vault.pinned_notes()
    stored = settings.load(vault, KEY, {})
    if not isinstance(stored, dict):
        stored = {}
    recent = sorted(active, key=lambda ident: active[ident].updated, reverse=True)
    result = {}
    for name in ("pinned", "notes"):
        eligible = {ident for ident in active if (ident in pinned) == (name == "pinned")}
        old = stored.get(name, [])
        old = old if isinstance(old, list) else []
        ordered = list(dict.fromkeys(ident for ident in old if isinstance(ident, str) and ident in eligible))
        seen = set(ordered)
        result[name] = ordered + [ident for ident in recent if ident in eligible and ident not in seen]
    return result


def reorder(vault, body):
    active = _active(vault)
    ident, target, before = (body.get(key) for key in ("id", "target", "before"))
    if not isinstance(ident, str) or not isinstance(target, str) or type(before) is not bool or ident not in active or target not in active or ident == target:
        raise VaultError("Choose two existing notes to reorder.", 409)
    pinned = vault.pinned_notes()
    if (ident in pinned) != (target in pinned):
        raise VaultError("Pinned notes must stay above unpinned notes.", 409)
    if ident not in pinned and _folder(active[ident]) != _folder(active[target]):
        raise VaultError("Reorder notes within the same folder.", 409)
    order = get_order(vault)
    group = order["pinned" if ident in pinned else "notes"]
    group.remove(ident)
    group.insert(group.index(target) + (0 if before else 1), ident)
    settings.save(vault, KEY, order)
    return order
