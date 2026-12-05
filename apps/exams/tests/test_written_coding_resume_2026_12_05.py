"""Sahib 2026-12-05: «yazılı imtahanda kimisə imtahan atsa, kompu dəyişəsi olsa, qaldığı yerdən davam etmək
mümkün olsun … praktiki imtahanda eyni formada».

* yazılı: autosave fayl və rəsmi də serverə yazır (əvvəl yalnız «Qaralama» / «Bitir» yazırdı — brauzer çökəndə
  və ya başqa kompüterdə itirdi); mətn-only autosave yüklənmiş faylı silmir; başqa kompüterdən açılan səhifə
  serverdəki cavabı göstərir;
* praktiki: kod qaralaması (``CodingSubmission``) «cavab» sayılır — yenidən girişdə sual dəsti yenidən qurulub
  kodu yetim qoymur;
* hər iki növ: imtahanın ``end_datetime``-ı keçsə də öz vaxtı (əlavə vaxt / zal) bitməmiş açıq cəhdə start
  yolu ilə qayıtmaq olur; vaxtı bitmiş cəhdə yox.
"""

import base64
from datetime import timedelta

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.exams.models import CodingSubmission, Exam, ExamAnswer, ExamAttempt, ExamQuestion
from apps.exams.services.coding_definition import upsert_coding_question
from apps.exams.services.utils import _attempt_has_any_answer
from apps.exams.tests.test_audit_2026_09_13_exam_integrity import LOCMEM_CACHE, _make_people, _student_client

_TINY_PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aF9sAAAAASUVORK5CYII="
)
_PAINT_URL = "data:image/png;base64," + base64.b64encode(_TINY_PNG).decode("ascii")


@override_settings(CACHES=LOCMEM_CACHE)
class WrittenAutosaveResumeTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.org, cls.teacher, cls.student = _make_people("wres")
        cls.exam = Exam.objects.create(
            title="Yazılı davam",
            author=cls.teacher,
            organization=cls.org,
            exam_type="written",
            is_active=True,
            enable_paint=True,
            total_duration_minutes=90,
        )
        cls.exam.allowed_users.add(cls.student)
        cls.question = ExamQuestion.objects.create(exam=cls.exam, order=1, text="Esse", points=10, enable_paint=True)

    def setUp(self):
        self.attempt = ExamAttempt.objects.create(
            user=self.student, exam=self.exam, status="in_progress", attempt_number=1
        )
        self.answer = ExamAnswer.objects.create(attempt=self.attempt, question=self.question)
        self.take_url = reverse("exams:take_exam", args=[self.exam.slug, self.attempt.id])

    def _autosave(self, client, **extra):
        data = {
            "submit_action": "autosave",
            "changed_questions[]": [str(self.question.id)],
            f"q_{self.question.id}": "Yarımçıq esse",
            f"paint_enabled_{self.question.id}": "1",
            f"paint_data_{self.question.id}": _PAINT_URL,
        }
        data.update(extra)
        return client.post(self.take_url, data, HTTP_X_REQUESTED_WITH="XMLHttpRequest")

    def test_autosave_keeps_file_and_paint_so_another_computer_sees_them(self):
        first = _student_client("wres_student", self.org)
        upload = SimpleUploadedFile("cavab.pdf", b"%PDF-1.4\n", content_type="application/pdf")

        self.assertEqual(self._autosave(first, **{f"file_{self.question.id}[]": upload}).status_code, 200)
        self.answer.refresh_from_db()
        self.assertEqual(self.answer.text_answer, "Yarımçıq esse")
        self.assertEqual(self.answer.files.count(), 1)
        self.assertTrue(self.answer.has_paint)

        # Fayl seçimi dəyişməyən sonrakı mətn autosave-i fayl göndərmir — yüklənmiş fayl silinmir.
        self.assertEqual(self._autosave(first, **{f"q_{self.question.id}": "Davam"}).status_code, 200)
        self.answer.refresh_from_db()
        self.assertEqual(self.answer.text_answer, "Davam")
        self.assertEqual(self.answer.files.count(), 1)
        self.assertTrue(self.answer.has_paint)

        # Başqa kompüter (yeni sessiya): eyni cəhd, serverdəki mətn və vaxt.
        second = _student_client("wres_student", self.org)
        response = second.get(self.take_url)
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Davam")
        self.attempt.refresh_from_db()
        self.assertEqual(self.attempt.status, "in_progress")
        self.assertEqual(ExamAttempt.objects.filter(exam=self.exam, user=self.student).count(), 1)


@override_settings(CACHES=LOCMEM_CACHE)
class ResumeAfterExamEndTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.org, cls.teacher, cls.student = _make_people("rend")
        now = timezone.now()
        cls.exam = Exam.objects.create(
            title="Bitmiş pəncərə",
            author=cls.teacher,
            organization=cls.org,
            exam_type="written",
            is_active=True,
            total_duration_minutes=60,
            start_datetime=now - timedelta(hours=2),
            end_datetime=now - timedelta(minutes=5),
        )
        cls.exam.allowed_users.add(cls.student)
        ExamQuestion.objects.create(exam=cls.exam, order=1, text="Esse", points=10)

    def _attempt(self, *, extra_seconds):
        attempt = ExamAttempt.objects.create(
            user=self.student,
            exam=self.exam,
            status="in_progress",
            attempt_number=1,
            extra_time_seconds=extra_seconds,
        )
        ExamAttempt.objects.filter(pk=attempt.pk).update(started_at=timezone.now() - timedelta(minutes=40))
        attempt.refresh_from_db()
        return attempt

    def test_open_attempt_with_extra_time_resumes_after_exam_end(self):
        attempt = self._attempt(extra_seconds=30 * 60)

        allowed, reason = self.exam.can_user_start(self.student)
        self.assertTrue(allowed, reason)

        client = _student_client("rend_student", self.org)
        response = client.get(reverse("exams:start_exam", args=[self.exam.slug]))
        self.assertEqual(response.status_code, 302)
        self.assertIn(reverse("exams:take_exam", args=[self.exam.slug, attempt.id]), response["Location"])

    def test_attempt_whose_own_time_ran_out_is_not_resumed(self):
        attempt = self._attempt(extra_seconds=0)

        allowed, _reason = self.exam.can_user_start(self.student)

        self.assertFalse(allowed)
        attempt.refresh_from_db()
        self.assertEqual(attempt.status, "expired")


class CodingDraftCountsAsAnswerTests(TestCase):
    def test_coding_draft_counts_as_answer(self):
        org, teacher, student = _make_people("cdraft")
        exam = Exam.objects.create(title="Kod", author=teacher, organization=org, exam_type="coding", is_active=True)
        _, coding_question = upsert_coding_question(
            exam,
            payload={
                "language": "python",
                "title": "Hello",
                "problem_statement": "Print hello.",
                "input_description": "",
                "output_description": "",
                "example_input": "",
                "example_output": "hello",
                "time_limit_seconds": 2,
                "memory_limit_mb": 128,
                "max_score": 100,
                "starter_code": "",
                "allow_file_creation": True,
                "allow_multiple_files": True,
                "enable_code_execution": False,
            },
            visible_cases=[],
            hidden_cases=[],
        )
        attempt = ExamAttempt.objects.create(user=student, exam=exam, status="in_progress", attempt_number=1)
        self.assertFalse(_attempt_has_any_answer(attempt))

        CodingSubmission.objects.create(
            student=student, exam=exam, attempt=attempt, question=coding_question, selected_language="python"
        )

        self.assertTrue(_attempt_has_any_answer(attempt), "kod qaralaması sual dəstinin yenidən qurulmasını kəsir")
