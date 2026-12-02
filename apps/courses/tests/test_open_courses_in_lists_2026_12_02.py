"""Sahib 2026-12-02: «Kurslarım yerində bütün uni ilə paylaşanda hamı görmür».

«Bütün universitet» görünürlüklü yayımlanmış kurs əvvəl yalnız kataloqda idi; indi tələbənin «Təyin olunmuş kurslar»
və müəllimin «Kurslarım» bölmələrində ayrıca «Hamıya açıq kurslar» blokunda görünür. Qaralama, «yalnız qruplar»,
baxanın öz kursu və artıq üzv olduğu kurs bu blokda göstərilmir.
"""

from __future__ import annotations

from django.contrib.auth import get_user_model

from apps.accounts.models import ProfileRole
from apps.courses.models import Course, CourseMembership
from apps.courses.open_courses import open_courses_for

from .test_subject_share_oversight_2026_12_01 import _CatalogBase

User = get_user_model()
BLOCK = "data-mc-open-courses"


class OpenCoursesInListsTest(_CatalogBase):
    def setUp(self):
        super().setUp()
        self.course.visibility = Course.VISIBILITY_UNIVERSITY
        self.course.status = "published"
        self.course.title = "Açıq AI kursu"
        self.course.save()

    def _section(self, user, section):
        self._login(user)
        response = self.client.get("/accounts/profile/", {"section": section})
        self.assertEqual(response.status_code, 200)
        return response

    def test_selector_rules(self):
        groups_only = Course.objects.create(owner=self.teacher, title="Qrup kursu", organization=self.org)
        draft = Course.objects.create(
            owner=self.teacher,
            title="Qaralama açıq",
            organization=self.org,
            status="draft",
            visibility=Course.VISIBILITY_UNIVERSITY,
        )
        ids = {course.pk for course in open_courses_for(self.outsider, self.org)}
        self.assertEqual(ids, {self.course.pk})
        self.assertNotIn(groups_only.pk, ids)
        self.assertNotIn(draft.pk, ids)
        self.assertEqual(open_courses_for(self.teacher, self.org), [])  # öz kursu öz siyahısındadır
        CourseMembership.objects.create(course=self.course, user=self.outsider, role="student")
        self.assertEqual(open_courses_for(self.outsider, self.org), [])  # üzvdür — öz siyahısında görünür
        self.assertEqual(open_courses_for(self.outsider, None), [])

    def test_student_sees_open_course_in_assigned_courses(self):
        response = self._section(self.outsider, "assigned-courses")
        self.assertContains(response, BLOCK)
        self.assertContains(response, "Açıq AI kursu")
        self.assertEqual([course.pk for course in response.context["open_courses"]], [self.course.pk])

    def test_other_teacher_sees_open_course_in_my_courses(self):
        other = User.objects.create_user("oc_teacher2", "oc2@example.com", "pw")
        self._join(other, ProfileRole.TEACHER, "teacher")
        response = self._section(other, "my-courses")
        self.assertContains(response, BLOCK)
        self.assertContains(response, "Açıq AI kursu")

    def test_owner_has_no_duplicate_block(self):
        response = self._section(self.teacher, "my-courses")
        self.assertNotContains(response, BLOCK)

    def test_groups_only_course_not_shown(self):
        self.course.visibility = Course.VISIBILITY_GROUPS
        self.course.save()
        response = self._section(self.outsider, "assigned-courses")
        self.assertNotContains(response, BLOCK)
