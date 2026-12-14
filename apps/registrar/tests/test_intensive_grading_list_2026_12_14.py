"""Sahibin təsdiqlədiyi «intensiv tədris olunan» ADİ jurnallarda da fəallıq üçün 1 qiymət (MR-001690, 2026-12-14).

Açılış formatı adi (qrup jurnalı) qalır; yalnız :mod:`apps.registrar.intensive_grading` siyahısındakı id
minimum-2 qaydasını intensiv kurs kimi 1-ə endirir. Bütün oxu yolları (tək / toplu / SQL güzgüləri) eyni rəqəmi
verməlidir — ``EntryStandardPooledIntensiveParityTest`` ilə eyni gözlənti.
"""

from __future__ import annotations

import uuid
from decimal import Decimal
from unittest import mock

from django.test import SimpleTestCase, TestCase, override_settings

from apps.registrar import intensive_grading, part_time
from apps.registrar.models import CourseOffering, Enrollment
from apps.registrar.models.offering_format import CourseFormat
from apps.registrar.tests.entry_standard_fixture import EntryStandardFixture
from apps.registrar.tests.test_activity_intensive_one_2026_12_07 import _entry, _single_seminar
from apps.registrar.tests.test_entry_standard_parity import EXPECTED_POOLED_MIN_TWO, _ParityChecks


class ListedRegularJournalFlagTest(SimpleTestCase):
    def test_listed_ids_are_valid_uuids(self):
        self.assertEqual(len(intensive_grading.OFFERING_IDS), 3)
        for value in intensive_grading.OFFERING_IDS:
            self.assertEqual(str(uuid.UUID(value)), value)

    def test_listed_regular_journal_single_score_not_halved(self):
        pk = uuid.uuid4()
        offering = CourseOffering(pk=pk, course_format=CourseFormat.REGULAR)
        with mock.patch.object(intensive_grading, "OFFERING_IDS", frozenset({str(pk)})):
            self.assertTrue(part_time.graded_as_intensive(CourseFormat.REGULAR, pk))
            flag = part_time.intensive_or(Enrollment(offering=offering), None)
            self.assertIs(flag, True)
            self.assertEqual(_single_seminar(flag).value, Decimal("10.00"))

    def test_unlisted_regular_journal_still_halved(self):
        offering = CourseOffering(pk=uuid.uuid4(), course_format=CourseFormat.REGULAR)
        self.assertFalse(part_time.graded_as_intensive(CourseFormat.REGULAR, offering.pk))
        self.assertFalse(part_time.graded_as_intensive(CourseFormat.REGULAR, None))
        flag = part_time.intensive_or(Enrollment(offering=offering), None)
        self.assertEqual(_single_seminar(flag).value, Decimal("5.00"))
        self.assertTrue(part_time.graded_as_intensive(CourseFormat.INTENSIVE, None))


class _ListedM1:
    """M1 adi qrup jurnalıdır, amma sahibin siyahısındadır."""

    def setUp(self):
        super().setUp()
        patcher = mock.patch.object(intensive_grading, "OFFERING_IDS", frozenset({str(self.offerings["M1"].pk)}))
        patcher.start()
        self.addCleanup(patcher.stop)


@override_settings(ACADEMIC_SELFWORK_ENABLED=True, ACADEMIC_ACTIVITY_SPLIT=False)
class ListedEntryScoreTest(_ListedM1, EntryStandardFixture, TestCase):
    def test_listed_regular_journal_single_mark_not_halved(self):
        self.assertFalse(self.offerings["M1"].is_intensive)  # saat/yük/passiv hesabı adi qalır
        self.assertEqual(_entry(self), 40)

    def test_setting_off_halves_listed_too(self):
        with override_settings(ACADEMIC_ACTIVITY_PART_TIME_ONE=False):
            self.assertEqual(_entry(self), 35)


@override_settings(ACADEMIC_SELFWORK_ENABLED=True, ACADEMIC_ACTIVITY_SPLIT=False)
class EntryStandardPooledListedParityTest(_ListedM1, _ParityChecks, EntryStandardFixture, TestCase):
    expected = {**EXPECTED_POOLED_MIN_TWO, "M1": (44, 40, 18, 36)}
    new_avg_total = "64.33"
    part_time_lookup = True
