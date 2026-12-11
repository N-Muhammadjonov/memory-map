"""Verify English-only dictionaries and conservative correction."""
import unittest

from spelling import misspelled_words, one_letter_correction, spelling_suggestions, verify_dictionary
from vault import VaultError


class OfflineSpellcheckV55(unittest.TestCase):
    def test_english_spellcheck_leaves_uzbek_untouched(self):
        self.assertTrue(verify_dictionary())
        words = ["colour", "illustrates", "percentage", "organisation", "can't", "maktabda",
                 "o'quvchilar", "o‘quvchilar", "oʻquvchilar", "taʼlim", "g’oya",
                 "Shahzod", "Nurmuhammad", "IELTS", "speling", "o'quvchlar", "maktbda"]
        self.assertEqual(misspelled_words(words), ["speling"])
        self.assertEqual(misspelled_words(["color", "colour", "organization", "organisation", "teacher's", "dog's"]), [])

    def test_suggestions_keep_language_and_names(self):
        self.assertEqual(spelling_suggestions("o'quvchlar"), [])
        self.assertEqual(spelling_suggestions("maktbda"), [])
        self.assertEqual(spelling_suggestions("yaxshi"), [])
        self.assertIsNone(one_letter_correction("maktbda"))
        self.assertEqual(spelling_suggestions("recieve")[0], "receive")
        self.assertEqual(spelling_suggestions("Shahzod"), [])
        self.assertIsNone(one_letter_correction("o'quvchlar"))
        self.assertIsNone(one_letter_correction("recieve"))
        self.assertEqual(one_letter_correction("speling"), "spelling")

    def test_request_limits(self):
        for invalid in (None, [3], ["a" * 65], ["a"] * 257, ["  word"]):
            with self.subTest(invalid=invalid), self.assertRaises(VaultError):
                misspelled_words(invalid)
