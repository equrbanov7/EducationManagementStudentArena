"""MR-001382: ``unlink_transfer_carry_20261210`` — TƏK tələbənin köhnə qrup jurnalından gələn q/b köçürməsi ayrılır."""

from __future__ import annotations

import datetime
import pathlib
from io import StringIO
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import SimpleTestCase

from apps.registrar import carry_unlink_2026_12_10 as spec
from apps.registrar import guest_merge
from apps.registrar.models import Enrollment, Lesson, LessonMark
from apps.registrar.tests.test_carry_unlink_2026_11_23 import _parse
from apps.registrar.tests.test_guest_roster import _GuestRosterBase
from core.rls import bypass_rls

WORKFLOW = pathlib.Path(__file__).resolve().parents[3] / ".github" / "workflows" / "prod-data-ops.yml"


class SpecTest(SimpleTestCase):
    def test_fixed_ids(self):
        plan = spec.plan()
        self.assertEqual(plan.student_id, 3897)
        self.assertTrue(plan.target_group.startswith("729f8452-"))
        self.assertTrue(plan.source_group.startswith("31bbf1f8-"))
        self.assertEqual((plan.target_name, plan.source_name), ("234 İT ing", "233 İT ing"))
        self.assertNotEqual(plan.resource, "registrar.carry_unlink_20261123")

    def test_workflow_runs_the_command(self):
        text = WORKFLOW.read_text(encoding="utf-8")
        self.assertIn("          - unlink_transfer_carry_20261210\n", text)
        self.assertIn("            unlink_qiyabi_carry_20261123|unlink_transfer_carry_20261210|", text)
        self.assertIn('[ "$COMMAND" = "unlink_transfer_carry_20261210" ]', text)


class TransferCarryUnlinkTest(_GuestRosterBase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        with bypass_rls():
            cls.admin = get_user_model().objects.create_superuser("tcu_admin", "tcu_admin@qku.edu.az", "pw")
            cls.group1.name = "234 İT ing"
            cls.group1.save(update_fields=["name"])
            cls.group2.name = "233  İT ing"
            cls.group2.save(update_fields=["name"])
            cls.source = Enrollment.objects.get(student=cls.guest, offering=cls.other_offering)
            cls.target = Enrollment.objects.create(organization=cls.org, student=cls.guest, offering=cls.offering)
            cls.source.status = Enrollment.Status.DROPPED
            cls.source.superseded_by = cls.target
            cls.source.save(update_fields=["status", "superseded_by"])
            for index, enrollment in enumerate((cls.source, cls.source, cls.target)):
                lesson = Lesson.objects.create(
                    organization=cls.org,
                    offering=enrollment.offering,
                    kind="seminar",
                    date=datetime.date(2025, 9, 1) + datetime.timedelta(days=index),
                    hours=2,
                )
                LessonMark.objects.create(organization=cls.org, lesson=lesson, enrollment=enrollment, status="absent")

    def setUp(self):
        values = {"TARGET_GROUP": str(self.group1.pk), "SOURCE_GROUP": str(self.group2.pk), "STUDENT_ID": self.guest.pk}
        for name, value in values.items():
            patcher = mock.patch.object(spec, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)
        scope = bypass_rls()
        scope.__enter__()
        self.addCleanup(scope.__exit__, None, None, None)

    def call(self, *extra):
        out = StringIO()
        call_command(
            "unlink_transfer_carry_20261210", "--org", self.org.slug, "--actor", self.admin.username, *extra, stdout=out
        )
        return _parse(out.getvalue())

    def state(self):
        self.source.refresh_from_db()
        self.target.refresh_from_db()
        return self.source.superseded_by_id, guest_merge.carried_absence_hours(self.target), self.target.absence_hours

    def test_dry_run_counts_and_writes_nothing(self):
        counts, batch = self.call()
        self.assertEqual(counts["carry_unlinked"], "1")
        self.assertEqual(batch, "")
        self.assertEqual(self.state()[:2], (self.target.pk, 4))

    def test_apply_unlinks_only_this_student_and_undo_relinks(self):
        counts, batch = self.call("--apply")
        self.assertEqual(counts["carry_unlinked"], "1")
        self.assertEqual(self.state(), (None, 0, 2))
        self.assertEqual(LessonMark.objects.filter(enrollment=self.source).count(), 2)
        undone, _ = self.call("--apply", "--undo", f"--batch={batch}")
        self.assertEqual(undone["undo_relinked"], "1")
        self.assertEqual(self.state(), (self.target.pk, 4, 6))

    def test_other_student_is_untouched(self):
        with mock.patch.object(spec, "STUDENT_ID", self.admin.pk):
            counts, _ = self.call("--apply")
        self.assertNotIn("carry_unlinked", counts)
        self.assertEqual(self.state()[:2], (self.target.pk, 4))


class Mr926SpecTest(SimpleTestCase):
    def test_fixed_ids_and_workflow(self):
        from apps.registrar import carry_unlink_2026_12_10_mr926 as mr926

        plan = mr926.plan()
        self.assertEqual(plan.student_id, 9142)
        self.assertTrue(plan.target_group.startswith("ad456b2c-"))
        self.assertTrue(plan.source_group.startswith("8a5ce079-"))
        self.assertEqual((plan.target_name, plan.source_name), ("136 Si-2", "136 Sİ ing"))
        self.assertNotEqual(plan.resource, spec.plan().resource)
        text = WORKFLOW.read_text(encoding="utf-8")
        self.assertIn("          - unlink_transfer_carry_mr926_20261210\n", text)
        self.assertIn("|unlink_transfer_carry_mr926_20261210)\n", text)
        self.assertIn('[ "$COMMAND" = "unlink_transfer_carry_mr926_20261210" ]', text)

    def test_command_uses_the_mr926_plan(self):
        from apps.registrar.management.commands.unlink_transfer_carry_mr926_20261210 import Command

        self.assertEqual(Command().plan().resource, "registrar.carry_unlink_20261210_mr926")
