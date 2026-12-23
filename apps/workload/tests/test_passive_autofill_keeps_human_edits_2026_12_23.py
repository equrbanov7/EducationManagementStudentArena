"""Avto-doldurma insanın toxunduğu passiv dərsi silmir (sahib 2026-12-23).

Əvvəl müəllimin avtomatik passiv dərsə yazdığı mövzu əllə yeni passiv dərs açılanda və ya gecə işində dərslə birlikdə
silinirdi. Belə dərs əllə açılmış passiv kimi sayılır: saat hədəfi yenə rəsmi saatdan artıq olmur.
"""

from __future__ import annotations

from unittest import mock

from django.utils import translation

from apps.registrar import gradebook, passive_autofill
from apps.registrar.models import AttendanceStatus, Enrollment, Lesson, LessonMark
from apps.workload.models import TeachingTaskRow

from .factories import activate_member
from .test_official_hours_passive_2026_12_05 import User, _Base


class HumanEditsStayTest(_Base):
    code = "OFH"

    def setUp(self):
        self.teach_full_plan()
        self.apply()
        self.lectures = self.autos("lecture")  # 3 × 2 saat

    def _shrink(self, official=24):
        """Rəsmi saat müəllimin saatına enir — bütün avtomatik mühazirələr artıqdır."""
        TeachingTaskRow.objects.filter(pk=self.row.pk).update(official_lecture_hours=official)
        return self.apply()

    def _exists(self, lesson):
        return Lesson.objects.filter(pk=lesson.pk).exists()

    def test_lesson_with_own_topic_survives_and_counts_as_manual(self):
        lesson = self.lectures[-1]
        gradebook.update_lesson(lesson=lesson, topic="Müəllimin mövzusu", allow_past=True, allow_locked=True)
        report = self._shrink(26)
        self.assertTrue(self._exists(lesson))
        self.assertEqual(self.autos("lecture"), [])  # 24 + 2 (əl ilə) = 26 → avtomatik lazım deyil
        entry = next(entry for entry in report["kinds"] if entry["kind"] == "lecture")
        self.assertEqual((entry["manual"], entry["target"]), (2, 0))

    def test_topic_typed_before_this_rule_survives(self):
        lesson = self.lectures[-1]
        Lesson.objects.filter(pk=lesson.pk).update(topic="Əvvəl yazılmış mövzu")  # auto_passive hələ True-dur
        self._shrink()
        self.assertEqual([x.pk for x in self.autos("lecture")], [lesson.pk])

    def test_lesson_with_marks_survives(self):
        student = User.objects.create_user("ofh-student")
        activate_member(self.org, student, "student")
        enrollment = Enrollment.objects.create(organization=self.org, student=student, offering=self.offering)
        lesson = self.lectures[0]
        LessonMark.objects.create(
            organization=self.org, lesson=lesson, enrollment=enrollment, status=AttendanceStatus.PRESENT
        )
        self._shrink()
        self.assertEqual([x.pk for x in self.autos("lecture")], [lesson.pk])

    def test_untouched_lessons_are_still_removed_in_any_language(self):
        with translation.override("en"):
            topic = passive_autofill.auto_topic()
        Lesson.objects.filter(pk=self.lectures[0].pk).update(topic=topic)
        self._shrink()
        self.assertEqual(self.autos("lecture"), [])

    def test_edit_between_plan_and_delete_is_seen(self):
        lesson = self.lectures[-1]
        TeachingTaskRow.objects.filter(pk=self.row.pk).update(official_lecture_hours=24)
        plan = passive_autofill.plan_offering

        def plan_then_edit(*args, **kwargs):
            report = plan(*args, **kwargs)
            Lesson.objects.filter(pk=lesson.pk).update(topic="Elə indi yazılan mövzu")
            return report

        with mock.patch.object(passive_autofill, "plan_offering", plan_then_edit):
            report = self.apply()
        self.assertEqual([x.pk for x in self.autos("lecture")], [lesson.pk])
        entry = next(entry for entry in report["kinds"] if entry["kind"] == "lecture")
        self.assertNotIn(lesson.pk, entry["remove"])
