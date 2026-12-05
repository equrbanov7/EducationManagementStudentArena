"""Sahib 2026-12-05: cavabsız yazılı / praktiki cəhd «Yoxlama gözləyənlər»-də ilişib qalmasın.

Prod: «DBMSQuizNovember844», 13 saniyəlik cəhd — cavab sətri yoxdur, yoxlama səhifəsi «Bu cəhddə yoxlanılacaq
sual yoxdur» deyirdi, «Yadda saxla» söndürülü idi, cəhd isə siyahıda qalırdı.
"""

from datetime import timedelta

from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.accounts.views._dashboard_helpers.pending_review import _collect_pending_review_items
from apps.exams.models import CodingSubmission, Exam, ExamAnswer, ExamAttempt, ExamQuestion
from apps.exams.services.coding_definition import upsert_coding_question
from apps.exams.services.empty_attempt_review import (
    REASON_OFFLINE_WINDOW_OPEN,
    REASON_UNGRADED_ANSWERS,
    FinishReviewNotAllowed,
    can_finish_review,
    close_empty_manual_attempts,
    finish_review,
)
from apps.exams.tests.test_audit_2026_09_13_exam_integrity import LOCMEM_CACHE, _make_people, _student_client
from core.rls import bypass_rls


class _EmptyAttemptSetup(TestCase):
    prefix = "emptyrv"

    @classmethod
    def setUpTestData(cls):
        cls.org, cls.teacher, cls.student = _make_people(cls.prefix)
        cls.exam = Exam.objects.create(
            title="Empty Written", author=cls.teacher, organization=cls.org, exam_type="written", is_active=True
        )
        cls.question = ExamQuestion.objects.create(exam=cls.exam, order=1, text="Esse", points=10)

    def _attempt(self, exam=None, status="in_progress"):
        exam = exam or self.exam
        number = ExamAttempt.objects.filter(user=self.student, exam=exam).count() + 1
        return ExamAttempt.objects.create(user=self.student, exam=exam, status=status, attempt_number=number)

    def _finished(self, status="submitted", *, exam=None):
        attempt = self._attempt(exam)
        with bypass_rls():
            attempt.mark_finished(status=status)
        attempt.refresh_from_db()
        return attempt


class CloseEmptyAttemptsSweepTests(_EmptyAttemptSetup):
    prefix = "emptysw"

    def test_sweep_closes_attempt_without_answers_with_zero_score(self):
        attempt = self._finished()

        with bypass_rls(), self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(close_empty_manual_attempts(ExamAttempt.objects.all()), 1)

        attempt.refresh_from_db()
        self.assertTrue(attempt.checked_by_teacher)
        self.assertEqual(attempt.teacher_score, 0)
        self.assertIsNone(attempt.graded_by_id, "avtomatik bağlanma müəllim adına yazılmır")
        self.assertEqual(attempt.teacher_checked_at, attempt.finished_at, "«yenidən yoxla» pəncərəsi açılmır")

    def test_sweep_is_idempotent_and_skips_attempts_with_answers_tests_and_open_ones(self):
        empty = self._finished()
        answered = self._finished()
        ExamAnswer.objects.create(attempt=answered, question=self.question, text_answer="cavab")
        coding_exam = Exam.objects.create(
            title="Kod", author=self.teacher, organization=self.org, exam_type="coding", is_active=True
        )
        _, coding_question = upsert_coding_question(
            coding_exam,
            payload={
                "language": "python",
                "title": "Hello",
                "problem_statement": "Print hello.",
                "input_description": "",
                "output_description": "",
                "example_input": "",
                "example_output": "hello",
                "time_limit_seconds": 2,
                "memory_limit_mb": 128,
                "max_score": 100,
                "starter_code": "",
                "allow_file_creation": True,
                "allow_multiple_files": True,
                "enable_code_execution": False,
            },
            visible_cases=[],
            hidden_cases=[],
        )
        coded = self._finished(exam=coding_exam)
        CodingSubmission.objects.create(
            student=self.student, exam=coding_exam, attempt=coded, question=coding_question, selected_language="python"
        )
        test_exam = Exam.objects.create(
            title="Test", author=self.teacher, organization=self.org, exam_type="test", is_active=True
        )
        test_attempt = self._finished(exam=test_exam)
        open_attempt = self._attempt()

        with bypass_rls():
            self.assertEqual(close_empty_manual_attempts(ExamAttempt.objects.all()), 1)
            self.assertEqual(close_empty_manual_attempts(ExamAttempt.objects.all()), 0)

        for attempt in (answered, coded, test_attempt, open_attempt):
            attempt.refresh_from_db()
            self.assertFalse(attempt.checked_by_teacher, attempt.pk)
        empty.refresh_from_db()
        self.assertTrue(empty.checked_by_teacher)

    @override_settings(EXAM_OFFLINE_SYNC_WINDOW_SECONDS=900)
    def test_sweep_waits_while_offline_answers_may_still_arrive(self):
        timed = Exam.objects.create(
            title="Timed", author=self.teacher, organization=self.org, exam_type="written", total_duration_minutes=30
        )
        attempt = self._finished(status="expired", exam=timed)
        self.assertIsNotNone(attempt.deadline_at)

        with bypass_rls():
            self.assertEqual(close_empty_manual_attempts(ExamAttempt.objects.all()), 0)
            later = attempt.deadline_at + timedelta(minutes=16)
            self.assertEqual(close_empty_manual_attempts(ExamAttempt.objects.all(), now=later), 1)

    def test_task_runs_global_sweep(self):
        from apps.exams.tasks import close_empty_manual_attempts as task

        attempt = self._finished()
        self.assertEqual(task(), 1)
        attempt.refresh_from_db()
        self.assertTrue(attempt.checked_by_teacher)


class FinishReviewServiceTests(_EmptyAttemptSetup):
    prefix = "emptyfs"

    def test_finish_review_refuses_while_content_answer_is_ungraded(self):
        attempt = self._finished()
        ExamAnswer.objects.create(attempt=attempt, question=self.question, text_answer="cavab")

        self.assertFalse(can_finish_review(attempt))
        with bypass_rls(), self.assertRaises(FinishReviewNotAllowed) as ctx:
            finish_review(attempt_id=attempt.id, grader=self.teacher)
        self.assertEqual(ctx.exception.code, REASON_UNGRADED_ANSWERS)

    def test_finish_review_closes_attempt_whose_answers_are_all_empty(self):
        attempt = self._finished()
        ExamAnswer.objects.create(attempt=attempt, question=self.question, text_answer="   ")

        self.assertTrue(can_finish_review(attempt))
        with bypass_rls(), self.captureOnCommitCallbacks(execute=True):
            finish_review(attempt_id=attempt.id, grader=self.teacher)

        attempt.refresh_from_db()
        self.assertTrue(attempt.checked_by_teacher)
        self.assertEqual(attempt.teacher_score, 0)
        self.assertEqual(attempt.graded_by_id, self.teacher.id)

    @override_settings(EXAM_OFFLINE_SYNC_WINDOW_SECONDS=900)
    def test_finish_review_waits_for_offline_window_of_expired_attempt(self):
        timed = Exam.objects.create(
            title="Timed2", author=self.teacher, organization=self.org, exam_type="written", total_duration_minutes=30
        )
        attempt = self._finished(status="expired", exam=timed)
        with bypass_rls(), self.assertRaises(FinishReviewNotAllowed) as ctx:
            finish_review(attempt_id=attempt.id, grader=self.teacher)
        self.assertEqual(ctx.exception.code, REASON_OFFLINE_WINDOW_OPEN)


@override_settings(CACHES=LOCMEM_CACHE)
class FinishReviewViewTests(_EmptyAttemptSetup):
    prefix = "emptyvw"

    def setUp(self):
        self.attempt = self._finished()
        self.client = _student_client(f"{self.prefix}_teacher", self.org)
        self.check_url = reverse("exams:teacher_check_attempt", args=[self.exam.slug, self.attempt.id])

    def test_empty_attempt_page_offers_finish_review_instead_of_dead_end(self):
        response = self.client.get(self.check_url)

        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "data-tca-finish-review-btn")
        self.assertContains(response, 'name="finish_review"')

    def test_finish_review_post_closes_and_removes_from_pending_queue(self):
        request = self.client.get(reverse("accounts:profile")).wsgi_request
        titles = [item["title"] for item in _collect_pending_review_items(request, filter_type="exams")[0]]
        self.assertIn(self.exam.title, titles)

        response = self.client.post(self.check_url + "?from_section=pending-review", {"finish_review": "1"})

        self.assertEqual(response.status_code, 302)
        self.attempt.refresh_from_db()
        self.assertTrue(self.attempt.checked_by_teacher)
        self.assertEqual(self.attempt.teacher_score, 0)
        # 5 dəqiqəlik «yenidən yoxla» pəncərəsindən sonra növbədən çıxır.
        ExamAttempt.objects.filter(pk=self.attempt.pk).update(teacher_checked_at=timezone.now() - timedelta(minutes=10))
        titles = [item["title"] for item in _collect_pending_review_items(request, filter_type="exams")[0]]
        self.assertNotIn(self.exam.title, titles)

    def test_graded_page_hides_finish_review(self):
        ExamAnswer.objects.create(attempt=self.attempt, question=self.question, text_answer="cavab")
        response = self.client.get(self.check_url)
        self.assertNotContains(response, "data-tca-finish-review-btn")
