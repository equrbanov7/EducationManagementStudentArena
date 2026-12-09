"""Kurs təsvirindəki sertifikat cümlələri (sahib 2026-12-09: «mövcud olanlardan da götür»).

* açar sönülüdürsə 5 dildə «sertifikat» sözü olan BÜTÖV cümlələr göstərilmir, qalan mətn toxunulmazdır;
* açar yanılıdırsa təsvir dəyişməz qalır;
* bazadakı ``description`` heç vaxt dəyişmir; kataloq, kurs paneli və «Kurslarım» kartları ``public_description``-ı göstərir.
"""

from __future__ import annotations

from django.test import SimpleTestCase, override_settings
from django.urls import reverse

from apps.courses.certificates.description import public_description, strip_certificate_sentences
from apps.courses.it_catalog import COURSES as IT_COURSES
from apps.courses.it_catalog import INFRA_COURSE
from apps.courses.models import Course
from apps.courses.pro_catalog import COURSES as PRO_COURSES

from .test_course_certificates_2026_12_03 import _CertBase

PROMISE = "Sertifikat imtahanından ən azı 80% toplayan tələbə QR kodlu rəsmi «Python Programming & Automation» sertifikatı alır."
SEED = f"Python ilə avtomatlaşdırma: skriptlər, fayllar və API-lər. {PROMISE} Kurs 8 mövzudan ibarətdir."


class StripSentencesTest(SimpleTestCase):
    def test_azerbaijani_promise_removed_rest_kept(self):
        self.assertEqual(
            strip_certificate_sentences(SEED),
            "Python ilə avtomatlaşdırma: skriptlər, fayllar və API-lər. Kurs 8 mövzudan ibarətdir.",
        )

    def test_all_five_languages(self):
        cases = {
            "en": (
                "Learn Python. Students scoring 80% receive an official certificate! Have fun.",
                "Learn Python. Have fun.",
            ),
            "ru": ("Курс по Python. Студент получает официальный сертификат. Удачи.", "Курс по Python. Удачи."),
            "tr": (
                "Python kursu. Sınavı geçen öğrenci resmi sertifika alır. İyi çalışmalar.",
                "Python kursu. İyi çalışmalar.",
            ),
            "de": (
                "Python-Kurs. Wer 80 % erreicht, erhält ein offizielles Zertifikat. Viel Erfolg.",
                "Python-Kurs. Viel Erfolg.",
            ),
            "az_upper": ("Kurs. SERTİFİKAT VERİLİR. Son.", "Kurs. Son."),
        }
        for lang, (text, expected) in cases.items():
            self.assertEqual(strip_certificate_sentences(text), expected, lang)

    def test_text_without_certificate_is_untouched(self):
        text = "Birinci abzas. İkinci cümlə 3.5 saat!\n\n  Girintili sətir — dəyişmir.  "
        self.assertIs(strip_certificate_sentences(text), text)

    def test_paragraphs_preserved_and_empty_line_dropped(self):
        text = "Giriş abzası.\n\nSertifikat verilir.\n\nSon abzas."
        self.assertEqual(strip_certificate_sentences(text), "Giriş abzası.\n\nSon abzas.")
        self.assertEqual(strip_certificate_sentences("Yalnız sertifikat cümləsi."), "")

    def test_every_seeded_course_description_loses_promise_only(self):
        for spec in (*IT_COURSES, INFRA_COURSE, *PRO_COURSES):
            stripped = strip_certificate_sentences(spec["description"])
            self.assertTrue(stripped, spec["title"])
            self.assertNotRegex(stripped.lower(), "sertifikat")
            self.assertTrue(spec["description"].startswith(stripped.split(".")[0]), spec["title"])

    def test_switch_on_returns_text_unchanged(self):
        self.assertEqual(public_description(SEED), SEED)  # testlərdə defolt yanılı

    @override_settings(COURSE_CERTIFICATES_ENABLED=False)
    def test_switch_off_strips(self):
        self.assertNotIn("sertifikat", public_description(SEED).lower())
        self.assertEqual(public_description(""), "")


class RenderedDescriptionTest(_CertBase):
    def setUp(self):
        super().setUp()
        Course.objects.filter(pk=self.cert_course.pk).update(description=SEED, visibility=Course.VISIBILITY_UNIVERSITY)
        self.cert_course.refresh_from_db()

    def _pages(self):
        self._login(self.student)
        yield "dashboard", self._dashboard(self.cert_course).content.decode()
        yield "catalog", self.client.get(reverse("courses:catalog")).content.decode()
        yield "assigned", self.client.get(reverse("accounts:profile") + "?section=assigned-courses").content.decode()
        self._login(self.teacher)
        yield "my-courses", self.client.get(reverse("accounts:profile"), {"section": "my-courses"}).content.decode()

    @override_settings(COURSE_CERTIFICATES_ENABLED=False)
    def test_off_hides_promise_everywhere_and_keeps_db_text(self):
        for name, html in self._pages():
            self.assertIn("Kurs 8 mövzudan ibarətdir.", html, name)
            self.assertNotIn("QR kodlu rəsmi", html, name)
        self.cert_course.refresh_from_db()
        self.assertEqual(self.cert_course.description, SEED)
        # Redaktə forması xam mətni saxlayır — sahib/RİM yenə də görür və dəyişə bilir.
        self._login(self.teacher)
        html = self._dashboard(self.cert_course).content.decode()
        self.assertIn("QR kodlu rəsmi", html.split('id="id_description"', 1)[1][:1500])
        self.assertNotIn("QR kodlu rəsmi", html.split('class="cd-hero__desc"', 1)[1][:600])

    def test_on_shows_full_description(self):
        for name, html in self._pages():
            self.assertIn("QR kodlu rəsmi", html, name)
