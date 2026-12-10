"""Sahib 2026-12-10 — «İntensiv kurs»: ayrıca «Laboratoriya» sətri + «Praktiki məşğələ» seçimi.

Sahib: «burda laboratoriya yoxdu onu da fix et, bir də bəzi fənlərdə praktiki məşğələ olur seminar yerinə onu da».

1. ``lab_hours`` / ``official_lab_hours`` → sətrin ``lab_plan`` / ``lab_total`` / ``official_lab_hours``, bölgü
   ``Activity.LAB``, açılışın ``lesson_hours``-u üç növün cəmi; passiv avto-doldurma lab-ı adi sətir kimi ayrıca sayır.
2. ``seminar_is_practical`` — yalnız ad: sətirdə saxlanılır və intensivin jurnalına (``practical_sync``) keçir.
3. Köhnə çağırış (lab / seçim göndərmir) dəyişmir: lab = 0, «Seminar», lab dərsi seminar saatına sayılır.
"""

from __future__ import annotations

import datetime

from django.test import SimpleTestCase
from django.urls import reverse

from apps.registrar.models import CourseOffering, Lesson
from apps.workload.models import TeacherAssignment, TeachingTaskRow
from apps.workload.services import WorkloadDenied, resolve_actor
from apps.workload.services.intensive import _flag, _official
from apps.workload.services.intensive_hours import change_intensive_hours
from apps.workload.services.intensive_norm import subject_norm_hours
from apps.workload.services.passive_targets import passive_targets

from .factories import make_row, make_task
from .test_intensive_passive_2026_12_06 import _Base

REASON = "Laboratoriya saatı dəqiqləşdi"


class OfficialHelperTest(SimpleTestCase):
    """``_official`` / ``_flag`` — DB-siz qaydalar."""

    def test_no_official_fields_means_zero(self):
        self.assertEqual(_official(4, 6, None, None), (0, 0, 0))
        self.assertEqual(_official(4, 6, None, None, 2, None), (0, 0, 0))

    def test_old_two_kind_call_gets_zero_lab(self):
        self.assertEqual(_official(4, 6, 10, 10), (10, 10, 0))

    def test_lab_is_checked_against_its_own_official(self):
        self.assertEqual(_official(4, 6, 10, 10, 2, 4), (10, 10, 4))
        with self.assertRaises(WorkloadDenied) as ctx:
            _official(4, 6, 10, 10, 6, 4)
        self.assertEqual(ctx.exception.code, "workload.official_below_plan")
        self.assertIn("Laboratoriya", ctx.exception.message)
        self.assertEqual(_official(0, 0, None, None, 2, 2), (0, 0, 2))  # yalnız lab rəsmi saatı da kifayətdir

    def test_flag(self):
        for value in ("1", "on", "true", True, 1):
            self.assertTrue(_flag(value))
        for value in (None, "", "0", "off", False, 0):
            self.assertFalse(_flag(value))


class IntensiveLabCreateTest(_Base):
    def test_lab_row_assignments_and_offering_hours(self):
        self.make(lecture=4, seminar=6, lab_hours=2, official=(10, 10), official_lab_hours=4)
        row = self.row
        self.assertEqual((row.lab_plan, row.lab_total, row.official_lab_hours), (2, 2, 4))
        self.assertEqual(row.total_hours, 12)
        hours = dict(TeacherAssignment.objects.filter(row=row).values_list("activity", "hours"))
        self.assertEqual(hours, {"lecture": 4, "seminar": 6, "lab": 2})
        self.assertEqual(self.offering.lesson_hours, 12)

    def test_old_callers_keep_lab_zero_and_seminar(self):
        self.make()
        self.assertEqual((self.row.lab_total, self.row.official_lab_hours), (0, 0))
        self.assertFalse(self.row.seminar_is_practical)
        self.assertFalse(self.offering.seminar_is_practical)
        self.assertEqual(self.offering.lesson_hours, 10)

    def test_lab_above_official_lab_is_refused(self):
        with self.assertRaises(WorkloadDenied) as ctx:
            self.make(lab_hours=6, official_lab_hours=4)
        self.assertEqual(ctx.exception.code, "workload.official_below_plan")

    def test_practical_choice_is_saved_and_reaches_the_journal(self):
        self.make(seminar_is_practical="1")
        self.assertTrue(self.row.seminar_is_practical)
        self.assertTrue(self.offering.seminar_is_practical)


class IntensiveLabChangeTest(_Base):
    def _change(self, **kwargs):
        params = {
            "organization": self.org,
            "actor": resolve_actor(self.head, self.org),
            "row_id": self.row.pk,
            "lecture_hours": 4,
            "seminar_hours": 6,
            "reason": REASON,
        }
        params.update(kwargs)
        return change_intensive_hours(**params)

    def test_lab_change_and_omitted_lab_keeps_value(self):
        self.make(lab_hours=2, official=(10, 10), official_lab_hours=4)
        result = self._change(lab_hours=4)
        self.assertEqual((result["lab"], result["total"], result["official_lab"]), (4, 14, 4))
        self.assertEqual(
            dict(TeacherAssignment.objects.filter(row=self.row).values_list("activity", "hours"))["lab"], 4
        )
        result = self._change()  # köhnə çağırış: lab sahəsi yoxdur — dəyişmir
        self.assertEqual((result["lab"], result["total"]), (4, 14))
        self.offering.refresh_from_db()
        self.assertEqual(self.offering.lesson_hours, 14)
        result = self._change(lab_hours=0)
        self.assertEqual(result["lab"], 0)
        self.assertNotIn("lab", set(TeacherAssignment.objects.filter(row=self.row).values_list("activity", flat=True)))

    def test_held_lab_is_checked_separately_when_lab_is_its_own_kind(self):
        self.make(lab_hours=2, official=(10, 10), official_lab_hours=4)
        self.teach([(datetime.date(2026, 9, 14), "lab")])
        with self.assertRaises(WorkloadDenied) as ctx:
            self._change(lab_hours=0)
        self.assertEqual(ctx.exception.code, "workload.intensive_hours_below_held")
        self.assertIn("Laboratoriya", ctx.exception.message)
        result = self._change(seminar_hours=0)  # lab dərsi seminar saatına sayılmır
        self.assertEqual(result["held"], {"lecture": 0, "seminar": 0, "lab": 2})

    def test_practical_toggle_on_and_off(self):
        self.make()
        self._change(seminar_is_practical="1")
        self.row.refresh_from_db()
        self.offering.refresh_from_db()
        self.assertTrue(self.row.seminar_is_practical and self.offering.seminar_is_practical)
        self._change()  # seçim göndərilməyib — dəyişmir
        self.offering.refresh_from_db()
        self.assertTrue(self.offering.seminar_is_practical)
        self._change(seminar_is_practical="0")
        self.offering.refresh_from_db()
        self.assertFalse(self.offering.seminar_is_practical)


class IntensiveLabPassiveTest(_Base):
    def test_targets_include_lab(self):
        self.make(lab_hours=2, official=(10, 10), official_lab_hours=4)
        self.assertEqual(
            passive_targets(self.offering)["lab"], {"official": 4, "plan": 2, "teacher_id": self.teacher.pk}
        )

    def test_lab_gap_is_filled_as_lab_and_not_counted_into_seminar(self):
        self.make(lab_hours=2, official=(10, 10), official_lab_hours=4)
        self.full_plan()
        self.teach([(datetime.date(2026, 9, 11), "lab")])
        self.apply()
        self.assertEqual(sum(x.hours for x in self.autos("lecture")), 6)  # 10 − 4
        self.assertEqual(sum(x.hours for x in self.autos("seminar")), 4)  # 10 − 6 (lab dərsi seminara sayılmır)
        self.assertEqual(sum(x.hours for x in self.autos("lab")), 2)  # 4 − 2

    def test_nothing_until_lab_hours_are_also_taught(self):
        self.make(lab_hours=2, official=(10, 10), official_lab_hours=4)
        self.full_plan()  # mühazirə + seminar tamdır, lab hələ keçilməyib
        self.apply()
        self.assertFalse(Lesson.objects.filter(offering=self.offering, auto_passive=True).exists())


class IntensiveNormLabPracticalTest(_Base):
    def test_norm_keeps_lab_apart_and_suggests_practical(self):
        task = make_task(self.org, self.chair)
        row = make_row(task, self.stack, lecture_total=30, seminar_total=10)
        TeachingTaskRow.objects.filter(pk=row.pk).update(
            official_lecture_hours=30, official_seminar_hours=15, official_lab_hours=15, seminar_is_practical=True
        )
        hours = subject_norm_hours(
            organization=self.org, subject_id=str(self.stack["subject"].pk), period=self.stack["period"]
        )
        self.assertEqual((hours["seminar"], hours["lab"], hours["total"]), (15, 15, 60))
        self.assertTrue(hours["practical"])


class IntensiveLabHttpTest(_Base):
    def test_create_with_lab_and_practical_over_http(self):
        from django.test import Client

        client = Client()
        client.force_login(self.head)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        response = client.post(
            reverse("workload:action"),
            {
                "action": "intensive_create",
                "chair": str(self.chair.pk),
                "subject": str(self.stack["subject"].pk),
                "teacher": str(self.teacher.pk),
                "students": [str(self.student.pk)],
                "lecture_hours": "10",
                "seminar_hours": "6",
                "lab_hours": "4",
                "official_lecture_hours": "30",
                "official_seminar_hours": "15",
                "official_lab_hours": "15",
                "seminar_is_practical": "1",
                "starts_on": "2026-11-02",
                "ends_on": "2026-11-27",
                "note": "Akademik fərq",
            },
        )
        self.assertEqual(response.status_code, 200, response.content)
        row = TeachingTaskRow.objects.get(pk=response.json()["row_id"])
        self.assertEqual((row.lab_total, row.official_lab_hours, row.total_hours), (4, 15, 20))
        self.assertTrue(row.seminar_is_practical)
        offering = CourseOffering.objects.get(pk=row.intensive_offering_id)
        self.assertTrue(offering.seminar_is_practical)
        self.assertEqual(offering.lesson_hours, 20)
