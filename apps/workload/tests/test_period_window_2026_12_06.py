"""Sahib 2026-12-06: «Plan sətri»nə keçmiş illərin semestrini seçmək olmaz — cari, sonrakılar və BİR əvvəlki.

``services.period_window``: seçim siyahısı (``options``) köhnə dövrləri göstərmir, ``row_save`` onları 400 ilə rədd
edir; mövcud sətrin artıq yazılmış köhnə dövrü (dövr dəyişmədən redaktə) bloklanmır.
"""

from __future__ import annotations

import datetime

from django.urls import reverse

from apps.organizations.models import AcademicPeriod
from apps.workload.models import TeachingTaskRow
from apps.workload.services.period_window import current_period, earliest_allowed_start, ensure_period_allowed
from apps.workload.services.scoping import WorkloadDenied
from core.constants import AcademicPeriodType

from .test_row_modal_derivation_2026_12_01 import _Stack


class PeriodWindowTest(_Stack):
    """Dövrlər: köhnə Payız 2025 · Yaz 2026 · (cari) Payız 2026 [stack] · Yaz 2027 [stack]."""

    def setUp(self):
        super().setUp()

        def period(name, year, start, end):
            return AcademicPeriod.objects.create(
                organization=self.org,
                name=name,
                period_type=AcademicPeriodType.SEMESTER,
                academic_year=year,
                start_date=datetime.date.fromisoformat(start),
                end_date=datetime.date.fromisoformat(end),
            )

        self.old = period("Payız PW", "2025/2026", "2025-09-15", "2026-01-31")
        self.previous = period("Yaz PW", "2025/2026", "2026-02-10", "2026-06-30")
        self.fall.is_current = True
        self.fall.save()
        self.fall.refresh_from_db()

    def test_window_is_previous_current_and_future(self):
        self.assertEqual(current_period(self.org), self.fall)
        self.assertEqual(earliest_allowed_start(self.org), self.previous.start_date)
        ensure_period_allowed(self.org, str(self.previous.pk))
        ensure_period_allowed(self.org, str(self.spring.pk))
        with self.assertRaises(WorkloadDenied):
            ensure_period_allowed(self.org, str(self.old.pk))

    def test_options_hide_older_periods(self):
        response = self.client.get(reverse("workload:options"), {"chair": str(self.stack["chair"].pk)})
        self.assertEqual(response.status_code, 200, response.content)
        ids = {item["id"] for item in response.json()["periods"]}
        self.assertIn(str(self.fall.pk), ids)
        self.assertIn(str(self.spring.pk), ids)
        self.assertIn(str(self.previous.pk), ids)
        self.assertNotIn(str(self.old.pk), ids)

    def test_row_save_rejects_an_older_period(self):
        body = {
            "task_id": str(self.task.pk),
            "subject_id": str(self.stack["subject"].pk),
            "period_id": str(self.old.pk),
        }
        response = self.client.post(reverse("workload:row_save"), data=body, content_type="application/json")
        self.assertEqual(response.status_code, 400, response.content)
        self.assertEqual(response.json()["error"], "workload.period_too_old")
        self.assertFalse(TeachingTaskRow.objects.filter(task=self.task, period=self.old).exists())

    def test_previous_semester_is_allowed(self):
        row = self.save(period_id=str(self.previous.pk), group_ids=[str(self.group_a.pk)])
        self.assertEqual(row.period_id, self.previous.pk)

    def test_existing_old_period_survives_an_edit_that_keeps_it(self):
        row = self.save(period_id=str(self.fall.pk), group_ids=[str(self.group_a.pk)])
        TeachingTaskRow.objects.filter(pk=row.pk).update(period=self.old)  # tarixi sətir (idxal / təmir)
        edited = self.save(row_id=str(row.pk), period_id=str(self.old.pk), lecture_total=20)
        self.assertEqual(edited.period_id, self.old.pk)
        self.assertEqual(edited.lecture_total, 20)

    def test_without_a_current_flag_the_running_period_is_current(self):
        self.fall.is_current = False
        self.fall.save()
        today = datetime.date(2026, 3, 1)  # Yaz 2026 gedir → bir əvvəlki: köhnə Payız 2025
        self.assertEqual(current_period(self.org, today=today), self.previous)
        self.assertEqual(earliest_allowed_start(self.org, today=today), self.old.start_date)

    def test_no_periods_means_no_restriction(self):
        AcademicPeriod.objects.filter(organization=self.org).update(is_active=False)
        self.assertIsNone(earliest_allowed_start(self.org))
