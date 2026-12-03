"""Sahib 2026-12-03 (TƏCİLİ): «yazılı imtahanda tələbəni bloklayıram, «Bərpa et» basanda heç nə olmur».

Brauzerdə (Daphne ilə işləyən server, prod kimi) təkrarlandı: «Nəzarət otağı»nın «Bərpa et» dialoqu sorğunu
``FormData`` ilə göndərir və ``grant_extra_chance`` sahəsini YALNIZ «əlavə şans» seçiləndə əlavə edirdi. Əl ilə
dayandırmada (və seçilməmiş avtomatik kilid bərpasında) gövdə sahəsiz ``multipart/form-data`` olurdu — Daphne-nin
altındakı Twisted HTTP qatı belə gövdəni (``_getMultiPartArgs``) parse edə bilmir və sorğu Django-ya ÇATMADAN boş
«400 Bad Request» qaytarırdı. Dialoq «Əməliyyat alınmadı» deyir, tələbə kilidli qalırdı. Problem imtahan növündən
asılı deyil (otaq quiz/yazılı/praktiki üçün eynidir); Django test client-i WSGI olduğu üçün köhnə testlər bunu tutmurdu.

Düzəliş (JS): otaq sahəni həmişə göndərir (``0``/``1``), ``EMSCore.fetchJSON`` boş ``FormData``-nı gövdəsiz göndərir —
``tests/js/quiz_proctoring_language_room.test.js`` və ``tests/js/core_http_empty_formdata.test.js``.
Burada: (1) server qatının məhdudiyyəti sənədləşdirilir, (2) yazılı imtahanda brauzerin İNDİ göndərdiyi gövdə ilə
dayandır → bərpa → tələbə eyni cəhdə qayıdıb yaza bilir.
"""

from __future__ import annotations

from django.test import SimpleTestCase
from django.urls import reverse

from twisted.web.http import _getMultiPartArgs, _MultiPartParseException

from apps.exams.models import ExamAttempt, SupervisionIncident
from apps.exams.tests.test_quiz_restore_offline_2026_11_20 import _RoomFlowBase

BOUNDARY = "----WebKitFormBoundaryEms20261203"
CONTENT_TYPE = f"multipart/form-data; boundary={BOUNDARY}"


def _multipart(fields: dict) -> bytes:
    """Brauzerin ``FormData`` gövdəsi (Chrome formatı)."""
    parts = [
        f'--{BOUNDARY}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'
        for name, value in fields.items()
    ]
    return ("".join(parts) + f"--{BOUNDARY}--\r\n").encode()


class DaphneMultipartConstraintTests(SimpleTestCase):
    """Prod serveri (Daphne → Twisted) sahəsiz multipart gövdəni rədd edir — klient onu heç vaxt göndərməməlidir."""

    def test_empty_formdata_body_is_rejected_by_twisted(self):
        with self.assertRaises(_MultiPartParseException):
            _getMultiPartArgs(_multipart({}), CONTENT_TYPE.encode())

    def test_resume_body_with_the_always_sent_field_parses(self):
        args = _getMultiPartArgs(_multipart({"grant_extra_chance": "0"}), CONTENT_TYPE.encode())
        self.assertEqual(args, {b"grant_extra_chance": [b"0"]})


class WrittenExamRoomResumeTests(_RoomFlowBase):
    exam_type = "written"

    def _resume_like_browser(self, exam, attempt, *, extra_chance="0"):
        self.as_teacher()
        url = reverse("exams:exam_supervision_attempt_resume", args=[exam.slug, attempt.pk])
        return self.client.generic(
            "POST",
            url,
            _multipart({"grant_extra_chance": extra_chance}),
            content_type=CONTENT_TYPE,
            HTTP_X_REQUESTED_WITH="XMLHttpRequest",
        )

    def test_teacher_pause_then_resume_lets_the_written_exam_student_continue(self):
        exam = self.make_exam()
        self.assertEqual(exam.exam_type, "written")
        attempt = self.start_attempt(exam)
        self.pause(exam, attempt)
        attempt.refresh_from_db()
        self.assertEqual(attempt.supervision_status, "locked")
        self.assertTrue(attempt.supervision_manual_lock)

        # Kilid altında yazı qəbul olunmur (423) — bərpa lazımdır.
        self.as_student()
        self.assertEqual(self.autosave(exam, attempt).status_code, 423)

        response = self._resume_like_browser(exam, attempt)

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json(), {"success": True, "supervision_status": "resumed"})
        attempt.refresh_from_db()
        self.assertEqual(attempt.status, "in_progress")
        self.assertEqual(attempt.supervision_status, "resumed")
        self.assertFalse(attempt.supervision_manual_lock)
        incident = SupervisionIncident.objects.get(attempt=attempt, event_type="teacher_resumed")
        self.assertFalse(incident.metadata["extra_chance_granted"])

        # Tələbə eyni cəhdə qayıdır: status «resumed», yazılı cavab saxlanılır, nəzarət «active» olur.
        self.as_student()
        status = self.client.get(reverse("exams:supervision_status_api", args=[attempt.pk])).json()
        self.assertEqual(status["supervision_status"], "resumed")
        self.assertFalse(status["is_finished"])
        answer = attempt.answers.order_by("id").first()
        take_url = reverse("exams:take_exam", args=[exam.slug, attempt.pk])
        save = self.client.post(
            take_url,
            {
                "submit_action": "autosave",
                "changed_questions[]": [answer.question_id],
                f"q_{answer.question_id}": "Bərpadan sonra yazılan cavab",
            },
            HTTP_X_REQUESTED_WITH="XMLHttpRequest",
        )
        self.assertEqual(save.status_code, 200, save.content)
        self.assertTrue(save.json()["success"])
        attempt.refresh_from_db()
        answer.refresh_from_db()
        self.assertEqual(attempt.supervision_status, "active")
        self.assertEqual(answer.text_answer, "Bərpadan sonra yazılan cavab")
        self.assertEqual(ExamAttempt.objects.filter(exam=exam, user=self.student).count(), 1)

    def test_auto_locked_written_attempt_resumes_without_extra_chance(self):
        exam = self.make_exam()
        attempt = self.locked_attempt(exam)  # pozuntu limiti ilə avtomatik kilid, «əlavə şans» seçilmir

        response = self._resume_like_browser(exam, attempt, extra_chance="0")

        self.assertEqual(response.status_code, 200, response.content)
        attempt.refresh_from_db()
        self.assertEqual(attempt.supervision_status, "resumed")
        self.assertEqual(attempt.supervision_extra_chances, 0)
        self.assertEqual(attempt.supervision_violation_count, 3)
