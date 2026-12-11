"""Local offline English spelling backed by American and British Hunspell dictionaries."""
from __future__ import annotations

from difflib import SequenceMatcher
from functools import cache, lru_cache
from itertools import islice
from pathlib import Path
import re
from threading import Lock
from typing import TYPE_CHECKING

from vault import VaultError

if TYPE_CHECKING:
    from spylls.hunspell import Dictionary

_WORD = re.compile(r"[a-zA-Z]+(?:['ʻʼ‘’`][a-zA-Z]+)*\Z")
_QUOTES = str.maketrans("ʻʼ‘’`", "'''''")
_DATA = Path(__file__).resolve().with_name("spell-dictionaries")
_LOAD_LOCK = Lock()
# Recognizable Uzbek forms are excluded, not spell-checked or corrected.
_UZBEK = frozenset("aka albatta ammo avval aytmoq balki bilan bir birdan biz bizda bizga bormi bugun bu bunga bunday uchun undan uni ular ushbu yoq yaxshi yoz yozing yozmoq yangi yana yordam yomon juda qanday qayerda qaysi qancha qachon haqida ham hali hafta hamma har hech nima nechta nega men meni menga mening mumkin sen senga seni siz sizga sizni salom assalomu alaykum rahmat iltimos mayli xo'p agar kerak kerakmas lekin keyin hozir hozirda avvalo emas edi ekan bor mavjud bola odam dunyo kitob maktab maktabda maktbda vazifa oila uy ish vaqt kun yil til dars daftar xona matn fayl tugma xato to'g'ri o'zbek o'zbekcha ingliz inglizcha ruscha gap gaplashmoq shunday shu shuni shunda endi ertaga kecha bo'ladi bo'lgan bo'lsa bo'lib bo'ldi qoldi keladi ketadi qildi qiladi qilish oling oldi olish bering berdi berish qo'yish ochish saqlash bo'lim joy joylashgan to'liq muammo javob savol raqam so'z soz sozlar togri korish boladi ozbek ozbekcha koz qogoz uzbekcha qorongu oqish oquvchi kop katta kichik turib qolgan xuddi huddi keyingi davom et eting mana birinchi ikkinchi tanlang falon ta'lim ma'no e'tibor a'lo o'quvchi o'quvchilar g'oya maqsad mashq ilova dastur dasturchi foydalanuvchi yozuvlar tekshir tekshirish tuzat tuzatish yakunla tayyor mavzu mavzular natija natijalar sinov qizil chiziq o'qish o'rganish".split())
_UZBEK_SUFFIX = re.compile("(?:ayotgan(?:da|lar)?|adigan|moqda|moqchi|moq|maslik|ingiz(?:da|ni|ga|dan)?|imiz(?:ning|dan|ga|ni|da)?|chilik|lardan|larning|larga|larini|larimiz|laringiz)$")
_UZBEK_STEM = re.compile("(?:lar|ning|dan|ga|da|ni|im|ing|imiz|ingiz|si|mi)$")
_UZBEK_APOSTROPHE = re.compile("[og]'(?!(?:s|t|re|ve|d|ll|m)$)[a-z]")


@cache
def _load_dictionaries() -> tuple[Dictionary, Dictionary]:
    from spylls.hunspell import Dictionary

    return Dictionary.from_files(str(_DATA / "en_GB")), Dictionary.from_files("en_US")


@cache
def _dictionaries() -> tuple[Dictionary, Dictionary]:
    with _LOAD_LOCK:
        return _load_dictionaries()


def _valid_word(word: object) -> bool:
    return isinstance(word, str) and 1 <= len(word) <= 64 and bool(_WORD.fullmatch(word))


def _english_form(word: str) -> str:
    return word.translate(_QUOTES)


def _excluded_token(word: str) -> bool:
    latin = _english_form(word).lower()
    return (latin in _UZBEK or bool(_UZBEK_APOSTROPHE.search(latin))
            or bool(_UZBEK_SUFFIX.search(latin)) or _UZBEK_STEM.sub("", latin) in _UZBEK)


@lru_cache(maxsize=8192)
def spelling_known(word: str) -> bool:
    gb, us = _dictionaries()
    latin = _english_form(word)
    return (gb.lookup(latin) or us.lookup(latin) or
            word.islower() and (gb.lookup(latin.title()) or us.lookup(latin.title())))


def misspelled_words(words: object) -> list[str]:
    if not isinstance(words, list) or len(words) > 256 or not all(map(_valid_word, words)):
        raise VaultError("Invalid spelling request.", 400)
    return [word for word in dict.fromkeys(words) if word.islower() and not _excluded_token(word) and not spelling_known(word)]


def _single_change(source: str, candidate: str) -> str:
    if len(source) == len(candidate):
        return "replace" if sum(a != b for a, b in zip(source, candidate)) == 1 else ""
    shorter, longer = sorted((source, candidate), key=len)
    if len(longer) != len(shorter) + 1:
        return ""
    for index in range(len(longer)):
        if longer[:index] + longer[index + 1:] == shorter:
            double = any(longer[index] == longer[adjacent] for adjacent in (index - 1, index + 1)
                         if 0 <= adjacent < len(longer))
            return "double" if double else "length"
    return ""


def _candidate_weight(source: str, candidate: str) -> int:
    source, candidate = _english_form(source), _english_form(candidate)
    change = _single_change(source, candidate)
    if change == "double":
        return 3
    if len(source) == len(candidate):
        mismatches = [index for index, (a, b) in enumerate(zip(source, candidate)) if a != b]
        if len(mismatches) == 2 and mismatches[1] == mismatches[0] + 1:
            start = mismatches[0]
            if source[start:start + 2] == candidate[start:start + 2][::-1]:
                return 2
    return 1 if change else 0


@lru_cache(maxsize=256)
def _engine_suggestions(word: str, language: int) -> tuple[str, ...]:
    form = _english_form(word)
    result = []
    for candidate in islice(_dictionaries()[language].suggest(form), 9):
        if _valid_word(candidate) and SequenceMatcher(None, _english_form(form), _english_form(candidate.lower()), autojunk=False).ratio() >= .66:
            result.append(candidate)
    return tuple(dict.fromkeys(result))


def spelling_suggestions(word: object) -> list[str]:
    if not _valid_word(word):
        raise VaultError("Invalid spelling request.", 400)
    assert isinstance(word, str)
    if len(word) < 3 or not word.islower() or _excluded_token(word) or spelling_known(word):
        return []
    suggestions = dict.fromkeys(candidate for language in (0, 1) for candidate in _engine_suggestions(word, language))
    return sorted(suggestions, key=lambda candidate: -_candidate_weight(word, candidate))[:5]


def one_letter_correction(word: object) -> str | None:
    """Decide when a dictionary suggestion is safe to apply on Space."""
    if not _valid_word(word):
        raise VaultError("Invalid spelling request.", 400)
    assert isinstance(word, str)
    if not word.isascii() or not word.islower() or not word.isalpha() or len(word) < 4 or _excluded_token(word) or spelling_known(word):
        return None
    candidates = dict.fromkeys(candidate for index in (0, 1) for candidate in _engine_suggestions(word, index)
                               if candidate.islower() and _single_change(word, candidate))
    doubled = [candidate for candidate in candidates if _single_change(word, candidate) == "double"]
    plausible = doubled or list(candidates)
    if len(plausible) != 1 or not (_candidate_weight(word, plausible[0]) == 3 or
                                    plausible[0] in _engine_suggestions(word, 0)[:1]):
        return None
    return plausible[0]


def verify_dictionary() -> bool:
    return (
        misspelled_words(["word", "speling", "recieve", "organisation", "maktabda", "o'quvchlar"]) ==
        ["speling", "recieve"]
        and all(spelling_known(word) for word in ("illustrates", "colour", "organization", "teacher's"))
        and spelling_suggestions("recieve")[:1] == ["receive"]
        and spelling_suggestions("o'quvchlar") == []
        and one_letter_correction("maktbda") is None
        and one_letter_correction("recieve") is None
        and one_letter_correction("speling") == "spelling"
    )
