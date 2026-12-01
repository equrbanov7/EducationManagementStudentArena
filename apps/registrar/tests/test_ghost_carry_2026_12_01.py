"""Sahib 2026-12-01: ``clear_ghost_carried_absences_20261201`` — «əvvəlki jurnal» xəyali q/b-ləri."""

from __future__ import annotations

import datetime
import pathlib
from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import SimpleTestCase

from apps.audit.models import AuditLog
from apps.registrar import ghost_carry_2026_12_01 as fixer
from apps.registrar import guest_merge
from apps.registrar.management.commands.clear_ghost_carried_absences_20261201 import failure_code
from apps.registrar.models import Enrollment, Lesson, LessonMark
from apps.registrar.tests.test_guest_roster import _GuestRosterBase
from core.rls import bypass_rls

WORKFLOW = pathlib.Path(__file__).resolve().parents[3] / ".github" / "workflows" / "prod-data-ops.yml"
COMMAND = "clear_ghost_carried_absences_20261201"
PREFIX = "ghost_carry: "


def _parse(text: str) -> tuple[dict, str, list]:
    counts, batch, detail = {}, "", []
    for line in text.splitlines():
        if not line.startswith(PREFIX) or "mode=" in line:
            continue
        body = line[len(PREFIX) :]
        if body.startswith("batch="):
            batch = body.split("=", 1)[1]
        elif body.startswith("offering="):
            detail.append(dict(pair.split("=", 1) for pair in body.split()))
        else:
            counts.update(pair.split("=", 1) for pair in body.split())
    return counts, batch, detail


class SpecTest(SimpleTestCase):
    def test_workflow_runs_the_command_and_keeps_its_summary(self):
        text = WORKFLOW.read_text(encoding="utf-8")
        self.assertIn(f"          - {COMMAND}\n", text)
        self.assertIn(f"            {COMMAND})\n", text)
        self.assertIn(f'[ "$COMMAND" = "{COMMAND}" ]', text)
        self.assertIn("|ghost_carry|", text)
        self.assertIn("^ghostcarry-[0-9]{8}-[0-9]{6}-[0-9a-f]{4}$", text)
        self.assertIn('args+=("--offering=$ROW_GROUP")', text)

    def test_failure_code_is_sanitized(self):
        code = failure_code(ValueError("Boş — X 'y'"))
        self.assertRegex(code, r"^ghost_carry_failed_[a-z0-9_]+$")
        self.assertLessEqual(len(code), 120)


class GhostCarryTest(_GuestRosterBase):
    """G2 Tarix (P, dropped) → G1 Tarix (E, aktiv); ilk i/e G1-də 10.09."""

    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        with bypass_rls():
            cls.admin = get_user_model().objects.create_superuser("ghost_admin", "ghost_admin@qku.edu.az", "pw")
            cls.source = Enrollment.objects.get(student=cls.guest, offering=cls.other_offering)
            cls.target = Enrollment.objects.create(organization=cls.org, student=cls.guest, offering=cls.offering)
            cls.source.status = Enrollment.Status.DROPPED
            cls.source.superseded_by = cls.target
            cls.source.save(update_fields=["status", "superseded_by"])
            # Başqa fənn (Riyaziyyat): eyni tarixlərdə q/b, dəqiq sələf deyil — toxunulmamalıdır.
            cls.math_row = Enrollment.objects.get(student=cls.guest, offering__subject=cls.math)
            cls.math_row.status = Enrollment.Status.DROPPED
            cls.math_row.save(update_fields=["status"])

            def mark(enrollment, day, status, score=None):
                lesson = Lesson.objects.create(
                    organization=cls.org,
                    offering=enrollment.offering,
                    kind="seminar",
                    date=datetime.date(2025, 9, day),
                    hours=2,
                )
                return LessonMark.objects.create(
                    organization=cls.org, lesson=lesson, enrollment=enrollment, status=status, score=score
                )

            cls.real = mark(cls.source, 3, "absent")  # köçürmədən əvvəl — real tarixçə
            cls.ghost_a = mark(cls.source, 10, "absent")  # ilk i/e günü — xəyal
            cls.ghost_b = mark(cls.source, 17, "absent")  # sonra — xəyal
            cls.p_present = mark(cls.source, 18, "present", 8)  # P-nin i/e + balı — toxunulmur
            cls.e_absent = mark(cls.target, 5, "absent")  # E-nin öz q/b-si — toxunulmur
            cls.e_first = mark(cls.target, 10, "present")
            cls.e_later = mark(cls.target, 17, "present", 9)
            cls.math_absent = mark(cls.math_row, 20, "absent")

    def setUp(self):
        scope = bypass_rls()
        scope.__enter__()
        self.addCleanup(scope.__exit__, None, None, None)

    def call(self, *extra):
        out = StringIO()
        call_command(COMMAND, "--org", self.org.slug, "--actor", self.admin.username, *extra, stdout=out)
        return _parse(out.getvalue())

    def marks(self):
        return set(LessonMark.objects.filter(enrollment__student=self.guest).values_list("pk", flat=True))

    def carried(self):
        return guest_merge.carried_absence_hours(self.target)

    def test_dry_run_counts_and_writes_nothing(self):
        before = self.marks()
        counts, batch, detail = self.call("--detail")
        self.assertEqual(batch, "")
        self.assertEqual(counts["ghost_absences"], "2")
        self.assertEqual(counts["ghost_hours"], "4")
        self.assertEqual(counts["students"], "1")
        self.assertEqual(counts["ghost_enrollments"], "1")
        self.assertEqual(counts["current_journals"], "1")
        self.assertEqual(counts["kept_absences"], "1")
        self.assertEqual(counts["kept_before_presence"], "1")
        self.assertEqual(detail, [{"offering": str(self.offering.pk), "ghost": "2", "hours": "4"}])
        self.assertEqual(self.marks(), before)
        self.assertEqual(self.carried(), 6)
        self.assertFalse(AuditLog.objects.filter(resource_type=fixer.RESOURCE).exists())

    def test_apply_deletes_only_ghosts_recomputes_and_undo_restores(self):
        counts, batch, _ = self.call("--apply")
        self.assertRegex(batch, r"^ghostcarry-\d{8}-\d{6}-[0-9a-f]{4}$")
        self.assertEqual(counts["ghost_deleted"], "2")
        remaining = self.marks()
        self.assertNotIn(self.ghost_a.pk, remaining)
        self.assertNotIn(self.ghost_b.pk, remaining)
        for kept in (self.real, self.p_present, self.e_absent, self.e_first, self.e_later, self.math_absent):
            self.assertIn(kept.pk, remaining)
        self.target.refresh_from_db()
        self.assertEqual(self.carried(), 2)
        self.assertEqual(self.target.absence_hours, 4)  # öz 2 + əvvəlki jurnaldan 2 (real)
        self.assertEqual(AuditLog.objects.filter(resource_type=fixer.RESOURCE, new_values__batch=batch).count(), 2)

        again, second_batch, _ = self.call("--apply")
        self.assertEqual(again.get("ghost_absences", "0"), "0")
        self.assertEqual(again["nothing_to_clear"], "1")
        self.assertEqual(self.marks(), remaining)

        preview, _, _ = self.call(f"--batch={batch}")
        self.assertEqual(preview["undo_restored"], "2")
        self.assertEqual(self.marks(), remaining)

        undone, _, _ = self.call("--apply", f"--batch={batch}")
        self.assertEqual(undone["undo_restored"], "2")
        restored = LessonMark.objects.get(pk=self.ghost_a.pk)
        self.assertEqual((restored.status, restored.enrollment_id), ("absent", self.source.pk))
        self.assertEqual(restored.created_at, self.ghost_a.created_at)
        self.target.refresh_from_db()
        self.assertEqual(self.carried(), 6)
        self.assertEqual(self.target.absence_hours, 8)

        twice, _, _ = self.call("--apply", f"--batch={batch}")
        self.assertEqual(twice["undo_skip_occupied"], "2")

    def test_offering_filter_limits_scope(self):
        counts, _, _ = self.call("--offering", str(self.other_offering.pk))
        self.assertEqual(counts["predecessors_checked"], "0")
        self.assertEqual(counts["nothing_to_clear"], "1")
        counts, _, _ = self.call("--offering", str(self.offering.pk), "--apply")
        self.assertEqual(counts["ghost_deleted"], "2")

    def test_no_presence_in_current_journal_keeps_everything(self):
        LessonMark.objects.filter(pk__in=[self.e_first.pk, self.e_later.pk]).delete()
        counts, _, _ = self.call("--apply")
        self.assertEqual(counts["kept_no_presence"], "3")
        self.assertEqual(counts["nothing_to_clear"], "1")
        self.assertIn(self.ghost_a.pk, self.marks())

    def test_invalid_arguments_refused(self):
        for extra in (
            ("--batch=bad",),
            ("--offering=nope",),
            ("--batch=ghostcarry-20261201-000000-abcd", "--offering", str(self.offering.pk)),
        ):
            with self.assertRaises(CommandError):
                self.call(*extra)

    def test_unknown_batch_counts(self):
        counts, _, _ = self.call("--apply", "--batch=ghostcarry-20261201-000000-abcd")
        self.assertEqual(counts["undo_batch_unknown"], "1")
