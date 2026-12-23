"""Sahib 2026-12-24: «yeni dərs»də müəllim yalnız fənnin öz dərs növlərini görür və yaza bilir.

Mühazirə + seminar → ikisi; yalnız seminar → yalnız seminar; plan yoxdursa hamısı; RİM hamısını görür; köhnə səhv
növlü dərsin mövzusu düzəldilir."""

from __future__ import annotations

import datetime
from unittest import mock

from django.test import Client, TestCase
from django.urls import reverse
from django.utils import timezone

from apps.registrar import lesson_kind_options
from apps.registrar.models import JournalShare, Lesson, ScheduleSlot

from .test_lesson_kind_hours_cap_2026_12_11 import _lessons, _world


class _Base(TestCase):
    __test__ = False

    def _open(self):
        client = Client()
        client.force_login(self.teacher)
        response = client.get(reverse("registrar:journal_detail", args=[self.course.pk]))
        self.assertEqual(200, response.status_code)
        return response

    def _add(self, kind):
        client = Client()
        client.force_login(self.teacher)
        response = client.post(
            reverse("registrar:journal_detail", args=[self.course.pk]),
            {
                "action": "add_lesson",
                "lesson_topic": "Mövzu",
                "lesson_date": timezone.localdate().isoformat(),
                "lesson_kind": kind,
                "lesson_hours": "2",
                "lesson_time": "13:35|15:05",
            },
            follow=True,
        )
        return [str(message) for message in response.context["messages"]]

    def _kinds(self, response):
        return [value for value, _label in response.context["lesson_kinds"]]


class SeminarOnlyTests(_Base):
    __test__ = True

    @classmethod
    def setUpTestData(cls):
        _world(cls, "kindonly", lecture=0)

    def test_modal_offers_only_seminar(self):
        response = self._open()
        self.assertEqual(["seminar"], self._kinds(response))
        self.assertEqual("seminar", response.context["default_lesson_kind"])
        self.assertContains(response, '<option value="lecture" hidden data-jd-kind-legacy>')

    def test_server_refuses_lecture_with_clear_text(self):
        texts = self._add("lecture")
        self.assertFalse(Lesson.objects.filter(offering=self.course).exists())
        self.assertTrue(any("nəzərdə tutulmayıb" in text for text in texts), texts)

    def test_wrong_old_lesson_is_not_evidence_and_prefill_stays_seminar(self):
        _lessons(self, "lecture", 1)
        response = self._open()
        self.assertEqual(["seminar"], self._kinds(response))
        self.assertEqual("seminar", response.context["lesson_prefill"]["kind"])

    def test_edit_keeps_old_kind_but_does_not_switch_to_unplanned(self):
        _lessons(self, "lecture", 1)
        self.assertEqual("", lesson_kind_options.post_error(self.course, "lecture", corrector=False, current="lecture"))
        self.assertIn(
            "nəzərdə tutulmayıb",
            lesson_kind_options.post_error(self.course, "lecture", corrector=False, current="seminar"),
        )

    def test_rim_sees_and_writes_every_kind(self):
        context = {"lesson_kinds": [("lecture", "M"), ("seminar", "S"), ("lab", "L")]}
        lesson_kind_options.restrict_context(context, self.course, corrector=True)
        self.assertEqual(3, len(context["lesson_kinds"]))
        self.assertEqual("", lesson_kind_options.post_error(self.course, "lecture", corrector=True))

    def test_schedule_and_share_kinds_stay_available(self):
        ScheduleSlot.objects.create(
            organization=self.org,
            offering=self.course,
            kind="lab",
            weekday=1,
            start_time=datetime.time(10, 10),
            end_time=datetime.time(11, 40),
        )
        self.assertEqual(("seminar", "lab"), lesson_kind_options.subject_kinds(self.course))
        with mock.patch("apps.registrar.journal_shares.active_shares", return_value=[JournalShare(kinds=["lecture"])]):
            self.assertEqual(("lecture", "seminar", "lab"), lesson_kind_options.subject_kinds(self.course))


class LectureAndSeminarTests(_Base):
    __test__ = True

    @classmethod
    def setUpTestData(cls):
        _world(cls, "kindtwo")

    def test_modal_offers_both_and_both_are_written(self):
        response = self._open()
        self.assertEqual(["lecture", "seminar"], self._kinds(response))
        self._add("lecture")
        self.assertTrue(Lesson.objects.filter(offering=self.course, kind="lecture").exists())

    def test_lab_is_refused(self):
        self._add("lab")
        self.assertFalse(Lesson.objects.filter(offering=self.course).exists())


class NoPlanTests(_Base):
    __test__ = True

    @classmethod
    def setUpTestData(cls):
        _world(cls, "kindnone")

    def test_without_plan_every_kind_is_offered(self):
        with mock.patch("apps.registrar.lesson_kind_options.planned_kind_hours", return_value={}):
            self.assertIsNone(lesson_kind_options.subject_kinds(self.course))
            self.assertEqual(3, len(self._kinds(self._open())))
