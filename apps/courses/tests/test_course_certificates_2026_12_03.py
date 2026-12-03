"""Sertifikatlı kurs (sahib 2026-12-03).

* fənn seçmək MƏCBURİ deyil (yükü olan müəllim də fənnsiz kurs yaradır);
* «Sertifikatlı kurs» sahələri yalnız ``course.certificate`` açarı olana (RİM) görünür / yazılır;
* tələbə sertifikatı yalnız TEST imtahanında ≥ hədd, ≥ 10 suallıq, ləğv edilməmiş cəhdlə alır;
* sertifikat bir dəfə verilir, PDF baytları möhürün həşi ilə eynidir, publik /yoxla/ faktları göstərir;
* başqa tələbə sertifikata baxa bilmir.
"""

from __future__ import annotations

import hashlib
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.urls import reverse

from apps.accounts.models import ProfileRole
from apps.courses.certificates import eligibility
from apps.courses.certificates.issue import CertificateNotAllowed, issue_certificate, render_pdf
from apps.courses.certificates.qr_svg import qr_svg_path
from apps.courses.models import Course, CourseCertificate, CourseMembership
from apps.exams.models import (
    Exam,
    ExamAnswer,
    ExamAttempt,
    ExamQuestion,
    ExamQuestionOption,
    ExamResultAnnulment,
)
from apps.organizations.models import Membership
from apps.verification.models import DocType, DocumentSeal

from .test_subject_share_oversight_2026_12_01 import AJAX, _CatalogBase

User = get_user_model()


class _CertBase(_CatalogBase):
    def setUp(self):
        super().setUp()
        self.rim = self._staff("crt_rim", "ikt_rehber", None)
        self.cert_course = Course.objects.create(
            owner=self.teacher,
            title="Frontend inkişaf",
            organization=self.org,
            status="published",
            certificate_enabled=True,
            certificate_track="frontend",
            certificate_pass_percent=80,
        )
        self.exam = Exam.objects.create(
            title="Frontend yekun",
            author=self.teacher,
            organization=self.org,
            exam_type="test",
            is_active=True,
            course=self.cert_course,
        )
        self.cert_course.certificate_exam = self.exam
        self.cert_course.save(update_fields=["certificate_exam"])
        CourseMembership.objects.create(course=self.cert_course, user=self.student, role="student")
        self.questions = []
        for order in range(1, 13):
            question = ExamQuestion.objects.create(exam=self.exam, order=order, text=f"S{order}", is_active=True)
            good = ExamQuestionOption.objects.create(question=question, text="A", is_correct=True)
            bad = ExamQuestionOption.objects.create(question=question, text="B", is_correct=False)
            self.questions.append((question, good, bad))

    def _attempt(self, user, correct, *, total=12, status="submitted"):
        number = ExamAttempt.objects.filter(user=user, exam=self.exam).count() + 1
        attempt = ExamAttempt.objects.create(user=user, exam=self.exam, status=status, attempt_number=number)
        for index, (question, good, bad) in enumerate(self.questions[:total]):
            answer = ExamAnswer.objects.create(attempt=attempt, question=question)
            answer.selected_options.set([good if index < correct else bad])
        return attempt


class SubjectOptionalTest(_CatalogBase):
    URL = reverse("courses:create_course") + "?modal=1"

    def test_teacher_with_load_can_create_course_without_subject(self):
        response = self.client.post(self.URL, {"status": "draft", "title": "Ümumi kurs"}, **AJAX)
        self.assertEqual(response.status_code, 200, response.content)
        course = Course.objects.get(title="Ümumi kurs")
        self.assertIsNone(course.subject_id)
        self.assertFalse(CourseMembership.objects.filter(course=course, role="student").exists())


class CertificateFormPermissionTest(_CertBase):
    URL = reverse("courses:create_course") + "?modal=1"

    def test_teacher_without_key_does_not_see_or_set_certificate(self):
        html = self.client.get(self.URL).content.decode()
        self.assertNotIn('name="certificate_enabled"', html)
        response = self.client.post(
            self.URL,
            {"status": "draft", "title": "Gizli sertifikat", "certificate_enabled": "on", "certificate_track": "ai"},
            **AJAX,
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertFalse(Course.objects.get(title="Gizli sertifikat").certificate_enabled)

    def test_rim_creates_certified_course(self):
        self._login(self.rim)
        html = self.client.get(self.URL).content.decode()
        self.assertIn('name="certificate_enabled"', html)
        response = self.client.post(
            self.URL,
            {
                "status": "draft",
                "title": "Backend sertifikat kursu",
                "certificate_enabled": "on",
                "certificate_track": "backend",
                "certificate_pass_percent": "85",
            },
            **AJAX,
        )
        self.assertEqual(response.status_code, 200, response.content)
        course = Course.objects.get(title="Backend sertifikat kursu")
        self.assertTrue(course.certificate_enabled)
        self.assertEqual(course.certificate_pass_percent, 85)
        self.assertEqual(course.certificate_display_title, "Backend Developer")

    def test_rim_track_required_and_percent_range(self):
        self._login(self.rim)
        response = self.client.post(
            self.URL,
            {"status": "draft", "title": "Səhv", "certificate_enabled": "on", "certificate_pass_percent": "50"},
            **AJAX,
        )
        self.assertEqual(response.status_code, 400)
        self.assertFalse(Course.objects.filter(title="Səhv").exists())


class EligibilityTest(_CertBase):
    def test_below_threshold(self):
        self._attempt(self.student, 9)  # 75%
        status = eligibility.certificate_status(self.cert_course, self.student)
        self.assertEqual(status.state, eligibility.STATE_BELOW)
        with self.assertRaises(CertificateNotAllowed):
            issue_certificate(course=self.cert_course, user=self.student)

    def test_too_few_questions_do_not_count(self):
        self._attempt(self.student, 9, total=9)  # 100%, amma 9 sual
        self.assertEqual(eligibility.certificate_status(self.cert_course, self.student).state, "no_attempt")

    def test_annulled_and_trial_attempts_do_not_count(self):
        attempt = self._attempt(self.student, 12)
        ExamResultAnnulment.objects.create(organization=self.org, attempt=attempt, reason_key="cheating", note="x")
        trial = self._attempt(self.student, 12)
        ExamAttempt.objects.filter(pk=trial.pk).update(is_trial=True)
        self.assertEqual(eligibility.certificate_status(self.cert_course, self.student).state, "no_attempt")

    def test_non_test_exam_not_ready(self):
        Exam.objects.filter(pk=self.exam.pk).update(exam_type="written")
        self.cert_course.refresh_from_db()
        self.assertEqual(eligibility.certificate_status(self.cert_course, self.student).state, "not_ready")

    def test_non_member_cannot_claim(self):
        self._attempt(self.outsider, 12)
        self.assertEqual(eligibility.certificate_status(self.cert_course, self.outsider).state, "not_student")


class IssueTest(_CertBase):
    def test_claim_issues_once_with_sealed_pdf(self):
        self._attempt(self.student, 10)  # 83.3%
        self._login(self.student)
        response = self.client.post(reverse("courses:certificate_claim", args=[self.cert_course.pk]))
        certificate = CourseCertificate.objects.get(course=self.cert_course, user=self.student)
        self.assertRedirects(
            response, reverse("courses:certificate_detail", args=[certificate.pk]), fetch_redirect_response=False
        )
        self.assertEqual(certificate.score_percent, Decimal("83.30"))
        self.assertEqual(certificate.certificate_title, "Frontend Developer")

        # Təkrar klik — eyni sertifikat, yeni möhür yox.
        self.client.post(reverse("courses:certificate_claim", args=[self.cert_course.pk]))
        self.assertEqual(CourseCertificate.objects.filter(user=self.student).count(), 1)
        seal = DocumentSeal.objects.get(code=certificate.seal_code)
        self.assertEqual(seal.doc_type, DocType.COURSE_CERTIFICATE)
        self.assertEqual(DocumentSeal.objects.filter(doc_type=DocType.COURSE_CERTIFICATE).count(), 1)

        # PDF hər dəfə eyni baytlar — möhürdəki həşlə üst-üstə düşür.
        pdf = self.client.get(reverse("courses:certificate_pdf", args=[certificate.pk]))
        self.assertEqual(pdf.status_code, 200)
        self.assertEqual(pdf["Content-Type"], "application/pdf")
        self.assertEqual(hashlib.sha256(pdf.content).hexdigest(), seal.file_sha256)
        self.assertEqual(render_pdf(certificate), pdf.content)

        page = self.client.get(reverse("courses:certificate_detail", args=[certificate.pk]))
        self.assertContains(page, "Frontend Developer")
        self.assertContains(page, certificate.seal_code)
        self.assertContains(page, "83.3%")

        # Publik yoxlama: maskalı ad + sertifikat faktları.
        self.client.logout()
        public = self.client.get(reverse("verification:detail", args=[certificate.seal_code]))
        self.assertContains(public, "Frontend Developer")
        self.assertContains(public, "83.3%")

    def test_other_student_cannot_open_certificate(self):
        self._attempt(self.student, 12)
        certificate = issue_certificate(course=self.cert_course, user=self.student)
        self._login(self.outsider)
        self.assertEqual(self.client.get(reverse("courses:certificate_detail", args=[certificate.pk])).status_code, 404)
        self.assertEqual(self.client.get(reverse("courses:certificate_pdf", args=[certificate.pk])).status_code, 404)

    def test_dashboard_shows_certificate_tab(self):
        self._attempt(self.student, 12)
        self._login(self.student)
        html = self._dashboard(self.cert_course).content.decode()
        self.assertIn('data-cd-tab="certificate"', html)
        self.assertIn("Sertifikatı al", html)
        self._login(self.teacher)
        html = self._dashboard(self.cert_course).content.decode()
        self.assertIn("Verilmiş sertifikatlar", html)


class QrSvgTest(_CertBase):
    def test_path_covers_dark_modules(self):
        qr = qr_svg_path("https://example.com/yoxla/QKU-AAAA-BBBB-CCCC-DDDD/")
        self.assertGreater(qr.size, 20)
        self.assertTrue(qr.path.startswith("M"))


class RolesTemplateTest(_CertBase):
    def test_rim_roles_carry_key(self):
        role = self.org.roles.get(name="ikt_rehber")
        self.assertTrue("course.certificate" in role.permissions or "*" in role.permissions)
        self.assertFalse(Membership.objects.none().exists())
        self.assertNotIn("course.certificate", self.org.roles.get(name="teacher").permissions)
        self.assertEqual(ProfileRole.STUDENT, "student")


class MyCertificatesStripTest(_CertBase):
    def test_student_sees_own_certificates_in_courses_section(self):
        self._attempt(self.student, 12)
        certificate = issue_certificate(course=self.cert_course, user=self.student)
        self._login(self.student)
        html = self.client.get(reverse("accounts:profile") + "?section=assigned-courses").content.decode()
        self.assertIn("Sertifikatlarım", html)
        self.assertIn(reverse("courses:certificate_detail", args=[certificate.pk]), html)

    def test_below_threshold_shows_go_to_exam(self):
        self._attempt(self.student, 9)
        self._login(self.student)
        html = self._dashboard(self.cert_course).content.decode()
        self.assertIn('data-cd-goto="exams"', html)
