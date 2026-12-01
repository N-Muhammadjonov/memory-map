"""Local-only English spelling lookup; never store submitted text."""
from functools import lru_cache
import re
from vault import VaultError

_WORD = re.compile(r"[a-z]+(?:'[a-z]+)*\Z")


@lru_cache(maxsize=1)
def english_words():
    import cmudict

    words = set(cmudict.words())
    # Common UK variants and product/technology terms not covered by CMUdict.
    words.update("organise organised organising organisation organisations recognise recognised recognising recognition specialise specialised specialising programme programmes travelling travelled modelling modelled behaviour behavioural favourite favourites centre centres centred theatre theatres analyse analysed analysing colour coloured colouring colourful metre metres litre litres defence offence offences licence licences practise practised practising judgement judgements learnt learnt enrol enrolled enrolment macos ios android ielts pdf docx xlsx pptx html markdown webview github api css javascript typescript online offline workflow workflows frontend backend screenshot screenshots timezone timezones autofill dropdown dropdowns scrollbar scrollbars".split())
    return frozenset(words)


def misspelled_words(words):
    if not isinstance(words, list) or len(words) > 256 or any(not isinstance(w, str) or len(w) > 64 or not _WORD.fullmatch(w) for w in words):
        raise VaultError("Invalid spelling request.", 400)
    dictionary = english_words()
    return [w for w in dict.fromkeys(words) if w not in dictionary and not (w.endswith("'s") and w[:-2] in dictionary)]


def verify_dictionary():
    """A release smoke check for the bundled data and UK variants."""
    return misspelled_words(["word", "speling", "recieve", "organisation"]) == ["speling", "recieve"]
