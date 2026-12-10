"""``move_duplicate_exam_attempts_20261210`` — bloklanmış dublikatın cəhdi əsas hesaba (sahib 2026-12-10)."""

from __future__ import annotations

from io import StringIO

from django.core.management import call_command
from django.core.management.base import CommandError

from apps.exams.models import ExamAttempt
from apps.exams.tests.test_final_center_flow import _FlowBase
from core.rls import bypass_rls

COMMAND = "move_duplicate_exam_attempts_20261210"


class MoveDuplicateExamAttemptsTest(_FlowBase):
    def setUp(self):
        with bypass_rls():
            self.student2.is_active = False
            self.student2.save(update_fields=["is_active"])
            self.attempt = ExamAttempt.objects.create(user=self.student2, exam=self.exam, attempt_number=1)

    def _run(self, *extra, pairs=None):
        out = StringIO()
        pairs = pairs or f"{self.student2.pk}:{self.student.pk}"
        call_command(COMMAND, "--org", self.org.slug, "--exam", str(self.exam.pk), "--pairs", pairs, *extra, stdout=out)
        return out.getvalue()

    def _owner(self):
        with bypass_rls():
            return ExamAttempt.objects.get(pk=self.attempt.pk).user_id

    def test_dry_run_counts_and_moves_nothing(self):
        out = self._run()
        self.assertIn("dup_attempts: mode dry_run=1", out)
        self.assertIn("moved=1", out)
        self.assertEqual(self._owner(), self.student2.pk)

    def test_apply_moves_the_attempt_to_the_main_account(self):
        out = self._run("--apply")
        self.assertIn("moved=1", out)
        self.assertEqual(self._owner(), self.student.pk)

    def test_existing_attempt_on_the_main_account_is_a_conflict(self):
        with bypass_rls():
            ExamAttempt.objects.create(user=self.student, exam=self.exam, attempt_number=1)
        out = self._run("--apply")
        self.assertIn("conflict=1", out)
        self.assertEqual(self._owner(), self.student2.pk)

    def test_active_duplicate_is_skipped(self):
        with bypass_rls():
            self.student2.is_active = True
            self.student2.save(update_fields=["is_active"])
        out = self._run("--apply")
        self.assertIn("skip_duplicate_active=1", out)
        self.assertEqual(self._owner(), self.student2.pk)

    def test_bad_pairs_are_refused(self):
        with self.assertRaises(CommandError):
            self._run(pairs="1-2")

    def test_diagnose_without_pairs_lists_ids_and_writes_nothing(self):
        out = StringIO()
        call_command(COMMAND, "--org", self.org.slug, "--exam", str(self.exam.pk), stdout=out)
        text = out.getvalue()
        self.assertIn("dup_attempts: mode diagnose=1", text)
        self.assertIn(f"attempt={self.attempt.pk} user={self.student2.pk}", text)
        self.assertNotIn(self.student2.last_name or "\x00", text)
        self.assertEqual(self._owner(), self.student2.pk)

    def test_apply_without_pairs_is_refused(self):
        with self.assertRaises(CommandError):
            call_command(COMMAND, "--org", self.org.slug, "--exam", str(self.exam.pk), "--apply", stdout=StringIO())
