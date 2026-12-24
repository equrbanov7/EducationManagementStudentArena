"""Toplu əlavə vaxt «draft» statuslu açıq cəhdləri də əhatə edir (2026-12-24, kodlaşdırma avtosaxlaması)."""

from __future__ import annotations

from apps.exams.models import ExamAttempt
from apps.exams.services.session_time_extension import extend_session_time, room_targets, session_targets

from .test_session_time_extension import _HallBase
from .test_supervision_room_extra_time import _login_with_org, _RoomTimeBase


class DraftExamAttemptTests(_RoomTimeBase):
    def test_draft_attempt_is_counted_and_extended(self):
        exam = self.make_exam()
        attempt = self._attempt(exam)
        ExamAttempt.objects.filter(pk=attempt.pk).update(status="draft")
        _login_with_org(self.client, self.teacher, self.org)

        self.assertEqual(self.client.get(self._all_url(exam)).json()["active"], 1)
        response = self.client.post(self._all_url(exam), {"minutes": "10", "reason": "Server yavaşladı"})

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["extended"], 1)
        attempt.refresh_from_db()
        self.assertEqual((attempt.status, attempt.extra_time_seconds), ("draft", 600))


class DraftHallAttemptTests(_HallBase):
    def test_draft_ticket_and_ticketless_attempts_are_targets(self):
        attempt = self._live(self.ticket)
        ExamAttempt.objects.filter(pk=attempt.pk).update(status="draft")
        ticketless = ExamAttempt.objects.create(
            user=self.student2, exam=self.exam, status="draft", attempt_number=9, room=self.room
        )
        self.assertEqual([row["attempt_id"] for row in session_targets(self.session)], [attempt.pk])
        ids = {row["attempt_id"] for row in room_targets(self.room, [self.session], include_ticketless=True)}
        self.assertEqual(ids, {attempt.pk, ticketless.pk})
        result = extend_session_time(self.session, self.invigilator, minutes=5, reason="Elektrik kəsildi")
        self.assertEqual((result["extended"], result["skipped"]), (1, []))
