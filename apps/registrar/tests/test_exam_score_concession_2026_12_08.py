"""Sahibin 2026-12-08 tələbi — imtahan balının daxil edilməsi ekranında GÜZƏŞT (midterm + final).

«Güzəşt o balın üzərinə gəlir, yekunu keçməsin — tələbə 70 yığıb, güzəşt 2 → 72». Yoxlanır: kim verə bilər,
tavanlar (midterm 30 / final 50 / yekun 100), məcburi sənəd, saxta «kimin qərarı ilə», bitmiş dövr kilidi, effektiv
bal (``compute_final_result`` + analitika), təkrar imtahan qeydi, audit fail-closed, güzəşt qüvvədə ikən
imtahan / apellyasiya / idxal xanalarının qoruyucusu, ləğv və onlayn cəhdin yenidən hesablanmasının bloklanması.
"""

from __future__ import annotations

import datetime
from decimal import Decimal
from types import SimpleNamespace
from unittest import mock

from django.core.exceptions import PermissionDenied, ValidationError
from django.test import Client, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.registrar import analytics
from apps.registrar import exam_score_concession as concession
from apps.registrar import exam_score_entry as service
from apps.registrar import exam_score_sheets as sheets
from apps.registrar import finals, interim_components
from apps.registrar.audit_write import AuditWriteFailed
from apps.registrar.exam_score_ledger import ledger_for
from apps.registrar.models import (
    ComponentScore,
    CorrectionReason,
    ExamAssessment,
    ExamScoreEntry,
    ExamScoreEntryKind,
    FinalGrade,
    ResitRecord,
    ResitStatus,
)
from apps.registrar.tests.test_exam_score_assessment_2026_10_25 import _MEDIA, MidtermPeriodFixture, _pdf
from core.rls import bypass_rls

INT = "10.0.2.50"
FINAL, MIDTERM = ExamAssessment.FINAL, ExamAssessment.MIDTERM


class _Helpers:
    def _sheet(self, user, assessment=FINAL):
        return sheets.create_sheet(
            offering=self.offering,
            by_user=user,
            assessment=assessment,
            question_maxes=[30] if assessment == MIDTERM else [50],
            checked_on=timezone.localdate(),
        )

    def _save(self, rows, *, user=None, assessment=FINAL):
        user = user or self.center
        return service.save_roster_scores(
            offering=self.offering, rows=rows, by_user=user, sheet=self._sheet(user, assessment)
        )

    def _exam(self, score, enrollment=None):
        return {"enrollment_id": str((enrollment or self.enrollments[0]).pk), "question_scores": [str(score)]}

    def _appeal(self, score, enrollment=None):
        return {
            "enrollment_id": str((enrollment or self.enrollments[0]).pk),
            "score": str(score),
            "question_scores": None,
            "kind": ExamScoreEntryKind.APPEAL,
            "appeal_cell": True,
            "note": "Apellyasiya ərizəsi",
            "teacher_name": "Aygün Məmmədova",  # 2026-12-15: finalda müəllim adı məcburidir
        }

    def _grant(self, amount, *, user=None, assessment=FINAL, enrollment=None, **extra):
        params = {"evidence": _pdf("qerar.pdf"), "note": "Rektorluğun qərarı"}
        if "decided_by_id" not in extra:  # 2026-12-09: «Güzəşt edən şəxs» — ad + soyad məcburidir
            params["granter_name"] = "Rəşad Əliyev"
        params.update(extra)
        return concession.record_concession(
            enrollment=enrollment or self.enrollments[0],
            assessment=assessment,
            amount=amount,
            by_user=user or self.center,
            **params,
        )

    def _final(self, enrollment=None):
        return FinalGrade.objects.get(enrollment=enrollment or self.enrollments[0]).exam_score

    def _midterm(self, enrollment=None):
        component = interim_components.ensure_kollokviums(self.offering)[0]
        return ComponentScore.objects.get(component=component, enrollment=enrollment or self.enrollments[0]).score

    def _result(self, enrollment=None):
        return finals.compute_final_result(enrollment=enrollment or self.enrollments[0])

    def _set_total(self, target, enrollment=None):
        """Bonusla clamp-sız «giriş + imtahan + bonus» = ``target`` (sahibin «70 → 72» nümunəsi üçün)."""
        enrollment = enrollment or self.enrollments[0]
        result = self._result(enrollment)
        bonus = Decimal(target) - Decimal(result["entry_score"] or 0) - Decimal(result["exam_score"] or 0)
        FinalGrade.objects.filter(enrollment=enrollment).update(bonus=bonus)


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA)
class ExamConcessionServiceTest(_Helpers, MidtermPeriodFixture, TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            cls.build_fixture("ecn")

    # ── kim verə bilər ────────────────────────────────────────────────────────
    def test_center_head_staff_and_rim_head_may_grant_teacher_may_not(self):
        self.assertTrue(concession.can_grant(self.center, self.org))
        self.assertTrue(concession.can_grant(self.staff, self.org))
        self.assertTrue(concession.can_grant(self.rim, self.org))
        self.assertFalse(concession.can_grant(self.teacher, self.org))
        with bypass_rls():
            self._save([self._exam(30)])
            with self.assertRaises(PermissionDenied):
                self._grant(2, user=self.teacher)
            entry = self._grant(2, user=self.staff)
            self.assertEqual(self._final(), Decimal("32"))
            self.assertEqual(
                (entry.kind, entry.old_score, entry.new_score), ("concession", Decimal("30"), Decimal("32"))
            )
            self.assertEqual(entry.decided_by_name, "Rəşad Əliyev")  # 2026-12-09: yazılan ad (siyahıda yoxdur → FK boş)
            self.assertIsNone(entry.decided_by_id)
            self.assertEqual(entry.entered_by_id, self.staff.pk)  # yükləyən — cari aktor

    def test_candidates_are_the_three_roles_and_current_user_first(self):
        with bypass_rls():
            people = concession.candidates(self.org, current_user=self.teacher)
        ids = [row["id"] for row in people]
        self.assertEqual(ids[0], str(self.teacher.pk))
        self.assertEqual(set(ids[1:]), {str(self.center.pk), str(self.staff.pk), str(self.rim.pk)})

    # ── tavan ────────────────────────────────────────────────────────────────
    def test_seventy_plus_two_is_seventy_two(self):
        with bypass_rls():
            self._save([self._exam(31)])
            self._set_total(70)
            self.assertEqual(self._result()["total"], Decimal("70"))
            self._grant(2)
            result = self._result()
        self.assertEqual(result["exam_score"], Decimal("33"))
        self.assertEqual(result["total"], Decimal("72"))
        self.assertEqual(result["main_total"], Decimal("72"))

    def test_final_component_cap_is_fifty(self):
        with bypass_rls():
            self._save([self._exam(48)])
            self._set_total(60)
            with self.assertRaises(ValidationError) as ctx:
                self._grant(3)
            self.assertIn("Ən çox 2 bal güzəşt verilə bilər", " ".join(ctx.exception.messages))
            self._grant(2)
            self.assertEqual(self._final(), Decimal("50"))

    def test_total_may_not_exceed_hundred(self):
        with bypass_rls():
            self._save([self._exam(40)])
            self._set_total(99)
            with self.assertRaises(ValidationError) as ctx:
                self._grant(2)
            self.assertIn("Ən çox 1 bal", " ".join(ctx.exception.messages))
            self._grant(1)
            self.assertEqual(self._result()["total"], Decimal("100"))

    def test_midterm_cap_is_thirty_and_score_lands_in_journal(self):
        with bypass_rls():
            self._save([self._exam(29)], assessment=MIDTERM)
            with self.assertRaises(ValidationError) as ctx:
                self._grant(2, assessment=MIDTERM)
            self.assertIn("Ən çox 1 bal", " ".join(ctx.exception.messages))
            entry_before = self._result()["entry_score"]
            self._grant(1, assessment=MIDTERM)
            self.assertEqual(self._midterm(), Decimal("30"))
            self.assertEqual(self._result()["entry_score"], entry_before + 1)
            self.assertEqual(ExamScoreEntry.objects.get(kind="concession").assessment, MIDTERM)

    @override_settings(EXAM_SCORE_CHANGE_DOCUMENT_REQUIRED=True)  # 2026-12-15: sənəd defolt könüllüdür
    def test_concession_needs_existing_score_document_and_positive_integer(self):
        with bypass_rls():
            with self.assertRaises(ValidationError):
                self._grant(2)  # bal yoxdur
            self._save([self._exam(30)])
            with self.assertRaises(ValidationError) as ctx:
                self._grant(2, evidence=None)
            self.assertIn("sənədi", " ".join(ctx.exception.messages))
            for bad in ("0", "-1", "1.5", "x"):
                with self.assertRaises(ValidationError, msg=bad):
                    self._grant(bad)
            self.assertEqual(self._final(), Decimal("30"))
            self.assertFalse(ExamScoreEntry.objects.filter(kind="concession").exists())

    def test_forged_decided_by_is_rejected(self):
        self.rim.first_name, self.rim.last_name = "Rim", "Rəhbəri"
        self.rim.save(update_fields=["first_name", "last_name"])
        with bypass_rls():
            self._save([self._exam(30)])
            with self.assertRaises(ValidationError):
                self._grant(2, decided_by_id=str(self.teacher.pk))
            entry = self._grant(2, decided_by_id=str(self.rim.pk))
        self.assertEqual(entry.decided_by_id, self.rim.pk)
        self.assertEqual(entry.decided_by_name, "Rim Rəhbəri")
        self.assertEqual(entry.entered_by_id, self.center.pk)

    def test_past_period_needs_rim_correction_mode(self):
        with bypass_rls():
            self._save([self._exam(30)])
            self.period.end_date = datetime.date(2025, 1, 31)
            self.period.start_date = datetime.date(2024, 9, 15)
            self.period.is_current = False
            self.period.save(update_fields=["end_date", "start_date", "is_current"])
            with self.assertRaises(ValidationError) as ctx:
                self._grant(2)
            self.assertIn("Bitmiş dövrdə", " ".join(ctx.exception.messages))
            with self.assertRaises(PermissionDenied):
                self._grant(2, correction_mode=True)  # İM rəhbəri düzəliş rejimini aça bilməz
            self._grant(2, user=self.rim, correction_mode=True)
            self.assertEqual(self._final(), Decimal("32"))

    # ── effektiv bal hər yerdə ───────────────────────────────────────────────
    def test_effective_score_reaches_analytics(self):
        with bypass_rls():
            self._save([self._exam(31)])
            self._set_total(70)
            self._grant(2)
            enrollment = (
                type(self.enrollments[0])
                .objects.select_related("offering", "offering__subject", "offering__group")
                .get(pk=self.enrollments[0].pk)
            )
            maps = analytics.build_evaluation_maps(self.org, [enrollment])
            result = analytics.evaluate_enrollment(enrollment, maps)
        self.assertEqual(Decimal(result["total"]), Decimal("72"))

    def test_concession_lifts_failing_exam_and_clears_eligible_resit(self):
        with bypass_rls():
            self._save([self._exam(16)])  # minimum 17 — kəsilir
            self._set_total(60)
            self.assertTrue(self._result()["failed"])
            self.assertTrue(
                ResitRecord.objects.filter(enrollment=self.enrollments[0], status=ResitStatus.ELIGIBLE).exists()
            )
            self._grant(1)
            self.assertFalse(self._result()["failed"])
            self.assertFalse(
                ResitRecord.objects.filter(enrollment=self.enrollments[0], status=ResitStatus.ELIGIBLE).exists()
            )

    def test_audit_failure_rolls_everything_back(self):
        with bypass_rls():
            self._save([self._exam(30)])
            with mock.patch("apps.registrar.grade_audit.create_audit_row", side_effect=AuditWriteFailed("boom")):
                with self.assertRaises(AuditWriteFailed):
                    self._grant(2)
            self.assertEqual(self._final(), Decimal("30"))
            self.assertFalse(ExamScoreEntry.objects.filter(kind="concession").exists())

    def test_only_one_active_concession_at_a_time(self):
        with bypass_rls():
            self._save([self._exam(30)])
            self._grant(2)
            with self.assertRaises(ValidationError) as ctx:
                self._grant(1)
            self.assertIn("əvvəl onu ləğv edin", " ".join(ctx.exception.messages))

    # ── qoruyucu ─────────────────────────────────────────────────────────────
    def test_exam_appeal_and_import_rows_are_guarded_while_active(self):
        with bypass_rls():
            self._save([self._exam(30)])
            self._grant(2)
            changed = self._save([self._exam(35)])
            self.assertEqual(changed["written"], 0)
            self.assertIn("Güzəşt verilib", changed["errors"][0][1])
            appeal = self._save([self._appeal(40)])
            self.assertIn("Güzəşt verilib", appeal["errors"][0][1])
            # Fayl idxalı da eyni yazıcıdan keçir (yalnız «Bal» sütunu): eyni bal (əsas və ya güzəştli) səssiz.
            for same in ("30", "32"):
                row = {"enrollment_id": str(self.enrollments[0].pk), "score": same}
                result = self._save([row])
                self.assertEqual((result["written"], result["failed"]), (0, 0), result)
            imported = self._save([{"enrollment_id": str(self.enrollments[0].pk), "score": "45"}])
            self.assertIn("Güzəşt verilib", imported["errors"][0][1])
            self.assertEqual(self._final(), Decimal("32"))
            # Güzəştsiz tələbə adi qaydada yazılır.
            other = self._save([self._exam(25, self.enrollments[1])])
            self.assertEqual(other["written"], 1, other)

    def test_appeal_before_concession_stays_the_base(self):
        with bypass_rls():
            self._save([self._exam(30)])
            self._save([self._appeal(36)])
            self._grant(2)
            self.assertEqual(self._final(), Decimal("38"))
            split = ledger_for([self.enrollments[0].pk])[(str(self.enrollments[0].pk), FINAL)]
            self.assertEqual((split.exam, split.appeal, split.concession), (Decimal("30"), Decimal("36"), Decimal("2")))
            roster = service.roster_for_offering(offering=self.offering)
            row = next(r for r in roster["rows"] if r["enrollment"].pk == self.enrollments[0].pk)
            service.exam_score_appeal.attach_row(row)
            self.assertEqual((row["exam_base_display"], row["appeal_display"]), ("30", "36"))
            self.assertEqual((row["concession_display"], row["concession_effective"]), ("+2", "38"))
            self.assertEqual(row["question_scores"], [30])
            self.assertEqual(
                service.exam_score_appeal.latest_appeals([self.enrollments[0].pk], FINAL),
                {str(self.enrollments[0].pk): Decimal("36")},
            )

    # ── ləğv ─────────────────────────────────────────────────────────────────
    def test_revoke_needs_note_and_restores_score(self):
        with bypass_rls():
            self._save([self._exam(30)])
            self._grant(2)
            with self.assertRaises(ValidationError):
                concession.revoke_concession(
                    enrollment=self.enrollments[0], assessment=FINAL, note="  ", by_user=self.center
                )
            with self.assertRaises(PermissionDenied):
                concession.revoke_concession(
                    enrollment=self.enrollments[0], assessment=FINAL, note="səhv", by_user=self.teacher
                )
            entry = concession.revoke_concession(
                enrollment=self.enrollments[0], assessment=FINAL, note="Qərar geri alındı", by_user=self.rim
            )
            self.assertEqual((entry.old_score, entry.new_score), (Decimal("32"), Decimal("30")))
            self.assertEqual(self._final(), Decimal("30"))
            self.assertEqual(concession.active_concessions([self.enrollments[0].pk], FINAL), {})
            # Toxunulmamış forma (eyni sual bölgüsü) boş dəyişiklik yazmır; yeni güzəşt yenidən verilir.
            again = self._save([self._exam(30)])
            self.assertEqual((again["written"], again["failed"]), (0, 0), again)
            self._grant(3)
            self.assertEqual(self._final(), Decimal("33"))
            with self.assertRaises(ValidationError):
                concession.revoke_concession(
                    enrollment=self.enrollments[1], assessment=FINAL, note="yoxdur", by_user=self.center
                )

    def test_midterm_revoke_after_journal_lock_flow(self):
        with bypass_rls():
            self._save([self._exam(20)], assessment=MIDTERM)
            self._grant(4, assessment=MIDTERM)
            self.assertEqual(self._midterm(), Decimal("24"))
            concession.revoke_concession(
                enrollment=self.enrollments[0], assessment=MIDTERM, note="ləğv", by_user=self.center
            )
            self.assertEqual(self._midterm(), Decimal("20"))

    # ── jurnal xarici yazılar: Midterm düzəlişi rədd, ləğv kor çıxmır (review 2026-12-08) ─────────
    def _component_correction(self, score):
        from apps.registrar import item_corrections

        return item_corrections.apply_component_correction(
            component=interim_components.ensure_kollokviums(self.offering)[0],
            enrollment=self.enrollments[0],
            new_score=score,
            reason=CorrectionReason.TECHNICAL,
            note="Midterm balının sənədli düzəlişi",
            document=_pdf("duzelis.pdf"),
            by_user=self.rim,
        )

    def test_journal_midterm_correction_refused_while_concession_active(self):
        with bypass_rls():
            self._save([self._exam(20)], assessment=MIDTERM)
            self._grant(3, assessment=MIDTERM)
            with self.assertRaises(ValidationError) as ctx:
                self._component_correction(26)
            self.assertIn("əvvəl güzəşti ləğv edin", " ".join(ctx.exception.messages))
            self.assertEqual(self._midterm(), Decimal("23"))
            concession.revoke_concession(
                enrollment=self.enrollments[0], assessment=MIDTERM, note="ləğv", by_user=self.rim
            )
            self.assertEqual(self._midterm(), Decimal("20"))
            self._component_correction(26)  # güzəşt ləğv olunub → adi sənədli düzəliş keçir
            self.assertEqual(self._midterm(), Decimal("26"))

    def test_revoke_refuses_when_score_changed_outside_ledger(self):
        component = interim_components.ensure_kollokviums(self.offering)[0]
        with bypass_rls():
            self._save([self._exam(30)])
            self._grant(2)
            FinalGrade.objects.filter(enrollment=self.enrollments[0]).update(exam_score=Decimal("35"))
            self._save([self._exam(20)], assessment=MIDTERM)
            self._grant(3, assessment=MIDTERM)
            ComponentScore.objects.filter(component=component, enrollment=self.enrollments[0]).update(score=26)
            for assessment in (FINAL, MIDTERM):
                with self.assertRaises(ValidationError) as ctx:
                    concession.revoke_concession(
                        enrollment=self.enrollments[0], assessment=assessment, note="ləğv", by_user=self.center
                    )
                self.assertIn("başqa yolla dəyişdirilib", " ".join(ctx.exception.messages))
            self.assertEqual(self._final(), Decimal("35"))
            self.assertEqual(self._midterm(), Decimal("26"))
            self.assertEqual(ExamScoreEntry.objects.filter(kind="concession").count(), 2)

    def test_documented_final_change_after_concession_ends_it_without_point_loss(self):
        with bypass_rls():
            self._save([self._exam(30)])
            self._grant(2)
            service.record_exam_score(
                enrollment=self.enrollments[0],
                score=40,
                by_user=self.center,
                reason=CorrectionReason.TECHNICAL,
                note="Sənədli düzəliş",
                evidence=_pdf("duz.pdf"),
            )
            self.assertEqual(concession.active_concessions([self.enrollments[0].pk], FINAL), {})
            with self.assertRaises(ValidationError):
                concession.revoke_concession(
                    enrollment=self.enrollments[0], assessment=FINAL, note="ləğv", by_user=self.center
                )
            self.assertEqual(self._final(), Decimal("40"))

    # ── onlayn cəhd ──────────────────────────────────────────────────────────
    def test_online_rescore_does_not_overwrite_concession(self):
        from apps.registrar import exam_score_precedence

        with bypass_rls():
            self._save([self._exam(30)])
            self._grant(2)
            attempt = SimpleNamespace(
                pk=None, finished_at=timezone.now() - datetime.timedelta(hours=1), user_id=None, exam_id=None
            )
            outcome, grade = exam_score_precedence.record_attempt_final_score(
                enrollment=self.enrollments[0], score=Decimal("45"), by_user=None, source_note="test", attempt=attempt
            )
        self.assertEqual(outcome, "overridden")
        self.assertEqual(self._final(), Decimal("32"))

    def test_changes_view_filters_concession_rows(self):
        with bypass_rls():
            self._save([self._exam(30)])
            self._grant(2, decided_by_id=str(self.staff.pk))
            scope = service.exam_score_changes.scope_q(self.center, self.org, permission=service.ENTRY_PERMISSION)
            rows = list(service.exam_score_changes.changes_queryset(scope=scope, kind="concession"))
            self.assertEqual(len(rows), 1)
            row = service.exam_score_changes.change_row(rows[0])
            self.assertEqual((row["is_concession"], row["concession_delta"]), (True, "+2"))
            self.assertEqual(row["decided_by"], self.staff.get_full_name() or self.staff.username)
            csv_row = next(service.exam_score_changes.csv_rows(rows))
            self.assertIn("+2 · qərar:", csv_row[11])


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA)
class ExamConcessionScreenTest(_Helpers, MidtermPeriodFixture, TestCase):
    """«İmtahan balının daxil edilməsi» ekranı — xana, dialoq və POST."""

    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            cls.build_fixture("ecs")

    def _client(self, user):
        client = Client(REMOTE_ADDR=INT)
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def _page(self, user, assessment="final"):
        response = self._client(user).get(
            reverse("accounts:profile"),
            {"section": "exam-score-entry", "ese_offering": str(self.offering.pk), "ese_assessment": assessment},
        )
        self.assertEqual(response.status_code, 200)
        return response.content.decode()

    def _post(self, user, **data):
        payload = {
            "action": concession.GRANT_ACTION,
            "offering_id": str(self.offering.pk),
            "enrollment_id": str(self.enrollments[0].pk),
            "assessment": "final",
            "next": reverse("accounts:profile") + "?section=exam-score-entry",
            **data,
        }
        return self._client(user).post(reverse("accounts:exam_score_entry"), payload)

    def test_grant_cell_dialog_and_preview_data(self):
        with bypass_rls():
            self._save([self._exam(31)])
            self._set_total(70)
        html = self._page(self.center)
        self.assertIn("ese-th--concession", html)
        self.assertIn('id="eseConcessionDialog"', html)
        self.assertIn('enctype="multipart/form-data"', html)
        button = html.split('data-ese-concession-open="grant"')[1].split(">")[0]
        self.assertIn(f'data-enrollment="{self.enrollments[0].pk}"', button)
        self.assertIn('data-current="31"', button)
        self.assertIn('data-cap="50"', button)
        self.assertIn('data-raw-total="70"', button)
        self.assertIn('data-max="19"', button)
        self.assertIn(f'<option value="{self.center.pk}" selected>', html)
        self.assertIn("exam_score_entry_concession.js", html)

    def test_post_grant_then_chip_and_locked_cells(self):
        with bypass_rls():
            self._save([self._exam(30)])
        response = self._post(
            self.center, amount="2", granter_name="Vüsalə Məmmədova", note="əmr", evidence=_pdf("q.pdf")
        )
        self.assertEqual(response.status_code, 302)
        self.assertIn("ese_offering=", response["Location"])
        with bypass_rls():
            self.assertEqual(self._final(), Decimal("32"))
            self.assertEqual(ExamScoreEntry.objects.get(kind="concession").decided_by_name, "Vüsalə Məmmədova")
        html = self._page(self.center)
        self.assertIn('data-ese-concession-open="revoke"', html)
        self.assertIn('data-concession="2"', html)
        appeal = html.split(f'name="appeal__{self.enrollments[0].pk}"')[1].split(">")[0]
        self.assertIn("disabled", appeal)
        history = html.split(f'data-ese-history-tpl="{self.enrollments[0].pk}"')[1].split("</template>")[0]
        self.assertIn("ese-concession-decider", history)

    def test_post_without_document_or_with_forged_decider_writes_nothing(self):
        with bypass_rls():
            self._save([self._exam(30)])
        self._post(self.center, amount="2")
        self._post(self.center, amount="2", decided_by=str(self.teacher.pk), evidence=_pdf("q.pdf"))
        self._post(self.center, amount="25", granter_name="Ali Veli", note="əmr", evidence=_pdf("q.pdf"))
        with bypass_rls():
            self.assertEqual(self._final(), Decimal("30"))
            self.assertFalse(ExamScoreEntry.objects.filter(kind="concession").exists())

    def test_post_revoke(self):
        with bypass_rls():
            self._save([self._exam(30)])
            self._grant(2)
        response = self._post(self.rim, action=concession.REVOKE_ACTION, note="geri alındı")
        self.assertEqual(response.status_code, 302)
        with bypass_rls():
            self.assertEqual(self._final(), Decimal("30"))

    def test_database_error_is_a_clean_message_not_500(self):
        from django.db import DatabaseError

        with bypass_rls():
            self._save([self._exam(30)])
        with mock.patch.object(concession, "record_concession", side_effect=DatabaseError("deadlock detected")):
            response = self._post(self.center, amount="2", evidence=_pdf("q.pdf"))
        self.assertEqual(response.status_code, 302)
        messages = [str(m) for m in response.wsgi_request._messages]
        self.assertTrue(any("Güzəşt yazıla bilmədi" in text for text in messages), messages)

    def test_read_only_view_without_grant_permission(self):
        with bypass_rls():
            self._save([self._exam(30)])
            self._grant(2)
        with mock.patch("apps.registrar.exam_score_period_lock.change_permissions", return_value=(False, False)):
            html = self._page(self.center)
        self.assertNotIn('id="eseConcessionDialog"', html)
        self.assertNotIn("data-ese-concession-open", html)
        self.assertIn("ese-concession-chip", html)
        self.assertIn("+2", html)

    def test_midterm_screen_has_concession_column(self):
        with bypass_rls():
            self._save([self._exam(18)], assessment=MIDTERM)
        html = self._page(self.center, assessment="midterm")
        self.assertIn("ese-th--concession", html)
        button = html.split('data-ese-concession-open="grant"')[1].split(">")[0]
        self.assertIn('data-current="18"', button)
        self.assertIn('data-cap="30"', button)
