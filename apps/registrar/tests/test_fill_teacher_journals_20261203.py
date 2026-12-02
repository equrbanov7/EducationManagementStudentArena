"""Sahib 2026-12-03: ``fill_teacher_journals_20261203`` — müəllimin jurnalları dərs cədvəlinə görə (qb/iə, bal yox)."""

from __future__ import annotations

import datetime
import io
import pathlib
import re
from collections import Counter

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import SimpleTestCase
from django.utils import timezone

from apps.registrar import teacher_journal_fill_2026_12_03 as filler
from apps.registrar.models import Enrollment, Lesson, LessonMark, ScheduleSlot
from apps.registrar.tests.test_guest_roster import _GuestRosterBase
from core.rls import bypass_rls

WORKFLOW = pathlib.Path(__file__).resolve().parents[3] / ".github" / "workflows" / "prod-data-ops.yml"
_SUMMARY = re.compile(r"^tjfill: [a-z_]+=[0-9a-z_-]+( [a-z_]+=[0-9a-z_-]+)*$")
TODAY = datetime.date(2025, 10, 1)  # dünən = 30.09 (bazar ertəsi 29.09 daxil)


class SpecTest(SimpleTestCase):
    def test_workflow_runs_the_command(self):
        text = WORKFLOW.read_text(encoding="utf-8")
        self.assertIn("          - fill_teacher_journals_20261203\n", text)
        self.assertIn("            fill_teacher_journals_20261203)\n", text)
        self.assertIn('[ "$COMMAND" = "fill_teacher_journals_20261203" ]', text)
        self.assertIn("|tjfill|", text)


class FillTeacherJournalsTest(_GuestRosterBase):
    def setUp(self):
        scope = bypass_rls()
        scope.__enter__()
        self.addCleanup(scope.__exit__, None, None, None)
        self.admin = get_user_model().objects.create_superuser("tjfill_admin", "tjfill_admin@qku.edu.az", "pw")
        self.second = self._make_student("tjfill_s2", self.group1)
        self.e_host = Enrollment.objects.get(offering=self.offering, student=self.host)
        self.e_second = Enrollment.objects.get(offering=self.offering, student=self.second)
        slot = ScheduleSlot.objects.create(
            organization=self.org,
            offering=self.offering,
            weekday=1,
            start_time=datetime.time(10, 10),
            end_time=datetime.time(11, 40),
            kind="seminar",
        )
        ScheduleSlot.all_objects.filter(pk=slot.pk).update(
            created_at=timezone.make_aware(datetime.datetime(2025, 8, 20, 9, 0))
        )
        # İki yazılmış bazar ertəsi: host hər ikisində qb (daimi qayıb), ikinci tələbə iə.
        for day in (datetime.date(2025, 9, 1), datetime.date(2025, 9, 8)):
            lesson = Lesson.objects.create(
                organization=self.org,
                offering=self.offering,
                date=day,
                kind="seminar",
                hours=2,
                start_time=datetime.time(10, 10),
                end_time=datetime.time(11, 40),
            )
            LessonMark.objects.create(organization=self.org, lesson=lesson, enrollment=self.e_host, status="absent")
            LessonMark.objects.create(organization=self.org, lesson=lesson, enrollment=self.e_second, status="present")

    def _run(self, **kwargs):
        counts, details = Counter(), []
        batch = filler.run(
            organization=self.org,
            actor=self.admin,
            teacher_id=self.teacher.pk,
            counts=counts,
            details=details,
            today=TODAY,
            **kwargs,
        )
        return counts, details, batch

    def test_fills_missing_mondays_with_attendance_only(self):
        counts, details, _batch = self._run()
        self.assertEqual(counts["lessons_due"], 3, counts)  # 15, 22, 29 sentyabr
        self.assertEqual(counts["lessons_created"], 3, counts)
        new = Lesson.objects.filter(offering=self.offering, date__gte=datetime.date(2025, 9, 15)).order_by("date")
        self.assertEqual([lesson.date.day for lesson in new], [15, 22, 29])
        for lesson in new:
            self.assertEqual(
                (lesson.kind, lesson.start_time, lesson.instructor_id),
                ("seminar", datetime.time(10, 10), self.teacher.pk),
            )
            marks = {mark.enrollment_id: mark for mark in LessonMark.objects.filter(lesson=lesson)}
            self.assertEqual(marks[self.e_host.pk].status, "absent")
            self.assertEqual(marks[self.e_second.pk].status, "present")
            self.assertTrue(all(mark.score is None for mark in marks.values()))
        self.assertTrue(any(line.startswith(f"offering={self.offering.pk}") for line in details))
        # Təkrar qaçış heç nə yaratmır (artıq yazılıb).
        again, _details, _batch = self._run()
        self.assertEqual(again["lessons_created"], 0, again)

    def test_other_teachers_slot_untouched(self):
        # Slotu başqa müəllim aparır (bölünmüş fənn) — jurnal sahibinin adına doldurulmur.
        filler.run(
            organization=self.org,
            actor=self.admin,
            teacher_id=self.coordinator.pk,
            counts=Counter(),
            details=[],
            today=TODAY,
        )
        self.assertEqual(Lesson.objects.filter(offering=self.offering).count(), 2)

    def test_undo_removes_only_unscored_created_lessons(self):
        _counts, _details, batch = self._run()
        kept = Lesson.objects.get(offering=self.offering, date=datetime.date(2025, 9, 29))
        LessonMark.objects.filter(lesson=kept, enrollment=self.e_second).update(score=8)
        counts = Counter()
        filler.undo(organization=self.org, actor=self.admin, counts=counts, batch=batch)
        self.assertEqual(counts["undo_deleted"], 2, counts)
        self.assertEqual(counts["undo_kept_scored"], 1, counts)
        self.assertEqual(Lesson.objects.filter(offering=self.offering).count(), 3)

    def test_command_dry_run_rolls_back_and_prints_counts_only(self):
        out = io.StringIO()
        call_command(
            "fill_teacher_journals_20261203",
            org=self.org.slug,
            actor=self.admin.username,
            teacher=self.teacher.pk,
            stdout=out,
        )
        lines = [line for line in out.getvalue().splitlines() if line.startswith("tjfill:")]
        self.assertTrue(lines)
        for line in lines:
            self.assertRegex(line, _SUMMARY)
        self.assertEqual(Lesson.objects.filter(offering=self.offering).count(), 2)
