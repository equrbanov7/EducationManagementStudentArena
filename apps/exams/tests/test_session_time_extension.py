"""Sahib 2026-12-05: zal monitorunda «yalnız bu tələbə» YA DA «bütün zal» — toplu əlavə vaxt.

Yoxlanılır: toplu xidmət yalnız BU oturumun davam edən cəhdlərini uzadır (digər oturuma toxunulmur), bitmiş /
vaxtı keçmiş / hədd keçən / müddətsiz cəhdlər «qismən» yox, səbəbi ilə ötürülür, cəhd başına + xülasə audit,
endpoint-lər (oturum + zal): mərkəz və növbətçi nəzarətçi icazəli, kənar müəllim / tələbə yox, canlı olmayan
oturum rədd, rate-limit, GET aktiv say, xülasə mesajı.
"""

from __future__ import annotations

from datetime import timedelta

from django.urls import reverse
from django.utils import timezone

from apps.audit.models import AuditLog
from apps.exams.models import ExamAttempt, ExamRoomSession, FinalExamTicket
from apps.exams.services.attempt_time_extension import MAX_TOTAL_MINUTES, TimeExtensionError, extend_attempt_time
from apps.exams.services.final_center import begin_attempt_for_ticket, enter_waiting, open_entry, start_room
from apps.exams.services.session_time_extension import (
    bulk_summary_message,
    extend_room_time,
    extend_session_time,
    session_targets,
)

from core.rate_limit import _RATE_LIMIT_FALLBACK_CACHE

from .test_final_center_flow import _FlowBase


class _HallBase(_FlowBase):
    def setUp(self):
        super().setUp()
        self.ticket2 = FinalExamTicket.objects.create(
            organization=self.org, session=self.session, exam=self.exam, student=self.student2
        )

    def _live(self, ticket):
        enter_waiting(ticket, language="")
        if self.session.state != "active":
            start_room(self.session, self.invigilator)
            self.session.refresh_from_db()
        return begin_attempt_for_ticket(ticket)

    def _age(self, attempt, minutes):
        ExamAttempt.objects.filter(pk=attempt.pk).update(started_at=timezone.now() - timedelta(minutes=minutes))
        attempt.refresh_from_db()
        return attempt

    def _other_session_attempt(self):
        """Başqa zal oturumunda (eyni zal) davam edən cəhd — toplu əlavə ona toxunmamalıdır."""
        from django.contrib.auth import get_user_model

        from apps.accounts.models import ProfileRole
        from apps.exams.tests.test_exam_center_policy import PASSWORD, _assign_user_to_org

        other_student = get_user_model().objects.create_user("hx_other", "hx_other@test.az", PASSWORD)
        _assign_user_to_org(other_student, self.org, ProfileRole.STUDENT, "student")
        now = timezone.now()
        other_session = ExamRoomSession.objects.create(
            organization=self.org,
            room=self.room,
            invigilator=self.teacher,
            scheduled_start=now + timedelta(minutes=5),
            scheduled_end=now + timedelta(hours=2),
            created_by=self.center,
        )
        ticket = FinalExamTicket.objects.create(
            organization=self.org, session=other_session, exam=self.exam, student=other_student
        )
        open_entry(other_session, self.center)
        other_session.refresh_from_db()
        enter_waiting(ticket, language="")
        start_room(other_session, self.teacher)
        return other_session, begin_attempt_for_ticket(ticket)


class SessionServiceTests(_HallBase):
    def test_extends_every_live_attempt_of_this_session_only(self):
        first = self._live(self.ticket)
        second = self._live(self.ticket2)
        other_session, foreign = self._other_session_attempt()
        before = {first.pk: first.deadline_at, second.pk: second.deadline_at}

        result = extend_session_time(self.session, self.invigilator, minutes=10, reason="İnternet kəsildi")

        self.assertEqual(result["extended"], 2)
        self.assertEqual(result["skipped"], [])
        self.assertEqual(result["minutes"], 10)
        for attempt in (first, second):
            attempt.refresh_from_db()
            self.assertEqual(attempt.extra_time_seconds, 600)
            self.assertEqual(attempt.deadline_at, before[attempt.pk] + timedelta(minutes=10))
        foreign.refresh_from_db()
        self.assertEqual(foreign.extra_time_seconds, 0, "başqa oturuma toxunulmamalıdır")

        per_attempt = AuditLog.objects.filter(reason__startswith="exam_attempt_time_extended[+10m]")
        self.assertEqual(per_attempt.count(), 2)
        self.assertTrue(all(f"[session:{self.session.pk}]" in log.reason for log in per_attempt))
        summary = AuditLog.objects.get(reason__startswith="exam_session_time_extended[+10m]")
        self.assertEqual(summary.resource_id, str(self.session.pk))
        self.assertIn("İnternet kəsildi", summary.reason)
        self.assertEqual(summary.user_id, self.invigilator.pk)
        self.assertEqual(other_session.tickets.count(), 1)

    def test_finished_expired_and_cap_are_skipped_not_partially_extended(self):
        done = self._live(self.ticket)
        capped = self._live(self.ticket2)
        done.mark_finished(status="submitted")
        extend_attempt_time(capped, self.center, minutes=60, reason="a")
        extend_attempt_time(capped, self.center, minutes=55, reason="b")  # cəmi 115 → +10 sığmır

        result = extend_session_time(self.session, self.center, minutes=10, reason="zal")

        self.assertEqual(result["extended"], 0)
        reasons = {item["ticket_id"]: item["reason"] for item in result["skipped"]}
        # Bitmiş cəhd ``in_progress`` deyil — hədəf siyahısına düşmür; hədd keçən «cap» ilə qaytarılır.
        self.assertEqual(reasons, {self.ticket2.pk: "cap"})
        capped.refresh_from_db()
        self.assertEqual(capped.extra_time_seconds, 115 * 60)
        self.assertEqual(result["skipped"][0]["student"], self.student2.get_full_name() or self.student2.username)
        self.assertLessEqual(capped.extra_time_seconds, MAX_TOTAL_MINUTES * 60)

    def test_time_over_attempt_is_skipped_as_expired(self):
        late = self._age(self._live(self.ticket), 61)  # deadline keçib, grace hələ bitməyib
        fresh = self._live(self.ticket2)

        result = extend_session_time(self.session, self.center, minutes=5, reason="x")

        self.assertEqual(result["extended"], 1)
        self.assertEqual([item["reason"] for item in result["skipped"]], ["expired"])
        late.refresh_from_db()
        fresh.refresh_from_db()
        self.assertEqual(late.extra_time_seconds, 0)
        self.assertEqual(fresh.extra_time_seconds, 300)

    def test_untimed_exam_is_skipped_as_no_deadline(self):
        from apps.exams.models import Exam

        Exam.objects.filter(pk=self.exam.pk).update(total_duration_minutes=None)
        try:
            self._live(self.ticket)
            result = extend_session_time(self.session, self.center, minutes=5, reason="x")
        finally:
            Exam.objects.filter(pk=self.exam.pk).update(total_duration_minutes=60)
        self.assertEqual(result["extended"], 0)
        self.assertEqual([item["reason"] for item in result["skipped"]], ["no_deadline"])

    def test_removed_ticket_is_skipped(self):
        attempt = self._live(self.ticket)
        FinalExamTicket.objects.filter(pk=self.ticket.pk).update(status="removed")
        self.assertEqual([t["skip"] for t in session_targets(self.session)], ["removed"])
        result = extend_session_time(self.session, self.center, minutes=5, reason="x")
        self.assertEqual(result["extended"], 0)
        attempt.refresh_from_db()
        self.assertEqual(attempt.extra_time_seconds, 0)

    def test_bad_input_writes_nothing(self):
        attempt = self._live(self.ticket)
        for minutes, reason in ((0, "x"), (61, "x"), ("abc", "x"), (5, "  ")):
            with self.assertRaises(TimeExtensionError):
                extend_session_time(self.session, self.center, minutes=minutes, reason=reason)
        attempt.refresh_from_db()
        self.assertEqual(attempt.extra_time_seconds, 0)
        self.assertFalse(AuditLog.objects.filter(reason__startswith="exam_session_time_extended").exists())

    def test_room_variant_covers_all_given_sessions_and_ticketless_attempts(self):
        first = self._live(self.ticket)
        other_session, foreign = self._other_session_attempt()
        ticketless = ExamAttempt.objects.create(
            user=self.student2, exam=self.exam, status="in_progress", attempt_number=9, room=self.room
        )

        result = extend_room_time(
            self.room, [self.session], self.center, include_ticketless=True, minutes=3, reason="zal"
        )
        self.assertEqual(result["extended"], 2)
        first.refresh_from_db()
        foreign.refresh_from_db()
        ticketless.refresh_from_db()
        self.assertEqual(first.extra_time_seconds, 180)
        self.assertEqual(ticketless.extra_time_seconds, 180)
        self.assertEqual(foreign.extra_time_seconds, 0, "icazəsiz oturum siyahıda deyildi")
        self.assertTrue(AuditLog.objects.filter(reason__startswith="exam_room_time_extended[+3m]").exists())
        self.assertEqual(other_session.state, "active")

    def test_summary_message_lists_skip_reasons(self):
        text = bulk_summary_message(
            {"extended": 23, "minutes": 10, "skipped": [{"reason": "cap"}, {"reason": "expired"}, {"reason": "cap"}]}
        )
        self.assertIn("23", text)
        self.assertIn("10", text)
        self.assertIn("3", text)


class SessionEndpointTests(_HallBase):
    def setUp(self):
        super().setUp()
        _RATE_LIMIT_FALLBACK_CACHE.clear()  # rate-limit sayğacları (proses daxili) testlər arasında daşınmasın

    def _url(self):
        return reverse("exams:exam_center_session_extra_time", kwargs={"session_id": self.session.pk})

    def _room_url(self):
        return reverse("exams:exam_center_room_extra_time", kwargs={"room_id": self.room.pk})

    def test_invigilator_and_center_can_extend_whole_session(self):
        first = self._live(self.ticket)
        second = self._live(self.ticket2)
        response = self._client_for(self.invigilator).post(self._url(), {"minutes": "10", "reason": "Şəbəkə"})
        self.assertEqual(response.status_code, 200, response.content)
        data = response.json()
        self.assertTrue(data["success"])
        self.assertEqual(data["extended"], 2)
        self.assertIn("10", data["message"])
        response = self._client_for(self.center).post(self._url(), {"minutes": "5", "reason": "Yenə"})
        self.assertEqual(response.status_code, 200)
        for attempt in (first, second):
            attempt.refresh_from_db()
            self.assertEqual(attempt.extra_time_seconds, 900)

    def test_get_returns_active_count(self):
        self._live(self.ticket)
        self._live(self.ticket2)
        data = self._client_for(self.invigilator).get(self._url()).json()
        self.assertEqual(data["active"], 2)
        data = self._client_for(self.center).get(self._room_url()).json()
        self.assertEqual(data["active"], 2)

    def test_outsiders_cannot_extend(self):
        attempt = self._live(self.ticket)
        for user in (self.teacher, self.student):
            for url in (self._url(), self._room_url()):
                response = self._client_for(user).post(url, {"minutes": "5", "reason": "x"})
                self.assertIn(response.status_code, (302, 403, 404), (user.username, url))
        attempt.refresh_from_db()
        self.assertEqual(attempt.extra_time_seconds, 0)

    def test_session_not_live_is_refused(self):
        ExamRoomSession.objects.filter(pk=self.session.pk).update(state="ended")
        response = self._client_for(self.center).post(self._url(), {"minutes": "5", "reason": "x"})
        self.assertEqual(response.status_code, 409)
        self.assertFalse(response.json()["success"])

    def test_no_active_students_is_refused(self):
        response = self._client_for(self.center).post(self._url(), {"minutes": "5", "reason": "x"})
        self.assertEqual(response.status_code, 409)

    def test_bad_input_is_reported(self):
        self._live(self.ticket)
        response = self._client_for(self.center).post(self._url(), {"minutes": "90", "reason": "x"})
        self.assertEqual(response.status_code, 400)
        response = self._client_for(self.center).post(self._url(), {"minutes": "5", "reason": ""})
        self.assertEqual(response.status_code, 400)

    def test_rate_limit(self):
        self._live(self.ticket)
        client = self._client_for(self.center)
        statuses = [client.post(self._url(), {"minutes": "1", "reason": "x"}).status_code for _ in range(7)]
        self.assertEqual(statuses[:6], [200] * 6)
        self.assertEqual(statuses[6], 429)

    def test_room_endpoint_for_session_invigilator_extends_only_their_session(self):
        first = self._live(self.ticket)
        _other_session, foreign = self._other_session_attempt()
        response = self._client_for(self.invigilator).post(self._room_url(), {"minutes": "4", "reason": "zal"})
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["extended"], 1)
        first.refresh_from_db()
        foreign.refresh_from_db()
        self.assertEqual(first.extra_time_seconds, 240)
        self.assertEqual(foreign.extra_time_seconds, 0)

    def test_room_endpoint_for_center_covers_every_live_session(self):
        first = self._live(self.ticket)
        _other_session, foreign = self._other_session_attempt()
        response = self._client_for(self.center).post(self._room_url(), {"minutes": "2", "reason": "zal"})
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["extended"], 2)
        foreign.refresh_from_db()
        first.refresh_from_db()
        self.assertEqual((first.extra_time_seconds, foreign.extra_time_seconds), (120, 120))

    def test_monitor_pages_render_hall_controls(self):
        self._live(self.ticket)
        response = self._client_for(self.invigilator).get(
            reverse("exams:exam_center_session_monitor", args=[self.session.pk])
        )
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, 'id="fxc-hall-time-dialog"')
        self.assertContains(response, self._url())
        self.assertContains(response, "data-hall-time-open")
        response = self._client_for(self.center).get(reverse("exams:exam_center_room_monitor", args=[self.room.pk]))
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, self._room_url())
        self.assertContains(response, 'value="hall" data-time-scope')
