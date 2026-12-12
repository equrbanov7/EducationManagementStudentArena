"""Security audit 2026-12-12 (examscore) — REGRESSION tests (were proof tests; fixed in the same change).

EXAMSCORE-02 (exam-centre staff ``kind=appeal`` without a document) is an owner decision and is not asserted here.
"""

from __future__ import annotations

import datetime
from decimal import Decimal

from django.test import Client, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.registrar import exam_score_concession as concession
from apps.registrar import exam_score_entry as service
from apps.registrar import exam_score_sheets as sheets
from apps.registrar import finals, interim_components
from apps.registrar.models import (
    ComponentScore,
    ExamAssessment,
    FinalGrade,
    KollokviumWindow,
)
from apps.registrar.tests.test_exam_score_assessment_2026_10_25 import _MEDIA, MidtermPeriodFixture, _pdf
from core.rls import bypass_rls

INT = "10.0.2.50"


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA)
class ExamScoreSecAudit(MidtermPeriodFixture, TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            cls.build_fixture("sae")

    def _client(self, user):
        client = Client(REMOTE_ADDR=INT)
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def _center_final(self, score, enrollment=None):
        enrollment = enrollment or self.enrollments[0]
        sheet = sheets.create_sheet(
            offering=self.offering,
            by_user=self.center,
            assessment=ExamAssessment.FINAL,
            question_maxes=[50],
            checked_on=timezone.localdate(),
        )
        return service.save_roster_scores(
            offering=self.offering,
            rows=[{"enrollment_id": str(enrollment.pk), "question_scores": [str(score)]}],
            by_user=self.center,
            sheet=sheet,
        )

    # EXAMSCORE-01 ─────────────────────────────────────────────────────────────
    def test_teacher_hidden_bonus_field_is_refused(self):
        """Teacher (no final_score.entry) posts hidden ``bonus__`` on journal save_finals → total unchanged."""
        enrollment = self.enrollments[0]
        with bypass_rls():
            self.assertEqual(self._center_final(20)["written"], 1)
            before = finals.compute_final_result(enrollment=enrollment)
        self._client(self.teacher).post(
            reverse("registrar:journal_detail", args=[self.offering.pk]),
            {"action": "save_finals", f"bonus__{enrollment.pk}": "20"},
        )
        with bypass_rls():
            after = finals.compute_final_result(enrollment=enrollment)
            self.assertEqual(after["total"], before["total"])
            self.assertIn(after["bonus"], (None, Decimal("0")))
            self.assertEqual(FinalGrade.objects.get(enrollment=enrollment).exam_score, Decimal("20"))

    # EXAMSCORE-03 ─────────────────────────────────────────────────────────────
    def test_teacher_cannot_overwrite_midterm_cell_carrying_exam_center_concession(self):
        """Concession guard: teacher's kollokvium_save (open window) keeps a cell with an active concession."""
        enrollment = self.enrollments[0]
        today = timezone.localdate()
        with bypass_rls():
            KollokviumWindow.objects.create(
                organization=self.org,
                period=self.period,
                k_index=0,
                opens_on=today - datetime.timedelta(days=1),
                closes_on=today + datetime.timedelta(days=5),
                is_active=True,
            )
            component = interim_components.ensure_kollokviums(self.offering)[0]
        client = self._client(self.teacher)
        url = reverse("registrar:journal_kollokvium_save", args=[self.offering.pk])
        client.post(url, {f"kscore__{component.pk}__{enrollment.pk}": "20"})
        with bypass_rls():
            self.assertEqual(ComponentScore.objects.get(component=component, enrollment=enrollment).score, 20)
            concession.record_concession(
                enrollment=enrollment,
                assessment="midterm",
                amount="2",
                evidence=_pdf("guzest.pdf"),
                by_user=self.center,
                granter_name="Komissiya Sədri",
                note="Rəsmi güzəşt qərarı",
            )
            self.assertEqual(ComponentScore.objects.get(component=component, enrollment=enrollment).score, 22)
        client.post(url, {f"kscore__{component.pk}__{enrollment.pk}": "30"})
        with bypass_rls():
            cell = ComponentScore.objects.get(component=component, enrollment=enrollment)
            self.assertEqual(cell.score, 22)  # concession guard holds
            self.assertTrue(concession.active_concessions([enrollment.pk], "midterm"))
