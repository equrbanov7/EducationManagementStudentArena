"""MR-001095 (2026-12-03): tam paylı həmkarın (bütün növlər, bütün sətirlər) yeni dərsi onun öz adına yazılır.

Modalın «Dərsin müəllimi» gizli sahəsi defolt olaraq açılışın sahibini göndərir; əvvəl tam əhatəli həmkar üçün qapı heç
nə etmirdi və mühazirəçinin dərsi seminarçının (açılışın sahibinin) adına düşürdü.
"""

from __future__ import annotations

from django.utils import timezone

from apps.registrar.models import Lesson, LessonKind
from core.rls import bypass_rls

from .test_journal_shares_2026_10_26 import _add_teacher, _ShareBase


class FullCoTeacherAddLessonTest(_ShareBase):
    def setUp(self):
        self.lecturer = _add_teacher(self, "jsh_full_lecturer")
        self._share(self.lecturer, kinds=["lecture", "seminar", "lab"])

    def _add_lesson(self, user, instructor):
        return self._client(user).post(
            self._url(),
            {
                "action": "add_lesson",
                "lesson_topic": "Mövzu",
                "lesson_date": timezone.localdate().isoformat(),
                "lesson_kind": "lecture",
                "lesson_hours": "2",
                "lesson_time": "13:35|15:05",
                "lesson_instructor": instructor,
            },
        )

    def _new_lesson(self):
        with bypass_rls():
            return Lesson.objects.get(offering=self.offering, start_time="13:35")

    def test_scope_is_full_but_not_owner(self):
        scope = self._scope(self.lecturer)
        self.assertTrue(scope.full)
        self.assertFalse(scope.is_owner)

    def test_modal_default_owner_id_is_replaced_by_co_teacher(self):
        response = self._add_lesson(self.lecturer, str(self.teacher.pk))
        self.assertEqual(response.status_code, 302)
        lesson = self._new_lesson()
        self.assertEqual((lesson.kind, lesson.instructor_id), (LessonKind.LECTURE, self.lecturer.pk))

    def test_owner_lesson_keeps_owner(self):
        response = self._add_lesson(self.teacher, str(self.teacher.pk))
        self.assertEqual(response.status_code, 302)
        self.assertEqual(self._new_lesson().instructor_id, self.teacher.pk)
