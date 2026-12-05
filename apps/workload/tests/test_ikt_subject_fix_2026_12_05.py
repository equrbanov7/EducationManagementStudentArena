"""İrina «Müasir İKT» fix (2026-12-05): kept journal switches subject in place, stale shell goes, parent retires.

A small replica of the live shape: the kept journal (old card) has lessons/cells; a cancelled shell on the official
card blocks the (period, group) slot and holds a copy of the parent's 06.11 lecture; the active parent journal holds
the only 06.11 lecture for the group. After the run the kept journal is on the official card with its data unchanged
plus the 06.11 lecture, the shell is gone, the parent is cancelled with its data kept, and the load row follows.
"""

import datetime
from collections import Counter
from io import StringIO
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase

from apps.organizations.models import OrgUnit
from apps.registrar.models import (
    AssessmentComponent,
    AssessmentScheme,
    CourseOffering,
    Enrollment,
    Lesson,
    LessonMark,
    Subject,
)
from apps.workload.constants import TaskStatus
from apps.workload.models import TeacherAssignment
from apps.workload.services import ikt_subject_fix_2026_12_05 as fixer
from apps.workload.tests.factories import TEACHER_PERMS, activate_member, make_org, make_row, make_structure, make_task
from core.constants import OrgUnitType

User = get_user_model()
DAY = datetime.date(2026, 11, 6)


class IktSubjectFixTests(TestCase):
    def setUp(self):
        self.admin = User.objects.create_superuser("ikt_admin", "ikt_admin@x.test", "pw")
        self.org = make_org("iktfix", owner=self.admin)
        self.stack = make_structure(self.org, code="IKT")
        self.period, self.group = self.stack["period"], self.stack["group"]
        self.old = self.stack["subject"]
        self.new = Subject.objects.create(organization=self.org, code="IKT575", name="Rəsmi ad", ects=3)
        self.teacher = User.objects.create_user("ikt_teacher", "ikt_teacher@x.test", "pw")
        activate_member(self.org, self.teacher, "teacher", permissions=TEACHER_PERMS)
        self.student = User.objects.create_user("ikt_student", "ikt_student@x.test", "pw")
        activate_member(self.org, self.student, "student")
        parent_group = OrgUnit.objects.create(
            organization=self.org,
            name="IKT-parent",
            slug="iktfix-parent",
            unit_type=OrgUnitType.GROUP,
            parent=self.stack["specialty"],
        )

        def offering(subject, group, active=True):
            return CourseOffering.objects.create(
                organization=self.org,
                subject=subject,
                period=self.period,
                group=group,
                instructor=self.teacher,
                lesson_hours=60,
                is_active=active,
            )

        def lesson(offering_obj, enrollment, day, kind, status="present", score=None):
            created = Lesson.objects.create(
                organization=self.org, offering=offering_obj, date=day, kind=kind, start_time=datetime.time(10, 10)
            )
            LessonMark.objects.create(
                organization=self.org, lesson=created, enrollment=enrollment, status=status, score=score
            )
            return created

        self.kept = offering(self.old, self.group)
        self.home = Enrollment.objects.create(organization=self.org, offering=self.kept, student=self.student)
        lesson(self.kept, self.home, datetime.date(2026, 10, 7), "seminar", score=8)
        self.parent = offering(self.new, parent_group)
        parent_row = Enrollment.objects.create(organization=self.org, offering=self.parent, student=self.student)
        self.parent_lesson = lesson(self.parent, parent_row, DAY, "lecture")
        self.shell = offering(self.new, self.group, active=False)
        shell_row = Enrollment.objects.create(
            organization=self.org,
            offering=self.shell,
            student=self.student,
            status=Enrollment.Status.DROPPED,
            superseded_by=parent_row,
        )
        self.shell_lesson = lesson(self.shell, shell_row, DAY, "lecture")

        self.task = make_task(self.org, self.stack["chair"], status=TaskStatus.DISTRIBUTED)
        self.row = make_row(self.task, self.stack, lecture_total=15, seminar_total=15)
        TeacherAssignment.objects.create(
            organization=self.org, row=self.row, teacher=self.teacher, activity="lecture", hours=15
        )
        self.pin = fixer.Pin(
            old_subject=str(self.old.pk),
            new_subject=str(self.new.pk),
            period=str(self.period.pk),
            moves=(("f2az", str(self.kept.pk), str(self.shell.pk)),),
            parents=(("p", str(self.parent.pk)),),
            lesson_copy=(str(self.parent.pk), str(self.shell.pk), str(self.kept.pk), DAY.isoformat(), "lecture"),
            rows=(str(self.row.pk),),
        )

    def run_fix(self):
        counts = Counter()
        batch = fixer.run(organization=self.org, actor=self.admin, counts=counts, pin=self.pin)
        return batch, counts

    def test_run_moves_journal_and_keeps_every_cell(self):
        before = LessonMark.objects.filter(lesson__offering=self.kept).count()
        batch, counts = self.run_fix()
        self.kept.refresh_from_db()
        self.assertEqual(self.kept.subject_id, self.new.pk)
        self.assertFalse(CourseOffering.objects.filter(pk=self.shell.pk).exists())
        copied = Lesson.objects.get(offering=self.kept, date=DAY, kind="lecture")
        self.assertEqual(copied.marks.get().enrollment_id, self.home.pk)
        self.assertEqual(LessonMark.objects.filter(lesson__offering=self.kept).count(), before + 1)
        self.parent.refresh_from_db()
        self.assertFalse(self.parent.is_active)
        self.assertTrue(Lesson.objects.filter(pk=self.parent_lesson.pk).exists())  # parent data kept
        self.assertEqual(
            set(Enrollment.objects.filter(offering=self.parent).values_list("status", flat=True)), {"dropped"}
        )
        self.row.refresh_from_db()
        self.assertEqual(self.row.subject_id, self.new.pk)
        self.assertEqual(counts["journals_verified"], 1)
        self.assertTrue(batch.startswith("ikt-"))

    def test_second_run_refuses(self):
        self.run_fix()
        with self.assertRaises(fixer.Refused) as ctx:
            self.run_fix()
        self.assertEqual(ctx.exception.code, "already_applied")

    def test_shell_cells_must_match_parent(self):
        LessonMark.objects.filter(lesson=self.shell_lesson).update(status="absent")
        with self.assertRaises(fixer.Refused) as ctx:
            self.run_fix()
        self.assertEqual(ctx.exception.code, "shell_cells_differ")
        self.kept.refresh_from_db()
        self.assertEqual(self.kept.subject_id, self.old.pk)
        self.assertFalse(Lesson.objects.filter(offering=self.kept, date=DAY).exists())

    def test_shell_in_other_group_unit_is_left(self):
        """Same label, other group unit: the shell does not block the slot — switch the kept journal, keep the shell."""
        other = OrgUnit.objects.create(
            organization=self.org,
            name=self.group.name,
            slug="iktfix-twin",
            unit_type=OrgUnitType.GROUP,
            parent=self.stack["specialty"],
        )
        self.shell.delete()
        twin = CourseOffering.objects.create(
            organization=self.org,
            subject=self.new,
            period=self.period,
            group=other,
            instructor=self.teacher,
            lesson_hours=60,
            is_active=False,
        )
        copy = list(self.pin.lesson_copy)
        copy[1] = str(twin.pk)
        pin = self.pin._replace(moves=(("f2az", str(self.kept.pk), str(twin.pk)),), lesson_copy=tuple(copy))
        counts = Counter()
        fixer.run(organization=self.org, actor=self.admin, counts=counts, pin=pin)
        self.kept.refresh_from_db()
        self.assertEqual(self.kept.subject_id, self.new.pk)
        self.assertTrue(CourseOffering.objects.filter(pk=twin.pk).exists())
        self.assertEqual(counts["f2az_shell_left"], 1)
        self.assertEqual(counts["f2az_shell_same_group_no"], 1)

    def test_empty_active_shell_goes_with_its_scheme(self):
        """036 P case: the official-card journal is active but empty (no lessons) with an auto journal config."""
        group2 = OrgUnit.objects.create(
            organization=self.org,
            name="IKT-036",
            slug="iktfix-036",
            unit_type=OrgUnitType.GROUP,
            parent=self.stack["specialty"],
        )

        def offering(subject, active=True):
            return CourseOffering.objects.create(
                organization=self.org,
                subject=subject,
                period=self.period,
                group=group2,
                instructor=self.teacher,
                lesson_hours=60,
                is_active=active,
            )

        kept2, empty = offering(self.old), offering(self.new)
        Enrollment.objects.create(organization=self.org, offering=kept2, student=self.student)
        Enrollment.objects.create(organization=self.org, offering=empty, student=self.student)
        AssessmentScheme.objects.get_or_create(organization=self.org, offering=empty)
        AssessmentComponent.objects.create(organization=self.org, offering=empty, name="Seminar")
        pin = self.pin._replace(moves=(("pmain", str(kept2.pk), str(empty.pk)), *self.pin.moves))
        counts = Counter()
        batch = fixer.run(organization=self.org, actor=self.admin, counts=counts, pin=pin)
        self.assertFalse(CourseOffering.objects.filter(pk=empty.pk).exists())
        kept2.refresh_from_db()
        self.assertEqual(kept2.subject_id, self.new.pk)
        self.assertEqual(counts["pmain_deleted_assessmentscheme"], 1)
        self.assertEqual(counts["pmain_deleted_assessmentcomponent"], 1)
        fixer.undo(organization=self.org, actor=self.admin, counts=Counter(), batch=batch, pin=pin)
        self.assertTrue(AssessmentScheme.objects.filter(offering_id=empty.pk).exists())
        self.assertTrue(AssessmentComponent.objects.filter(offering_id=empty.pk, name="Seminar").exists())
        kept2.refresh_from_db()
        self.assertEqual(kept2.subject_id, self.old.pk)

    def test_inactive_shell_with_evidence_is_swapped_not_deleted(self):
        """3/336F1 case: an inactive shell holding evidence stays — it takes the old card, the kept takes the new."""
        AssessmentScheme.objects.get_or_create(organization=self.org, offering=self.shell)
        cells = LessonMark.objects.filter(lesson__offering=self.shell).count()
        batch, counts = self.run_fix()
        self.shell.refresh_from_db()
        self.kept.refresh_from_db()
        self.assertEqual(self.shell.subject_id, self.old.pk)
        self.assertEqual(self.kept.subject_id, self.new.pk)
        self.assertEqual(LessonMark.objects.filter(lesson__offering=self.shell).count(), cells)
        self.assertEqual(counts["f2az_shell_swapped"], 1)
        self.assertFalse(Subject.objects.filter(code__startswith="Tikt-").exists())
        fixer.undo(organization=self.org, actor=self.admin, counts=Counter(), batch=batch, pin=self.pin)
        self.shell.refresh_from_db()
        self.kept.refresh_from_db()
        self.assertEqual(self.shell.subject_id, self.new.pk)
        self.assertEqual(self.kept.subject_id, self.old.pk)

    def test_active_shell_with_evidence_refuses(self):
        AssessmentScheme.objects.get_or_create(organization=self.org, offering=self.shell)
        CourseOffering._base_manager.filter(pk=self.shell.pk).update(is_active=True)
        with self.assertRaises(fixer.Refused) as ctx:
            self.run_fix()
        self.assertEqual(ctx.exception.code, "f2az_shell_linked")

    def test_undo_restores_everything(self):
        batch, _counts = self.run_fix()
        fixer.undo(organization=self.org, actor=self.admin, counts=Counter(), batch=batch, pin=self.pin)
        self.kept.refresh_from_db()
        self.parent.refresh_from_db()
        self.row.refresh_from_db()
        self.assertEqual(self.kept.subject_id, self.old.pk)
        self.assertTrue(self.parent.is_active)
        self.assertEqual(self.row.subject_id, self.old.pk)
        shell = CourseOffering.objects.get(pk=self.shell.pk)
        self.assertFalse(shell.is_active)
        self.assertEqual(LessonMark.objects.filter(lesson__offering=shell).count(), 1)
        self.assertFalse(Lesson.objects.filter(offering=self.kept, date=DAY).exists())
        self.assertEqual(
            set(Enrollment.objects.filter(offering=self.parent).values_list("status", flat=True)), {"enrolled"}
        )

    def test_command_is_dry_run_by_default(self):
        out = StringIO()
        with mock.patch.object(fixer, "PIN", self.pin):
            call_command("fix_ikt_subject_20261205", org="iktfix", actor="ikt_admin", stdout=out)
        self.kept.refresh_from_db()
        self.assertEqual(self.kept.subject_id, self.old.pk)
        self.assertIn("ikt: mode=dry_run", out.getvalue())
