"""Brauzer yoxlaması (2026-12-26): kilid səbəbi oxuyanın dilində; RİM-ə «RİM-ə müraciət edin» deyilmir."""

from __future__ import annotations

from datetime import timedelta
from unittest import mock

from django.test import Client, TestCase
from django.urls import reverse
from django.utils import timezone, translation

from apps.registrar import gradebook
from apps.registrar import journal_cell_locks as locks
from apps.registrar import journal_edit_windows as windows
from apps.registrar import journal_full_edit
from apps.registrar import journal_unwritten_notes as notes
from apps.registrar.models import LessonKind, LessonMark
from apps.registrar.tests.test_journal_rules import _setup_offering
from core.rls import bypass_rls


class StoredReasonLanguageTests(TestCase):
    """Siyahıda saxlanmış mətn yazılan anın dilindədir — göstərəndə kodu ilə oxuyanın dilinə keçir."""

    def _mark(self):
        mark = LessonMark(status="absent", entered_by_id=1)
        mark.created_at = timezone.now() - timedelta(minutes=40)
        return mark

    def test_timed_lock_written_in_another_language(self):
        with translation.override("en"):
            stored = locks.cell_message("time", mark=self._mark())
        with translation.override("az"):
            local = windows.lock_message("time")
            self.assertNotEqual(stored, local)
            self.assertEqual(notes.listed_reason("time", stored), local)
            self.assertNotIn("locked", notes.listed_note("time", stored))

    def test_same_language_keeps_the_exact_time(self):
        for lang in ("az", "en"):
            with translation.override(lang):
                stored = locks.cell_message("time", mark=self._mark())
                self.assertEqual(notes.listed_reason("time", stored), stored)

    def test_untimed_lock_is_translated_too(self):
        with translation.override("en"):
            stored = windows.lock_message(windows.LOCK_CORRECTED)
        with translation.override("az"):
            self.assertEqual(
                notes.listed_reason(windows.LOCK_CORRECTED, stored), windows.lock_message(windows.LOCK_CORRECTED)
            )

    def test_unknown_code_and_empty_text_stay_as_they_were(self):
        with translation.override("az"):
            self.assertEqual(notes.listed_reason("other", "Old text"), "Old text")
            for code in ("time", "conflict", "moved"):
                self.assertEqual(notes.listed_reason(code, ""), notes.reason_text(code, ""))


class ClearedCellMessageTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            _setup_offering(cls, "jwq")
            cls.lesson = gradebook.create_lesson(
                offering=cls.offering, date=timezone.localdate(), created_by=cls.teacher, kind=LessonKind.SEMINAR
            )
            gradebook.save_marks(
                offering=cls.offering,
                entries=[{"lesson_id": cls.lesson.id, "enrollment_id": cls.enrollment.id, "status": "absent"}],
                by_user=cls.teacher,
            )

    def _clear(self):
        client = Client()
        client.force_login(self.teacher)
        key = f"{self.lesson.id}__{self.enrollment.id}"
        data = {"action": "save_marks", "autosave": "1", f"att__{key}": "", f"orig__{key}": "absent|"}
        body = client.post(reverse("registrar:journal_detail", args=[self.offering.pk]), data).json()
        self.assertEqual(body["locked_cells"][0]["code"], "clear")
        return body["locked_cells"][0]["message"]

    def test_teacher_is_sent_to_rim_but_rim_is_not_sent_to_itself(self):
        self.assertIn("RİM-ə müraciət", self._clear())
        with mock.patch.object(journal_full_edit, "rim_override", return_value=True):
            text = self._clear()
        self.assertIn("«—» ilə silmək olmaz", text)
        self.assertNotIn("RİM-ə müraciət", text)
