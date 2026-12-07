"""Sahib 2026-12-07: «intensivlərdə boş göstərir» — /jurnal/ siyahısının «DƏRS TİPİ» sütunu intensiv kursda «—» idi.

İntensiv açılış qrupsuzdur (``group=None``); planlaşdırılmış növlər yalnız qrupu olan açılış üçün oxunurdu. İndi
intensiv kursun növləri ÖZ yük sətrindən (``intensive_offering``) gəlir — adi qrupun sətrindən (lab) heç nə alınmır.
"""

from datetime import date

from django.test import RequestFactory, TestCase

from apps.registrar import journal_window
from apps.registrar.journal_list_query import apply_kind_filter
from apps.registrar.models import CourseOffering, Lesson
from apps.registrar.models.offering_format import CourseFormat
from apps.registrar.page_contexts import attach_kind_labels
from apps.workload.constants import RowKind, TaskStatus
from apps.workload.models import TeachingTaskRow
from apps.workload.tests.factories import make_org, make_row, make_structure, make_task


class IntensiveKindChipsTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.org = make_org("intensive-kind-chips")
        cls.stack = make_structure(cls.org, code="IKC")
        cls.task = make_task(cls.org, cls.stack["chair"], status=TaskStatus.DISTRIBUTED)
        make_row(cls.task, cls.stack, lecture_total=30, seminar_total=15, lab_total=15)  # adi qrupun sətri (lab var)
        cls.intensive = CourseOffering.objects.create(
            organization=cls.org,
            subject=cls.stack["subject"],
            period=cls.stack["period"],
            course_format=CourseFormat.INTENSIVE,
            starts_on=date(2026, 11, 17),
            ends_on=date(2027, 1, 31),
            lesson_hours=25,
        )
        TeachingTaskRow.objects.create(
            organization=cls.org,
            task=cls.task,
            season="fall",
            period=cls.stack["period"],
            subject=cls.stack["subject"],
            row_kind=RowKind.INTENSIVE,
            lecture_plan=16,
            lecture_total=16,
            seminar_plan=9,
            seminar_total=9,
            total_hours=25,
            intensive_offering=cls.intensive,
        )

    def test_list_chips_come_from_the_intensive_own_row(self):
        self.assertFalse(Lesson.objects.filter(offering=self.intensive).exists())
        attach_kind_labels([self.intensive])
        self.assertEqual(self.intensive.slot_kinds, ["lecture", "seminar"])  # adi qrupun lab-ı alınmır
        self.assertEqual(self.intensive.kind_label.count("·"), 1)

    def test_journal_header_and_kind_parameter_follow_the_same_plan(self):
        self.assertEqual(
            [tab["value"] for tab in journal_window.kind_tabs(self.intensive, "")], ["", "lecture", "seminar"]
        )
        request = RequestFactory().get("/jurnal/", {"kind": "seminar"})
        self.assertEqual(journal_window.resolve_request_kind(request, self.intensive), "seminar")
        lab = RequestFactory().get("/jurnal/", {"kind": "lab"})
        self.assertEqual(journal_window.resolve_request_kind(lab, self.intensive), "")

    def test_kind_filter_finds_the_intensive_only_for_its_own_kinds(self):
        only = CourseOffering.objects.filter(pk=self.intensive.pk)
        self.assertTrue(apply_kind_filter(only, "lecture").exists())
        self.assertTrue(apply_kind_filter(only, "seminar").exists())
        self.assertFalse(apply_kind_filter(only, "lab").exists())

    def test_groupless_regular_offering_still_shows_nothing(self):
        groupless = CourseOffering.objects.create(
            organization=self.org, subject=self.stack["subject"], period=self.stack["period"]
        )
        attach_kind_labels([groupless])
        self.assertEqual(groupless.slot_kinds, [])
        self.assertEqual(groupless.kind_label, "")
        self.assertFalse(apply_kind_filter(CourseOffering.objects.filter(pk=groupless.pk), "lecture").exists())

    def test_cancelled_load_leaves_the_dash(self):
        self.task.status = TaskStatus.CANCELLED
        self.task.save(update_fields=["status"])
        attach_kind_labels([self.intensive])
        self.assertEqual(self.intensive.kind_label, "")
        self.assertFalse(apply_kind_filter(CourseOffering.objects.filter(pk=self.intensive.pk), "lecture").exists())
