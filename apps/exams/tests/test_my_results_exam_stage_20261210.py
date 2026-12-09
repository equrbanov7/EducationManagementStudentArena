"""Sahib 2026-12-10: «Nəticələrim» kartında imtahanın mərhələsi (Sınaq / Midterm / Final) formatdan ayrı görünür."""

from __future__ import annotations

from unittest import mock

from django.template.loader import render_to_string
from django.test import RequestFactory
from django.utils import translation

from apps.exams.models import Exam
from core.rls import bypass_rls

from .test_midterm_journal_sync_2026_10_21 import _MidtermSetup


class MyResultsExamStageTests(_MidtermSetup):
    def _items(self):
        from apps.accounts.views._dashboard_helpers import results as results_mod

        request = RequestFactory().get("/accounts/profile/", {"section": "my-results"})
        request.user = self.student
        with (
            bypass_rls(),
            mock.patch.object(results_mod, "_tenant_scoped_exams", return_value=Exam.objects.all()),
            mock.patch.object(results_mod, "_tenant_scoped_courses", return_value=Exam.objects.none()),
        ):
            return results_mod._collect_my_results(request, filter_type="exams")[0]

    def test_card_item_carries_stage_separately_from_format(self):
        attempt = self._finish(*self._exam(category="midterm"), correct=2)
        with translation.override("az"):
            item = next(row for row in self._items() if row.get("attempt_id") == attempt.pk)
            self.assertEqual(("midterm", "Midterm"), (item["stage_key"], str(item["stage"])))
            html = render_to_string("accounts/profile/sections/student_outcomes/_result_card.html", {"item": item})
        self.assertIn('class="mr-card__stage mr-card__stage--midterm">Midterm<', html)

    def test_exam_without_stage_shows_no_stage_chip(self):
        attempt = self._finish(*self._exam(category=None, title="Stage-free"), correct=1)
        item = next(row for row in self._items() if row.get("attempt_id") == attempt.pk)
        self.assertEqual("", item["stage"])
        html = render_to_string("accounts/profile/sections/student_outcomes/_result_card.html", {"item": item})
        self.assertNotIn("mr-card__stage", html)
