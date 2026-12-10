"""``unfreeze_active_student_enrollments_20261210`` — «Oxuyur» tələbənin səhvən dondurulmuş sətri (sahib 2026-12-10)."""

from __future__ import annotations

from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError

from apps.registrar import journal_history
from apps.registrar.models import AcademicStatus, Enrollment, StudentAcademicRecord
from apps.registrar.tests.test_subject_exempt import _ExemptBase
from core.rls import bypass_rls

COMMAND = "unfreeze_active_student_enrollments_20261210"


class UnfreezeActiveStudentEnrollmentsTest(_ExemptBase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.admin = get_user_model().objects.create_superuser("uf_admin", "uf_admin@qku.edu.az", "pw")

    def _suspend(self, enrollment):
        with bypass_rls():
            Enrollment.objects.filter(pk=enrollment.pk).update(status=Enrollment.Status.SUSPENDED)

    def _status(self, enrollment):
        with bypass_rls():
            return Enrollment.objects.get(pk=enrollment.pk).status

    def _run(self, *extra, students=None):
        out = StringIO()
        ids = students if students is not None else str(self.student.pk)
        call_command(COMMAND, "--org", self.org.slug, "--actor", "uf_admin", "--students", ids, *extra, stdout=out)
        return out.getvalue()

    def test_dry_run_counts_and_changes_nothing(self):
        self._suspend(self.enrollment)
        out = self._run()
        self.assertIn("unfreeze: mode dry_run=1", out)
        self.assertIn("restored=1", out)
        self.assertEqual(self._status(self.enrollment), Enrollment.Status.SUSPENDED)

    def test_apply_restores_the_row_and_writes_history(self):
        self._suspend(self.enrollment)
        out = self._run("--apply")
        self.assertIn("restored=1", out)
        self.assertEqual(self._status(self.enrollment), Enrollment.Status.ENROLLED)
        with bypass_rls():
            history = journal_history.history_page(offering=self.offering)
        self.assertEqual(history["entries"][0]["kind"], "roster-restore")

    def test_student_on_academic_leave_is_not_touched(self):
        self._suspend(self.enrollment)
        with bypass_rls():
            StudentAcademicRecord.objects.filter(organization=self.org, student=self.student).update(
                status=AcademicStatus.ACADEMIC_LEAVE
            )
        out = self._run("--apply")
        self.assertIn("skip_no_enrolled_record=1", out)
        self.assertEqual(self._status(self.enrollment), Enrollment.Status.SUSPENDED)

    def test_other_students_rows_are_not_touched(self):
        self._suspend(self.enrollment)
        classmate_row = self.classmate.enrollments.get(offering__subject=self.physics)
        self._suspend(classmate_row)
        self._run("--apply")
        self.assertEqual(self._status(classmate_row), Enrollment.Status.SUSPENDED)

    def test_bad_student_list_is_refused(self):
        with self.assertRaises(CommandError):
            self._run(students="abc")
