"""Silinən dərsin hər xanası tarixçədə qalır (2026-12-24): səhv sütun silinibsə qeydlər bərpa oluna bilsin."""

from __future__ import annotations

from unittest import mock

from django.urls import reverse

from apps.audit.models import AuditLog
from apps.registrar import grade_audit
from apps.registrar.audit_write import AuditWriteFailed
from apps.registrar.models import AttendanceStatus, Lesson, LessonKind, LessonMark
from apps.registrar.tests.test_documented_change_gates import _JournalGateSetup
from core.rls import bypass_rls


class LessonDeleteTraceTest(_JournalGateSetup):
    def setUp(self):
        super().setUp()
        self.client_ = self._client(self.ikt_teacher)
        self.lesson = self._lesson(kind=LessonKind.LECTURE)
        with bypass_rls():
            LessonMark.objects.update_or_create(
                lesson=self.lesson,
                enrollment=self.enrollment,
                defaults={"organization": self.offering.organization, "status": AttendanceStatus.PRESENT},
            )
        self.url = reverse("registrar:journal_lesson_action", args=[self.offering.pk, self.lesson.pk])

    def _delete(self):
        return self.client_.post(self.url, {"action": "delete_lesson"})

    def test_each_mark_is_kept_in_the_history(self):
        self._delete()
        with bypass_rls():
            self.assertFalse(Lesson.objects.filter(pk=self.lesson.pk).exists())
            rows = [c for log in AuditLog.objects.all() if isinstance(log.changes, list) for c in log.changes]
        gone = [
            row
            for row in rows
            if row.get("new") == "—" and row.get("old") == grade_audit.mark_repr(AttendanceStatus.PRESENT, None)
        ]
        self.assertEqual(len(gone), 1)
        self.assertNotEqual(gone[0]["student"], "—")

    def test_lesson_stays_when_the_history_cannot_be_written(self):
        with mock.patch("apps.registrar.grade_audit.create_audit_row", side_effect=AuditWriteFailed("x")):
            self._delete()
        with bypass_rls():
            self.assertTrue(LessonMark.objects.filter(lesson=self.lesson).exists())
