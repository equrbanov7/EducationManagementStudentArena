"""Sertifikat sönülüdürsə: imtahan adında «— sertifikat imtahanı» sonluğu və axtarışda gizli təsvir cümlələri (2026-12-09).

* ``display_exam_title`` — sonluq 5 dildə tanınır; açar yanılıdırsa ad dəyişməz;
* ``Exam`` yüklənəndə göstəriş adı alır, amma ``save()`` bazadakı tam adı heç vaxt qısaltmır;
* kataloq / «Kurslarım» / tələbənin kursları axtarışı təsvirin GÖSTƏRİLƏN hissəsinə görə işləyir.
"""

from __future__ import annotations

from django.test import SimpleTestCase, override_settings
from django.urls import reverse

from apps.courses.certificates.exam_titles import display_exam_title, display_title_text, strip_certificate_suffix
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

    def test_text_helper_respects_scope_and_switch(self):
        self.assertEqual(display_title_text(FULL, is_certificate_exam=True), FULL)  # açar yanılı
        with override_settings(COURSE_CERTIFICATES_ENABLED=False):
            self.assertEqual(display_title_text(FULL, is_certificate_exam=True), "Frontend Developer")
            self.assertEqual(display_title_text(FULL, is_certificate_exam=False), FULL)
            self.assertEqual(display_title_text("Final imtahan", is_certificate_exam=True), "Final imtahan")


class ExamTitleDisplayTest(_CertBase):
    """Yalnız göstəriş: ``Exam.title`` heç vaxt dəyişmir; əhatə — kursun sertifikat imtahanı."""

    def setUp(self):
        super().setUp()
        Exam.objects.filter(pk=self.exam.pk).update(title=FULL)
        self.exam.refresh_from_db()

    def _stored(self, exam=None):
        return Exam.objects.filter(pk=(exam or self.exam).pk).values_list("title", flat=True).get()

    def test_on_shows_full_title(self):
        self.assertEqual(display_exam_title(self.exam), FULL)

    @override_settings(COURSE_CERTIFICATES_ENABLED=False)
    def test_off_scope_only_course_certificate_exam(self):
        self.assertEqual(display_exam_title(self.exam), "Frontend Developer")
        center = Exam.objects.create(
            title="İngilis dili B2 — sertifikat imtahanı", author=self.teacher, organization=self.org, exam_type="test"
        )
        self.assertEqual(display_exam_title(center), "İngilis dili B2 — sertifikat imtahanı")
        other = Exam.objects.create(
            title="Ara test — sertifikat imtahanı",
            author=self.teacher,
            organization=self.org,
            exam_type="test",
            course=self.cert_course,
        )
        self.assertEqual(display_exam_title(other), "Ara test — sertifikat imtahanı")  # kursun seçilmiş imtahanı deyil

    @override_settings(COURSE_CERTIFICATES_ENABLED=False)
    def test_off_no_write_path_shortens_stored_title(self):
        exam = Exam.objects.get(pk=self.exam.pk)
        self.assertEqual(exam.title, FULL)  # nümunə dəyişmir
        exam.save()
        self.assertEqual(self._stored(), FULL)
        exam.refresh_from_db()
        exam.save()
        self.assertEqual(self._stored(), FULL)
        deferred = Exam.objects.only("pk").get(pk=self.exam.pk)
        deferred.save()
        self.assertEqual(self._stored(), FULL)
        Exam.objects.bulk_update([Exam.objects.get(pk=self.exam.pk)], ["title"])
        self.assertEqual(self._stored(), FULL)
        created = Exam.objects.bulk_create(
            [Exam(title="Backend — sertifikat imtahanı", author=self.teacher, organization=self.org, exam_type="test")]
        )[0]
        self.assertEqual(self._stored(created), "Backend — sertifikat imtahanı")

    @override_settings(COURSE_CERTIFICATES_ENABLED=False)
    def test_off_duplication_keeps_full_title(self):
        from apps.exams.services.duplication import duplicate_exam

        copy = duplicate_exam(exam=Exam.objects.get(pk=self.exam.pk), user=self.teacher)
        self.assertEqual(self._stored(copy), f"{FULL} (kopya)")

    @override_settings(COURSE_CERTIFICATES_ENABLED=False)
    def test_off_chance_grant_snapshot_keeps_full_title(self):
        from apps.accounts.services.exam_chance_grant import exam_info as _exam_info

        self.assertEqual(_exam_info(Exam.objects.get(pk=self.exam.pk))["title"], FULL)

    @override_settings(COURSE_CERTIFICATES_ENABLED=False)
    def test_off_course_page_shows_short_title(self):
        for user in (self.teacher, self.student):
            self._login(user)
            html = self._dashboard(self.cert_course).content.decode()
            self.assertIn("Frontend Developer", html)
            self.assertNotIn("sertifikat imtahanı", html)

    def test_on_course_page_shows_full_title(self):
        self._login(self.teacher)
        self.assertIn(FULL, self._dashboard(self.cert_course).content.decode())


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
