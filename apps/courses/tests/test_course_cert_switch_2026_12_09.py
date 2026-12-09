"""Kurs sertifikatlarının ümumi açarı (sahib 2026-12-09: «sertifikat verilməsini dayandır … mövcudlardan da götür»).

Kilidlənən qaydalar:

* «Sistem tənzimləmələri» → «Kurslar» → ``courses.certificates_enabled`` (bool, defolt yanılı);
* ``accounts/0042`` miqrasiyası deploy anında sətri ``false`` ilə yazır — runtime settings yanılı olanda funksiya söndür;
* sönülüdə: yeni sertifikat verilmir, qoşulmaq rədd edilir, kurs paneli / kartı / kataloq süzgəci /
  «Sertifikatlarım» / açıq profil / nümunə / mətn redaktoru / sertifikat səhifəsi və PDF gizlənir;
  kurs formasında sahələr yoxdur və saxlanmış dəyərlər TOXUNULMUR; publik QR yoxlama səhifəsi işləyir;
* yanılıda (sətir ``true``) əvvəlki davranış qalır.
"""

from __future__ import annotations

from django.test import override_settings
from django.urls import reverse

from apps.accounts.models import RuntimeSetting
from apps.courses.certificates import eligibility
from apps.courses.certificates.issue import CertificateNotAllowed, issue_certificate
from apps.courses.certificates.switch import certificates_enabled, course_offers_certificate
from apps.courses.models import Course, CourseCertificate, CourseMembership
from core import runtime_settings as rs

from .test_course_certificates_2026_12_03 import _CertBase

KEY = "courses.certificates_enabled"
LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "course-cert-switch"}}


class SpecTest(_CertBase):
    def test_key_is_a_bool_in_courses_group(self):
        spec = rs.SPECS[KEY]
        self.assertEqual((spec.group, spec.kind), ("courses", "bool"))
        self.assertIn("courses", {code for code, _label in rs.GROUPS})
        self.assertEqual(str(spec.label), "Kurslarda sertifikat verilməsi")
        self.assertTrue(spec.default())

    def test_default_is_on_when_runtime_settings_are_off(self):
        # Testlərdə RUNTIME_SETTINGS_ENABLED=False — miqrasiyanın sətri oxunmur, əvvəlki davranış qalır.
        self.assertTrue(certificates_enabled())
        self.assertTrue(course_offers_certificate(self.cert_course))

    @override_settings(COURSE_CERTIFICATES_ENABLED=False)
    def test_environment_default_can_switch_off(self):
        self.assertFalse(certificates_enabled())

    def test_migration_seeds_false_row(self):
        # Paylaşılan test bazasında başqa testlər (TransactionTestCase flush) sətri silə bilər — miqrasiya
        # funksiyası birbaşa yoxlanılır: sətir yoxdursa ``false`` yaradır, varsa toxunmur.
        from importlib import import_module

        from django.apps import apps as django_apps

        mig = import_module("apps.accounts.migrations.0042_course_certificates_off_2026_12_09")
        RuntimeSetting.objects.filter(key=KEY).delete()
        mig.switch_off(django_apps, None)
        self.assertIs(RuntimeSetting.objects.get(key=KEY).value, False)
        RuntimeSetting.objects.filter(key=KEY).update(value=True)
        mig.switch_off(django_apps, None)
        self.assertIs(RuntimeSetting.objects.get(key=KEY).value, True)


@override_settings(RUNTIME_SETTINGS_ENABLED=True, CACHES=LOCMEM)
class _SwitchBase(_CertBase):
    def setUp(self):
        super().setUp()
        rs.invalidate()
        self.addCleanup(rs.invalidate)

    def _set(self, value: bool):
        RuntimeSetting.objects.update_or_create(key=KEY, defaults={"value": value})
        rs.invalidate()

    def _issue_while_on(self):
        self._set(True)
        self._attempt(self.student, 12)
        certificate = issue_certificate(course=self.cert_course, user=self.student)
        self._set(False)
        return certificate


class SwitchOffTest(_SwitchBase):
    def test_seeded_row_turns_feature_off(self):
        self._set(False)  # miqrasiyanın yazdığı sətir (paylaşılan bazada flush onu silə bilər)
        self.assertFalse(certificates_enabled())
        self.assertFalse(course_offers_certificate(self.cert_course))

    def test_no_new_certificate_is_issued(self):
        self._set(False)
        self._attempt(self.student, 12)
        self.assertEqual(eligibility.certificate_status(self.cert_course, self.student).state, "disabled")
        with self.assertRaises(CertificateNotAllowed):
            issue_certificate(course=self.cert_course, user=self.student)
        self._login(self.student)
        self.client.post(reverse("courses:certificate_claim", args=[self.cert_course.pk]))
        self.assertFalse(CourseCertificate.objects.exists())

    def test_join_is_hidden_and_refused(self):
        self._set(False)
        Course.objects.filter(pk=self.cert_course.pk).update(visibility=Course.VISIBILITY_UNIVERSITY)
        self._login(self.outsider)
        html = self._dashboard(self.cert_course).content.decode()
        self.assertNotIn(reverse("courses:certificate_join", args=[self.cert_course.pk]), html)
        self.assertNotIn("Sertifikat proqramına qoşul", html)
        self.client.post(reverse("courses:certificate_join", args=[self.cert_course.pk]))
        self.assertFalse(CourseMembership.objects.filter(course=self.cert_course, user=self.outsider).exists())

    def test_existing_certificate_hidden_but_publicly_verifiable(self):
        certificate = self._issue_while_on()
        self._login(self.student)
        self.assertEqual(self.client.get(reverse("courses:certificate_detail", args=[certificate.pk])).status_code, 404)
        self.assertEqual(self.client.get(reverse("courses:certificate_pdf", args=[certificate.pk])).status_code, 404)
        courses_html = self.client.get(reverse("accounts:profile") + "?section=assigned-courses").content.decode()
        self.assertNotIn("Sertifikatlarım", courses_html)
        self.assertNotIn(reverse("courses:certificate_detail", args=[certificate.pk]), courses_html)
        # Kurs paneli: tab, çip, «Sertifikata bax» yoxdur.
        html = self._dashboard(self.cert_course).content.decode()
        self.assertNotIn('data-cd-tab="certificate"', html)
        self.assertNotIn("Sertifikatlı", html)
        self.assertNotIn("crs-cert-chip", html)
        # Rəsmi sənəd: publik QR yoxlaması işləyir, qeyd silinmir.
        self.client.logout()
        public = self.client.get(reverse("verification:detail", args=[certificate.seal_code]))
        self.assertContains(public, "Frontend Developer")
        self.assertTrue(CourseCertificate.objects.filter(pk=certificate.pk).exists())

    def test_owner_and_rim_do_not_see_certificate_tab(self):
        self._issue_while_on()
        for user in (self.teacher, self.rim):
            self._login(user)
            html = self._dashboard(self.cert_course).content.decode()
            self.assertNotIn('data-cd-tab="certificate"', html)
            self.assertNotIn("Verilmiş sertifikatlar", html)

    def test_sample_and_texts_pages_refuse(self):
        self._set(False)
        self._login(self.rim)
        for name in ("courses:certificate_sample", "courses:certificate_sample_pdf", "courses:certificate_texts"):
            self.assertEqual(self.client.get(reverse(name)).status_code, 404, name)

    def test_course_form_hides_fields_and_keeps_stored_values(self):
        self._set(False)
        self._login(self.rim)
        html = self.client.get(reverse("courses:create_course") + "?modal=1").content.decode()
        self.assertNotIn('name="certificate_enabled"', html)
        self.assertNotIn("Sertifikatlı kurs", html)
        self._login(self.teacher)
        response = self.client.post(
            reverse("courses:edit_course", args=[self.cert_course.pk]),
            {"title": "Frontend inkişaf 2", "status": "published"},
            HTTP_X_REQUESTED_WITH="XMLHttpRequest",
        )
        self.assertIn(response.status_code, (200, 302))
        self.cert_course.refresh_from_db()
        self.assertEqual(self.cert_course.title, "Frontend inkişaf 2")
        self.assertTrue(self.cert_course.certificate_enabled)
        self.assertEqual(
            (self.cert_course.certificate_track, self.cert_course.certificate_exam_id), ("frontend", self.exam.pk)
        )

    def test_catalog_filter_hidden_and_ignored(self):
        self._set(False)
        Course.objects.filter(pk=self.cert_course.pk).update(visibility=Course.VISIBILITY_UNIVERSITY)
        response = self.client.get(reverse("courses:catalog"), {"cc_cert": "yes"})
        self.assertEqual(response.status_code, 200)
        names = {field["name"] for field in response.context["catalog"]["filter_fields"]}
        self.assertNotIn("cc_cert", names)
        self.assertNotIn("crs-cert-chip", response.content.decode())
        self.assertIn(self.cert_course.pk, {course.pk for course in response.context["catalog"]["courses"]})

    def test_my_courses_header_hides_sample_link(self):
        self._set(False)
        html = self.client.get(reverse("accounts:profile"), {"section": "my-courses"}).content.decode()
        self.assertNotIn("data-mc-cert-sample-link", html)
        self.assertNotIn('name="mc_cert"', html)
        self.assertNotIn("crs-cert-chip", html)

    def test_public_profile_hides_course_certificates(self):
        certificate = self._issue_while_on()
        Course.objects.filter(pk=self.cert_course.pk).update(visibility=Course.VISIBILITY_UNIVERSITY)
        self._login(self.outsider)
        teacher_html = self.client.get(
            reverse("accounts:public_profile", args=[self.teacher.username])
        ).content.decode()
        self.assertIn("Frontend inkişaf", teacher_html)
        self.assertNotIn("ppx-chip--gold", teacher_html)
        self.assertNotIn(reverse("courses:certificate_sample"), teacher_html)
        student_html = self.client.get(
            reverse("accounts:public_profile", args=[self.student.username])
        ).content.decode()
        self.assertNotIn(certificate.seal_code, student_html)


class SwitchOnTest(_SwitchBase):
    def test_on_keeps_previous_behaviour(self):
        self._set(True)
        self.assertTrue(certificates_enabled())
        self._attempt(self.student, 12)
        self._login(self.student)
        html = self._dashboard(self.cert_course).content.decode()
        self.assertIn('data-cd-tab="certificate"', html)
        self.assertIn("Sertifikatı al", html)
        self.client.post(reverse("courses:certificate_claim", args=[self.cert_course.pk]))
        certificate = CourseCertificate.objects.get(course=self.cert_course, user=self.student)
        self.assertEqual(self.client.get(reverse("courses:certificate_detail", args=[certificate.pk])).status_code, 200)
        courses_html = self.client.get(reverse("accounts:profile") + "?section=assigned-courses").content.decode()
        self.assertIn("Sertifikatlarım", courses_html)
        self._login(self.rim)
        self.assertEqual(self.client.get(reverse("courses:certificate_sample")).status_code, 200)
        html = self.client.get(reverse("courses:create_course") + "?modal=1").content.decode()
        self.assertIn('name="certificate_enabled"', html)
        self._login(self.teacher)
        html = self.client.get(reverse("accounts:profile"), {"section": "my-courses"}).content.decode()
        self.assertIn("data-mc-cert-sample-link", html)
        self.assertIn('name="mc_cert"', html)
