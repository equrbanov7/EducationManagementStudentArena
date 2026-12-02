"""2026-12-02: ``restore_wiped_scores_20261202`` — köhnə vərəqlə silinmiş balların audit izindən bərpası."""

from __future__ import annotations

import datetime
import io
import pathlib
import re
from collections import Counter
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import SimpleTestCase

from apps.audit.models import AuditLog
from apps.registrar import gradebook_marks
from apps.registrar import wiped_scores_restore_2026_12_02 as fixer
from apps.registrar.models import Enrollment, Lesson, LessonMark
from apps.registrar.tests.test_guest_roster import _GuestRosterBase
from core.rls import bypass_rls

WORKFLOW = pathlib.Path(__file__).resolve().parents[3] / ".github" / "workflows" / "prod-data-ops.yml"
# prod-data-ops-un xülasə süzgəci ilə eyni forma (yalnız bu sətirlər loga düşür).
_SUMMARY = re.compile(r"^wipedfix: [a-z_]+=[0-9a-z_-]+( [a-z_]+=[0-9a-z_-]+)*$")


class SpecTest(SimpleTestCase):
    def test_workflow_runs_the_command(self):
        text = WORKFLOW.read_text(encoding="utf-8")
        self.assertIn("          - restore_wiped_scores_20261202\n", text)
        self.assertIn("            restore_wiped_scores_20261202)\n", text)
        self.assertIn('[ "$COMMAND" = "restore_wiped_scores_20261202" ]', text)
        self.assertIn("|wipedfix|", text)

    def test_cell_key_reads_every_language_and_practical(self):
        self.assertEqual(
            fixer.cell_key({"student": "Ad Soyad", "item": "2026-12-01 · Seminar", "old": "iə 7", "new": "iə"}),
            ("Ad Soyad", "2026-12-01", "seminar"),
        )
        self.assertEqual(fixer.cell_key({"student": "A", "item": "2026-12-01 · Laboratory"})[2], "lab")
        self.assertEqual(fixer.cell_key({"student": "A", "item": "2026-12-01 · Practical session"})[2], "seminar")
        self.assertIsNone(fixer.cell_key({"student": "—", "item": "2026-12-01 · Seminar"}))
        self.assertIsNone(fixer.cell_key({"student": "A", "item": "Sərbəst iş · mövzu"}))


class RestoreWipedScoresTest(_GuestRosterBase):
    def setUp(self):
        scope = bypass_rls()
        scope.__enter__()
        self.addCleanup(scope.__exit__, None, None, None)
        self.admin = get_user_model().objects.create_superuser("wiped_admin", "wiped_admin@qku.edu.az", "pw")
        self.second = self._make_student("wiped_s2", self.group1)
        self.third = self._make_student("wiped_s3", self.group1)
        self.e1 = Enrollment.objects.get(offering=self.offering, student=self.host)
        self.e2 = Enrollment.objects.get(offering=self.offering, student=self.second)
        self.e3 = Enrollment.objects.get(offering=self.offering, student=self.third)
        self.lesson = Lesson.objects.create(
            organization=self.org, offering=self.offering, date=datetime.date(2025, 10, 6), kind="seminar", hours=2
        )

    # ── köməkçilər ──
    def save(self, user, *cells):
        """Bir jurnal yazısı (grid-in bir POST-u): ``(enrollment, status, score)`` xanaları."""
        entries = [
            {"lesson_id": str(self.lesson.pk), "enrollment_id": str(e.pk), "status": status, "score": score}
            for e, status, score in cells
        ]
        return gradebook_marks.save_marks(offering=self.offering, entries=entries, by_user=user, enforce_day=False)

    def mark(self, enrollment):
        return LessonMark.objects.get(lesson=self.lesson, enrollment=enrollment)

    def run_fix(self):
        counts, details = Counter(), []
        batch = fixer.run(organization=self.org, actor=self.admin, counts=counts, batch="", details=details)
        return counts, batch, details

    def enter_scores(self):
        # Müəllim xanaları bir-bir yazır (avtomatik yadda saxlama).
        self.save(self.teacher, (self.e1, "present", "7"))
        self.save(self.teacher, (self.e2, "present", "9"))
        self.save(self.teacher, (self.e3, "present", "8"))

    # ── ssenarilər ──
    def test_multi_cell_wipe_is_restored_and_undo_reverts(self):
        self.enter_scores()
        self.save(self.teacher, (self.e1, "present", ""), (self.e2, "present", ""))  # köhnə vərəq
        self.assertIsNone(self.mark(self.e1).score)
        self.assertIsNone(self.mark(self.e2).score)

        counts, batch, details = self.run_fix()
        self.assertEqual(counts["restored"], 2)
        self.assertEqual(counts["restore"], 2)
        self.assertTrue(batch.startswith("wipedfix-"))
        restored = self.mark(self.e1)
        self.assertEqual((restored.status, restored.score), ("present", Decimal(7)))
        self.assertEqual(restored.entered_by_id, self.teacher.pk)
        self.assertEqual(self.mark(self.e2).score, Decimal(9))
        self.assertEqual(self.mark(self.e3).score, Decimal(8))  # toxunulmamış xana
        self.assertEqual(
            details, [f"offering={self.offering.pk} date=2025-10-06 restore=2 review_single=0 review_absent=0"]
        )
        audit = AuditLog.objects.get(resource_type="registrar.grade.full-edit", resource_id=str(self.offering.pk))
        self.assertEqual(audit.new_values["reason"], fixer.REASON)
        self.assertEqual(audit.user_id, self.admin.pk)
        self.assertEqual({row["new"] for row in audit.changes}, {"iə 7", "iə 9"})

        again, _batch, _details = self.run_fix()  # ikinci qaçış heç nə yazmır
        self.assertEqual(again["restored"], 0)

        undone = Counter()
        fixer.undo(organization=self.org, actor=self.admin, counts=undone, batch=batch)
        self.assertEqual(undone["undo_reverted"], 2)
        self.assertIsNone(self.mark(self.e1).score)
        self.assertIsNone(self.mark(self.e2).score)
        self.assertEqual(self.mark(self.e3).score, Decimal(8))

    def test_undo_skips_cell_changed_after_restore(self):
        self.enter_scores()
        self.save(self.teacher, (self.e1, "present", ""), (self.e2, "present", ""))
        _counts, batch, _details = self.run_fix()
        LessonMark.objects.filter(pk=self.mark(self.e1).pk).update(score=5)
        undone = Counter()
        fixer.undo(organization=self.org, actor=self.admin, counts=undone, batch=batch)
        self.assertEqual(undone["undo_reverted"], 1)
        self.assertEqual(undone["undo_changed_since"], 1)
        self.assertEqual(self.mark(self.e1).score, Decimal(5))
        self.assertIsNone(self.mark(self.e2).score)

    def test_single_cell_wipe_is_only_reported(self):
        self.enter_scores()
        self.save(self.teacher, (self.e1, "present", ""))  # müəllim tək xananı özü silib
        counts, _batch, details = self.run_fix()
        self.assertEqual(counts["restored"], 0)
        self.assertEqual(counts["review_single"], 1)
        self.assertIsNone(self.mark(self.e1).score)
        self.assertEqual(
            details, [f"offering={self.offering.pk} date=2025-10-06 restore=0 review_single=1 review_absent=0"]
        )

    def test_reentered_cell_untouched(self):
        self.enter_scores()
        self.save(self.teacher, (self.e1, "present", ""), (self.e2, "present", ""))
        self.save(self.teacher, (self.e1, "present", "6"))  # müəllim yenidən yazıb
        counts, _batch, _details = self.run_fix()
        self.assertEqual(counts["restored"], 1)
        self.assertEqual(counts["skip_changed_later"], 1)
        self.assertEqual(self.mark(self.e1).score, Decimal(6))
        self.assertEqual(self.mark(self.e2).score, Decimal(9))

    def test_wipe_by_different_user_not_restored(self):
        self.enter_scores()
        self.save(self.coordinator, (self.e1, "present", ""), (self.e2, "present", ""))
        counts, _batch, details = self.run_fix()
        self.assertEqual(counts["restored"], 0)
        self.assertEqual(details, [])
        self.assertIsNone(self.mark(self.e1).score)

    def test_absent_revert_reported_not_restored(self):
        self.save(self.teacher, (self.e1, "absent", ""))
        self.save(self.teacher, (self.e2, "present", "9"))
        self.save(self.teacher, (self.e1, "present", ""), (self.e2, "present", ""))
        counts, _batch, details = self.run_fix()
        self.assertEqual(counts["restored"], 1)
        self.assertEqual(counts["review_absent"], 1)
        self.assertEqual(self.mark(self.e1).status, "present")
        self.assertEqual(self.mark(self.e2).score, Decimal(9))
        self.assertEqual(
            details, [f"offering={self.offering.pk} date=2025-10-06 restore=1 review_single=0 review_absent=1"]
        )

    def test_wipe_outside_window_not_restored(self):
        self.enter_scores()
        self.save(self.teacher, (self.e1, "present", ""), (self.e2, "present", ""))
        rows = list(
            AuditLog.objects.filter(resource_type="registrar.grade.mark", resource_id=str(self.offering.pk)).order_by(
                "created_at"
            )
        )
        history = fixer.build_history(rows)
        shifted = {
            key: [changes[0].__class__(**{**changes[0].__dict__, "at": changes[0].at - fixer.WINDOW * 2}), *changes[1:]]
            for key, changes in history.items()
        }
        self.assertEqual(len(fixer.classify(history, Counter())), 2)
        self.assertEqual(fixer.classify(shifted, Counter()), [])

    def test_command_dry_run_then_apply_prints_only_counts(self):
        self.enter_scores()
        self.save(self.teacher, (self.e1, "present", ""), (self.e2, "present", ""))
        out = io.StringIO()
        call_command("restore_wiped_scores_20261202", org=self.org.slug, actor=self.admin.username, stdout=out)
        self.assertIsNone(self.mark(self.e1).score)  # dry-run geri qaytarılır
        lines = out.getvalue().splitlines()
        self.assertIn("wipedfix: mode=dry_run", lines)
        for line in lines:
            self.assertRegex(line, _SUMMARY)
            self.assertNotIn(self.host.username, line)
        out = io.StringIO()
        call_command(
            "restore_wiped_scores_20261202", org=self.org.slug, actor=self.admin.username, apply=True, stdout=out
        )
        self.assertEqual(self.mark(self.e1).score, Decimal(7))
        batch = [line for line in out.getvalue().splitlines() if "batch=" in line][0].split("batch=", 1)[1]
        call_command(
            "restore_wiped_scores_20261202",
            org=self.org.slug,
            actor=self.admin.username,
            apply=True,
            undo=True,
            batch=batch,
            stdout=io.StringIO(),
        )
        self.assertIsNone(self.mark(self.e1).score)
