"""``audit_exam_results_20261116 --detail`` — kağız nəticəsi çıxarılmış sətirdə qalan halın şəxssiz izahı (2026-12-11)."""

from __future__ import annotations

from decimal import Decimal

from apps.exams.tests.test_exam_results_audit_2026_11_16 import _AuditSetup
from apps.registrar.models import Enrollment, ExamScoreEntry
from core.rls import bypass_rls


class PaperOnDroppedDetailTests(_AuditSetup):
    def setUp(self):
        super().setUp()
        with bypass_rls():
            ExamScoreEntry.objects.create(
                organization=self.org,
                enrollment=self.enrollment,
                assessment="midterm",
                new_score=Decimal("18"),
                entered_by_name="t",
            )
            Enrollment.objects.filter(pk=self.enrollment.pk).update(status="dropped")

    def test_detail_line_names_subject_and_group_but_no_person(self):
        out = self._run("--detail")
        self.assertIn("paper midterm_entries=1 midterm_on_dropped=1", out)
        self.assertIn("reason=paper_midterm_on_dropped", out)
        self.assertIn(f"subject={self.subject.code}", out)
        self.assertIn("removal=-:-", out)
        self.assertIn("by=- at=-", out)
        for name in (self.student.first_name, self.student.last_name, self.student.username):
            if name:
                self.assertNotIn(name, out)

    def test_detail_shows_who_removed_and_when_by_id_only(self):
        from apps.registrar.models import JournalRemoval

        with bypass_rls():
            JournalRemoval.objects.create(
                organization=self.org,
                enrollment=self.enrollment,
                action="subject_exempt",
                reason="added_by_mistake",
                actor=self.student,
                actor_name=self.student.get_full_name() or self.student.username,
            )
        out = self._run("--detail")
        self.assertIn("removal=subject_exempt:added_by_mistake removed_after_score", out)
        self.assertIn(f"by=uid:{self.student.pk} ", out)
        self.assertRegex(out, r"at=\d{4}-\d{2}-\d{2} score_at=\d{4}-\d{2}-\d{2}")
        for name in (self.student.first_name, self.student.last_name, self.student.username):
            if name:
                self.assertNotIn(name, out)

    def test_batch_removal_shows_batch_not_person_or_role(self):
        """Sahib 2026-12-11: «rektor çıxarıbsa bunu çıxart, öz əməlində qalsın» — paket işi paketə bağlanır."""
        from apps.audit.models import AuditLog
        from apps.registrar.models import JournalRemoval

        with bypass_rls():
            JournalRemoval.objects.create(
                organization=self.org,
                enrollment=self.enrollment,
                action="subject_exempt",
                reason="added_by_mistake",
                actor=self.student,
                actor_name="x",
            )
            AuditLog.objects.create(
                organization=self.org,
                user=self.student,
                action="update",
                resource_type="registrar.dup_journal_midterms_20261202",
                resource_id="dupmid-20261202-120000-abcd:1",
                new_values={"batch": "dupmid-20261202-120000-abcd"},
            )
        out = self._run("--detail")
        self.assertIn("by=batch:dupmid-20261202-120000-abcd at=", out)
        self.assertNotIn("by=uid:", out)
        self.assertNotIn("role=", out)

    def test_without_detail_flag_only_counts(self):
        out = self._run()
        self.assertIn("midterm_on_dropped=1", out)
        self.assertNotIn("paper_midterm_on_dropped", out)


class SecondCardDetailTests(_AuditSetup):
    def test_second_card_detail_counts_marks_without_names(self):
        from apps.organizations.models import OrgUnit
        from apps.registrar.models import CourseOffering
        from core.constants import OrgUnitType

        exam, options = self._exam_for([self.group], title="SC")
        with bypass_rls():
            other_group = OrgUnit.objects.create(
                organization=self.org, name="999 SC", slug="sc-999", unit_type=OrgUnitType.GROUP
            )
            other = CourseOffering.objects.create(
                organization=self.org,
                subject=self.subject,
                period=self.period,
                group=other_group,
                instructor=self.teacher,
            )
            Enrollment.objects.create(organization=self.org, student=self.student, offering=other)
        self._finish(exam, options, correct=2)
        out = self._run("--detail")
        self.assertIn("midterm_second_card=1", out)
        self.assertIn("reason=midterm_second_card", out)
        self.assertIn("999 SC:enrolled:ie0/qb0/bal0/k0", out)
        self.assertNotIn(self.student.last_name or "\x00", out)
