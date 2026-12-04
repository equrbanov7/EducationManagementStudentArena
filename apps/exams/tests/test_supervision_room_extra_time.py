"""Sahib 2026-12-05: müəllimin «Nəzarət otağı»nda əlavə vaxt — bir tələbəyə və ya imtahanda olan hamıya.

Sınaq / quiz / yazılı imtahanlar zal axınında deyil — vaxt orada da uzadıla bilməlidir. İcazə «Bərpa et» /
«Dayandır» ilə eynidir (imtahanın müəllifi); zaldakı cəhd burada uzadılmır (zal monitorunun işidir).
"""

from __future__ import annotations

from django.urls import reverse

from apps.audit.models import AuditLog
from apps.exams.models import ExamAttempt, ExamRoom

from core.rate_limit import _RATE_LIMIT_FALLBACK_CACHE

from .test_quiz_proctoring_2026_11_06 import _QuizBase, _login_with_org


class _RoomTimeBase(_QuizBase):
    def setUp(self):
        super().setUp()
        _RATE_LIMIT_FALLBACK_CACHE.clear()

    def _attempt(self, exam, user=None, **extra):
        return ExamAttempt.objects.create(
            user=user or self.student, exam=exam, status="in_progress", attempt_number=1, **extra
        )

    def _one_url(self, exam, attempt):
        return reverse("exams:exam_supervision_attempt_extra_time", args=[exam.slug, attempt.pk])

    def _all_url(self, exam):
        return reverse("exams:exam_supervision_room_extra_time", args=[exam.slug])


class SupervisionRoomExtraTimeTests(_RoomTimeBase):
    def test_author_extends_one_student(self):
        exam = self.make_exam()
        attempt = self._attempt(exam)
        before = attempt.deadline_at
        _login_with_org(self.client, self.teacher, self.org)

        response = self.client.post(self._one_url(exam, attempt), {"minutes": "7", "reason": "Kompüter dondu"})

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["extra_minutes"], 7)
        attempt.refresh_from_db()
        self.assertEqual(attempt.extra_time_seconds, 420)
        self.assertGreater(attempt.deadline_at, before)
        self.assertTrue(AuditLog.objects.filter(reason__startswith="exam_attempt_time_extended[+7m]").exists())

    def test_snapshot_rows_carry_extra_minutes_and_can_extend(self):
        exam = self.make_exam()
        attempt = self._attempt(exam)
        ExamAttempt.objects.filter(pk=attempt.pk).update(extra_time_seconds=300)
        _login_with_org(self.client, self.teacher, self.org)

        snapshot = self.client.get(reverse("exams:exam_supervision_room_snapshot", args=[exam.slug])).json()

        row = snapshot["rows"][0]
        self.assertEqual(row["extra_minutes"], 5)
        self.assertTrue(row["can_extend"])
        self.assertEqual(snapshot["time_actions"]["extendable"], 1)
        page = self.client.get(reverse("exams:exam_supervision_room", args=[exam.slug]))
        self.assertContains(page, 'id="svr-time-dialog"')
        self.assertContains(page, "exams/js/supervision_room_time.js")
        self.assertContains(page, self._all_url(exam))

    def test_extend_all_in_progress_attempts(self):
        exam = self.make_exam()
        first = self._attempt(exam)
        second = self._attempt(exam, user=self.other_teacher)  # rol fərq etmir — imtahanda olan cəhd
        done = self._attempt(exam, user=self.teacher)
        done.mark_finished(status="submitted")
        _login_with_org(self.client, self.teacher, self.org)

        self.assertEqual(self.client.get(self._all_url(exam)).json()["active"], 2)
        response = self.client.post(self._all_url(exam), {"minutes": "10", "reason": "Server yavaşladı"})

        self.assertEqual(response.status_code, 200, response.content)
        data = response.json()
        self.assertEqual(data["extended"], 2)
        self.assertIn("10", data["message"])
        for attempt in (first, second):
            attempt.refresh_from_db()
            self.assertEqual(attempt.extra_time_seconds, 600)
        done.refresh_from_db()
        self.assertEqual(done.extra_time_seconds, 0)
        self.assertTrue(AuditLog.objects.filter(reason__startswith="exam_room_attempts_time_extended[+10m]").exists())

    def test_other_teacher_cannot_extend(self):
        exam = self.make_exam()
        attempt = self._attempt(exam)
        _login_with_org(self.client, self.other_teacher, self.org)

        one = self.client.post(self._one_url(exam, attempt), {"minutes": "5", "reason": "x"})
        many = self.client.post(self._all_url(exam), {"minutes": "5", "reason": "x"})

        self.assertIn(one.status_code, (403, 404))
        self.assertIn(many.status_code, (403, 404))
        attempt.refresh_from_db()
        self.assertEqual(attempt.extra_time_seconds, 0)

    def test_get_on_single_endpoint_is_not_allowed_and_bad_input_reported(self):
        exam = self.make_exam()
        attempt = self._attempt(exam)
        _login_with_org(self.client, self.teacher, self.org)

        self.assertEqual(self.client.get(self._one_url(exam, attempt)).status_code, 405)
        self.assertEqual(
            self.client.post(self._one_url(exam, attempt), {"minutes": "0", "reason": "x"}).status_code, 400
        )
        self.assertEqual(self.client.post(self._all_url(exam), {"minutes": "5", "reason": ""}).status_code, 400)

    def test_no_active_attempt_is_refused(self):
        exam = self.make_exam()
        _login_with_org(self.client, self.teacher, self.org)
        response = self.client.post(self._all_url(exam), {"minutes": "5", "reason": "x"})
        self.assertEqual(response.status_code, 409)

    def test_bulk_rate_limit(self):
        exam = self.make_exam()
        self._attempt(exam)
        _login_with_org(self.client, self.teacher, self.org)
        statuses = [
            self.client.post(self._all_url(exam), {"minutes": "1", "reason": "x"}).status_code for _ in range(7)
        ]
        self.assertEqual(statuses[:6], [200] * 6)
        self.assertEqual(statuses[6], 429)


class SupervisionRoomHallAttemptTests(_RoomTimeBase):
    """Zaldakı final cəhdinə əlavə vaxt otaqdan verilmir — rəsmi yol zal monitorudur."""

    category = "final"

    def test_hall_attempt_is_refused_and_skipped_in_bulk(self):
        exam = self.make_exam()
        room = ExamRoom.objects.create(organization=self.org, name="Zal XT", code="ZXT", capacity=10)
        hall_attempt = self._attempt(exam, room=room)
        free_attempt = self._attempt(exam, user=self.other_teacher)
        _login_with_org(self.client, self.teacher, self.org)

        snapshot = self.client.get(reverse("exams:exam_supervision_room_snapshot", args=[exam.slug])).json()
        rows = {row["attempt_id"]: row for row in snapshot["rows"]}
        self.assertFalse(rows[hall_attempt.pk]["can_extend"])
        self.assertTrue(rows[free_attempt.pk]["can_extend"])

        response = self.client.post(self._one_url(exam, hall_attempt), {"minutes": "5", "reason": "x"})
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["hall_monitor_url"], reverse("exams:exam_center_room_list"))

        self.assertEqual(self.client.get(self._all_url(exam)).json()["active"], 1)
        data = self.client.post(self._all_url(exam), {"minutes": "5", "reason": "x"}).json()
        self.assertEqual(data["extended"], 1)
        self.assertEqual([item["reason"] for item in data["skipped"]], ["hall"])
        hall_attempt.refresh_from_db()
        free_attempt.refresh_from_db()
        self.assertEqual(hall_attempt.extra_time_seconds, 0)
        self.assertEqual(free_attempt.extra_time_seconds, 300)
