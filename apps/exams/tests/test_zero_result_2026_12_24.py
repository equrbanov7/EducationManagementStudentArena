"""Nəzarətçinin çıxardığı tələbə: nəticə 0 + səbəbli bildiriş (sahib 2026-12-24)."""

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings

from apps.exams.models import Exam, ExamAttempt
from apps.exams.services.final_center import annul_attempt_result
from apps.exams.services.results_export import exam_attempt_rows
from apps.exams.services.supervision import attach_attempt_interventions, teacher_stop_attempt
from apps.exams.services.supervision.zero_result import is_zeroed, notify_zero_result
from apps.notifications.models import InAppNotification
from apps.organizations.models import Organization
from core.constants import OrganizationType
from core.rls import bypass_rls

User = get_user_model()
REASON = "Telefondan istifadə"


@override_settings(EXAM_SUPERVISION_ENABLED=True)
class ZeroResultTests(TestCase):
    def setUp(self):
        self.teacher = User.objects.create_user("zr_teacher", "zr_t@test.az", "StrongPass123!")
        self.student = User.objects.create_user("zr_student", "zr_s@test.az", "StrongPass123!")
        self.org = Organization.objects.create(
            name="ZR Org", org_type=OrganizationType.UNIVERSITY, owner=self.teacher, status="active", is_active=True
        )
        self.exam = Exam.objects.create(
            title="ZR Exam", author=self.teacher, organization=self.org, exam_type="written", is_active=True
        )
        self.attempt = ExamAttempt.objects.create(user=self.student, exam=self.exam, status="in_progress")

    def _notices(self):
        with bypass_rls():
            return list(
                InAppNotification.objects.filter(recipient=self.student, metadata__kind="exam_result_zero").order_by(
                    "pk"
                )
            )

    def _stop(self, action="removed"):
        with self.captureOnCommitCallbacks(execute=True):
            teacher_stop_attempt(self.attempt, self.teacher, reason=REASON, action=action)

    def test_removal_zeroes_the_result_and_tells_the_student_why(self):
        self._stop()
        self.assertTrue(is_zeroed(self.attempt))
        (notice,) = self._notices()
        self.assertIn("0 bal", notice.title)
        self.assertIn("ZR Exam", notice.message)
        self.assertIn(REASON, notice.message)
        self.assertIn(f"{self.attempt.pk}", notice.link)

    def test_technical_stop_is_not_a_penalty(self):
        self._stop(action="technical")
        self.assertEqual(self._notices(), [])

    def test_graded_score_is_kept_but_reported_as_zero(self):
        self._stop()
        ExamAttempt.objects.filter(pk=self.attempt.pk).update(teacher_score=4, checked_by_teacher=True)
        attempt = ExamAttempt.objects.select_related("exam", "user").get(pk=self.attempt.pk)
        self.assertEqual(exam_attempt_rows([attempt])[attempt.pk]["score"], 0)
        self.assertEqual(attempt.teacher_score, 4)

        from apps.accounts.views._dashboard_helpers.evaluated_review import _zero_removed_scores

        item = {"attempt": attempt, "score_display": "4 / 7", "score_percent_display": "57%", "score_tone": "x"}
        _zero_removed_scores([item])
        self.assertEqual((item["score_display"], item["score_percent_display"]), ("0 / 7", "0%"))

    def test_grading_later_does_not_repeat_the_notice(self):
        self._stop()
        with self.captureOnCommitCallbacks(execute=True):
            notify_zero_result(self.attempt, REASON, once=True)
        self.assertEqual(len(self._notices()), 1)

    def test_annulment_after_finish_notifies_with_the_note(self):
        ExamAttempt.objects.filter(pk=self.attempt.pk).update(status="submitted")
        self.attempt.refresh_from_db()
        with self.captureOnCommitCallbacks(execute=True):
            annul_attempt_result(self.attempt, self.teacher, reason_key="cheating", note="Köçürüb")
        (notice,) = self._notices()
        self.assertIn("ləğv", notice.title)
        self.assertIn("Köçürüb", notice.message)

    def test_automatic_closing_after_lock_tells_the_real_reason(self):
        from datetime import timedelta

        from django.utils import timezone

        from apps.exams.models import ExamSupervisionConfig

        ExamSupervisionConfig.objects.update_or_create(
            exam=self.exam, defaults={"enabled": True, "resume_window_seconds": 60}
        )
        ExamAttempt.objects.filter(pk=self.attempt.pk).update(
            supervision_status="locked", supervision_locked_at=timezone.now() - timedelta(minutes=5)
        )
        attempt = ExamAttempt.objects.get(pk=self.attempt.pk)
        with self.captureOnCommitCallbacks(execute=True):
            self.assertTrue(attempt.expire_if_resume_window_expired())
        self.assertTrue(is_zeroed(attempt))
        (notice,) = self._notices()
        self.assertIn("davam icazəsi", notice.message)
        self.assertNotIn("nəzarətçi", notice.message)

    def test_normal_attempt_is_untouched(self):
        attach_attempt_interventions([self.attempt])
        self.assertFalse(is_zeroed(self.attempt))
