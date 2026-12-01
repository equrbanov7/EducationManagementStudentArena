"""Sahib 2026-12-01 (236 SBİO «Azərbaycan dilində işgüzar və akademik kommunikasiya», jurnal 17fa93a2): bir jurnal,
iki müəllim, hər biri öz alt qrupuna 45 saat praktiki məşğələ (yük: 45 + 45 = 90).

* «Jurnalın müəllim tarixçəsi» zolağı hər baxanda HƏR İKİ cari müəllimi göstərir («Cari jurnal sahibi: Vəfa» yox).
* Müəllimin öz görünüşü — öz payı (45); tam (RİM / kafedra) görünüş — payların cəmi (90), çipdə hər müəllim öz
  keçirdiyi / öz planı ilə.
* Dəyişmir: tək müəllimli jurnal, alt qrupa bölünmüş dərslər (#547), mühazirə / seminar bölgüsü, «+ Yeni dərs»
  jurnal həddi, q/b həddinin məxrəci (``offering.lesson_hours``).
"""

from __future__ import annotations

import datetime

from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.urls import reverse
from django.utils import timezone

from apps.registrar import exam_eligibility, journal_activation
from apps.registrar.journal_extras import journal_teaching_summary
from apps.registrar.journal_shares import journal_scope
from apps.registrar.models import CourseOffering, Enrollment, JournalShare, Lesson
from apps.workload.models import TeacherAssignment
from apps.workload.tests.factories import TEACHER_PERMS, activate_member, make_org, make_row, make_structure, make_task

YESTERDAY = timezone.localdate() - datetime.timedelta(days=1)


def _world(cls, slug, teachers, *, lesson_hours=45):
    """Bir sətir: praktiki məşğələ 45 saat × alt qrup sayı; hər müəllim öz alt qrupunu (``sub_number``) aparır."""
    cls.org = make_org(slug)
    cls.stack = make_structure(cls.org, code=slug.upper()[:8])
    cls.task = make_task(cls.org, cls.stack["chair"], status="amended")
    cls.row = make_row(cls.task, cls.stack, lecture_total=0, seminar_total=45 * len(teachers))
    cls.row.seminar_plan, cls.row.subgroup_count = 45, len(teachers)
    cls.row.save(update_fields=["seminar_plan", "subgroup_count"])
    for number, teacher in enumerate(teachers, start=1):
        activate_member(cls.org, teacher, "teacher", permissions=TEACHER_PERMS)
        TeacherAssignment.objects.create(
            organization=cls.org, row=cls.row, teacher=teacher, activity="seminar", hours=45, sub_number=number
        )
    cls.course = CourseOffering.objects.create(
        organization=cls.org,
        subject=cls.stack["subject"],
        group=cls.stack["group"],
        period=cls.stack["period"],
        instructor=teachers[0],
        lesson_hours=lesson_hours,
    )


def _lessons(cls, instructor, count, **extra):
    for _ in range(count):
        Lesson.objects.create(
            organization=cls.org,
            offering=cls.course,
            kind="seminar",
            instructor=instructor,
            hours=2,
            date=YESTERDAY,
            **extra,
        )


def _students(cls, prefix, count):
    rows = []
    for index in range(count):
        student = get_user_model().objects.create_user(f"{prefix}-{index}", first_name="Tələbə", last_name=str(index))
        activate_member(cls.org, student, "student")
        rows.append(Enrollment.objects.create(organization=cls.org, student=student, offering=cls.course))
    return rows


class JointJournalTeachersTests(TestCase):
    """Vəfa (sahib, 2 tələbə) 16 saat + Solmaz (pay, 3 tələbə) 26 saat + müəllifsiz köhnə 2 saat = 44."""

    @classmethod
    def setUpTestData(cls):
        user = get_user_model().objects.create_user
        cls.vefa = user("joint-v", first_name="Vəfa", last_name="Hüseynzadə")
        cls.solmaz = user("joint-s", first_name="Solmaz", last_name="Məmmədova")
        _world(cls, "joint1201", [cls.vefa, cls.solmaz])
        for teacher, count in ((cls.vefa, 2), (cls.solmaz, 3)):
            share = JournalShare.objects.create(
                organization=cls.org, offering=cls.course, teacher=teacher, kinds=["seminar"]
            )
            share.enrollments.set(_students(cls, f"joint-st-{teacher.pk}", count))
        _lessons(cls, cls.solmaz, 13)  # 26 saat
        _lessons(cls, cls.vefa, 8)  # 16 saat
        _lessons(cls, None, 1)  # 2 saat — köçürülmüş, müəllifi göstərilməyən

    def personal(self, teacher):
        return journal_teaching_summary(self.course, personal_actor=teacher, scope=journal_scope(teacher, self.course))

    def test_teacher_view_keeps_own_share(self):
        for teacher, held in ((self.solmaz, 28), (self.vefa, 18)):
            summary = self.personal(teacher)
            self.assertEqual((45, held, 45 - held), (summary["total"], summary["held_total"], summary["remaining"]))
            self.assertNotIn("shares", summary["kinds"][0])

    def test_full_view_plan_is_the_sum_of_load_shares(self):
        summary = journal_teaching_summary(self.course)
        self.assertEqual((90, 44, 46), (summary["total"], summary["held_total"], summary["remaining"]))
        self.assertFalse(summary["over"])
        seminar = summary["kinds"][0]
        self.assertEqual((44, 90, 2), (seminar["held"], seminar["planned"], seminar["unknown_held"]))
        # Hər müəllimin sayı onun ÖZ başlığı ilə eynidir (müəllifsiz köhnə dərs hər ikisində qalır).
        self.assertEqual(
            [("Vəfa Hüseynzadə", 18, 45), ("Solmaz Məmmədova", 28, 45)],
            [(row["name"], row["held"], row["planned"]) for row in seminar["shares"]],
        )

    def test_joint_teachers_listed_with_own_hours_and_students(self):
        teachers = journal_teaching_summary(self.course)["joint_teachers"]
        self.assertEqual(
            [("Vəfa Hüseynzadə", 45, 2, True), ("Solmaz Məmmədova", 45, 3, False)],
            [(row["name"], row["kinds"][0]["hours"], row["students"], row["is_owner"]) for row in teachers],
        )

    def test_level_journal_is_never_multiplied_by_teachers(self):
        # Səviyyə jurnalı (#547, P-11: 105 — 210 yox): plan səviyyə qrupundandır, müəllim sayına vurulmur.
        self.course.subject.name = "Xarici dil-1 (elementary)"
        summary = journal_teaching_summary(self.course)
        self.assertEqual(([], 45), (summary["joint_teachers"], summary["total"]))

    def test_hours_cap_and_absence_denominator_are_unchanged(self):
        # «+ Yeni dərs» jurnal həddi (RİM / başqasının adına): 44 + 2 > 45 — #544 kimi; öz pay həddi də dəyişmir.
        self.assertNotEqual("", journal_activation.hours_cap_error(self.course, 2))
        self.assertEqual("", journal_activation.hours_cap_error(self.course, 2, teacher=self.solmaz))
        # q/b həddinin məxrəci — tələbənin öz alt qrupunun saatı (offering.lesson_hours), payların cəmi yox.
        self.assertEqual(45, exam_eligibility.lesson_hours_for(self.course))

    def _page(self, user):
        client = Client()
        client.force_login(user)
        response = client.get(reverse("registrar:journal_detail", args=[self.course.pk]))
        self.assertEqual(200, response.status_code)
        return response

    def test_strip_lists_both_teachers_for_each_teacher(self):
        for teacher in (self.solmaz, self.vefa):
            response = self._page(teacher)
            history = response.context["journal_history"]
            self.assertEqual(["Vəfa Hüseynzadə", "Solmaz Məmmədova"], [row["name"] for row in history["teachers"]])
            self.assertContains(response, "data-joint-teachers")
            self.assertContains(response, "Jurnalın müəllimləri")
            self.assertNotContains(response, "Cari jurnal sahibi")
            self.assertEqual(45, response.context["teaching_summary"]["total"])

    def test_full_view_page_shows_sum_and_per_teacher_shares(self):
        admin = get_user_model().objects.create_superuser("joint-admin", "joint-admin@example.com", "x")
        response = self._page(admin)
        summary = response.context["teaching_summary"]
        self.assertEqual((90, 44), (summary["total"], summary["held_total"]))
        self.assertContains(response, "/ 90 saat")
        self.assertContains(response, "Solmaz Məmmədova 28/45")
        self.assertContains(response, "Vəfa Hüseynzadə 18/45")
        self.assertContains(response, "data-joint-teachers")


class SingleTeacherJournalUnchangedTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.teacher = get_user_model().objects.create_user("joint-one", first_name="Tək", last_name="Müəllim")
        cls.old = get_user_model().objects.create_user("joint-old", first_name="Köhnə", last_name="Müəllim")
        _world(cls, "joint1201one", [cls.teacher])
        activate_member(cls.org, cls.old, "teacher", permissions=TEACHER_PERMS)
        _lessons(cls, cls.teacher, 10)
        _lessons(cls, cls.old, 2)  # təhvildən əvvəlki müəllim — cari planı yoxdur

    def test_full_view_and_strip_are_unchanged(self):
        summary = journal_teaching_summary(self.course)
        self.assertEqual((45, 24), (summary["total"], summary["held_total"]))
        self.assertEqual([], summary["joint_teachers"])
        self.assertNotIn("shares", summary["kinds"][0])
        client = Client()
        client.force_login(self.teacher)
        response = client.get(reverse("registrar:journal_detail", args=[self.course.pk]))
        self.assertContains(response, "Cari jurnal sahibi")
        self.assertNotContains(response, "data-joint-teachers")


class SplitSubgroupJournalUnchangedTests(TestCase):
    """Alt qruplara işarələnmiş dərslər (seminar_group): tam görünüş tələbə başınadır — plan ``lesson_hours`` qalır."""

    @classmethod
    def setUpTestData(cls):
        user = get_user_model().objects.create_user
        cls.first = user("joint-split-1", first_name="Birinci", last_name="Müəllim")
        cls.second = user("joint-split-2", first_name="İkinci", last_name="Müəllim")
        _world(cls, "joint1201split", [cls.first, cls.second])
        _lessons(cls, cls.first, 3, seminar_group=1)
        _lessons(cls, cls.second, 2, seminar_group=2)

    def test_split_full_view_keeps_per_student_plan_and_parts(self):
        summary = journal_teaching_summary(self.course)
        self.assertEqual((45, 6), (summary["total"], summary["held_total"]))
        seminar = summary["kinds"][0]
        self.assertNotIn("shares", seminar)
        self.assertEqual([6, 4], [part["held"] for part in seminar["parts"]])

    def test_single_teacher_split_has_no_joint_teachers(self):
        TeacherAssignment.objects.filter(row=self.row, teacher=self.second).delete()
        summary = journal_teaching_summary(self.course)
        self.assertEqual([], summary["joint_teachers"])
        self.assertEqual(45, summary["total"])


class LectureSeminarSplitUnchangedTests(TestCase):
    """Mühazirə bir müəllimin, seminar digərinin (növ bölüşülmür) — ortaq jurnal deyil, başlıq dəyişmir."""

    @classmethod
    def setUpTestData(cls):
        user = get_user_model().objects.create_user
        cls.lecturer = user("joint-ls-l", first_name="Mühazirəçi", last_name="M")
        cls.seminarist = user("joint-ls-s", first_name="Seminarçı", last_name="S")
        cls.org = make_org("joint1201ls")
        cls.stack = make_structure(cls.org, code="JLS")
        task = make_task(cls.org, cls.stack["chair"], status="amended")
        row = make_row(task, cls.stack, lecture_total=30, seminar_total=30)
        for teacher, kind in ((cls.lecturer, "lecture"), (cls.seminarist, "seminar")):
            activate_member(cls.org, teacher, "teacher", permissions=TEACHER_PERMS)
            TeacherAssignment.objects.create(organization=cls.org, row=row, teacher=teacher, activity=kind, hours=30)
        cls.course = CourseOffering.objects.create(
            organization=cls.org,
            subject=cls.stack["subject"],
            group=cls.stack["group"],
            period=cls.stack["period"],
            instructor=cls.lecturer,
            lesson_hours=60,
        )
        JournalShare.objects.create(
            organization=cls.org, offering=cls.course, teacher=cls.seminarist, kinds=["seminar"]
        )
        _lessons(cls, cls.seminarist, 2)

    def test_not_a_joint_journal(self):
        summary = journal_teaching_summary(self.course)
        self.assertEqual([], summary["joint_teachers"])
        self.assertEqual(60, summary["total"])
