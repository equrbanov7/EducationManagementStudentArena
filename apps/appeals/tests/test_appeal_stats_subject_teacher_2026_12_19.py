"""2026-12-19 (sahib) — apellyasiya statistikası: «Müəllim» = tələbəyə həmin fənni dərs deyən.

* «Müəllim» sütunu imtahanı yükləyəni (``exam.author``) yox, tələbənin qeydiyyat açılışının jurnal sahibi / slot
  müəllimini (yalnız aktiv) göstərir; müəllif ayrıca «İmtahanı yükləyən» sütunundadır;
* «Müəllim» filtri və «Müəllim üzrə» qrafiki də eyni qaydadandır;
* filtr metadatası cari tədris ilini + semestri defolt kimi qaytarır.
"""

from __future__ import annotations

from datetime import datetime

from django.urls import reverse
from django.utils import timezone

from apps.appeals.tests.test_review_teacher_document_2026_10_21 import _ReviewSetup
from apps.appeals.views.teacher.statistics import _current_period

_AJAX = {"HTTP_X_REQUESTED_WITH": "XMLHttpRequest"}


def _name(user):
    return user.get_full_name() or user.username


class AppealStatsSubjectTeacherTests(_ReviewSetup):
    def _get(self, name, **params):
        response = self._client(self.head).get(reverse(f"appeals:{name}"), params, **_AJAX)
        self.assertEqual(response.status_code, 200)
        return response.json()

    def _row(self, **params):
        rows = [r for r in self._get("appeal_stats_data", **params)["results"] if r.get("appeal_id") == self.appeal.id]
        return rows[0] if rows else None

    def test_teacher_column_is_subject_teacher_and_uploader_separate(self):
        row = self._row()
        self.assertEqual(row["teacher"], _name(self.subject_teacher))  # deaktiv slot müəllimi düşmür
        self.assertEqual(row["uploader"], _name(self.exam.author))
        self.assertNotEqual(self.exam.author_id, self.subject_teacher.pk)

    def test_no_offering_teacher_shows_empty_not_uploader(self):
        from apps.registrar.models import CourseOffering

        CourseOffering.objects.filter(pk=self.offering.pk).update(instructor=None)
        row = self._row()
        self.assertEqual(row["teacher"], "")
        self.assertEqual(row["uploader"], _name(self.exam.author))

    def test_teacher_filter_uses_subject_teacher(self):
        self.assertIsNotNone(self._row(teachers=str(self.subject_teacher.pk)))
        self.assertIsNone(self._row(teachers=str(self.exam.author_id)))

    def test_teacher_chart_counts_subject_teacher(self):
        charts = self._get("appeal_stats_charts")
        self.assertIn(_name(self.subject_teacher), charts["by_teacher"]["labels"])
        self.assertNotIn(_name(self.exam.author), charts["by_teacher"]["labels"])

    def test_teacher_search_lists_offering_instructor(self):
        ids = {r["id"] for r in self._get("appeal_stats_teacher_search", q=self.subject_teacher.last_name)["results"]}
        self.assertIn(str(self.subject_teacher.pk), ids)


class CurrentPeriodDefaultTests(_ReviewSetup):
    def test_filters_return_current_year_and_semester(self):
        data = self._client(self.head).get(reverse("appeals:appeal_stats_filters"), **_AJAX).json()
        year, semester = _current_period()
        self.assertEqual((data["default_year"], data["default_semester"]), (year, semester))
        self.assertIn(year, [y["value"] for y in data["academic_years"]])

    def test_current_period_boundaries(self):
        def at(y, m):
            return timezone.make_aware(datetime(y, m, 15, 12))

        self.assertEqual(_current_period(at(2026, 12)), ("2026", "fall"))
        self.assertEqual(_current_period(at(2027, 1)), ("2026", "fall"))
        self.assertEqual(_current_period(at(2027, 3)), ("2026", "spring"))
        self.assertEqual(_current_period(at(2027, 7)), ("2026", "summer"))
        self.assertEqual(_current_period(at(2026, 9)), ("2026", "fall"))
