"""Local-only English spelling lookup; never store submitted text."""
from functools import lru_cache
import re
from string import ascii_lowercase
from vault import VaultError

_WORD = re.compile(r"[a-z]+(?:'[a-z]+)*\Z")
_KEYS = {letter: (row, column + offset) for row, (letters, offset) in enumerate(
    (("qwertyuiop", 0), ("asdfghjkl", 0.25), ("zxcvbnm", 0.75))
) for column, letter in enumerate(letters)}
_COMMON_MISSPELLINGS = {
    "definately": "definitely",
    "librery": "library",
    "seperate": "separate",
}


@lru_cache(maxsize=1)
def english_words():
    import cmudict

    words = set(cmudict.words())
    # Common UK variants and product/technology terms not covered by CMUdict.
    words.update("organise organised organising organisation organisations recognise recognised recognising recognition specialise specialised specialising programme programmes travelling travelled modelling modelled behaviour behavioural favourite favourites centre centres centred theatre theatres analyse analysed analysing colour coloured colouring colourful metre metres litre litres defence offence offences licence licences practise practised practising judgement judgements learnt enrol enrolled enrolment macos ios android ielts pdf docx xlsx pptx html markdown webview github api css javascript typescript online offline workflow workflows frontend backend screenshot screenshots timezone timezones autofill dropdown dropdowns scrollbar scrollbars autocorrect spellcheck spellchecker spellchecking refactor refactors refactored refactoring".split())
    return frozenset(words)


def _valid_word(word):
    return isinstance(word, str) and len(word) <= 64 and bool(_WORD.fullmatch(word))


def _is_known(word, dictionary):
    return word in dictionary or (word.endswith("'s") and word[:-2] in dictionary)


def misspelled_words(words):
    if not isinstance(words, list) or len(words) > 256 or not all(map(_valid_word, words)):
        raise VaultError("Invalid spelling request.", 400)
    dictionary = english_words()
    return [word for word in dict.fromkeys(words) if not _is_known(word, dictionary)]


def _suggestion_dictionary(word):
    if not _valid_word(word):
        raise VaultError("Invalid spelling request.", 400)
    return english_words()


def _one_edit_candidates(word, dictionary):
    swaps, doubled, other = set(), set(), set()
    for index, letter in enumerate(word):
        before, after = word[:index], word[index + 1:]
        if after and letter != after[0]:
            swaps.add(before + after[0] + letter + after[1:])
        if after.startswith(letter):
            doubled.add(before + after)
        doubled.add(before + letter + letter + after)
        other.add(before + after)
        other.update(before + replacement + after for replacement in ascii_lowercase + "'")
    for index in range(len(word) + 1):
        other.update(word[:index] + letter + word[index:] for letter in ascii_lowercase + "'")
    return tuple({candidate for candidate in group if _is_known(candidate, dictionary)}
                 for group in (swaps, doubled, other))


def one_letter_correction(word):
    dictionary = _suggestion_dictionary(word)
    if len(word) < 4 or not word.isalpha() or _is_known(word, dictionary):
        return None
    swaps, doubled, other = _one_edit_candidates(word, dictionary)
    if swaps:
        return None
    # Missing or repeated doubled letters are a stronger signal than arbitrary
    # substitutions. Leave equally plausible alternatives for the user to pick.
    candidates = {candidate for candidate in doubled or other if candidate.isalpha()}
    if len(candidates) != 1:
        return None
    candidate = candidates.pop()
    if len(candidate) != len(word) or _COMMON_MISSPELLINGS.get(word) == candidate:
        return candidate
    # A unique substitution can still be an unrelated word in a mixed-language
    # note. Automatically apply only nearby-key slips or known misspellings.
    typed, expected = next((typed, expected) for typed, expected in zip(word, candidate) if typed != expected)
    row, column = _KEYS[typed]
    other_row, other_column = _KEYS[expected]
    return candidate if abs(row - other_row) <= 1 and abs(column - other_column) <= 1 else None


def _within_two_edits(word, candidate):
    previous = list(range(len(candidate) + 1))
    for i, letter in enumerate(word, 1):
        current = [i]
        for j, expected in enumerate(candidate, 1):
            current.append(min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (letter != expected)))
        if min(current) > 2:
            return False
        previous = current
    return previous[-1] <= 2


def _two_edit_candidates(word, dictionary):
    if len(word) < 5:
        return []
    # Require a shared edge and enough letters for a meaningful match.
    nearby = (candidate for candidate in dictionary
              if abs(len(candidate) - len(word)) <= 2
              and (candidate.startswith(word[:2]) or candidate.endswith(word[-2:]))
              and _within_two_edits(word, candidate))
    return sorted(nearby, key=lambda candidate: (
        not (candidate.startswith(word[:2]) and candidate.endswith(word[-2:])),
        abs(len(candidate) - len(word)),
        candidate,
    ))[:5]


def spelling_suggestions(word):
    dictionary = _suggestion_dictionary(word)
    if len(word) < 3 or _is_known(word, dictionary):
        return []
    swaps, doubled, other = _one_edit_candidates(word, dictionary)
    if swaps or doubled:
        return sorted(swaps)[:5] or sorted(doubled)[:5]
    if len(word) <= 4 and len(other) > 2:
        return []
    return sorted(other)[:5] if other else _two_edit_candidates(word, dictionary)


def verify_dictionary():
    """A release smoke check for the bundled data and UK variants."""
    return (
        misspelled_words(["word", "speling", "recieve", "organisation"]) == ["speling", "recieve"]
        and spelling_suggestions("recieve")[:1] == ["receive"]
        and spelling_suggestions("speling")[:1] == ["spelling"]
        and one_letter_correction("recieve") is None
        and one_letter_correction("speling") == "spelling"
    )
