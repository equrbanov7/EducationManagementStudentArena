"""``attach_course_groups_20261201`` — Fəridə Əlizadənin 13 kursuna iki qrup, bildirişsiz; dry-run / apply / undo."""

from __future__ import annotations

from io import StringIO
from unittest import mock

from django.core.management import call_command
from django.core.management.base import CommandError

from apps.audit.models import AuditLog
from apps.courses.management.commands import attach_course_groups_20261201 as cmd
from apps.courses.models import Course, CourseMembership
from apps.notifications.models import InAppNotification
from apps.organizations.models import OrgUnit
from core.constants import OrgUnitType

from .test_subject_share_oversight_2026_12_01 import User, _CatalogBase


class AttachCourseGroupsCommandTest(_CatalogBase):
    def setUp(self):
        super().setUp()
        self.org.slug = "qku-test"
        self.org.save(update_fields=["slug"])
        self.group.name = "636/2 az"
        self.group.save(update_fields=["name"])
        self.interior = OrgUnit.objects.get(pk=self.other_group.pk)
        self.interior.name = "633 (İ)"
        self.interior.save(update_fields=["name"])
        self.feride = User.objects.create_user(cmd.TEACHER, "fe@example.com", "pw")
        # Prod kurs id-ləri (6..18) testdə sabit pk kimi yaradılmır: ardıcıllıq başqa testlərin
        # kurslarına toqquşa bilər (shard tərkibindən asılı). Avtomatik pk + COURSE_IDS patch.
        self.course_ids = tuple(
            Course.objects.create(owner=self.feride, title=f"Autocad {n}", organization=self.org, status="published").pk
            for n in range(len(cmd.COURSE_IDS))
        )
        patcher = mock.patch.object(cmd, "COURSE_IDS", self.course_ids)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.admin = User.objects.create_superuser("cg_admin", "cg_admin@example.com", "pw")

    def _run(self, *extra):
        out = StringIO()
        call_command(cmd.Command(), "--org", self.org.slug, "--actor", self.admin.username, *extra, stdout=out)
        return out.getvalue()

    def _members(self):
        return CourseMembership.objects.filter(course_id__in=cmd.COURSE_IDS, role="student")

    def test_dry_run_writes_nothing(self):
        out = self._run()
        self.assertIn("course_groups: mode=dry_run", out)
        self.assertIn("students_added=26", out)
        self.assertFalse(self._members().exists())

    def test_apply_adds_both_groups_silently_and_undo_removes_them(self):
        out = self._run("--apply")
        self.assertIn("courses=13", out)
        self.assertIn("students_added=26", out)
        self.assertEqual(self._members().count(), 26)
        self.assertEqual(set(self._members().values_list("group_name", flat=True)), {"636/2 az", "633 (İ)"})
        self.assertFalse(InAppNotification.objects.filter(recipient__in=[self.student, self.outsider]).exists())
        self.assertEqual(AuditLog.objects.filter(resource_type=cmd.RESOURCE).count(), 13)
        # Təkrar qaçış heç nə əlavə etmir (idempotent).
        self.assertIn("students_added=0", self._run("--apply"))
        CourseMembership.objects.create(
            course_id=self.course_ids[0], user=self.teacher, role="student", group_name="əl ilə"
        )
        out = self._run("--undo", "--apply")
        self.assertIn("students_removed=26", out)
        self.assertEqual(list(self._members().values_list("user_id", flat=True)), [self.teacher.pk])

    def test_refuses_when_a_course_changed_owner(self):
        Course.objects.filter(pk=self.course_ids[4]).update(owner=self.teacher)
        with self.assertRaisesMessage(CommandError, "course_groups_courses_changed"):
            self._run()

    def test_refuses_ambiguous_group(self):
        OrgUnit.objects.create(organization=self.org, unit_type=OrgUnitType.GROUP, name="633 (İ)", slug="dup-633")
        with self.assertRaisesMessage(CommandError, "course_groups_group_not_unique"):
            self._run()
