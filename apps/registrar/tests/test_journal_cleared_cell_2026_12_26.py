"""RİM-in qəsdən boşaltdığı xanaya köhnə kompüterdə qalmış qeyd özü qayıtmır (sahib 2026-12-26)."""

from __future__ import annotations

from django.db import connection
from django.test import TestCase, override_settings
from django.test.utils import CaptureQueriesContext

from apps.registrar import gradebook
from apps.registrar.models import LessonMark
from apps.registrar.tests import test_journal_unwritten_2026_12_23 as unwritten
from core.rls import bypass_rls


@override_settings(JOURNAL_TEACHER_FULL_EDIT=True)
class ClearedCellTests(TestCase):
    # Köməkçilər oradan götürülür; sinif modul adına yazılmır ki, onun öz testləri burada təkrar yığılmasın.
    setUpTestData = unwritten.UnwrittenCellTests.__dict__["setUpTestData"]
    _lesson = unwritten.UnwrittenCellTests.__dict__["_lesson"]
    _client = unwritten.UnwrittenCellTests._client
    _post = unwritten.UnwrittenCellTests._post
    _rows = unwritten.UnwrittenCellTests._rows
    _age = unwritten.UnwrittenCellTests._age
    _open = unwritten.UnwrittenCellTests._open

    def _clear(self, *, seen):
        """RİM «Data bərpası» ilə xananı boşaldır."""
        with bypass_rls():
            result = gradebook.save_marks(
                offering=self.offering,
                entries=[
                    {
                        "lesson_id": self.today.pk,
                        "enrollment_id": self.enrollment.pk,
                        "status": "clear",
                        "score": "",
                        "expected": seen,
                    }
                ],
                by_user=self.owner,
                report=True,
                full_edit=True,
                full_reason="Səhv yazılıb",
                override_locks=True,
            )
            self.assertEqual(result["written"], 1)
            self.assertFalse(LessonMark.objects.filter(lesson=self.today).exists())

    def _mark(self):
        with bypass_rls():
            return LessonMark.objects.filter(lesson=self.today).first()

    def test_value_typed_before_the_clearing_does_not_come_back(self):
        self._post([(self.today, "present", "8", "")])
        self._clear(seen="present|8")
        body = self._post([(self.today, "present", "5", "")], **self._age(self.today, 3600)).json()
        self.assertIsNone(self._mark())
        self.assertEqual((body["conflict"], body["safe"]), (1, True))
        self.assertEqual(self._open(), ["present|5"])  # itmir: səbəbi ilə siyahıdadır

    def test_value_typed_after_the_clearing_is_written(self):
        self._post([(self.today, "present", "8", "")])
        self._clear(seen="present|8")
        self._post([(self.today, "present", "5", "")], **self._age(self.today, 0))
        self.assertEqual(int(self._mark().score), 5)

    def test_open_page_writes_into_a_cleared_cell(self):
        self._post([(self.today, "present", "8", "")])
        self._clear(seen="present|8")
        self._post([(self.today, "present", "6", "")])
        self.assertEqual(int(self._mark().score), 6)

    def test_late_value_into_a_cell_that_was_never_cleared_is_written(self):
        self._post([(self.today, "present", "5", "")], **self._age(self.today, 3600))
        self.assertEqual(int(self._mark().score), 5)

    def test_ordinary_save_does_not_read_the_audit_log(self):
        with CaptureQueriesContext(connection) as run:
            self._post([(self.today, "present", "5", "")])
        self.assertFalse([q for q in run.captured_queries if 'FROM "audit_auditlog"' in q["sql"]])
