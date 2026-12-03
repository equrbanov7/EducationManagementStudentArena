"""Kurslar 2026-12-02 (sahib): «Fənnə aid deyil — ümumi kurs» seçimi.

Yükü olan müəllim fənnə bağlı olmayan kurs (məs. bütün universitet üçün «AI alətləri») yarada bilsin:
* 2026-12-03 (sahib «fənn seçmək məcbur deyil»): boş seçim = ümumi kurs, istənilən görünürlüklə;
* kurs fənnsiz və kafedrasız yaranır, heç bir qrup/tələbə əlavə olunmur, bildiriş getmir.
"""

from __future__ import annotations

from django.urls import reverse

from apps.courses.forms import CourseForm
from apps.courses.models import Course, CourseMembership
from apps.notifications.models import InAppNotification

from .test_subject_share_oversight_2026_12_01 import AJAX, _CatalogBase


class GeneralCourseOptionTest(_CatalogBase):
    URL = reverse("courses:create_course") + "?modal=1"

    def test_modal_offers_general_option(self):
        html = self.client.get(self.URL).content.decode()
        self.assertIn('<option value="" selected>Fənnə aid deyil', html)

    def test_general_course_allowed_with_group_visibility(self):
        response = self.client.post(
            self.URL,
            {"status": "draft", "title": "AI bələdçisi", "subject": CourseForm.GENERAL_SUBJECT, "visibility": "groups"},
            **AJAX,
        )
        self.assertEqual(response.status_code, 200, response.content)
        course = Course.objects.get(title="AI bələdçisi")
        self.assertIsNone(course.subject_id)
        self.assertFalse(course.is_university_wide)

    def test_general_university_course_has_no_subject_and_no_members(self):
        response = self.client.post(
            self.URL,
            {
                "status": "draft",
                "title": "AI bələdçisi",
                "subject": CourseForm.GENERAL_SUBJECT,
                "visibility": "university",
            },
            **AJAX,
        )
        self.assertEqual(response.status_code, 200, response.content)
        course = Course.objects.get(pk=response.json()["course_id"])
        self.assertIsNone(course.subject_id)
        self.assertIsNone(course.unit_id)
        self.assertTrue(course.is_university_wide)
        self.assertFalse(CourseMembership.objects.filter(course=course, role="student").exists())
        self.assertFalse(InAppNotification.objects.filter(recipient=self.student).exists())

    def test_regular_subject_choice_still_attaches_groups(self):
        response = self.client.post(
            self.URL, {"status": "draft", "title": "Fənn kursu", "subject": str(self.subject.pk)}, **AJAX
        )
        self.assertEqual(response.status_code, 200, response.content)
        course = Course.objects.get(title="Fənn kursu")
        self.assertEqual(course.subject_id, self.subject.pk)
        self.assertTrue(CourseMembership.objects.filter(course=course, user=self.student).exists())
