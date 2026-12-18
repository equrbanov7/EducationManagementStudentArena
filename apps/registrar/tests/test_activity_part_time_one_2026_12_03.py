"""Qiyabi tələbədə fəallıq üçün 1 qiymət kifayətdir (sahib 2026-12-03).

«Birdə ki, qiyabilərdə, 2 yox 1 qiymət bəs edir hər şeyə, bütün fənlərə aiddir bu.»  Minimum-2 qaydası
(sahib 2026-12-02, ``test_activity_min_two_2026_12_02``) əyani tələbədə qalır; qiyabidə (qeydin və ya qrupun forması
``part_time``) minimum 1-dir.  Bütün oxu yollarının EYNİ rəqəmi verdiyi ``EntryStandardPooledPartTimeParityTest``-dədir.
"""

from __future__ import annotations

from decimal import Decimal

from django.test import SimpleTestCase, TestCase, override_settings

from apps.registrar import activity_kinds as ak
from apps.registrar import entry_standard, part_time
from apps.registrar.models import StudentAcademicRecord
from apps.registrar.tests.entry_standard_fixture import EntryStandardFixture
from apps.registrar.tests.test_entry_standard_parity import _ParityChecks
from apps.syllabus import assessment_formula as af
from core import academic_rules, runtime_settings

MIN = ak.MIN_SCORES
PART_MIN = academic_rules.ACTIVITY_MIN_SCORES_PART_TIME


def _totals(seminar=(), lab=()):
    totals = ak.LessonTotals()
    for score in seminar:
        totals.add(ak.SEMINAR, score)
    for score in lab:
        totals.add(ak.LAB, score)
    return totals


def _activity(seminar=(), lab=(), *, bits=ak.SEMINAR_BIT, split=True, part=None):
    return ak.activity(
        _totals(seminar, lab), bits, split_enabled=split, min_count=MIN, part_time=part, part_time_min_count=PART_MIN
    )


class _Probe:
    """Tənbəl qiyabi əlaməti — neçə dəfə oxunduğunu sayır."""

    def __init__(self, value):
        self.value = value
        self.calls = 0

    def __call__(self):
        self.calls += 1
        return self.value


class PartTimeOneRuleTest(SimpleTestCase):
    def test_part_time_single_score_is_not_halved(self):
        for kind in ("seminar", "lab"):
            with self.subTest(kind=kind):
                scores = {kind: [10]}
                bits = ak.SEMINAR_BIT if kind == "seminar" else ak.LAB_BIT
                detail = _activity(**scores, bits=bits, part=True)
                self.assertEqual((detail.value, detail.missing), (Decimal("10.00"), 0))

    def test_full_time_single_score_still_needs_two(self):
        for part in (False, None):
            with self.subTest(part=part):
                detail = _activity(seminar=[10], part=part)
                self.assertEqual((detail.value, detail.missing), (Decimal("5.00"), 1))

    def test_two_or_more_scores_same_for_both_forms(self):
        for part in (True, False):
            self.assertEqual(_activity(seminar=[8, 10], part=part).value, Decimal("9.00"))

    def test_lazy_flag_read_only_when_count_below_minimum(self):
        for scores, expected_calls in (([], 0), ([10], 1), ([8, 10], 0), ([9, 8, 10], 0)):
            with self.subTest(scores=scores):
                probe = _Probe(True)
                _activity(seminar=scores, part=probe)
                self.assertEqual(probe.calls, expected_calls)

    def test_lazy_flag_not_read_in_five_plus_five_split(self):
        probe = _Probe(True)
        detail = _activity(seminar=[10], lab=[10], bits=ak.BOTH, part=probe)
        self.assertEqual((detail.value, probe.calls), (Decimal("10.00"), 0))

    def test_part_time_one_kind_in_split_subject_counts_whole(self):
        """Sahib 2026-12-18 (MR-001986): fəndə seminar + lab, qiyabinin yalnız 1 seminar balı (9) → 9, 4,50 yox."""
        detail = _activity(seminar=[9], bits=ak.BOTH, part=True)
        self.assertEqual((detail.value, detail.split, detail.missing), (Decimal("9.00"), False, 0))
        self.assertEqual(_activity(lab=[8, 10], bits=ak.BOTH, part=True).value, Decimal("9.00"))
        # Əyani tələbədə 5 + 5 bölgüsü dəyişmir.
        for part in (False, None):
            with self.subTest(part=part):
                self.assertEqual(_activity(seminar=[9], bits=ak.BOTH, part=part).value, Decimal("4.50"))
        # Qiyabidə iki növdə də bal varsa bölgü qalır (flag oxunmur).
        probe = _Probe(True)
        self.assertEqual(_activity(seminar=[10], lab=[6], bits=ak.BOTH, part=probe).value, Decimal("8.00"))
        self.assertEqual(probe.calls, 0)

    def test_part_time_whole_kind_follows_the_switch(self):
        self.assertTrue(ak.part_time_whole_kind(True, MIN, PART_MIN))
        self.assertFalse(ak.part_time_whole_kind(True, MIN, MIN))  # qiyabi açarı söndürülüb
        self.assertFalse(ak.part_time_whole_kind(False, MIN, PART_MIN))
        self.assertFalse(ak.part_time_whole_kind(None, MIN, PART_MIN))

    def test_effective_min_count(self):
        self.assertEqual(ak.effective_min_count(MIN, 1, True, PART_MIN), PART_MIN)
        self.assertEqual(ak.effective_min_count(MIN, 1, False, PART_MIN), MIN)
        self.assertEqual(ak.effective_min_count(MIN, 1, None, PART_MIN), MIN)
        self.assertEqual(ak.effective_min_count(MIN, 1, True, None), MIN)
        self.assertEqual(ak.effective_min_count(0, 1, True, PART_MIN), 0)  # minimum-2 söndürülüb
        self.assertEqual(ak.effective_min_count(MIN, 1, True, MIN), MIN)  # qiyabi açarı söndürülüb

    def test_compose_from_totals_takes_part_time(self):
        flags = entry_standard.RuleFlags(selfwork=False, midterm_max=Decimal("30"), activity_split=True)
        self.assertEqual(flags.activity_min_count_part_time, PART_MIN)
        common = {
            "cap": 50,
            "lesson_hours": Decimal("0"),
            "absence_hours": Decimal("0"),
            "limit_percent": 25,
            "exempt": False,
            "interim_total": Decimal("20"),
            "selfwork_points": Decimal("0"),
            "selfwork_counted": False,
            "lesson_totals": _totals(seminar=[10]),
            "activity_bits": ak.SEMINAR_BIT,
            "flags": flags,
        }
        self.assertEqual(entry_standard.compose_from_totals(**common, part_time=True).activity, Decimal("10.00"))
        self.assertEqual(entry_standard.compose_from_totals(**common, part_time=False).activity, Decimal("5.00"))
        self.assertEqual(entry_standard.compose_from_totals(**common).activity, Decimal("5.00"))


class PartTimeOneSettingTest(SimpleTestCase):
    def test_setting_defaults_on(self):
        self.assertIn("academic.activity_part_time_one", runtime_settings.SPECS)
        self.assertTrue(academic_rules.activity_part_time_one())
        self.assertEqual(academic_rules.activity_min_count(), MIN)
        self.assertEqual(academic_rules.activity_min_count(part_time=True), PART_MIN)
        self.assertEqual(entry_standard.rule_flags().activity_min_count_part_time, PART_MIN)

    def test_setting_off_keeps_two_for_part_time(self):
        with override_settings(ACADEMIC_ACTIVITY_PART_TIME_ONE=False):
            self.assertFalse(academic_rules.activity_part_time_one())
            self.assertEqual(academic_rules.activity_min_count(part_time=True), MIN)

    def test_min_two_off_means_no_minimum_for_anyone(self):
        with override_settings(ACADEMIC_ACTIVITY_MIN_TWO=False):
            self.assertEqual(academic_rules.activity_min_count(part_time=True), 0)
            self.assertEqual(academic_rules.activity_min_count(), 0)

    def test_syllabus_note_mentions_part_time(self):
        note = af.activity_note(("seminar",), split=True, min_two=True, part_time_one=True)
        self.assertIn("Ən azı 2 qiymət", note)
        self.assertIn("Qiyabi tələbələrdə və intensiv kurslarda 1 qiymət kifayətdir", note)  # sahib 2026-12-07
        self.assertNotIn("Qiyabi", af.activity_note(("seminar",), split=True, min_two=True, part_time_one=False))
        self.assertNotIn("Qiyabi", af.activity_note(("seminar",), split=True, min_two=False, part_time_one=True))


class PartTimeSourceTest(EntryStandardFixture, TestCase):
    """Qiyabi əlaməti: qeydin forması VƏ YA qrupun forması (``settings.education_form``)."""

    def test_record_form_and_group_form(self):
        s0, s1 = self.records["esd_s0"].student, self.records["esd_s1"].student
        org_id = self.org.pk
        self.assertEqual(part_time.part_time_student_ids(org_id, [s0.pk, s1.pk]), frozenset())
        StudentAcademicRecord.objects.filter(student=s1).update(education_form="part_time")
        self.assertEqual(part_time.part_time_student_ids(org_id, [s0.pk, s1.pk]), {str(s1.pk)})
        enrollment = self.enrollments["M1"]["esd_s1"]
        self.assertTrue(part_time.student_is_part_time(enrollment))
        self.assertFalse(part_time.student_is_part_time(self.enrollments["M1"]["esd_s0"]))
        # Qrupun forması (4 rəqəmli qrup kodu qaydası) — qeyd «əyani» qalsa da qiyabi sayılır.
        self.group.settings = {**(self.group.settings or {}), "education_form": "part_time"}
        self.group.save(update_fields=["settings"])
        self.assertEqual(part_time.part_time_student_ids(org_id, [s0.pk, s1.pk]), {str(s0.pk), str(s1.pk)})

    def test_pending_reads_once_for_whole_roster(self):
        StudentAcademicRecord.objects.filter(student=self.records["esd_s1"].student).update(education_form="part_time")
        rows = list(self.enrollments["M1"].values())
        pending = part_time.PendingPartTime.for_enrollments(rows)
        with self.assertNumQueries(1):
            flags = {e.student_id: pending.get(e.student_id) for e in rows}
        self.assertEqual({sid for sid, flag in flags.items() if flag}, {self.records["esd_s1"].student.pk})
        self.assertTrue(pending.covers(self.org.pk, self.records["esd_s0"].student.pk))


@override_settings(ACADEMIC_SELFWORK_ENABLED=True, ACADEMIC_ACTIVITY_SPLIT=False)
class EntryStandardPooledPartTimeParityTest(_ParityChecks, EntryStandardFixture, TestCase):
    """Birgə orta + minimum-2, amma M1/s1 (yeganə lab balı 10) QİYABİDİR → minimum 1, bal 40 qalır (əyani olsa 35 idi,
    ``EntryStandardPooledMinTwoParityTest``).  Bütün oxu yolları EYNİ rəqəmi verir."""

    expected = {"M1": (44, 40, 18, 36), "M2": (35, 10, 22, 10)}
    new_avg_total = "64.33"  # (74 + 65 + 54) / 3
    part_time_lookup = True

    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        StudentAcademicRecord.objects.filter(student=cls.records["esd_s1"].student).update(education_form="part_time")
