"""Nəticəli FİNALIN fənn dəyişikliyi: təsdiq + səbəb + audit, balın köçməsi, əl balının qorunması (2026-12-24)."""

from __future__ import annotations

import datetime
from decimal import Decimal
from unittest import mock

from django.contrib.messages import get_messages
from django.urls import reverse
from django.utils import timezone

from apps.exams.models import Exam, ExamAttempt
from apps.exams.services import exam_journal_link, exam_subject_change, final_journal_move
from apps.exams.tests.test_exam_journal_link_2026_10_24 import _login
from apps.exams.tests.test_exam_subject_change_2026_10_25 import _REASON, _GuardSetup
from apps.registrar import finals
from apps.registrar.models import Enrollment, ExamScoreEntry, FinalGrade
from core.rls import bypass_rls


class _FinalSetup(_GuardSetup):
    def _final_on(self, subject, *, title="Final", correct=2, days_ago=0):
        exam, options = self._exam(title=title, category="final", questions=4)
        with bypass_rls():
            Exam.objects.filter(pk=exam.pk).update(subject=subject, author=self.center)
            exam.refresh_from_db()
            exam.allowed_units.add(self.group)
            exam_journal_link.refresh_links(exam)
        if correct is None:
            return exam, None
        started = timezone.now() - datetime.timedelta(days=days_ago) if days_ago else None
        return exam, self._finish(exam, options, correct=correct, started_at=started)

    def _score(self, enrollment):
        with bypass_rls():
            return FinalGrade.objects.filter(enrollment=enrollment).values_list("exam_score", flat=True).first()

    def _change(self, exam, **extra):
        return self._post(
            exam,
            **{
                "subject": str(self.subject.pk),
                "exam_type_extended": "final",
                "subject_change_confirm": "1",
                "subject_change_reason": _REASON,
                **extra,
            },
        )

    def _staff_score(self, enrollment, score):
        """Heyətin rəsmi bal qeydi — ledger sətri + jurnal xanası (kağız imtahan / düzəliş)."""
        with bypass_rls():
            old = FinalGrade.objects.filter(enrollment=enrollment).values_list("exam_score", flat=True).first()
            ExamScoreEntry.objects.create(
                organization=self.org,
                enrollment=enrollment,
                old_score=old,
                new_score=Decimal(score),
                entered_by=self.center,
                entered_by_name="Mərkəz",
            )
            finals.set_exam_score(enrollment=enrollment, score=Decimal(score), by_user=self.center)


class FinalSubjectChangeTests(_FinalSetup):
    def test_change_without_reason_is_rejected_and_nothing_moves(self):
        exam, _attempt = self._final_on(self.wrong_subject)
        before = self._score(self.wrong_enrollment)
        self.assertIsNotNone(before)
        response = self._change(exam, subject_change_confirm="", subject_change_reason="")
        self.assertEqual(response.status_code, 409, response.content[:400])
        self.assertEqual(response.json()["subject_change_required"]["students"], 1)
        self.assertEqual(self._subject_id(exam), self.wrong_subject.pk)
        self.assertEqual(self._score(self.wrong_enrollment), before)
        self.assertIsNone(self._score(self.enrollment))

    def test_confirmed_change_moves_the_score_and_is_audited(self):
        exam, _attempt = self._final_on(self.wrong_subject)
        before = self._score(self.wrong_enrollment)
        response = self._change(exam)
        self.assertEqual(response.status_code, 200, response.content[:400])
        self.assertEqual(self._score(self.enrollment), before)
        self.assertIsNone(self._score(self.wrong_enrollment))
        self.assertEqual(self._decisions(exam)[0].reason, _REASON)
        row = exam_subject_change.history(exam)[0]
        self.assertEqual((row["moved"], row["cleared"], row["kept"]), (1, 1, 0))

    def test_score_missing_from_every_journal_is_written_after_the_correction(self):
        with bypass_rls():
            Enrollment.objects.filter(pk=self.wrong_enrollment.pk).delete()
        exam, _attempt = self._final_on(self.wrong_subject)
        self.assertIsNone(self._score(self.enrollment))
        self.assertEqual(self._change(exam).status_code, 200)
        self.assertIsNotNone(self._score(self.enrollment))

    def test_manually_corrected_old_score_stays_and_staff_are_told(self):
        exam, _attempt = self._final_on(self.wrong_subject)
        self._staff_score(self.wrong_enrollment, "11")
        response = self._change(exam)
        self.assertEqual(response.status_code, 200, response.content[:400])
        self.assertEqual(self._score(self.wrong_enrollment), Decimal("11"))
        self.assertIsNotNone(self._score(self.enrollment))
        row = exam_subject_change.history(exam)[0]
        self.assertEqual((row["cleared"], row["kept"]), (0, 1))
        texts = [str(message) for message in get_messages(response.wsgi_request)]
        self.assertTrue(any("1 tələbənin balı əl ilə" in text for text in texts), texts)
        page = _login(self.center, self.org).get(reverse("exams:teacher_exam_detail", kwargs={"slug": exam.slug}))
        self.assertContains(page, "Balına avtomatik toxunulmayan tələbə")

    def test_manual_entry_with_the_same_number_is_not_cleared(self):
        exam, _attempt = self._final_on(self.wrong_subject)
        same = self._score(self.wrong_enrollment)
        self._staff_score(self.wrong_enrollment, same)
        self.assertEqual(self._change(exam).status_code, 200)
        self.assertEqual(self._score(self.wrong_enrollment), same)

    def test_manual_score_in_the_new_journal_is_not_overwritten(self):
        exam, _attempt = self._final_on(self.wrong_subject)
        self._staff_score(self.enrollment, "13")
        self.assertEqual(self._change(exam).status_code, 200)
        self.assertEqual(self._score(self.enrollment), Decimal("13"))

    def test_score_of_unknown_origin_is_not_cleared(self):
        """Rəqəm uyğundur, amma auditdə bu imtahanın yazısı yoxdur (köhnə / köçürülmüş bal) — sübut yoxdur."""
        exam, _attempt = self._final_on(self.wrong_subject)
        before = self._score(self.wrong_enrollment)
        with mock.patch.object(final_journal_move, "_audit_proof", return_value=(False, False)):
            self.assertEqual(self._change(exam).status_code, 200)
        self.assertEqual(self._score(self.wrong_enrollment), before)
        self.assertEqual(exam_subject_change.history(exam)[0]["kept"], 1)

    def test_previous_official_final_is_restored_in_the_old_journal(self):
        self._final_on(self.wrong_subject, title="Köhnə final", correct=1, days_ago=2)
        first = self._score(self.wrong_enrollment)
        exam, _attempt = self._final_on(self.wrong_subject, title="Səhv final", correct=3)
        second = self._score(self.wrong_enrollment)
        self.assertNotEqual(first, second)
        self.assertEqual(self._change(exam).status_code, 200)
        self.assertEqual(self._score(self.wrong_enrollment), first)
        self.assertEqual(self._score(self.enrollment), second)

    def test_later_final_of_another_exam_keeps_its_own_score(self):
        exam, _attempt = self._final_on(self.wrong_subject, title="Səhv final", correct=1, days_ago=2)
        self._final_on(self.wrong_subject, title="Sonrakı final", correct=3)
        later = self._score(self.wrong_enrollment)
        self.assertEqual(self._change(exam).status_code, 200)
        self.assertEqual(self._score(self.wrong_enrollment), later)
        self.assertEqual(exam_subject_change.history(exam)[0]["kept"], 0)

    def test_retake_attempt_is_left_on_its_own_route(self):
        exam, attempt = self._final_on(self.wrong_subject)
        before = self._score(self.wrong_enrollment)
        grants = {attempt.user_id: attempt.started_at - datetime.timedelta(minutes=1)}
        with mock.patch.object(final_journal_move, "_retake_grants", return_value=grants):
            self.assertEqual(self._change(exam).status_code, 200)
        self.assertEqual(self._score(self.wrong_enrollment), before)
        self.assertIsNone(self._score(self.enrollment))
        self.assertEqual(exam_subject_change.history(exam)[0]["kept"], 1)

    def test_failed_write_keeps_the_old_score(self):
        exam, _attempt = self._final_on(self.wrong_subject)
        before = self._score(self.wrong_enrollment)
        with mock.patch("apps.registrar.public.record_final_result", side_effect=RuntimeError("x")):
            self.assertEqual(self._change(exam).status_code, 200)
        self.assertEqual(self._score(self.wrong_enrollment), before)

    def test_unconfirmed_move_changes_nothing(self):
        exam, _attempt = self._final_on(self.wrong_subject)
        before = self._score(self.wrong_enrollment)
        previous = final_journal_move.previous_link(self.wrong_subject.pk, [self.wrong_offering.pk])
        with bypass_rls():
            Exam.objects.filter(pk=exam.pk).update(subject=self.subject)
            exam.refresh_from_db()
            exam_journal_link.refresh_links(exam)
            result = final_journal_move.move_results(exam, previous=previous, confirmed=False)
        self.assertEqual(dict(result.counts), {final_journal_move.NEEDS_CONFIRMATION: 1})
        self.assertEqual(self._score(self.wrong_enrollment), before)

    def test_edit_form_has_the_guard_for_a_final_with_results(self):
        exam, _attempt = self._final_on(self.wrong_subject)
        url = reverse("exams:edit_exam", kwargs={"slug": exam.slug}) + "?modal=1"
        self.assertContains(_login(self.center, self.org).get(url), "data-ew-subject-guard")

    def test_final_without_attempts_changes_freely(self):
        exam, _none = self._final_on(self.wrong_subject, correct=None)
        response = self._change(exam, subject_change_confirm="", subject_change_reason="")
        self.assertEqual(response.status_code, 200, response.content[:400])
        self.assertEqual(self._decisions(exam), [])


class CategoryChangeTests(_FinalSetup):
    def _category(self, exam):
        with bypass_rls():
            return Exam.objects.filter(pk=exam.pk).values_list("exam_type_extended", flat=True).get()

    def _save_as(self, exam, category):
        return self._post(exam, subject=str(self.subject.pk), exam_type_extended=category)

    def test_category_is_frozen_once_students_wrote_the_exam(self):
        exam, attempt = self._final_on(self.subject)
        for status in ("submitted", "expired", "in_progress", "draft"):
            with bypass_rls():
                ExamAttempt.objects.filter(pk=attempt.pk).update(status=status)
            for target in ("midterm", "quiz", ""):
                response = self._save_as(exam, target)
                self.assertNotEqual(response.status_code, 200, (status, target))
                self.assertIn("artıq tələbələr yazıb", response.json()["html"])
        self.assertEqual(self._category(exam), "final")

    def test_midterm_cannot_become_final(self):
        exam = self._exam_on_wrong_subject()
        response = self._post(exam, subject=str(self.wrong_subject.pk), exam_type_extended="final")
        self.assertIn("artıq tələbələr yazıb", response.json()["html"])
        self.assertEqual(self._category(exam), "midterm")

    def test_free_without_attempts_or_with_trial_only(self):
        exam, _none = self._final_on(self.subject, correct=None)
        with bypass_rls():
            ExamAttempt.objects.create(user=self.teacher, exam=exam, status="submitted", is_trial=True)
        response = self._save_as(exam, "midterm")
        self.assertEqual(response.status_code, 200, response.content[:400])
        self.assertEqual(self._category(exam), "midterm")

    def test_same_category_save_is_not_affected(self):
        exam, _attempt = self._final_on(self.subject)
        self.assertEqual(self._save_as(exam, "final").status_code, 200)
