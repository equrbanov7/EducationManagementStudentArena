"""MR-001747 (2026-12-17): fənnin yükü «mühazirə + laboratoriya»dır (seminar 0), müəllim bu günün dərsini səhvən
«Seminar» seçdi — jurnalda boş seminar bölməsi açıldı və tələbələrin balı seminar ilə laboratoriya arasında bölündü.

Qayda: planda laboratoriya var, seminar yoxdursa yeni «Seminar» dərsi yaradılmır və dərsin növü seminara dəyişdirilmir;
artıq olan köhnə seminarın mövzu düzəlişi və başqa növə çevrilməsi keçir; «Passiv» və düzəlişin geri alınması
yoxlanmır; laboratoriya seminar saatına sayılan fənlərdə (plan: seminar, lab yox) lab açıqdır; planı heç olmayan
jurnalda hədd yoxdur (``NoPlanTests``).
"""

from __future__ import annotations

from unittest import mock

from django.contrib.auth import get_user_model
from django.test import TestCase

from apps.registrar import gradebook, lesson_hours_cap
from apps.registrar.gradebook import LessonRuleError
from apps.registrar.models import CourseOffering, Lesson
from apps.registrar.tests.test_lesson_kind_hours_cap_2026_12_11 import YESTERDAY, _lessons, _world
from apps.workload.models import TeacherAssignment
from apps.workload.tests.factories import (
    TEACHER_PERMS,
    activate_member,
    make_org,
    make_row,
    make_structure,
    make_task,
)


def _lab_world(cls, slug):
    """«Bitki fiziologiyası» forması: mühazirə 30 + laboratoriya 30, seminar 0."""
    cls.org = make_org(slug)
    cls.stack = make_structure(cls.org, code=slug.upper()[:8])
    task = make_task(cls.org, cls.stack["chair"], status="amended")
    row = make_row(task, cls.stack, lecture_total=30, seminar_total=0, lab_total=30)
    cls.teacher = get_user_model().objects.create_user(f"{slug}-t", first_name="Test", last_name="Müəllim")
    activate_member(cls.org, cls.teacher, "teacher", permissions=TEACHER_PERMS)
    for activity in ("lecture", "lab"):
        TeacherAssignment.objects.create(
            organization=cls.org, row=row, teacher=cls.teacher, activity=activity, hours=30
        )
    cls.course = CourseOffering.objects.create(
        organization=cls.org,
        subject=cls.stack["subject"],
        group=cls.stack["group"],
        period=cls.stack["period"],
        instructor=cls.teacher,
        lesson_hours=60,
    )


class UnplannedKindTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        _lab_world(cls, "kcap1217")
        _lessons(cls, "lecture", 3)
        _lessons(cls, "lab", 3)

    def test_plan_has_lecture_and_lab(self):
        self.assertEqual({"lecture": 30, "lab": 30}, lesson_hours_cap.planned_kind_hours(self.course))

    def test_new_seminar_refused_with_clear_message(self):
        error = lesson_hours_cap.cap_error(self.course, "seminar", 2)
        self.assertIn("«Seminar» dərsi nəzərdə tutulmayıb", error)
        self.assertIn("yalnız «Mühazirə», «Laboratoriya» dərsləri var", error)
        self.assertIn("Dərsin növünü düzgün seçin", error)
        with self.assertRaises(LessonRuleError):
            gradebook.create_lesson(offering=self.course, date=YESTERDAY, kind="seminar", hours=2, allow_past=True)
        self.assertFalse(Lesson.objects.filter(offering=self.course, kind="seminar").exists())

    def test_planned_kinds_still_open(self):
        self.assertEqual("", lesson_hours_cap.cap_error(self.course, "lecture", 2))
        self.assertEqual("", lesson_hours_cap.cap_error(self.course, "lab", 2))

    def test_passive_unplanned_kind_not_checked(self):
        lesson = gradebook.create_lesson(
            offering=self.course, date=YESTERDAY, kind="seminar", hours=2, allow_past=True, passive=True
        )
        self.assertTrue(lesson.is_passive)

    def test_kind_change_into_unplanned_kind_refused(self):
        lecture = Lesson.objects.filter(offering=self.course, kind="lecture").first()
        with self.assertRaises(LessonRuleError) as ctx:
            gradebook.update_lesson(lesson=lecture, kind="seminar", allow_past=True, allow_locked=True)
        self.assertIn("dərsin növünü «Seminar» etmək olmaz", str(ctx.exception))
        # Düzəlişin geri alınması (hours_cap=False) yoxlanmır.
        self.assertTrue(
            gradebook.update_lesson(lesson=lecture, kind="seminar", allow_past=True, allow_locked=True, hours_cap=False)
        )

    def test_existing_unplanned_lesson_can_be_fixed(self):
        _lessons(self, "seminar", 1)
        seminar = Lesson.objects.get(offering=self.course, kind="seminar")
        self.assertTrue(gradebook.update_lesson(lesson=seminar, topic="Mövzu", allow_past=True, allow_locked=True))
        self.assertTrue(gradebook.update_lesson(lesson=seminar, kind="lab", allow_past=True, allow_locked=True))

    def test_modal_marks_unplanned_kind_full(self):
        rows = {row["kind"]: row for row in lesson_hours_cap.modal_budgets(self.course, lesson_hours_cap.KINDS)}
        self.assertTrue(rows["seminar"]["full"])
        self.assertIn("nəzərdə tutulmayıb", rows["seminar"]["text"])
        self.assertFalse(rows["lecture"]["full"])
        self.assertFalse(rows["lab"]["full"])

    def test_switch_off_lifts_unplanned_refusal(self):
        with mock.patch("core.academic_rules.kind_hours_cap_enabled", return_value=False):
            self.assertEqual("", lesson_hours_cap.cap_error(self.course, "seminar", 2))


class LabCountsAsSeminarTests(TestCase):
    """Plan: mühazirə + seminar, lab yox — laboratoriya seminar saatına sayılır (intensiv), bloklanmır."""

    @classmethod
    def setUpTestData(cls):
        _world(cls, "kcap1217b")

    def test_lab_open_when_only_seminar_planned(self):
        self.assertEqual("", lesson_hours_cap.cap_error(self.course, "lab", 2))
        rows = {row["kind"] for row in lesson_hours_cap.modal_budgets(self.course, lesson_hours_cap.KINDS)}
        self.assertNotIn("lab", rows)
