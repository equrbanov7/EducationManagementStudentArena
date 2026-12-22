"""RİM 2026-11-06: tələbəni öz qrupunun cari jurnallarına salmaq (yalnız əlavə)."""

from __future__ import annotations

import pathlib
from collections import Counter

from apps.organizations.models import AcademicPeriod
from apps.registrar import student_group_journals as sync
from apps.registrar.models import CourseOffering, Enrollment, Subject
from apps.registrar.tests.test_guest_roster import _GuestRosterBase
from core.constants import AcademicPeriodType
from core.rls import bypass_rls

WORKFLOW = pathlib.Path(__file__).resolve().parents[3] / ".github" / "workflows" / "prod-data-ops.yml"


class StudentGroupJournalsTest(_GuestRosterBase):
    def setUp(self):
        with bypass_rls():
            self.period.is_current = True
            self.period.save(update_fields=["is_current"])
            # Tələbə qrup reyestrindədir, amma jurnallardan biri onsuz qalıb (bərpa ssenarisi).
            self.missing = Enrollment.objects.get(student=self.host, offering=self.offering)
            self.missing.delete()
            level = Subject.objects.create(organization=self.org, code="LANG-E", name="Xarici dil-1 (Elementary)")
            self.level_offering = CourseOffering.objects.create(
                organization=self.org, group=self.group1, subject=level, period=self.period, lesson_hours=30
            )

    def _run(self):
        counts = Counter()
        with bypass_rls():
            sync.run(organization=self.org, actor=self.coordinator, counts=counts, student_ids=[self.host.pk])
        return counts

    def test_adds_only_the_missing_own_group_journal(self):
        counts = self._run()
        self.assertEqual(counts["enrollments_added"], 1)
        self.assertEqual(counts["level_subject_skipped"], 1)
        with bypass_rls():
            self.assertTrue(
                Enrollment.objects.filter(student=self.host, offering=self.offering, status="enrolled").exists()
            )
            self.assertFalse(Enrollment.objects.filter(student=self.host, offering=self.level_offering).exists())
        again = self._run()
        self.assertEqual((again["enrollments_added"], again["students_unchanged"]), (0, 1))

    def test_dropped_row_is_not_reactivated(self):
        with bypass_rls():
            Enrollment.objects.create(
                organization=self.org, offering=self.offering, student=self.host, status="dropped"
            )
        counts = self._run()
        self.assertEqual(counts["enrollments_added"], 0)
        with bypass_rls():
            self.assertEqual(Enrollment.objects.get(student=self.host, offering=self.offering).status, "dropped")

    def _future_rows(self):
        """Yaz: tələbə (G1) köhnə qrupun (G2) iki jurnalında qalıb; yalnız «Tarix»in G1-də öz jurnalı var."""
        spring = AcademicPeriod.objects.create(
            organization=self.org,
            name="2025/2026 Yaz",
            period_type=AcademicPeriodType.SEMESTER,
            academic_year="2025/2026",
            start_date="2026-02-10",
            end_date="2026-06-30",
        )

        def journal(subject, group):
            return CourseOffering.objects.create(organization=self.org, subject=subject, period=spring, group=group)

        own = journal(self.history, self.group1)
        rows = [
            Enrollment.objects.create(
                organization=self.org, student=self.host, offering=journal(subject, self.group2), kind="mandatory"
            )
            for subject in (self.history, self.math)
        ]
        return own, rows

    def test_left_behind_future_row_moves_to_own_group(self):
        """MR-002143: köhnə köçürmədən yaz jurnalında qalan boş sətir öz qrupuna keçir; hədəfi olmayan qalır."""
        with bypass_rls():
            own, (stale, no_target) = self._future_rows()
        counts = self._run()
        self.assertEqual((counts["future_dropped"], counts["future_enrolled"]), (1, 1))
        with bypass_rls():
            stale.refresh_from_db()
            no_target.refresh_from_db()
            self.assertEqual((stale.status, no_target.status), ("dropped", "enrolled"))
            self.assertTrue(Enrollment.objects.filter(student=self.host, offering=own, status="enrolled").exists())
        again = self._run()
        self.assertEqual((again["future_dropped"], again["future_enrolled"]), (0, 0))

    def test_future_row_stays_when_own_journal_has_history(self):
        with bypass_rls():
            own, (stale, _other) = self._future_rows()
            Enrollment.objects.create(organization=self.org, offering=own, student=self.host, status="dropped")
        counts = self._run()
        self.assertEqual(counts["future_dropped"], 0)
        with bypass_rls():
            stale.refresh_from_db()
            self.assertEqual(stale.status, "enrolled")

    def test_workflow_wiring(self):
        text = WORKFLOW.read_text(encoding="utf-8")
        self.assertIn("          - sync_student_group_journals\n", text)
        self.assertIn('[ "$COMMAND" = "sync_student_group_journals" ]', text)
