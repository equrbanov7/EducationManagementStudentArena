"""Sahib 2026-12-19: apellyasiya qərarı jurnala YALNIZ 5 dəqiqəlik redaktə pəncərəsi bağlananda düşür.

Çatdırılma (``appeals.services.delivery``) özü pəncərəni gözləyir, amma eyni cəhdin BAŞQA səbəbdən
sinxronizasiyası (açar düzəlişi, yoxlamanın yenidən sinxronu, imtahan resync-i) əvvəl bütün aktiv
düzəlişləri sayırdı — pəncərədəki bonus jurnala vaxtından əvvəl düşürdü. İndi jurnal körpüsü tələbəyə
GÖRÜNƏN balı yazır (test: görünən bonus; yazılı: ``teacher_score`` − pəncərədəki düzəlişlər).
"""

from datetime import timedelta
from decimal import Decimal

from django.utils import timezone

from apps.appeals.models import AppealItem
from apps.appeals.services import accept_appeal_item
from apps.appeals.tests.test_journal_bridge import _AppealJournalSetup
from apps.exams.models import Exam, ExamAnswer, ExamAttempt, ExamQuestion
from apps.exams.services.journal_sync import sync_attempt_to_journal
from core.rls import bypass_rls


class InWindowAppealNotInJournalTests(_AppealJournalSetup):
    def _accept(self, item):
        with bypass_rls(), self.captureOnCommitCallbacks(execute=True):
            accept_appeal_item(item, reviewer=self.teacher, response_text="Qəbul")

    def _resync(self, attempt, **kwargs):
        attempt.refresh_from_db()
        with bypass_rls(), self.captureOnCommitCallbacks(execute=True):
            sync_attempt_to_journal(attempt, actor=self.teacher, **kwargs)

    def _age_decision(self, item):
        AppealItem.objects.filter(pk=item.pk).update(resolved_at=timezone.now() - timedelta(minutes=6))

    def test_test_exam_other_sync_ignores_in_window_bonus(self):
        attempt, question, answer = self._submitted_test_attempt()
        self.assertEqual(self._final_grade().exam_score, Decimal("25"))
        item = self._appeal_item(attempt, question, answer)
        self._accept(item)

        # Başqa səbəbdən sinxron (açar düzəlişi / resync) — pəncərədəki bonus yazılmır.
        self._resync(attempt)
        self.assertEqual(self._final_grade().exam_score, Decimal("25"))

        # Görünmə anı pəncərədən sonradırsa — bonus jurnala düşür.
        self._resync(attempt, visible_at=timezone.now() + timedelta(minutes=6))
        self.assertEqual(self._final_grade().exam_score, Decimal("50"))

    def test_test_exam_bonus_reaches_journal_after_window(self):
        attempt, question, answer = self._submitted_test_attempt()
        item = self._appeal_item(attempt, question, answer)
        self._accept(item)
        self._age_decision(item)

        self._resync(attempt)

        self.assertEqual(self._final_grade().exam_score, Decimal("50"))

    def _graded_written_attempt(self):
        from apps.exams.services.manual_grading import apply_manual_grading

        exam = Exam.objects.create(
            title="JV Written",
            author=self.teacher,
            organization=self.org,
            subject=self.subject,
            exam_type_extended="final",
            exam_type="written",
            is_active=True,
        )
        question = ExamQuestion.objects.create(exam=exam, order=1, text="Esse", points=10)
        attempt = ExamAttempt.objects.create(user=self.student, exam=exam, status="submitted")
        answer = ExamAnswer.objects.create(attempt=attempt, question=question, text_answer="cavab")
        with bypass_rls(), self.captureOnCommitCallbacks(execute=True):
            apply_manual_grading(attempt_id=attempt.id, grader=self.teacher, payload={f"score_{question.id}": "5"})
        self.assertEqual(self._final_grade().exam_score, Decimal("25"))  # 50% × 50
        return attempt, question, answer

    def test_written_exam_other_sync_ignores_in_window_teacher_score_change(self):
        attempt, question, answer = self._graded_written_attempt()
        item = self._appeal_item(attempt, question, answer)
        self._accept(item)
        attempt.refresh_from_db()
        self.assertEqual(attempt.teacher_score, 6)  # nəticə səhifəsi dəyişmir — qəbul dərhal yazılır

        self._resync(attempt)
        self.assertEqual(self._final_grade().exam_score, Decimal("25"))

        self._resync(attempt, visible_at=timezone.now() + timedelta(minutes=6))
        self.assertEqual(self._final_grade().exam_score, Decimal("30"))  # 60% × 50

    def test_written_exam_change_reaches_journal_after_window(self):
        attempt, question, answer = self._graded_written_attempt()
        item = self._appeal_item(attempt, question, answer)
        self._accept(item)
        self._age_decision(item)

        self._resync(attempt)

        self.assertEqual(self._final_grade().exam_score, Decimal("30"))
