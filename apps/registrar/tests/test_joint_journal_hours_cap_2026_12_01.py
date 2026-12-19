"""MR-000981 (2026-12-01, 236 SBİO / 236 KE): iki müəllim bir jurnalda öz paylarını (45 + 45) keçir.

«+ Yeni dərs» saat həddi jurnalın BÜTÜN dərslərini bir plana (45) sayırdı — «44 / 45» olanda müəllim öz payında
26 / 45 olsa da yeni dərs aça bilmirdi. İndi həmkarlı jurnalda müəllimin yalnız ÖZ dərsləri (dərsin müəllimi üzrə)
onun öz payına sayılır; tək müəllimli jurnalda və RİM yolunda (``teacher=None``) davranış dəyişmir.
"""

from __future__ import annotations

import datetime

from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.urls import reverse
from django.utils import timezone

from apps.registrar import journal_activation
from apps.registrar.journal_teaching_heading import own_share_cap, self_teacher
from apps.registrar.models import CourseOffering, JournalShare, Lesson
from apps.workload.models import TeacherAssignment
from apps.workload.tests.factories import TEACHER_PERMS, activate_member, make_org, make_row, make_structure, make_task


def _world(cls, slug, teachers):
    cls.org = make_org(slug)
    cls.stack = make_structure(cls.org, code=slug.upper()[:8])
    cls.task = make_task(cls.org, cls.stack["chair"], status="amended")
    cls.row = make_row(cls.task, cls.stack, lecture_total=0, seminar_total=45 * len(teachers))
    for teacher in teachers:
        activate_member(cls.org, teacher, "teacher", permissions=TEACHER_PERMS)
        TeacherAssignment.objects.create(
            organization=cls.org, row=cls.row, teacher=teacher, activity="seminar", hours=45
        )
    cls.course = CourseOffering.objects.create(
        organization=cls.org,
        subject=cls.stack["subject"],
        group=cls.stack["group"],
        period=cls.stack["period"],
        instructor=teachers[0],
        lesson_hours=45,
    )


def _lessons(cls, instructor, count):
    for _ in range(count):
        Lesson.objects.create(
            organization=cls.org,
            offering=cls.course,
            kind="seminar",
            instructor=instructor,
            hours=2,
            date=timezone.localdate() - datetime.timedelta(days=1),
        )


class JointJournalHoursCapTests(TestCase):
    """İki müəllim, bir jurnal, alt qrupsuz dərslər: 26 + 18 = 44 / 45 (jurnal), hər müəllimin öz payı 45."""

    @classmethod
    def setUpTestData(cls):
        user = get_user_model().objects.create_user
        cls.solmaz = user("cap981-s", first_name="Solmaz", last_name="Məmmədova")
        cls.other = user("cap981-o", first_name="Həmkar", last_name="Müəllim")
        _world(cls, "cap981", [cls.other, cls.solmaz])
        _lessons(cls, cls.solmaz, 13)  # 26 saat
        _lessons(cls, cls.other, 9)  # 18 saat

    def test_journal_wide_cap_is_unchanged_without_teacher(self):
        # RİM / başqasının adına açılan dərs: jurnalın ümumi həddi (44 + 2 > 45).
        self.assertNotEqual("", journal_activation.hours_cap_error(self.course, 2))

    def test_each_teacher_is_capped_by_own_share(self):
        self.assertEqual("", journal_activation.hours_cap_error(self.course, 2, teacher=self.solmaz))
        self.assertEqual("", journal_activation.hours_cap_error(self.course, 2, teacher=self.other))
        own = own_share_cap(self.course, self.solmaz)
        self.assertEqual((45, 26, 19), (own["total"], own["scheduled_total"], own["remaining"]))

    def test_own_share_exhausted_blocks_only_that_teacher(self):
        _lessons(self, self.solmaz, 9)  # Solmaz: 26 + 18 = 44 / 45
        error = journal_activation.hours_cap_error(self.course, 2, teacher=self.solmaz)
        self.assertIn("45", error)
        self.assertIn("44", error)
        self.assertEqual("", journal_activation.hours_cap_error(self.course, 1, teacher=self.solmaz))
        self.assertEqual("", journal_activation.hours_cap_error(self.course, 2, teacher=self.other))

    def test_check_manual_lesson_passes_teacher_through(self):
        kwargs = {"date": timezone.localdate(), "start_time": "13:35", "hours": 2, "raw_reason": ""}
        self.assertNotEqual("", journal_activation.check_manual_lesson(self.course, **kwargs)[1])
        self.assertEqual("", journal_activation.check_manual_lesson(self.course, teacher=self.solmaz, **kwargs)[1])

    def test_self_teacher_only_for_own_lesson(self):
        self.assertEqual(self.solmaz, self_teacher(self.solmaz, self.solmaz))
        self.assertIsNone(self_teacher(self.other, self.solmaz))
        self.assertIsNone(self_teacher(None, self.solmaz))

    def test_teacher_without_plan_falls_back_to_journal_cap(self):
        stranger = get_user_model().objects.create_user("cap981-x")
        self.assertIsNone(own_share_cap(self.course, stranger))
        self.assertNotEqual("", journal_activation.hours_cap_error(self.course, 2, teacher=stranger))

    def _add_lesson(self, user, instructor=""):
        client = Client()
        client.force_login(user)
        return client.post(
            reverse("registrar:journal_detail", args=[self.course.pk]),
            {
                "action": "add_lesson",
                "lesson_topic": "Mövzu",
                "lesson_date": timezone.localdate().isoformat(),
                "lesson_kind": "seminar",
                "lesson_hours": "2",
                "lesson_time": "13:35|15:05",
                "lesson_instructor": instructor,
            },
        )

    def _created(self):
        return list(
            Lesson.objects.filter(offering=self.course, date=timezone.localdate()).values_list(
                "instructor_id", flat=True
            )
        )

    def test_add_lesson_view_owner_uses_own_share(self):
        # Jurnal sahibi (həmkar, 18 / 45): boş müəllim sahəsi = sahib — jurnal 44 / 45 olsa da dərs açılır.
        self.assertEqual(302, self._add_lesson(self.other).status_code)
        self.assertEqual([self.other.pk], self._created())

    def test_add_lesson_view_share_holder_uses_own_share(self):
        # Solmaz (pay sahibi, 26 / 45) — MR-000981-in özü.
        JournalShare.objects.create(organization=self.org, offering=self.course, teacher=self.solmaz, kinds=["seminar"])
        self.assertEqual(302, self._add_lesson(self.solmaz, str(self.solmaz.pk)).status_code)
        self.assertEqual([self.solmaz.pk], self._created())


class SingleTeacherHoursCapTests(TestCase):
    """Tək müəllimli jurnal: öz payı yolu işə düşmür — hədd əvvəlki kimi jurnalın bütün dərsləridir."""

    @classmethod
    def setUpTestData(cls):
        cls.teacher = get_user_model().objects.create_user("cap981-single", first_name="Tək", last_name="Müəllim")
        _world(cls, "cap981one", [cls.teacher])
        _lessons(cls, cls.teacher, 22)  # 44 / 45

    def test_single_teacher_cap_is_unchanged(self):
        self.assertIsNone(own_share_cap(self.course, self.teacher))
        expected = journal_activation.hours_cap_error(self.course, 2)
        self.assertNotEqual("", expected)
        self.assertEqual(expected, journal_activation.hours_cap_error(self.course, 2, teacher=self.teacher))
        self.assertEqual("", journal_activation.hours_cap_error(self.course, 1, teacher=self.teacher))
