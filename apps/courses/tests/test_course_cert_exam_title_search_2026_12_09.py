"""Sertifikat sönülüdürsə: imtahan adında «— sertifikat imtahanı» sonluğu və axtarışda gizli təsvir cümlələri (2026-12-09).

* ``display_exam_title`` — sonluq 5 dildə tanınır; açar yanılıdırsa ad dəyişməz;
* ``Exam`` yüklənəndə göstəriş adı alır, amma ``save()`` bazadakı tam adı heç vaxt qısaltmır;
* kataloq / «Kurslarım» / tələbənin kursları axtarışı təsvirin GÖSTƏRİLƏN hissəsinə görə işləyir.
"""

from __future__ import annotations

from django.test import SimpleTestCase, override_settings
from django.urls import reverse

from apps.courses.certificates.exam_titles import display_exam_title, strip_certificate_suffix
from apps.courses.models import Course
from apps.exams.models import Exam

from .test_course_certificates_2026_12_03 import _CertBase

FULL = "Frontend Developer — sertifikat imtahanı"
DESCRIPTION = (
    "Veb proqramlaşdırma və avtomatlaşdırma. Sertifikat imtahanından ən azı 80% toplayan tələbə QR kodlu rəsmi "
    "«Frontend Developer» sertifikatı alır."
)


class SuffixTest(SimpleTestCase):
    def test_suffix_in_five_languages(self):
        cases = (
            FULL,
            "Frontend Developer – Sertifikat imtahanı",
            "Frontend Developer - certificate exam",
            "Frontend Developer — сертификационный экзамен",
            "Frontend Developer — sertifika sınavı",
            "Frontend Developer — Zertifikatsprüfung",
        )
        for title in cases:
            self.assertEqual(strip_certificate_suffix(title), "Frontend Developer", title)

    def test_other_titles_untouched(self):
        for title in ("Final imtahan", "Sertifikat imtahanı", "Sertifikat imtahanına hazırlıq — test", ""):
            self.assertEqual(strip_certificate_suffix(title), title)

    def test_on_keeps_off_strips(self):
        self.assertEqual(display_exam_title(FULL), FULL)
        with override_settings(COURSE_CERTIFICATES_ENABLED=False):
            self.assertEqual(display_exam_title(FULL), "Frontend Developer")
            self.assertEqual(display_exam_title("Final imtahan"), "Final imtahan")


class ExamTitleModelTest(_CertBase):
    def setUp(self):
        super().setUp()
        Exam.objects.filter(pk=self.exam.pk).update(title=FULL)

    def _stored(self):
        return Exam.objects.filter(pk=self.exam.pk).values_list("title", flat=True).get()

    def test_on_shows_full_title(self):
        self.assertEqual(Exam.objects.get(pk=self.exam.pk).title, FULL)

    @override_settings(COURSE_CERTIFICATES_ENABLED=False)
    def test_off_displays_short_title_and_never_saves_it(self):
        exam = Exam.objects.get(pk=self.exam.pk)
        self.assertEqual(exam.title, "Frontend Developer")
        self.assertEqual(str(exam.title), "Frontend Developer")
        exam.is_active = True
        exam.save()
        self.assertEqual(self._stored(), FULL)
        self.assertEqual(exam.title, "Frontend Developer")
        # İstifadəçi adı özü dəyişibsə yeni ad yazılır.
        exam.title = "Yeni ad"
        exam.save()
        self.assertEqual(self._stored(), "Yeni ad")

    @override_settings(COURSE_CERTIFICATES_ENABLED=False)
    def test_off_new_exam_with_suffix_is_stored_in_full(self):
        created = Exam.objects.create(
            title="Backend — sertifikat imtahanı", author=self.teacher, organization=self.org, exam_type="test"
        )
        stored = Exam.objects.filter(pk=created.pk).values_list("title", flat=True).get()
        self.assertEqual(stored, "Backend — sertifikat imtahanı")
        self.assertEqual(created.title, "Backend")

    @override_settings(COURSE_CERTIFICATES_ENABLED=False)
    def test_off_course_page_shows_short_title(self):
        self._login(self.teacher)
        html = self._dashboard(self.cert_course).content.decode()
        self.assertIn("Frontend Developer", html)
        self.assertNotIn("sertifikat imtahanı", html)


class SearchTest(_CertBase):
    def setUp(self):
        super().setUp()
        Course.objects.filter(pk=self.cert_course.pk).update(
            description=DESCRIPTION, visibility=Course.VISIBILITY_UNIVERSITY
        )
        self.plain = Course.objects.create(
            owner=self.teacher,
            title="Adi kurs",
            organization=self.org,
            status="published",
            visibility=Course.VISIBILITY_UNIVERSITY,
            description="Bu kurs sertifikat vermir, sadəcə QR kod mövzusudur",
        )

    def _catalog(self, query):
        response = self.client.get(reverse("courses:catalog"), {"cc_q": query})
        self.assertEqual(response.status_code, 200)
        return {course.pk for course in response.context["catalog"]["courses"]}

    def _mine(self, query):
        response = self.client.get(reverse("accounts:profile"), {"section": "my-courses", "mc_q": query})
        return {course.pk for course in response.context["my_courses_section"]["courses"]}

    def test_on_matches_whole_description(self):
        self._login(self.teacher)
        self.assertEqual(self._catalog("kodlu"), {self.cert_course.pk})
        self.assertEqual(self._mine("sertifikat"), {self.cert_course.pk, self.plain.pk})

    @override_settings(COURSE_CERTIFICATES_ENABLED=False)
    def test_off_matches_only_shown_text(self):
        self._login(self.teacher)
        self.assertEqual(self._catalog("kodlu"), set())  # yalnız gizli cümlədə
        self.assertEqual(self._catalog("sertifikat"), set())
        self.assertEqual(self._catalog("avtomatlaşdırma"), {self.cert_course.pk})
        self.assertEqual(self._catalog("veb avtomatlaşdırma"), {self.cert_course.pk})
        self.assertEqual(self._mine("kodlu"), set())
        self.assertEqual(self._mine("Adi"), {self.plain.pk})

    @override_settings(COURSE_CERTIFICATES_ENABLED=False)
    def test_off_student_course_search(self):
        self._login(self.student)
        url = reverse("accounts:profile")

        def found(query):
            response = self.client.get(url, {"section": "assigned-courses", "assigned_course_search": query})
            return {course.pk for course in response.context["assigned_courses"]}

        self.assertNotIn(self.cert_course.pk, found("kodlu"))
        self.assertIn(self.cert_course.pk, found("avtomatlaşdırma"))
