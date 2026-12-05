"""Kurslar 2026-12-05 (sahib): «Kursu redaktə et» pəncərəsində fənlə əlaqələndirmə (məcburi deyil).

Yaradılışdakı fənn seçicisi (``CourseForm.subject``) redaktədə də var:
* seçimlər = kurs sahibinin cari dövrdə dərs dediyi fənlər + kursun HAZIRKI fənni (artıq demirsə də);
* kursun cari fənni əvvəlcədən seçili gəlir; «Fənnə aid deyil» əlaqəni silir;
* sahə göndərilməyəndə (köhnə forma / API) fənn dəyişmir; tanınmayan fənn rədd olunur;
* redaktədə qruplara / üzvlərə toxunulmur (yaradılışdan fərqli olaraq).
"""

from __future__ import annotations

from django.urls import reverse

from apps.courses.models import CourseMembership
from apps.registrar.models import Subject

from .test_subject_share_oversight_2026_12_01 import AJAX, _CatalogBase


class CourseSubjectEditTest(_CatalogBase):
    def setUp(self):
        super().setUp()
        self.url = reverse("courses:edit_course", args=[self.course.pk])

    def _post(self, **data):
        payload = {"title": self.course.title, "status": "draft", **data}
        return self.client.post(self.url, payload, **AJAX)

    def test_edit_form_offers_taught_subjects_and_general_option(self):
        html = self.client.get(self.url, **AJAX).content.decode()
        self.assertIn('name="subject"', html)
        self.assertIn('<option value="" selected>Fənnə aid deyil', html)
        self.assertIn(f'<option value="{self.subject.pk}">Kompüter qrafikası (CC-101)</option>', html)
        # Redaktədə «əlavə olunacaq qruplar» önizləməsi yoxdur — üzvlər dəyişmir.
        self.assertNotIn("emsCcSubjectGroups", html)
        self.assertNotIn("data-ems-cc-groups", html)
        self.assertNotIn("{#", html)  # şablon şərhi mətn kimi sızmır

    def test_dashboard_modal_prefills_current_subject(self):
        self.course.subject = self.subject
        self.course.save(update_fields=["subject"])
        html = self._dashboard(self.course).content.decode()
        self.assertIn(f'<option value="{self.subject.pk}" selected>Kompüter qrafikası (CC-101)</option>', html)

    def test_link_subject_moves_course_to_chair_without_touching_members(self):
        response = self._post(subject=str(self.subject.pk))
        self.assertEqual(response.status_code, 200, response.content)
        self.course.refresh_from_db()
        self.assertEqual(self.course.subject_id, self.subject.pk)
        self.assertEqual(self.course.unit_id, self.chair.pk)
        self.assertFalse(CourseMembership.objects.filter(course=self.course, user=self.student).exists())

    def test_clear_subject_and_missing_field_keeps_it(self):
        self.course.subject, self.course.unit = self.subject, self.chair
        self.course.save(update_fields=["subject", "unit"])
        # Köhnə forma / API fənni göndərmir — əlaqə qalır.
        response = self._post(title="Yeni ad")
        self.assertEqual(response.status_code, 200, response.content)
        self.course.refresh_from_db()
        self.assertEqual((self.course.title, self.course.subject_id), ("Yeni ad", self.subject.pk))
        # «Fənnə aid deyil» — əlaqə silinir, kafedra yerində qalır.
        response = self._post(subject="")
        self.assertEqual(response.status_code, 200, response.content)
        self.course.refresh_from_db()
        self.assertIsNone(self.course.subject_id)
        self.assertEqual(self.course.unit_id, self.chair.pk)

    def test_current_subject_no_longer_taught_stays_selectable(self):
        old = Subject.objects.create(
            organization=self.org, code="CC-OLD", name="Köhnə fənn", chair_unit=self.other_chair
        )
        self.course.subject = old
        self.course.save(update_fields=["subject"])
        html = self.client.get(self.url, **AJAX).content.decode()
        self.assertIn(f'<option value="{old.pk}" selected>Köhnə fənn (CC-OLD)</option>', html)
        response = self._post(subject=str(old.pk), title="Saxla")
        self.assertEqual(response.status_code, 200, response.content)
        self.course.refresh_from_db()
        self.assertEqual(self.course.subject_id, old.pk)

    def test_unknown_subject_is_rejected(self):
        foreign = Subject.objects.create(organization=self.org, code="CC-X", name="Yad fənn", chair_unit=self.chair)
        response = self._post(subject=str(foreign.pk))
        self.assertEqual(response.status_code, 400)
        self.course.refresh_from_db()
        self.assertIsNone(self.course.subject_id)
