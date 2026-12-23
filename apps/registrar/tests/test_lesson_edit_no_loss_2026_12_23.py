"""Dərs redaktə pəncərəsi — köhnə vərəq başqasının yazdığını əvəz etmir (sahib 2026-12-23).

Pəncərə dərsin bütün sahələrini göndərir; ``lesson_seen`` açılanda görünən dəyərlərdir. Toxunulmamış sahə bazadakı kimi
qalır, eyni sahə başqa vərəqdə dəyişibsə heç nə yazılmır və səbəb deyilir, mövzu dəyişikliyi tarixçəyə düşür.
"""

from __future__ import annotations

import datetime
import json

from django.contrib.messages import get_messages
from django.urls import reverse

from apps.audit.models import AuditLog
from apps.registrar import gradebook
from apps.registrar.models import Lesson, LessonCorrection, LessonKind
from apps.registrar.tests.test_documented_change_gates import _JournalGateSetup, _pdf
from core import form_drafts
from core.rls import bypass_rls

DRAFT = {form_drafts.FIELD: "draft-0001x"}


def _levels(response) -> dict:
    out = {}
    for message in get_messages(response.wsgi_request)._queued_messages:
        out.setdefault(message.level_tag, []).append(str(message))
    return out


class LessonEditNoLossTest(_JournalGateSetup):
    def setUp(self):
        super().setUp()
        self.client_ = self._client(self.ikt_teacher)
        self.lesson = self._lesson(kind=LessonKind.LECTURE)
        with bypass_rls():
            Lesson.objects.filter(pk=self.lesson.pk).update(
                topic="Köhnə mövzu", start_time=datetime.time(8, 30), end_time=datetime.time(10, 0)
            )
        self.url = reverse("registrar:journal_lesson_action", args=[self.offering.pk, self.lesson.pk])

    def _open(self):
        """Pəncərənin açılışı: bütün sahələr + gördüyü dəyərlər (journal_grid_lesson_modal.js)."""
        with bypass_rls():
            lesson = Lesson.objects.get(pk=self.lesson.pk)
        time = f"{lesson.start_time:%H:%M}|{lesson.end_time:%H:%M}" if lesson.start_time else ""
        teacher = str(lesson.instructor_id or "")
        hours = f"{'p' if lesson.is_passive else ''}{lesson.hours}"
        seen = {
            "topic": lesson.topic,
            "date": lesson.date.isoformat(),
            "time": time,
            "kind": lesson.kind,
            "hours": hours,
            "instructor": teacher,
            "room": str(lesson.room_id or ""),
            "lab_group": "",
            "seminar_group": "",
        }
        return {
            "action": "update_lesson",
            "lesson_topic": "",
            "lesson_topic_custom": lesson.topic,
            "lesson_date": lesson.date.isoformat(),
            "lesson_time": time,
            "lesson_kind": lesson.kind,
            "lesson_hours": hours,
            "lesson_instructor": teacher or str(self.offering.instructor_id),
            "lesson_room": str(lesson.room_id or ""),
            "lesson_seen": json.dumps(seen),
        }

    def _post(self, form, **changes):
        return self.client_.post(self.url, {**form, **changes})

    def _fresh(self):
        with bypass_rls():
            return Lesson.objects.get(pk=self.lesson.pk)

    def test_stale_page_changing_only_time_keeps_the_new_topic(self):
        page_a, page_b = self._open(), self._open()
        self.assertIn("success", _levels(self._post(page_a, lesson_topic_custom="Yeni mövzu")))
        response = self._post(page_b, lesson_time="10:10|11:40", **DRAFT)
        lesson = self._fresh()
        self.assertEqual(lesson.topic, "Yeni mövzu")
        self.assertEqual(lesson.start_time, datetime.time(10, 10))
        self.assertIn("success", _levels(response))
        self.assertEqual(self.client_.session[form_drafts.SESSION_KEY], [DRAFT[form_drafts.FIELD]])

    def test_stale_page_changing_only_topic_keeps_other_fields(self):
        page_a, page_b = self._open(), self._open()
        self._post(page_a, lesson_time="10:10|11:40", lesson_hours="1", lesson_kind=LessonKind.SEMINAR)
        self._post(page_b, lesson_topic_custom="Yeni mövzu")
        lesson = self._fresh()
        self.assertEqual((lesson.topic, lesson.hours, lesson.kind), ("Yeni mövzu", 1, LessonKind.SEMINAR))
        self.assertEqual(lesson.start_time, datetime.time(10, 10))

    def test_same_field_changed_elsewhere_is_refused_with_the_current_value(self):
        page_a, page_b = self._open(), self._open()
        self._post(page_a, lesson_topic_custom="Birinci mövzu")
        response = self._post(page_b, lesson_topic_custom="İkinci mövzu", lesson_time="10:10|11:40", **DRAFT)
        lesson = self._fresh()
        self.assertEqual((lesson.topic, lesson.start_time), ("Birinci mövzu", datetime.time(8, 30)))
        levels = _levels(response)
        self.assertNotIn("success", levels)
        self.assertIn("Birinci mövzu", levels["danger"][0])
        self.assertNotIn(form_drafts.SESSION_KEY, self.client_.session)

    def test_repeated_submit_is_not_a_conflict(self):
        page = {**self._open(), "lesson_topic_custom": "Yeni mövzu"}
        self._post(page)
        self.assertNotIn("danger", _levels(self._post(page)))
        self.assertEqual(self._fresh().topic, "Yeni mövzu")

    def test_unnamed_teacher_shown_as_owner_is_untouched(self):
        with bypass_rls():
            Lesson.objects.filter(pk=self.lesson.pk).update(instructor=None)
        page = self._open()
        with bypass_rls():
            Lesson.objects.filter(pk=self.lesson.pk).update(instructor=self.plain_teacher)
        self._post(page, lesson_topic_custom="Yeni mövzu")
        lesson = self._fresh()
        self.assertEqual((lesson.topic, lesson.instructor_id), ("Yeni mövzu", self.plain_teacher.pk))

    def test_deliberately_emptied_topic_is_saved(self):
        self._post(self._open(), lesson_topic_custom="")
        self.assertEqual(self._fresh().topic, "")

    def test_page_without_seen_values_works_as_before(self):
        form = self._open()
        form.pop("lesson_seen")
        self._post(form, lesson_topic_custom="Yeni mövzu")
        self.assertEqual(self._fresh().topic, "Yeni mövzu")

    def test_topic_change_is_in_the_history(self):
        self._post(self._open(), lesson_topic_custom="Yeni mövzu")
        with bypass_rls():
            rows = [str(row.changes) for row in AuditLog.objects.filter(organization=self.org)]
        self.assertTrue(any("Köhnə mövzu" in row and "Yeni mövzu" in row for row in rows), rows)

    def test_documented_correction_from_stale_page_keeps_topic(self):
        page_a, page_b = self._open(), self._open()
        self._post(page_a, lesson_topic_custom="Yeni mövzu")
        with bypass_rls():
            self._freeze(Lesson.objects.filter(pk=self.lesson.pk))
        response = self._post(
            page_b,
            lesson_time="10:10|11:40",
            correction_reason="technical",
            correction_note="Saat səhv yazılıb",
            correction_document=_pdf(),
        )
        self.assertIn("success", _levels(response), _levels(response))
        self.assertEqual(self._fresh().topic, "Yeni mövzu")
        with bypass_rls():
            correction = LessonCorrection.objects.get(lesson=self.lesson)
        self.assertEqual(correction.old_topic, correction.new_topic)

    def test_page_renders_the_seen_field(self):
        page = self.client_.get(reverse("registrar:journal_detail", args=[self.offering.pk]))
        self.assertContains(page, 'name="lesson_seen"')


class AutoPassiveEditTest(_JournalGateSetup):
    def setUp(self):
        super().setUp()
        self.lesson = self._lesson(kind=LessonKind.LECTURE)
        with bypass_rls():
            Lesson.objects.filter(pk=self.lesson.pk).update(is_passive=True, auto_passive=True)
            self.lesson.refresh_from_db()

    def test_person_edit_makes_the_lesson_manual(self):
        with bypass_rls():
            gradebook.update_lesson(lesson=self.lesson, topic="Müəllimin mövzusu", by_user=self.ikt_teacher)
            self.lesson.refresh_from_db()
        self.assertFalse(self.lesson.auto_passive)
        self.assertTrue(self.lesson.is_passive)

    def test_save_without_changes_keeps_it_automatic(self):
        with bypass_rls():
            gradebook.update_lesson(lesson=self.lesson, topic=self.lesson.topic, by_user=self.ikt_teacher)
            self.lesson.refresh_from_db()
        self.assertTrue(self.lesson.auto_passive)
