"""Sahib 2026-12-17: kabinetdə semestrin «orta yekun balı» transkriptdəki ÜOMG kimi kreditə görə hesablanır.

Əvvəl sadə orta idi (62,6), transkript isə Σ(yekun × kredit) / Σ(kredit) (62,48) — eyni semestr iki rəqəm.
"""

import datetime
from decimal import Decimal
from types import SimpleNamespace
from unittest import mock

from django.test import SimpleTestCase

from apps.accounts.services.statistics_metrics import student

PERIOD = SimpleNamespace(
    pk=1,
    name="Payız",
    academic_year="2025/2026",
    start_date=datetime.date(2025, 9, 15),
    end_date=datetime.date(2026, 1, 31),
)


def _result(total, credit, *, passed=True, excluded=False):
    return {
        "graded": True,
        "total": Decimal(total),
        "gpa": Decimal("3"),
        "credit": credit,
        "passed": passed,
        "failed": not passed,
        "barred": False,
        "lesson_hours": 0,
        "absence_hours": 0,
        "uomg_excluded": excluded,
    }


class SemesterAverageTests(SimpleTestCase):
    def _snapshot(self, results):
        enrollments = [SimpleNamespace(offering=SimpleNamespace(period=PERIOD)) for _ in results]
        enrollment_model = mock.MagicMock()
        enrollment_model.objects.filter.return_value.exclude.return_value.select_related.return_value = enrollments
        record_model = mock.MagicMock()
        record_model.objects.filter.return_value.select_related.return_value.only.return_value.first.return_value = None
        analytics = mock.MagicMock()
        analytics.build_evaluation_maps.return_value = {}
        analytics.evaluate_enrollment.side_effect = results
        with (
            mock.patch("apps.registrar.models.Enrollment", enrollment_model),
            mock.patch("apps.registrar.models.StudentAcademicRecord", record_model),
            mock.patch("apps.registrar.public.analytics", analytics),
        ):
            return student._academic_snapshot(object(), object())

    def test_period_average_is_credit_weighted(self):
        # Sadə orta (90 + 60) / 2 = 75; kreditə görə (90×2 + 60×6) / 8 = 67,5.
        snapshot = self._snapshot([_result(90, 2), _result(60, 6)])
        self.assertEqual(snapshot["periods"][0]["avg_total"], 67.5)

    def test_failed_counts_and_excluded_level_course_does_not(self):
        snapshot = self._snapshot([_result(80, 5), _result(40, 5, passed=False), _result(100, 5, excluded=True)])
        self.assertEqual(snapshot["periods"][0]["avg_total"], 60.0)

    def test_no_definite_result_gives_no_average(self):
        pending = _result(70, 5)
        pending.update(passed=False, failed=False)
        self.assertIsNone(self._snapshot([pending])["periods"][0]["avg_total"])
