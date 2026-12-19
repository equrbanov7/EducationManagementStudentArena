"""Sahib 2026-12-11: növ üzrə fənnin saatı dolubsa yeni dərs yoxdur; balı olan dərs mühazirəyə çevrilmir (MR-1411).

Fənn: mühazirə 30 + seminar 30 (bir qrup). Seminar 30 / 30 yazılıb → yeni seminar (müəllim, RİM, «Aktivləşdir», növ
dəyişikliyi, saat artımı, passivdən qayıdış) bloklanır, mühazirə açıqdır; «Passiv» dərs və avto-doldurma həddə düşmür;
plandan artıq köhnə dərslərin mövzu düzəlişi keçir; planı olmayan jurnalda hədd yoxdur.
"""

from __future__ import annotations

import datetime
from unittest import mock

from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.urls import reverse
from django.utils import timezone

from apps.registrar import gradebook, lesson_hours_cap
from apps.registrar.gradebook import LessonRuleError
from apps.registrar.models import CourseOffering, Enrollment, Lesson, LessonMark
from apps.workload.models import TeacherAssignment
from apps.workload.tests.factories import TEACHER_PERMS, activate_member, make_org, make_row, make_structure, make_task

YESTERDAY = timezone.localdate() - datetime.timedelta(days=1)


def _world(cls, slug, *, seminar=30, lecture=30):
    cls.org = make_org(slug)
    cls.stack = make_structure(cls.org, code=slug.upper()[:8])
    cls.task = make_task(cls.org, cls.stack["chair"], status="amended")
    cls.row = make_row(cls.task, cls.stack, lecture_total=lecture, seminar_total=seminar)
    cls.teacher = get_user_model().objects.create_user(f"{slug}-t", first_name="Test", last_name="Müəllim")
    activate_member(cls.org, cls.teacher, "teacher", permissions=TEACHER_PERMS)
    if seminar:
        TeacherAssignment.objects.create(
            organization=cls.org, row=cls.row, teacher=cls.teacher, activity="seminar", hours=seminar
        )
    cls.course = CourseOffering.objects.create(
        organization=cls.org,
        subject=cls.stack["subject"],
        group=cls.stack["group"],
        period=cls.stack["period"],
        instructor=cls.teacher,
        lesson_hours=lecture + seminar,
    )


def _lessons(cls, kind, count, *, hours=2, passive=False):
    # bulk_create — TestCase-də ``Lesson.save()`` köhnə on_commit tətiyi saxlayır (avto-doldurma qeydi).
    Lesson.objects.bulk_create(
        [
            Lesson(
                organization=cls.org,
                offering=cls.course,
                kind=kind,
                instructor=cls.teacher,
                hours=hours,
                date=YESTERDAY - datetime.timedelta(days=i),
                is_passive=passive,
            )
            for i in range(count)
        ]
    )


class KindCapTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        _world(cls, "kcap1211")
        _lessons(cls, "seminar", 15)  # 30 / 30
        _lessons(cls, "lecture", 5)  # 10 / 30

    def test_plan_is_per_kind_one_group(self):
        self.assertEqual({"lecture": 30, "seminar": 30}, lesson_hours_cap.planned_kind_hours(self.course))

    def test_full_seminar_blocks_with_clear_message(self):
        error = lesson_hours_cap.cap_error(self.course, "seminar", 2)
        self.assertIn("30 saat nəzərdə tutulub", error)
        self.assertIn("15 dərs × 2 saat", error)
        self.assertIn("hamısı artıq jurnala yazılıb", error)
        self.assertIn("düzəldin və ya silin", error)
        self.assertEqual("", lesson_hours_cap.cap_error(self.course, "lecture", 2))

    def test_create_lesson_service_gate_blocks_everyone(self):
        with self.assertRaises(LessonRuleError):
            gradebook.create_lesson(offering=self.course, date=YESTERDAY, kind="seminar", hours=2, allow_past=True)
        lesson = gradebook.create_lesson(offering=self.course, date=YESTERDAY, kind="lecture", hours=2, allow_past=True)
        self.assertEqual("lecture", lesson.kind)

    def test_passive_lesson_is_not_capped(self):
        lesson = gradebook.create_lesson(
            offering=self.course, date=YESTERDAY, kind="seminar", hours=2, allow_past=True, passive=True
        )
        self.assertTrue(lesson.is_passive)

    def test_kind_change_into_full_kind_blocked_but_topic_edit_passes(self):
        lecture = Lesson.objects.filter(offering=self.course, kind="lecture").first()
        with self.assertRaises(LessonRuleError) as ctx:
            gradebook.update_lesson(lesson=lecture, kind="seminar", allow_past=True, allow_locked=True)
        self.assertIn("növünü və ya saatını", str(ctx.exception))
        lecture.refresh_from_db()
        self.assertEqual("lecture", lecture.kind)
        seminar = Lesson.objects.filter(offering=self.course, kind="seminar").first()
        self.assertTrue(gradebook.update_lesson(lesson=seminar, topic="Düzəliş", allow_past=True, allow_locked=True))

    def test_correction_reversal_restores_kind_without_cap(self):
        # Düzəlişin geri alınması (``hours_cap=False``) əvvəlki vəziyyəti bərpa edir — seminar 30 / 30 olsa da.
        lecture = Lesson.objects.filter(offering=self.course, kind="lecture").first()
        self.assertTrue(
            gradebook.update_lesson(lesson=lecture, kind="seminar", allow_past=True, allow_locked=True, hours_cap=False)
        )

    def test_passive_back_to_regular_is_capped(self):
        _lessons(self, "seminar", 1, passive=True)
        passive = Lesson.objects.get(offering=self.course, is_passive=True)
        with self.assertRaises(LessonRuleError):
            gradebook.update_lesson(lesson=passive, passive=False, allow_past=True, allow_locked=True)

    def test_modal_budget_text(self):
        rows = {row["kind"]: row for row in lesson_hours_cap.modal_budgets(self.course, ("lecture", "seminar", "lab"))}
        self.assertNotIn("lab", rows)
        self.assertTrue(rows["seminar"]["full"])
        self.assertIn("30 / 30", rows["seminar"]["text"])
        self.assertFalse(rows["lecture"]["full"])
        self.assertIn("10 / 30 saat keçilib — qalan 20 saat (10 dərs)", rows["lecture"]["text"])

    def test_switch_off_removes_kind_cap(self):
        with mock.patch("core.academic_rules.kind_hours_cap_enabled", return_value=False):
            self.assertEqual("", lesson_hours_cap.cap_error(self.course, "seminar", 2))
            self.assertEqual([], lesson_hours_cap.modal_budgets(self.course, ("seminar",)))

    def test_teacher_modal_post_shows_kind_message(self):
        client = Client()
        client.force_login(self.teacher)
        response = client.post(
            reverse("registrar:journal_detail", args=[self.course.pk]),
            {
                "action": "add_lesson",
                "lesson_topic": "Mövzu",
                "lesson_date": timezone.localdate().isoformat(),
                "lesson_kind": "seminar",
                "lesson_hours": "2",
                "lesson_time": "13:35|15:05",
            },
            follow=True,
        )
        self.assertFalse(Lesson.objects.filter(offering=self.course, date=timezone.localdate()).exists())
        texts = [str(m) for m in response.context["messages"]] if response.context else []
        self.assertTrue(any("30 saat nəzərdə tutulub" in text for text in texts), texts)
        # Modalda növ göstəricisi (seminar doludur — xəbərdarlıq üslubu) və onu idarə edən xarici skript.
        self.assertContains(response, 'data-jd-kind-budget="seminar"')
        self.assertContains(response, "journal_lesson_kind_budget.js")


class PartialAndOverTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        _world(cls, "kcap1211b")
        _lessons(cls, "seminar", 14)  # 28 / 30
        _lessons(cls, "seminar", 1, hours=1)  # 29 / 30
        _lessons(cls, "lecture", 17)  # 34 / 30 — keçmiş artıq

    def test_one_hour_left_allows_one_hour_lesson_only(self):
        self.assertEqual("", lesson_hours_cap.cap_error(self.course, "seminar", 1))
        error = lesson_hours_cap.cap_error(self.course, "seminar", 2)
        self.assertIn("yalnız 1 saat qalıb", error)

    def test_past_excess_is_kept_but_no_new_lecture(self):
        error = lesson_hours_cap.cap_error(self.course, "lecture", 1)
        self.assertIn("plandan 4 saat çox", error)
        lecture = Lesson.objects.filter(offering=self.course, kind="lecture").first()
        self.assertTrue(gradebook.update_lesson(lesson=lecture, topic="Mövzu", allow_past=True, allow_locked=True))
        # Saatı azaltmaq (2 → 1) artım deyil — keçir.
        self.assertTrue(gradebook.update_lesson(lesson=lecture, hours=1, allow_past=True, allow_locked=True))


class NoPlanTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        _world(cls, "kcap1211c", seminar=0, lecture=0)
        _lessons(cls, "seminar", 20)

    def test_no_plan_no_block(self):
        self.assertEqual({}, lesson_hours_cap.planned_kind_hours(self.course))
        self.assertEqual("", lesson_hours_cap.cap_error(self.course, "seminar", 2))
        self.assertEqual([], lesson_hours_cap.modal_budgets(self.course, ("seminar",)))


class ScoredKindChangeTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        _world(cls, "kcap1211d")
        _lessons(cls, "seminar", 2)
        student = get_user_model().objects.create_user("kcap1211d-s")
        activate_member(cls.org, student, "student")
        cls.enrollment = Enrollment.objects.create(organization=cls.org, offering=cls.course, student=student)
        cls.scored, cls.plain = list(Lesson.objects.filter(offering=cls.course).order_by("date"))
        LessonMark.objects.create(
            organization=cls.org, lesson=cls.scored, enrollment=cls.enrollment, status="present", score=8
        )
        LessonMark.objects.create(organization=cls.org, lesson=cls.plain, enrollment=cls.enrollment, status="present")

    def test_scored_seminar_cannot_become_lecture_even_for_rim(self):
        with self.assertRaises(LessonRuleError) as ctx:
            gradebook.update_lesson(
                lesson=self.scored, kind="lecture", allow_past=True, allow_locked=True, full_edit=True
            )
        self.assertIn("Bu dərsə artıq bal yazılıb (1 tələbə)", str(ctx.exception))
        self.assertIn("mühazirəyə çevirmək olmaz", str(ctx.exception))
        self.scored.refresh_from_db()
        self.assertEqual("seminar", self.scored.kind)

    def test_seminar_without_scores_can_become_lecture(self):
        self.assertTrue(gradebook.update_lesson(lesson=self.plain, kind="lecture", allow_past=True, allow_locked=True))


class CoTeacherJournalTests(TestCase):
    """MR-000981 tipli jurnal: fənnin seminarı 45 saat (bir qrup), iki müəllim hər biri öz 45 saatlıq payını alt
    qrupsuz keçir — jurnalda cəmi 70 saat. Hədd DƏRSİN müəlliminin payı üzrədir, əməli kimin etdiyindən asılı deyil."""

    @classmethod
    def setUpTestData(cls):
        cls.org = make_org("kcap1211e")
        cls.stack = make_structure(cls.org, code="KCAP1211E")
        task = make_task(cls.org, cls.stack["chair"], status="amended")
        row = make_row(task, cls.stack, lecture_total=0, seminar_total=90)
        row.official_seminar_hours = 45
        row.save(update_fields=["official_seminar_hours"])
        user = get_user_model().objects.create_user
        cls.first = user("kcap1211e-a", first_name="Birinci", last_name="Müəllim")
        cls.second = user("kcap1211e-b", first_name="İkinci", last_name="Müəllim")
        for teacher in (cls.first, cls.second):
            activate_member(cls.org, teacher, "teacher", permissions=TEACHER_PERMS)
            TeacherAssignment.objects.create(
                organization=cls.org, row=row, teacher=teacher, activity="seminar", hours=45
            )
        cls.course = CourseOffering.objects.create(
            organization=cls.org,
            subject=cls.stack["subject"],
            group=cls.stack["group"],
            period=cls.stack["period"],
            instructor=cls.first,
            lesson_hours=45,
        )
        for teacher, count in ((cls.first, 22), (cls.second, 13)):  # 44 + 26 = 70 saat
            Lesson.objects.bulk_create(
                [
                    Lesson(
                        organization=cls.org,
                        offering=cls.course,
                        kind="seminar",
                        instructor=teacher,
                        hours=2,
                        date=YESTERDAY - datetime.timedelta(days=i),
                    )
                    for i in range(count)
                ]
            )
        Lesson.objects.create(
            organization=cls.org, offering=cls.course, kind="lecture", instructor=cls.second, hours=2, date=YESTERDAY
        )

    def test_rim_correction_of_second_teachers_lesson_uses_their_share(self):
        lecture = Lesson.objects.get(offering=self.course, kind="lecture")
        # RİM düzəlişi (allow_past, aktor yoxdur): İkinci müəllimin payı 26 + 2 = 28 / 45 — keçir.
        self.assertTrue(gradebook.update_lesson(lesson=lecture, kind="seminar", allow_past=True, allow_locked=True))

    def test_first_teacher_new_lesson_capped_by_own_share(self):
        with self.assertRaises(LessonRuleError):  # 44 + 2 = 46 / 45
            gradebook.create_lesson(
                offering=self.course, date=YESTERDAY, kind="seminar", hours=2, instructor=self.first, allow_past=True
            )
        lesson = gradebook.create_lesson(
            offering=self.course, date=YESTERDAY, kind="seminar", hours=1, instructor=self.first, allow_past=True
        )
        self.assertEqual(1, lesson.hours)


class ActivationSlotTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        _world(cls, "kcap1211f")
        _lessons(cls, "seminar", 15)

    def test_slot_error_explains_kind_cap_first(self):
        slot = mock.Mock(kind="seminar")
        with (
            mock.patch("apps.registrar.journal_activation.lesson_hours_for_slot", return_value=2),
            mock.patch("apps.registrar.journal_activation.slot_kind", return_value="seminar"),
        ):
            error = lesson_hours_cap.slot_error(self.course, slot, self.teacher)
        self.assertIn("30 saat nəzərdə tutulub", error)
