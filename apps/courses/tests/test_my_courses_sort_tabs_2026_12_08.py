"""«Kurslarım» (sahib 2026-12-08): «Ən çox baxılan» / «Ən çox bəyənilən» sıralaması; kataloq + statistika yeni tabda."""

from __future__ import annotations

from django.contrib.auth import get_user_model
from django.utils import timezone

from apps.courses.course_list import build_teacher_course_list
from apps.courses.models import Course, CourseLike, CourseViewDay

from .test_subject_share_oversight_2026_12_01 import _CatalogBase

User = get_user_model()


class MyCoursesSortTabsTest(_CatalogBase):
    def setUp(self):
        super().setUp()
        self.popular = Course.objects.create(owner=self.teacher, title="Populyar", organization=self.org)
        today = timezone.localdate()
        for index in range(2):
            fan = User.objects.create_user(f"mcs_fan{index}", f"mcs_fan{index}@qku.edu.az", "pw")
            CourseLike.objects.create(organization=self.org, course=self.popular, user=fan)
            CourseViewDay.objects.create(organization=self.org, course=self.popular, user=fan, day=today)

    def _titles(self, sort):
        base = Course.objects.filter(pk__in=[self.course.pk, self.popular.pk])
        context = build_teacher_course_list(base_queryset=base, params={"mc_sort": sort}, user=self.teacher)
        return [course.title for course in context["courses"]]

    def test_viewers_and_likes_sorts(self):
        self.assertEqual(self._titles("viewers")[0], "Populyar")
        self.assertEqual(self._titles("likes")[0], "Populyar")

    def test_sort_select_offers_new_options(self):
        self._login(self.teacher)
        response = self.client.get("/accounts/profile/", {"section": "my-courses"})
        html = response.content.decode()
        self.assertIn('value="viewers"', html)
        self.assertIn('value="likes"', html)
        self.assertIn('data-mc-catalog-link\n   target="_blank" rel="noopener"', html)
        self.assertIn('data-mc-stats-link\n   target="_blank" rel="noopener"', html)
