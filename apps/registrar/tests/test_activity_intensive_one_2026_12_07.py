"""İntensiv kursda fəallıq üçün 1 qiymət kifayətdir (sahib 2026-12-07) — qiyabi qaydası kimi.

Minimum-2 qaydası (sahib 2026-12-02) əyani tələbənin ADİ jurnalında qalır; qiyabi tələbədə (sahib 2026-12-03,
``test_activity_part_time_one_2026_12_03``) və intensiv jurnalda (``course_format = intensive``) minimum 1-dir,
eyni RİM açarı ilə (``academic.activity_part_time_one``).  Bütün oxu yollarının EYNİ rəqəmi verdiyi
``EntryStandardPooledIntensiveParityTest``-dədir.
"""

from __future__ import annotations

import datetime
from decimal import Decimal
from unittest import mock

from django.test import SimpleTestCase, TestCase, override_settings

from apps.registrar import activity_kinds as ak
from apps.registrar import entry_standard, gradebook, part_time, services
from apps.registrar.models import CourseOffering, Enrollment
from apps.registrar.models.offering_format import CourseFormat
from apps.registrar.tests.entry_standard_fixture import OFFERINGS, EntryStandardFixture
from apps.registrar.tests.test_entry_standard_parity import EXPECTED_POOLED_MIN_TWO, _ParityChecks
from core import academic_rules
from core.rls import bypass_rls

MIN = ak.MIN_SCORES
PART_MIN = academic_rules.ACTIVITY_MIN_SCORES_PART_TIME


def _single_seminar(part):
    totals = ak.LessonTotals()
    totals.add(ak.SEMINAR, 10)
    return ak.activity(
        totals, ak.SEMINAR_BIT, split_enabled=True, min_count=MIN, part_time=part, part_time_min_count=PART_MIN
    )


def _enrollment(course_format):
    """Yaddaşda (sorğusuz) açılışı keşlənmiş yazılış."""
    return Enrollment(offering=CourseOffering(course_format=course_format))


class _IntensiveM1Fixture(EntryStandardFixture):
    """Eyni fikstura, amma M1 (ESD201) İNTENSİV kursdur — dərslər/yazılışlar yaranmadan çevrilir
    (``offering_intensive_shape``: qrupsuz + öz tarix aralığı; sonradan qrup dəyişməsini DB trigger-i bloklayır)."""

    @classmethod
    def setUpTestData(cls):
        original = services.get_or_create_offering

        def make(**kwargs):
            offering = original(**kwargs)
            if kwargs["subject"].code == OFFERINGS["M1"][0]:
                CourseOffering.objects.filter(pk=offering.pk).update(
                    course_format=CourseFormat.INTENSIVE,
                    group=None,
                    starts_on=datetime.date(2026, 9, 16),
                    ends_on=datetime.date(2026, 10, 16),
                )
                offering.refresh_from_db()
            return offering

        with mock.patch.object(services, "get_or_create_offering", make):
            super().setUpTestData()
        assert cls.offerings["M1"].is_intensive and not cls.offerings["M2"].is_intensive


class IntensiveFlagTest(SimpleTestCase):
    def test_constant_matches_course_format(self):
        self.assertEqual(part_time.INTENSIVE, CourseFormat.INTENSIVE)

    def test_intensive_journal_single_score_is_not_halved(self):
        for student_flag in (None, False):
            with self.subTest(student_flag=student_flag):
                flag = part_time.intensive_or(_enrollment(CourseFormat.INTENSIVE), student_flag)
                self.assertIs(flag, True)
                detail = _single_seminar(flag)
                self.assertEqual((detail.value, detail.missing), (Decimal("10.00"), 0))

    def test_regular_journal_keeps_student_flag(self):
        sentinel = object()
        self.assertIs(part_time.intensive_or(_enrollment(CourseFormat.REGULAR), sentinel), sentinel)
        for student_flag in (None, False):
            with self.subTest(student_flag=student_flag):
                flag = part_time.intensive_or(_enrollment(CourseFormat.REGULAR), student_flag)
                detail = _single_seminar(flag)
                self.assertEqual((detail.value, detail.missing), (Decimal("5.00"), 1))
        # Qiyabi tələbə adi jurnalda da 1 qiymətlə qalır (sahib 2026-12-03).
        self.assertEqual(_single_seminar(part_time.intensive_or(_enrollment("regular"), True)).value, Decimal("10.00"))


def _entry(fx, key="M1", username="esd_s1"):
    with bypass_rls():
        enrollment = Enrollment.objects.select_related("offering").get(pk=fx.enrollments[key][username].pk)
        cap = gradebook.ensure_assessment_scheme(offering=enrollment.offering).entry_score_max
        return gradebook.entry_score_for(enrollment, cap)


@override_settings(ACADEMIC_SELFWORK_ENABLED=True, ACADEMIC_ACTIVITY_SPLIT=False)
class RegularEntryScoreTest(EntryStandardFixture, TestCase):
    """M1/s1-in yeganə lab balı 10: əyani tələbənin ADİ jurnalında minimum-2 qalır → 35 (fəallıq 5)."""

    def test_full_time_regular_journal_single_mark_still_halved(self):
        self.assertFalse(self.offerings["M1"].is_intensive)
        self.assertEqual(_entry(self), 35)


@override_settings(ACADEMIC_SELFWORK_ENABLED=True, ACADEMIC_ACTIVITY_SPLIT=False)
class IntensiveEntryScoreTest(_IntensiveM1Fixture, TestCase):
    """Eyni bal INTENSİV jurnalda: minimum 1 → 40 (fəallıq 10)."""

    _entry = _entry

    def test_intensive_journal_single_mark_not_halved(self):
        self.assertEqual(self._entry(), 40)
        # 2+ qiyməti olanlar dəyişmir (qayda yalnız 1 qiymətli tələbəyə toxunur).
        self.assertEqual([self._entry(username=u) for u in ("esd_s0", "esd_s2", "esd_s3")], [44, 18, 36])

    def test_setting_off_halves_intensive_too(self):
        with override_settings(ACADEMIC_ACTIVITY_PART_TIME_ONE=False):
            self.assertEqual(self._entry(), 35)

    def test_lazy_flag_when_offering_not_loaded(self):
        with bypass_rls():
            fresh = Enrollment.objects.get(pk=self.enrollments["M1"]["esd_s1"].pk)  # açılış keşdə yoxdur
            flag = part_time.intensive_or(fresh, None)
            self.assertTrue(callable(flag))
            self.assertTrue(part_time.resolve(flag))
            regular = Enrollment.objects.get(pk=self.enrollments["M2"]["esd_s1"].pk)
            self.assertFalse(part_time.resolve(part_time.intensive_or(regular, None)))

    def test_compose_from_totals_flags(self):
        flags = entry_standard.RuleFlags(selfwork=False, midterm_max=Decimal("30"), activity_split=False)
        intensive = _enrollment(CourseFormat.INTENSIVE)
        regular = _enrollment(CourseFormat.REGULAR)
        totals = ak.LessonTotals()
        totals.add(ak.LAB, 10)
        common = {
            "cap": 50,
            "lesson_hours": Decimal("0"),
            "absence_hours": Decimal("0"),
            "limit_percent": 25,
            "exempt": False,
            "interim_total": Decimal("20"),
            "selfwork_points": Decimal("0"),
            "selfwork_counted": False,
            "lesson_totals": totals,
            "flags": flags,
        }
        parts = entry_standard.compose_from_totals(**common, part_time=part_time.intensive_or(intensive, None))
        self.assertEqual((parts.activity, parts.activity_detail.missing), (Decimal("10.00"), 0))
        parts = entry_standard.compose_from_totals(**common, part_time=part_time.intensive_or(regular, None))
        self.assertEqual((parts.activity, parts.activity_detail.missing), (Decimal("5.00"), 1))


@override_settings(ACADEMIC_SELFWORK_ENABLED=True, ACADEMIC_ACTIVITY_SPLIT=False)
class EntryStandardPooledIntensiveParityTest(_ParityChecks, _IntensiveM1Fixture, TestCase):
    """Birgə orta + minimum-2, amma M1 INTENSİV kursdur → M1/s1 (yeganə lab balı 10) əyani olsa da minimum 1, bal 40
    qalır (adi jurnalda 35 idi, ``EntryStandardPooledMinTwoParityTest``).  Bütün oxu yolları EYNİ rəqəmi verir."""

    expected = {**EXPECTED_POOLED_MIN_TWO, "M1": (44, 40, 18, 36)}
    new_avg_total = "64.33"  # (74 + 65 + 54) / 3
    part_time_lookup = True  # açılışı ``course_format``-suz yükləyən yol tənbəl oxuyur
