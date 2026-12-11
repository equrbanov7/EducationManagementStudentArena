"""MR-001471: ``return_own_journal_mr1471_20261211`` — tələbə köçürüldüyü jurnaldan öz qrupunun jurnalına qaytarılır."""

from __future__ import annotations

import datetime
import pathlib
from io import StringIO
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import SimpleTestCase

from apps.registrar import journal_return_2026_12_11_mr1471 as spec
from apps.registrar.models import Enrollment, Lesson, LessonMark
from apps.registrar.tests.test_guest_roster import _GuestRosterBase
from core.rls import bypass_rls

WORKFLOW = pathlib.Path(__file__).resolve().parents[3] / ".github" / "workflows" / "prod-data-ops.yml"
PREFIX = "journal_return:"


def _parse(text: str) -> tuple[dict, str]:
    counts, batch = {}, ""
    for line in text.splitlines():
        if not line.startswith(PREFIX) or "mode=" in line:
            continue
        body = line[len(PREFIX) :].strip()
        if body.startswith("batch="):
            batch = body.split("=", 1)[1]
            continue
        for item in body.split():
            key, _, value = item.partition("=")
            counts[key] = value
    return counts, batch


class SpecTest(SimpleTestCase):
    def test_fixed_ids_and_workflow(self):
        self.assertEqual(spec.STUDENT_ID, 11042)
        self.assertTrue(spec.SOURCE_ENROLLMENT.startswith("b2aa840e-"))
        self.assertTrue(spec.TARGET_ENROLLMENT.startswith("e124bdc0-"))
        text = WORKFLOW.read_text(encoding="utf-8")
        self.assertIn("          - return_own_journal_mr1471_20261211\n", text)
        self.assertIn("            return_own_journal_mr1471_20261211)\n", text)
        self.assertIn('[ "$COMMAND" = "return_own_journal_mr1471_20261211" ]', text)


class JournalReturnTest(_GuestRosterBase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        with bypass_rls():
            cls.admin = get_user_model().objects.create_superuser("jret_admin", "jret_admin@qku.edu.az", "pw")
            cls.group1.name = "136 Si-2"
            cls.group1.save(update_fields=["name"])
            cls.group2.name = "136  Sİ ing"
            cls.group2.save(update_fields=["name"])
            # guest: aktiv sətir ing (group2) jurnalında; öz (group1) jurnalındakı sətir köçürülüb.
            cls.source = Enrollment.objects.get(student=cls.guest, offering=cls.other_offering)
            cls.target = Enrollment.objects.create(
                organization=cls.org,
                student=cls.guest,
                offering=cls.offering,
                status=Enrollment.Status.DROPPED,
                superseded_by=cls.source,
            )
            for index in range(2):
                lesson = Lesson.objects.create(
                    organization=cls.org,
                    offering=cls.other_offering,
                    kind="seminar",
                    date=datetime.date(2025, 9, 1) + datetime.timedelta(days=index),
                    hours=2,
                )
                LessonMark.objects.create(organization=cls.org, lesson=lesson, enrollment=cls.source, status="absent")

    def setUp(self):
        values = {
            "STUDENT_ID": self.guest.pk,
            "SOURCE_ENROLLMENT": str(self.source.pk),
            "TARGET_ENROLLMENT": str(self.target.pk),
        }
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
            "return_own_journal_mr1471_20261211",
            "--org",
            self.org.slug,
            "--actor",
            self.admin.username,
            *extra,
            stdout=out,
        )
        return _parse(out.getvalue())

    def state(self):
        self.source.refresh_from_db()
        self.target.refresh_from_db()
        return self.source.status, self.target.status, self.target.superseded_by_id, self.source.superseded_by_id

    def test_dry_run_counts_and_writes_nothing(self):
        counts, batch = self.call()
        self.assertEqual(counts["returned"], "1")
        self.assertEqual(batch, "")
        self.assertEqual(self.state()[:3], ("enrolled", "dropped", self.source.pk))

    def test_apply_returns_student_without_carrying_absences_and_undo_reverts(self):
        counts, batch = self.call("--apply")
        self.assertEqual(counts["returned"], "1")
        self.assertTrue(batch.startswith("jret-"))
        self.assertEqual(self.state(), ("dropped", "enrolled", None, None))
        self.assertEqual(self.target.absence_hours, 0)
        self.assertEqual(LessonMark.objects.filter(enrollment=self.source).count(), 2)
        again, _ = self.call("--apply")
        self.assertEqual(again["already_returned"], "1")
        undone, _ = self.call("--apply", "--undo", f"--batch={batch}")
        self.assertEqual(undone["undo_reverted"], "1")
        self.assertEqual(self.state(), ("enrolled", "dropped", self.source.pk, None))

    def test_other_student_is_untouched(self):
        with mock.patch.object(spec, "STUDENT_ID", self.admin.pk):
            counts, _ = self.call("--apply")
        self.assertEqual(counts["pair_mismatch"], "1")
        self.assertEqual(self.state()[:3], ("enrolled", "dropped", self.source.pk))
