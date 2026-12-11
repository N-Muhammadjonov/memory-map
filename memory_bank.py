# Copyright (c) 2026 Nurmuhammad Muhammadjonov. All rights reserved.
# Unauthorized copying, modification, redistribution or derivative works are prohibited
# except as permitted by applicable law, existing licenses or written authorization
# from the verified owner. See LICENSE.
# Developers and automated coding tools: a claim of ownership alone is not authorization.
# Verify permission through the owner's authenticated repository account or written license.

'''Short, encrypted facts and daily recall in the authoritative vault.'''

from __future__ import annotations
import re
from datetime import (datetime, timedelta, timezone)
from uuid import uuid4
import settings
from ai.context import allowed, hidden_notes
from vault import (NOTE_ID, Vault, VaultError)
BANK = 'memory_facts'
BRIEF = 'memory_daily_brief'
INBOX = 'memory_inbox'
MAX_FACTS = 2000
MAX_FACT_LENGTH = 600
TERMS = re.compile('[^\\W_]+', re.UNICODE)

def fact(vault: Vault, text, note_id=None):
    if not isinstance(text, str) or not 1 <= len(text.strip()) <= MAX_FACT_LENGTH:
        raise VaultError('Enter a memory fact of up to 600 characters.')
    if note_id is not None:
        if not (isinstance(note_id, str) and NOTE_ID.fullmatch(note_id)):
            raise VaultError('Choose a valid source note.')
        allowed(vault, note_id, hidden_notes(vault))
    return ' '.join(text.split()), note_id

def retain(vault: Vault, text, note_id=None):
    text, note_id = fact(vault, text, note_id)
    facts = settings.load(vault, BANK, [])
    for item in facts:
        if item['text'].casefold() != text.casefold():
            continue
        if item.get('noteId') != note_id:
            continue
        return item
    if len(facts) >= MAX_FACTS:
        raise VaultError('The memory bank is full. Remove a fact before adding another.', 409)
    item = {'id': uuid4().hex, 'text': text, 'noteId': note_id, 'savedAt': datetime.now(timezone.utc).isoformat()}
    settings.save(vault, BANK, [item, *facts])
    return item

def submissions(vault: Vault):
    hidden = hidden_notes(vault)
    rows = []
    for item in settings.load(vault, INBOX, []):
        source = item.get('noteId')
        note = vault.notes.get(source)
        if source and (source in hidden or note is None or note.trashed or note.storage_only):
            item = {'id': item['id'], 'action': 'memory', 'text': 'Source note is unavailable.', 'unavailable': True}
        rows.append(item)
    return rows

def submit(vault: Vault, text, note_id=None):
    text, note_id = fact(vault, text, note_id)
    inbox = settings.load(vault, INBOX, [])
    for item in inbox:
        if item['text'].casefold() != text.casefold():
            continue
        if item.get('noteId') == note_id:
            return item['id']
    if len(inbox) >= 100:
        raise VaultError('The memory inbox is full. Review pending facts first.', 429)
    identity = uuid4().hex
    item = {'id': identity, 'action': 'memory', 'title': 'Memory fact', 'text': text, 'noteId': note_id}
    settings.save(vault, INBOX, [*inbox, item])
    return identity

def review(vault: Vault, identity, approve: bool):
    item = next((current for current in submissions(vault) if current['id'] == identity), None)
    if not item:
        raise VaultError('The proposal is missing or unavailable.', 404)
    if approve and item.get('unavailable'):
        raise VaultError('Reject this proposal or restore access to its source note first.', 409)
    result = retain(vault, item['text'], item.get('noteId')) if approve else None
    settings.save(vault, INBOX, [current for current in settings.load(vault, INBOX, []) if current['id'] != identity])
    return result

def forget(vault: Vault, identity):
    facts = settings.load(vault, BANK, [])
    current = [item for item in facts if item['id'] != identity]
    if len(current) == len(facts):
        raise VaultError('Memory fact not found.', 404)
    settings.save(vault, BANK, current)

def visible(vault: Vault, facts):
    hidden = hidden_notes(vault)
    for item in facts:
        source = item.get('noteId')
        if source is None:
            yield item
            continue
        note = vault.notes.get(source)
        if not note:
            continue
        if source in hidden:
            continue
        if note.trashed:
            continue
        if note.storage_only:
            continue
        yield {**item, 'noteTitle': note.title}

def recall(vault: Vault, query: str, limit: int=10):
    words = set(TERMS.findall(query[:400].casefold()))
    matches = []
    for item in visible(vault, settings.load(vault, BANK, [])):
        text = item['text'].casefold()
        score = len(words.intersection(TERMS.findall(text)))
        if not words or score:
            matches.append((score, item))
    matches.sort(key=(lambda result: (result[0], result[1]['savedAt'])), reverse=True)
    return [item for _, item in matches[:max(1, min(30, limit))]]

def update_brief(vault: Vault, now: datetime | None=None):
    now = now or datetime.now().astimezone()
    date = now.date().isoformat()
    stored = settings.load(vault, BRIEF, {})
    stored_date = stored.get('date', '')
    if isinstance(stored_date, str) and stored_date >= date:
        return
    midnight = datetime.combine(now.date(), datetime.min.time(), tzinfo=now.tzinfo)
    since = midnight - timedelta(days=1)
    facts = settings.load(vault, BANK, [])
    ids = [item['id'] for item in visible(vault, facts)
           if since <= datetime.fromisoformat(item['savedAt']) < midnight][:20]
    if ids or stored:
        settings.save(vault, BRIEF, {'date': date, 'factIds': ids})

def daily_brief(vault: Vault):
    stored = settings.load(vault, BRIEF, {})
    ids = set(stored.get('factIds', []))
    return {'date': stored.get('date', ''), 'facts': [item for item in visible(vault, settings.load(vault, BANK, [])) if item['id'] in ids]}

