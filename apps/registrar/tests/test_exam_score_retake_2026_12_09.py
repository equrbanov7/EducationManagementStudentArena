"""«Təkrar imtahan (25%)» + «Təkrar imtahan apellyasiyası» xanaları (sahib 2026-12-09) — registrar qatı.

Yoxlanır: xana normalda bağlı (yekun yoxdur / şans yoxdur / gözləyən müraciət), şans verildikdən sonra açıq; server
eyni qapıları tətbiq edir; 25 % balı qüvvədə olan bal olur (``compute_final_result``, transkript izi, ledger);
apellyasiya xanası; daxil edənin pəncərəsi + RİM təqdimatı; TEST imtahanında xana avtomatikdir (yalnız RİM);
onlayn körpü əl ilə yazılmış 25 % balını üstələmir; midterm vərəqində 25 % yazılmır.
"""

from __future__ import annotations

from datetime import timedelta
from decimal import Decimal
from unittest import mock

from django.core.exceptions import ValidationError
from django.utils import timezone

from apps.registrar import (
    exam_score_ledger,
    exam_score_retake,
    exam_score_retake_write,
    finals,
    retake_chance,
    retake_decisions,
    retake_queries,
    retake_results,
    retake_services,
)
from apps.registrar.models import ExamChanceGrant, FinalGrade, ResitRecord, RetakeEventAction, RetakeStatus
from core.rls import bypass_rls

from .retake_fixture import RetakeBase, User, pdf


class RetakeColumnBase(RetakeBase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        with bypass_rls():
            cls.center = cls._role_user("rc_center", "exam_center_head")
            cls.rim = cls._role_user("rc_rim", "ikt_rehber")

    @classmethod
    def _role_user(cls, username, role_name):
        user = User.objects.create_user(username, f"{username}@qku.edu.az", "pw")
        cls._member(user, cls.org.roles.get(name=role_name))
        return user

    def admit(self):
        self.fail_exam(score=10)
        with bypass_rls():
            app = retake_services.apply(
                student=self.student,
                organization=self.org,
                enrollment_id=self.enrollment.id,
                kind="retake_25",
                receipt=pdf(),
            )
            retake_decisions.verify_payment(
                actor=self.accountant, organization=self.org, application_id=app.id, paid_amount="100"
            )
            return retake_decisions.admit(actor=self.dean, organization=self.org, application_id=app.id)

    def grant(self, *, exam_type="written", category="final", exam_id=901):
        """«İmtahan şansı ver»-in registrar yarısı (``retake_chance.validate`` + ``record``) — 25 % səbəbi."""
        exam = {"id": exam_id, "title": "INF101 yekun", "exam_type": exam_type, "category": category}
        exam["subject_id"] = self.subject.pk
        with bypass_rls():
            cleaned = retake_chance.validate(
                organization=self.org,
                exam=exam,
                students=[self.student],
                reason="retake_25",
                note="Dekanlığın qərarı",
                document=pdf("emr.pdf"),
                actor=self.center,
            )
            retake_chance.record(
                organization=self.org,
                exam=exam,
                students=[self.student],
                cleaned=cleaned,
                extra=1,
                actor=self.center,
            )

    def granted(self, **kwargs):
        app = self.admit()
        self.grant(**kwargs)
        app.refresh_from_db()
        self.assertEqual(app.status, RetakeStatus.EXAM_GRANTED)
        return app

    def row(self, user=None, *, can_appeal=False, correction_mode=False):
        with bypass_rls():
            has_score = FinalGrade.objects.filter(enrollment=self.enrollment, exam_score__isnull=False).exists()
            row = {"enrollment": self.enrollment, "has_score": has_score}
            exam_score_retake.attach_rows(
                [row],
                user=user or self.teacher,
                can_appeal=can_appeal,
                correction_mode=correction_mode,
                window=timedelta(minutes=60),
            )
        return row["rt"]

    def save(self, user, *, score=None, appeal=None, teacher_name="", assessment="final", **extra):
        post = {}
        if score is not None:
            post[f"retake__{self.enrollment.pk}"] = str(score)
        if appeal is not None:
            post[f"retake_appeal__{self.enrollment.pk}"] = str(appeal)
            post[f"retake_appeal_teacher_name__{self.enrollment.pk}"] = teacher_name
        with bypass_rls():
            return exam_score_retake_write.save_cells(
                offering=self.offering, post=post, by_user=user, assessment=assessment, **extra
            )

    def resit(self):
        with bypass_rls():
            record = ResitRecord.objects.filter(enrollment=self.enrollment).first()
        return record.resit_score if record else None


class RetakeColumnGateTests(RetakeColumnBase):
    def test_disabled_without_final_result(self):
        state = self.row()
        self.assertFalse(state["score_on"])
        self.assertEqual(state["score_why"], exam_score_retake.no_final_message())
        result = self.save(self.teacher, score=30)
        self.assertEqual((result["written"], result["failed"]), (0, 1))

    def test_disabled_until_chance_granted(self):
        self.admit()  # ödəniş + buraxılış — amma İmtahan Mərkəzi hələ şans verməyib
        state = self.row()
        self.assertFalse(state["score_on"])
        result = self.save(self.teacher, score=30)
        self.assertEqual(result["failed"], 1)
        self.assertIsNone(self.resit())

    def test_enabled_after_chance_and_retake_becomes_effective(self):
        app = self.granted()
        state = self.row()
        self.assertTrue(state["score_on"])
        self.assertFalse(state["appeal_on"])  # nəticə yoxdur → apellyasiya xanası bağlı
        result = self.save(self.teacher, score=45)
        self.assertEqual((result["written"], result["failed"]), (1, 0))
        with bypass_rls():
            app.refresh_from_db()
            outcome = finals.compute_final_result(enrollment=self.enrollment)
            lines = retake_queries.result_lines(organization=self.org, enrollment_ids=[self.enrollment.pk])
            split = exam_score_ledger.retake_for([self.enrollment.pk])[str(self.enrollment.pk)]
        self.assertEqual(app.status, RetakeStatus.COMPLETED)
        self.assertEqual(app.result_score, Decimal("45"))
        self.assertEqual(self.resit(), Decimal("45"))
        self.assertEqual(Decimal(outcome["effective_exam"]), Decimal("45"))  # 25 % əsas balı ƏVƏZ edir
        self.assertEqual(app.result_letter, outcome["letter"])  # hərf compute_final_result-dandır
        self.assertIn("25%: 45", lines[self.enrollment.pk]["text"])
        self.assertEqual((split.score, split.appeal), (Decimal("45"), None))
        event = app.events.filter(action=RetakeEventAction.RESULT_RECORDED).latest("created_at")
        self.assertEqual(event.metadata["entry"], "initial")

    def test_pending_new_application_closes_the_cell(self):
        app = self.granted()
        self.save(self.teacher, score=20)  # keçmədi
        with bypass_rls():
            app.refresh_from_db()
            self.assertFalse(app.result_passed)
        self.assertTrue(self.row()["score_on"])

    def test_midterm_sheet_refuses_retake(self):
        self.granted()
        result = self.save(self.teacher, score=40, assessment="midterm")
        self.assertEqual((result["written"], result["failed"]), (0, 1))
        self.assertIn("midterm", result["errors"][0][1])
        self.assertIsNone(self.resit())

    def test_chance_on_midterm_exam_is_refused_for_retake_25(self):
        self.admit()
        with self.assertRaisesRegex(ValidationError, "final"):
            self.grant(category="midterm")
        with bypass_rls():
            self.assertFalse(ExamChanceGrant.objects.exists())


class RetakeColumnChangeTests(RetakeColumnBase):
    def test_window_then_rim_correction(self):
        self.granted()
        self.save(self.teacher, score=40)
        self.assertEqual(self.save(self.teacher, score=42)["written"], 1)  # pəncərə içində sənədsiz
        later = timezone.now() + timedelta(minutes=61)
        with mock.patch("django.utils.timezone.now", return_value=later):
            refused = self.save(self.teacher, score=44)
            self.assertEqual(refused["failed"], 1)
            self.assertEqual(self.resit(), Decimal("42"))
            state = self.row()
            self.assertTrue(state["score_on"])
            self.assertEqual(state["needs_mode"], "correction")
            done = self.save(
                self.rim,
                score=44,
                kind="correction",
                reason="technical",
                note="Vərəqdə cəm səhv yazılıb",
                evidence=pdf("akt.pdf"),
            )
        self.assertEqual(done["written"], 1, done)
        self.assertEqual(self.resit(), Decimal("44"))

    def test_other_teacher_has_no_window(self):
        self.granted()
        self.save(self.teacher, score=40)
        other = User.objects.create_user("rc_t2", "rc_t2@qku.edu.az", "pw")
        self._member(other, self.org.roles.get(name="teacher"))
        self.assertEqual(self.save(other, score=41)["failed"], 1)

    def test_retake_appeal_column(self):
        app = self.granted()
        self.save(self.teacher, score=30)
        self.assertTrue(self.row(self.center, can_appeal=True)["appeal_on"])
        self.assertFalse(self.row(self.teacher, can_appeal=False)["appeal_on"])
        self.assertEqual(self.save(self.teacher, appeal=50)["failed"], 1)  # müəllim apellyasiya yazmır
        with mock.patch("apps.registrar.exam_score_assessment.appeal_document_required", return_value=False):
            # Sahib 2026-12-15: müəllimin adı məcburidir, sənəd və səbəb istəyə bağlıdır.
            refused = self.save(self.center, appeal=50, note="Apellyasiya ərizəsi №4")
            self.assertIn("adını, soyadını yazın", refused["errors"][0][1])
            result = self.save(self.center, appeal=50, teacher_name="Səbinə Əliyeva")
        self.assertEqual(result["written"], 1, result)
        with bypass_rls():
            app.refresh_from_db()
            split = exam_score_ledger.retake_for([self.enrollment.pk])[str(self.enrollment.pk)]
            lines = retake_queries.result_lines(organization=self.org, enrollment_ids=[self.enrollment.pk])
        self.assertEqual((split.score, split.appeal), (Decimal("30"), Decimal("50")))
        self.assertEqual(app.result_score, Decimal("50"))
        self.assertIn("apellyasiya", lines[self.enrollment.pk]["text"])
        # Apellyasiya balı varsa təkrar imtahan balının özü kilidlidir.
        self.assertEqual(self.save(self.teacher, score=31)["failed"], 1)

    def test_test_exam_cell_is_automatic(self):
        self.granted(exam_type="test")
        state = self.row()
        self.assertTrue(state["auto"])
        self.assertEqual(state["needs_mode"], "correction")
        self.assertEqual(self.save(self.teacher, score=40)["failed"], 1)

    def test_online_resync_does_not_overwrite_manual_entry(self):
        app = self.granted()
        self.save(self.teacher, score=40)
        with bypass_rls():
            self.assertTrue(retake_results.has_later_manual_appeal(app, timezone.now() - timedelta(minutes=5)))


class RetakeHistoryTests(RetakeColumnBase):
    def test_history_events_are_append_only(self):
        self.granted()
        self.save(self.teacher, score=40)
        self.save(self.teacher, score=41)
        events = self.row()["events"]
        self.assertEqual([e["new"] for e in events], ["40", "41"])
        self.assertTrue(all(e["manual"] for e in events))


class RetakeStaleTabTests(RetakeColumnBase):
    def test_stale_tab_cannot_revert_retake_and_retry_is_idempotent(self):
        self.granted()
        post = {f"retake__{self.enrollment.pk}": "40", f"orig__retake__{self.enrollment.pk}": ""}
        with bypass_rls():
            first = exam_score_retake_write.save_cells(offering=self.offering, post=post, by_user=self.teacher)
            again = exam_score_retake_write.save_cells(offering=self.offering, post=post, by_user=self.teacher)
        self.assertEqual(first["written"], 1)
        self.assertEqual((again["written"], again["failed"]), (0, 0))  # cavabı itmiş göndərişin təkrarı
        self.save(self.teacher, score=42)  # pəncərə içində (başqa tabdan)
        stale = {f"retake__{self.enrollment.pk}": "41", f"orig__retake__{self.enrollment.pk}": "40"}
        untouched = {f"retake__{self.enrollment.pk}": "40", f"orig__retake__{self.enrollment.pk}": "40"}
        with bypass_rls():
            refused = exam_score_retake_write.save_cells(offering=self.offering, post=stale, by_user=self.teacher)
            skipped = exam_score_retake_write.save_cells(offering=self.offering, post=untouched, by_user=self.teacher)
        self.assertEqual(refused["failed"], 1)
        self.assertIn("səhifəni yeniləyin", refused["errors"][0][1])
        self.assertEqual((skipped["written"], skipped["failed"]), (0, 0))
        self.assertEqual(self.resit(), Decimal("42"))
