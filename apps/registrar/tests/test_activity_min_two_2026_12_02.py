"""Aktivlik balında minimum 2 qiymət (sahib 2026-12-02).

«Tələbənin 2 seminar alma məcburiyyəti olsun … seminarı olan varsa 1-ci yazılıb 2-ci olmasa 0 olacaq, 10 + 0 edəcək 5.
Amma həm labı da olsa, 1 qiymət olsa seminardan, onda elə 10 qalacaq … Amma ancaq lab varsa yenə minimum 2 qiymət
olmalıdır.»  Qayda TƏK yerdədir (:func:`apps.registrar.activity_kinds.activity`); bütün oxu yollarının eyni rəqəmi
verdiyi ``test_entry_standard_parity.EntryStandardPooledMinTwoParityTest``-dədir."""

from __future__ import annotations

from decimal import Decimal

from django.test import SimpleTestCase, override_settings

from apps.registrar import activity_kinds as ak
from apps.registrar import entry_standard
from apps.syllabus import assessment_formula as af
from core import academic_rules, runtime_settings

MIN = ak.MIN_SCORES


def _totals(seminar=(), lab=()):
    totals = ak.LessonTotals()
    for score in seminar:
        totals.add(ak.SEMINAR, score)
    for score in lab:
        totals.add(ak.LAB, score)
    return totals


def _activity(seminar=(), lab=(), *, bits=None, split=True, min_count=MIN):
    return ak.activity(_totals(seminar, lab), bits, split_enabled=split, min_count=min_count)


class ActivityMinTwoRuleTest(SimpleTestCase):
    def test_seminar_only_single_score_counts_missing_as_zero(self):
        detail = _activity(seminar=[10], bits=ak.SEMINAR_BIT)
        self.assertEqual(detail.value, Decimal("5.00"))
        self.assertEqual(detail.missing, 1)
        self.assertFalse(detail.split)

    def test_lab_only_single_score_counts_missing_as_zero(self):
        detail = _activity(lab=[10], bits=ak.LAB_BIT)
        self.assertEqual(detail.value, Decimal("5.00"))
        self.assertEqual(detail.missing, 1)

    def test_seminar_and_lab_one_each_stays_ten(self):
        detail = _activity(seminar=[10], lab=[10], bits=ak.BOTH)
        self.assertEqual(detail.value, Decimal("10.00"))
        self.assertTrue(detail.split)
        self.assertEqual(detail.missing, 0)
        # 5 + 5 söndürülübsə (birgə orta) 1 + 1 = 2 qiymət — yenə 10.
        pooled = _activity(seminar=[10], lab=[10], bits=ak.BOTH, split=False)
        self.assertEqual((pooled.value, pooled.missing), (Decimal("10.00"), 0))

    def test_seminar_and_lab_subject_with_only_one_seminar_score(self):
        # Fəndə lab da var, amma lab balı hələ yoxdur: seminar payı 10 / 2 = 5, lab payı 0 (əvvəlki 5 + 5 qaydası).
        self.assertEqual(_activity(seminar=[10], bits=ak.BOTH).value, Decimal("5.00"))

    def test_two_or_more_scores_keep_plain_mean(self):
        self.assertEqual(_activity(seminar=[8, 10], bits=ak.SEMINAR_BIT).value, Decimal("9.00"))
        self.assertEqual(_activity(seminar=[9, 8, 10], bits=ak.SEMINAR_BIT).value, Decimal("9.00"))
        self.assertEqual(_activity(lab=[7, 6], bits=ak.LAB_BIT).value, Decimal("6.50"))
        self.assertEqual(_activity(seminar=[9, 8, 10], bits=ak.SEMINAR_BIT).missing, 0)

    def test_no_scores_is_zero_without_missing_hint(self):
        detail = _activity(bits=ak.SEMINAR_BIT)
        self.assertEqual((detail.value, detail.missing), (Decimal("0"), 0))

    def test_rule_switched_off_restores_plain_mean(self):
        detail = _activity(seminar=[10], bits=ak.SEMINAR_BIT, min_count=0)
        self.assertEqual((detail.value, detail.missing), (Decimal("10.00"), 0))
        self.assertEqual(ak.pooled_mean(Decimal("7"), 1), Decimal("7.00"))
        self.assertEqual(ak.pooled_mean(Decimal("7"), 1, MIN), Decimal("3.50"))

    def test_compose_from_totals_uses_flags(self):
        flags = entry_standard.RuleFlags(selfwork=False, midterm_max=Decimal("30"), activity_split=True)
        self.assertEqual(flags.activity_min_count, MIN)
        parts = entry_standard.compose_from_totals(
            cap=50,
            lesson_hours=Decimal("0"),
            absence_hours=Decimal("0"),
            limit_percent=25,
            exempt=False,
            interim_total=Decimal("20"),
            selfwork_points=Decimal("0"),
            selfwork_counted=False,
            lesson_totals=_totals(seminar=[10]),
            activity_bits=ak.SEMINAR_BIT,
            flags=flags,
        )
        self.assertEqual(parts.activity, Decimal("5.00"))
        self.assertEqual(parts.activity_detail.missing, 1)


class ActivityMinTwoSettingTest(SimpleTestCase):
    def test_setting_defaults_on_and_is_switchable(self):
        self.assertIn("academic.activity_min_two", runtime_settings.SPECS)
        self.assertEqual(academic_rules.ACTIVITY_MIN_SCORES, ak.MIN_SCORES)
        self.assertTrue(academic_rules.activity_min_two())
        self.assertEqual(entry_standard.rule_flags().activity_min_count, MIN)
        with override_settings(ACADEMIC_ACTIVITY_MIN_TWO=False):
            self.assertFalse(academic_rules.activity_min_two())
            self.assertEqual(entry_standard.rule_flags().activity_min_count, 0)

    def test_syllabus_note_explains_rule_for_single_kind_only(self):
        self.assertIn("Ən azı 2 qiymət", af.activity_note(("seminar",), split=True, min_two=True))
        self.assertIn("Ən azı 2 qiymət", af.activity_note(("lab",), split=True, min_two=True))
        self.assertIn("Ən azı 2 qiymət", af.activity_note(("seminar", "lab"), split=False, min_two=True))
        self.assertNotIn("Ən azı 2 qiymət", af.activity_note(("seminar", "lab"), split=True, min_two=True))
        self.assertNotIn("Ən azı 2 qiymət", af.activity_note(("seminar",), split=True, min_two=False))
