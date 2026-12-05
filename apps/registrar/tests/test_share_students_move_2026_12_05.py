"""MR-001180: ``move_share_students_20261205`` — tələbə bölünmüş jurnalda bir müəllimin payından digərinin payına."""

from __future__ import annotations

import pathlib
from io import StringIO
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import SimpleTestCase

from apps.organizations.models import Membership
from apps.registrar import share_students_move_2026_12_05 as fixer
from apps.registrar.models import Enrollment, JournalShare, JournalShareSource
from apps.registrar.tests.test_guest_roster import _GuestRosterBase
from core.rls import bypass_rls

WORKFLOW = pathlib.Path(__file__).resolve().parents[3] / ".github" / "workflows" / "prod-data-ops.yml"
PREFIX = "share_move: "


def _parse(text: str) -> tuple[dict, str]:
    counts, batch = {}, ""
    for line in text.splitlines():
        if not line.startswith(PREFIX) or "mode=" in line:
            continue
        body = line[len(PREFIX) :]
        if body.startswith("batch="):
            batch = body.split("=", 1)[1]
            continue
        counts.update(pair.split("=", 1) for pair in body.split())
    return counts, batch


class SpecTest(SimpleTestCase):
    def test_fixed_ids(self):
        self.assertRegex(fixer.OFFERING_ID, r"^9b213b20-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
        self.assertEqual(fixer.MOVES, (("9388b4eb", 8227, 8361), ("f15219cc", 8227, 8361)))

    def test_workflow_runs_the_command_and_keeps_its_summary(self):
        text = WORKFLOW.read_text(encoding="utf-8")
        self.assertIn("          - move_share_students_20261205\n", text)
        self.assertIn("            move_share_students_20261205)\n", text)
        self.assertIn('[ "$COMMAND" = "move_share_students_20261205" ]', text)
        self.assertIn("|share_move|", text)
        self.assertIn("^shmove-[0-9]{8}-[0-9]{6}-[0-9a-f]{4}$", text)


class ShareStudentsMoveTest(_GuestRosterBase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        with bypass_rls():
            User = get_user_model()
            cls.admin = User.objects.create_superuser("shmove_admin", "shmove_admin@qku.edu.az", "pw")
            cls.aytac = User.objects.create_user("shmove_a", "shmove_a@qku.edu.az", "pw")
            cls.yegane = User.objects.create_user("shmove_y", "shmove_y@qku.edu.az", "pw")
            for teacher in (cls.aytac, cls.yegane):
                Membership.objects.create(
                    user=teacher,
                    organization=cls.org,
                    role=cls.org.roles.get(name="teacher"),
                    is_primary=True,
                    is_active=True,
                )
            cls.history.name = "İxtisasyönümlü xarici dil-2"
            cls.history.save(update_fields=["name"])
            extra = cls._make_student("shmove_extra", cls.group1)
            cls.host_row = Enrollment.objects.get(offering=cls.offering, student=cls.host)
            cls.extra_row = Enrollment.objects.get(offering=cls.offering, student=extra)
            cls.nergiz, cls.subhan = (
                Enrollment.objects.create(organization=cls.org, offering=cls.offering, student=student)
                for student in (cls.guest, cls.far_student)
            )
            cls.share_a = JournalShare.objects.create(
                organization=cls.org, offering=cls.offering, teacher=cls.aytac, source=JournalShareSource.MANUAL
            )
            cls.share_y = JournalShare.objects.create(
                organization=cls.org, offering=cls.offering, teacher=cls.yegane, source=JournalShareSource.MANUAL
            )
            cls.share_a.enrollments.set([cls.extra_row])
            cls.share_y.enrollments.set([cls.host_row, cls.nergiz, cls.subhan])

    def setUp(self):
        moves = (
            (str(self.nergiz.pk)[:8], self.yegane.pk, self.aytac.pk),
            (str(self.subhan.pk)[:8], self.yegane.pk, self.aytac.pk),
        )
        for name, value in (("OFFERING_ID", str(self.offering.pk)), ("MOVES", moves)):
            patcher = mock.patch.object(fixer, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def call(self, *extra):
        out = StringIO()
        call_command(
            "move_share_students_20261205", "--org", self.org.slug, "--actor", self.admin.username, *extra, stdout=out
        )
        return _parse(out.getvalue())

    def rows(self, share):
        return set(share.enrollments.values_list("pk", flat=True))

    def roster(self):
        return set(Enrollment.objects.filter(offering=self.offering).values_list("pk", "status"))

    def test_dry_run_counts_and_writes_nothing(self):
        counts, batch = self.call()
        self.assertEqual(counts["students_moved"], "2")
        self.assertEqual(counts["target_rows_added"], "2")
        self.assertEqual(batch, "")
        self.assertEqual(self.rows(self.share_a), {self.extra_row.pk})
        self.assertEqual(self.rows(self.share_y), {self.host_row.pk, self.nergiz.pk, self.subhan.pk})

    def test_apply_moves_then_is_idempotent_then_undo_restores(self):
        roster = self.roster()
        counts, batch = self.call("--apply")
        self.assertEqual(counts["students_moved"], "2")
        self.assertRegex(batch, r"^shmove-\d{8}-\d{6}-[0-9a-f]{4}$")
        self.assertEqual(self.rows(self.share_a), {self.extra_row.pk, self.nergiz.pk, self.subhan.pk})
        self.assertEqual(self.rows(self.share_y), {self.host_row.pk})
        self.assertEqual(self.roster(), roster)  # qeydiyyata toxunulmur
        again, _ = self.call("--apply")
        self.assertEqual(again["already_moved"], "2")
        self.assertEqual(again["nothing_to_move"], "1")
        undone, _ = self.call("--apply", "--undo", f"--batch={batch}")
        self.assertEqual(undone["undo_students_restored"], "2")
        self.assertEqual(undone["undo_target_rows_removed"], "2")
        self.assertEqual(self.rows(self.share_a), {self.extra_row.pk})
        self.assertEqual(self.rows(self.share_y), {self.host_row.pk, self.nergiz.pk, self.subhan.pk})

    def test_target_with_all_students_needs_no_add(self):
        self.share_a.enrollments.clear()
        counts, batch = self.call("--apply")
        self.assertEqual(counts["students_moved"], "2")
        self.assertEqual(counts["target_already_listed"], "2")
        self.assertEqual(self.rows(self.share_a), set())
        self.assertEqual(self.rows(self.share_y), {self.host_row.pk})
        undone, _ = self.call("--apply", "--undo", f"--batch={batch}")
        self.assertEqual(undone["undo_students_restored"], "2")
        self.assertEqual(self.rows(self.share_a), set())
        self.assertEqual(self.rows(self.share_y), {self.host_row.pk, self.nergiz.pk, self.subhan.pk})

    def test_source_never_becomes_all_students(self):
        self.share_y.enrollments.remove(self.host_row)
        counts, _ = self.call("--apply")
        self.assertEqual(counts["source_would_empty"], "1")
        self.assertEqual(counts["blocked"], "1")
        self.assertEqual(self.rows(self.share_y), {self.nergiz.pk, self.subhan.pk})
        self.assertEqual(self.rows(self.share_a), {self.extra_row.pk})

    def test_source_with_all_students_is_refused(self):
        self.share_y.enrollments.clear()
        counts, _ = self.call("--apply")
        self.assertEqual(counts["source_all_students"], "1")
        self.assertEqual(counts["blocked"], "1")
        self.assertEqual(self.rows(self.share_a), {self.extra_row.pk})

    def test_student_in_neither_share_blocks_everything(self):
        self.share_y.enrollments.remove(self.nergiz)
        counts, _ = self.call("--apply")
        self.assertEqual(counts["not_in_source"], "1")
        self.assertEqual(counts["blocked"], "1")
        self.assertEqual(self.rows(self.share_y), {self.host_row.pk, self.subhan.pk})
        self.assertEqual(self.rows(self.share_a), {self.extra_row.pk})

    def test_inactive_share_kinds_mismatch_or_wrong_subject_is_refused(self):
        with mock.patch.object(fixer, "SUBJECT_MARK", "başqa fənn"):
            counts, _ = self.call("--apply")
        self.assertEqual(counts["offering_invalid"], "1")
        JournalShare.objects.filter(pk=self.share_a.pk).update(kinds=["lecture"])
        counts, _ = self.call("--apply")
        self.assertEqual(counts["kinds_mismatch"], "1")
        JournalShare.objects.filter(pk=self.share_a.pk).update(kinds=[], is_active=False)
        counts, _ = self.call("--apply")
        self.assertEqual(counts["share_missing"], "1")
        self.assertEqual(self.rows(self.share_y), {self.host_row.pk, self.nergiz.pk, self.subhan.pk})

    def test_undo_requires_valid_batch(self):
        with self.assertRaises(CommandError):
            self.call("--undo")
        with self.assertRaises(CommandError):
            self.call("--undo", "--batch=bad")
        counts, _ = self.call("--apply", "--undo", "--batch=shmove-20261205-000000-abcd")
        self.assertEqual(counts["undo_batch_unknown"], "1")
