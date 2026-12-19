"""Sahibin 2026-12-19 qərarları: intensiv kursun tarixi dəyişir, kredit ən çox 60, 0 saatlıq sətir qəbul olunur."""

from __future__ import annotations

import datetime

from django.test import SimpleTestCase

from apps.audit.models import AuditLog
from apps.registrar import gradebook
from apps.registrar.models import CourseOffering, LessonKind
from apps.workload.services import WorkloadDenied, resolve_actor
from apps.workload.services.intensive_hours import change_intensive_hours
from apps.workload.services.row_credit import prepare_credit
from apps.workload.services.tasks import _coerce

from .test_intensive_2026_10_25 import _IntensiveBase

REASON = "Kursun tarixi dəyişdi — cədvələ görə"


class IntensiveDatesEditTests(_IntensiveBase):
    def setUp(self):
        super().setUp()
        self.result = self._create(lecture_hours=5, seminar_hours=5)
        self.offering = CourseOffering.objects.get(pk=self.result["offering_id"])

    def _change(self, starts_on=None, ends_on=None):
        return change_intensive_hours(
            organization=self.org,
            actor=resolve_actor(self.head, self.org),
            row_id=self.result["row_id"],
            lecture_hours=5,
            seminar_hours=5,
            reason=REASON,
            starts_on=starts_on,
            ends_on=ends_on,
        )

    def _day(self, delta):
        return (self.today + datetime.timedelta(days=delta)).isoformat()

    def test_dates_change_and_are_audited(self):
        result = self._change(self._day(-1), self._day(9))
        self.offering.refresh_from_db()
        self.assertEqual(self.offering.starts_on.isoformat(), self._day(-1))
        self.assertEqual(self.offering.ends_on.isoformat(), self._day(9))
        self.assertEqual((result["starts_on"], result["ends_on"]), (self._day(-1), self._day(9)))
        log = AuditLog.objects.filter(resource_type="registrar.CourseOffering", new_values__ends_on=self._day(9))
        self.assertTrue(log.exists())

    def test_no_dates_keeps_dates(self):
        before = (self.offering.starts_on, self.offering.ends_on)
        result = self._change()
        self.offering.refresh_from_db()
        self.assertEqual((self.offering.starts_on, self.offering.ends_on), before)
        self.assertNotIn("starts_on", result)

    def test_end_before_last_written_lesson_is_refused(self):
        gradebook.create_lesson(
            offering=self.offering,
            date=self.today,
            kind=LessonKind.LECTURE,
            hours=2,
            start_time=datetime.time(9, 0),
            created_by=self.teacher,
        )
        with self.assertRaises(WorkloadDenied) as ctx:
            self._change(self._day(-2), self._day(-1))
        self.assertEqual(ctx.exception.code, "workload.intensive_dates")
        self.offering.refresh_from_db()
        self.assertEqual(self.offering.ends_on.isoformat(), self._day(5))  # tranzaksiya geri qaytarıldı

    def test_bad_dates_are_refused(self):
        for starts, ends in ((self._day(3), self._day(1)), (self._day(1), ""), ("2099-01-01", "2099-02-01")):
            with self.subTest(starts=starts, ends=ends), self.assertRaises(WorkloadDenied) as ctx:
                self._change(starts, ends)
            self.assertEqual(ctx.exception.code, "workload.intensive_dates")


class CreditCapTests(SimpleTestCase):
    def test_credit_value_and_text_capped_at_60(self):
        self.assertEqual(prepare_credit({"credits": "60", "credits_value": "60"})["credits_value"], "60")
        for payload in ({"credits_value": "61"}, {"credits": "999"}, {"credits": "6 / 70", "credits_value": "6"}):
            with self.subTest(payload=payload), self.assertRaises(WorkloadDenied) as ctx:
                prepare_credit(payload)
            self.assertEqual(ctx.exception.code, "workload.number_too_large")
        with self.assertRaises(WorkloadDenied):
            _coerce("credits_value", 61)

    def test_zero_hour_row_is_still_accepted(self):
        self.assertEqual(_coerce("lecture_plan", 0), 0)
        self.assertEqual(_coerce("total_hours", "0"), 0)
