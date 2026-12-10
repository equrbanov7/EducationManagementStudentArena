"""Sahib 2026-12-06 — «İntensiv kurs»: fənnin adi (rəsmi) saatı + qalan saatın «Passiv» avto-doldurması.

1. Dialoq fənnin adi saatını təklif edir (``intensive_norm``: «Dərs yükü»ndəki rəsmi saat → tədris planı) və
   intensiv sətrə ``official_*_hours`` kimi yazır; intensivin saatı ondan çox ola bilməz.
2. Müəllim intensivin öz saatını jurnalda tam yazandan sonra qalan hissə (mühazirə/seminar ayrıca) passiv dərslərlə
   dolur: semestrin əvvəlindən intensivin son dərs gününə qədər, bayram keçilir, müəllimin və TƏLƏBƏLƏRİN cədvəli ilə
   toqquşmur. Adi (qrup) jurnalların qaydası dəyişmir.
"""

from __future__ import annotations

import datetime

from django.test import override_settings
from django.urls import reverse

from apps.organizations.models import AcademicHoliday
from apps.registrar import passive_autofill
from apps.registrar.models import CourseOffering, CurriculumSubject, Lesson, ScheduleSlot
from apps.registrar.services import get_or_create_offering
from apps.workload.models import TeachingTaskRow
from apps.workload.services import WorkloadDenied, resolve_actor
from apps.workload.services.intensive_hours import change_intensive_hours
from apps.workload.services.intensive_norm import subject_norm_hours
from apps.workload.services.passive_targets import passive_targets

from .factories import make_row, make_task
from .test_intensive_2026_10_25 import _IntensiveBase

TODAY = datetime.date(2026, 12, 5)


class _Base(_IntensiveBase):
    def make(self, lecture=4, seminar=6, official=(10, 10), **kwargs):
        params = {
            "lecture_hours": lecture,
            "seminar_hours": seminar,
            "official_lecture_hours": official[0],
            "official_seminar_hours": official[1],
            "starts_on": "2026-09-14",
            "ends_on": "2026-10-30",
        }
        params.update(kwargs)
        result = self._create(**params)
        self.offering = CourseOffering.objects.select_related("period", "organization").get(pk=result["offering_id"])
        self.row = TeachingTaskRow.objects.get(pk=result["row_id"])
        return result

    def teach(self, plan):
        """``[(tarix, növ)]`` — 2 saatlıq dərslər (siqnalsız: tətik testləri öz dərsini ayrıca yazır)."""
        Lesson.objects.bulk_create(
            [
                Lesson(
                    organization=self.org,
                    offering=self.offering,
                    date=day,
                    kind=kind,
                    hours=2,
                    start_time=datetime.time(13, 30),
                    end_time=datetime.time(15, 0),
                    instructor=self.teacher,
                )
                for day, kind in plan
            ]
        )

    def full_plan(self):
        """Mühazirə 2 × 2 = 4, seminar 3 × 2 = 6 — 14–18.09 (son dərs günü 18.09)."""
        self.teach(
            [
                (datetime.date(2026, 9, 14), "lecture"),
                (datetime.date(2026, 9, 15), "lecture"),
                (datetime.date(2026, 9, 16), "seminar"),
                (datetime.date(2026, 9, 17), "seminar"),
                (datetime.date(2026, 9, 18), "seminar"),
            ]
        )

    def autos(self, kind=None):
        queryset = Lesson.objects.filter(offering=self.offering, auto_passive=True).order_by("date", "start_time")
        return list(queryset.filter(kind=kind) if kind else queryset)

    def apply(self, **kwargs):
        return passive_autofill.apply_offering(self.offering, today=TODAY, **kwargs)


class IntensiveOfficialHoursTest(_Base):
    def test_official_hours_are_stored_on_the_intensive_row(self):
        self.make(official=(45, 30))
        self.assertEqual((self.row.official_lecture_hours, self.row.official_seminar_hours), (45, 30))
        self.assertEqual((self.row.lecture_total, self.row.seminar_total), (4, 6))

    def test_official_below_intensive_hours_is_refused(self):
        with self.assertRaises(WorkloadDenied) as ctx:
            self.make(official=(2, 30))
        self.assertEqual(ctx.exception.code, "workload.official_below_plan")
        with self.assertRaises(WorkloadDenied) as ctx:
            self.make(official=(0, 0))
        self.assertEqual(ctx.exception.code, "workload.official_hours_required")

    def test_old_callers_without_official_keep_zero(self):
        result = self._create()
        row = TeachingTaskRow.objects.get(pk=result["row_id"])
        self.assertEqual((row.official_lecture_hours, row.official_seminar_hours), (0, 0))

    def test_change_hours_keeps_official_floor_and_can_update_it(self):
        self.make(official=(10, 10))
        actor = resolve_actor(self.head, self.org)
        with self.assertRaises(WorkloadDenied) as ctx:
            change_intensive_hours(
                organization=self.org, actor=actor, row_id=self.row.pk, lecture_hours=12, seminar_hours=6,
                reason="Saat planı dəqiqləşdi",
            )  # fmt: skip
        self.assertEqual(ctx.exception.code, "workload.official_below_plan")
        result = change_intensive_hours(
            organization=self.org, actor=actor, row_id=self.row.pk, lecture_hours=12, seminar_hours=6,
            reason="Saat planı dəqiqləşdi", official_lecture_hours=15, official_seminar_hours=10,
        )  # fmt: skip
        self.assertEqual((result["official_lecture"], result["official_seminar"]), (15, 10))


class SubjectNormTest(_Base):
    def test_norm_from_workload_official_hours(self):
        task = make_task(self.org, self.chair)
        row = make_row(task, self.stack, lecture_total=30, seminar_total=10)
        TeachingTaskRow.objects.filter(pk=row.pk).update(
            official_lecture_hours=45, official_seminar_hours=20, official_lab_hours=10
        )
        hours = subject_norm_hours(
            organization=self.org, subject_id=str(self.stack["subject"].pk), period=self.stack["period"]
        )
        # 2026-12-10: laboratoriya öz sətrindədir — seminara qatılmır.
        self.assertEqual(
            hours,
            {"lecture": 45, "seminar": 20, "lab": 10, "total": 75, "source": "workload", "practical": False},
        )

    def test_norm_falls_back_to_curriculum_and_empty(self):
        CurriculumSubject.objects.create(
            organization=self.org, curriculum=self.curriculum, subject=self.stack["subject"], semester_number=1,
            lecture_hours=30, seminar_hours=15,
        )  # fmt: skip
        hours = subject_norm_hours(organization=self.org, subject_id=str(self.stack["subject"].pk))
        self.assertEqual(
            (hours["lecture"], hours["seminar"], hours["total"], hours["source"]), (30, 15, 45, "curriculum")
        )
        self.assertEqual(subject_norm_hours(organization=self.org, subject_id="pozuq")["source"], "")


class IntensiveTargetsTest(_Base):
    def test_provider_reads_the_intensive_row(self):
        self.make(official=(10, 10))
        targets = passive_targets(self.offering)
        self.assertEqual(targets["lecture"], {"official": 10, "plan": 4, "teacher_id": self.teacher.pk})
        self.assertEqual(targets["seminar"], {"official": 10, "plan": 6, "teacher_id": self.teacher.pk})

    def test_no_official_no_targets(self):
        result = self._create()
        offering = CourseOffering.objects.get(pk=result["offering_id"])
        self.assertEqual(passive_targets(offering), {})


class IntensiveAutofillTest(_Base):
    def test_nothing_before_teacher_finishes_intensive_hours(self):
        self.make()
        self.teach([(datetime.date(2026, 9, 14), "lecture")])
        report = self.apply()
        self.assertEqual(report["skipped"], "")
        self.assertEqual(self.autos(), [])

    def test_fills_rest_per_kind_from_semester_start_until_last_lesson_day(self):
        self.make(official=(10, 10))
        self.full_plan()
        self.apply()
        self.assertEqual(sum(x.hours for x in self.autos("lecture")), 6)  # 10 − 4
        self.assertEqual(sum(x.hours for x in self.autos("seminar")), 4)  # 10 − 6
        dates = [x.date for x in self.autos()]
        self.assertEqual(dates[0], datetime.date(2026, 9, 1))  # semestrin ilk günü
        self.assertTrue(all(datetime.date(2026, 9, 1) <= day <= datetime.date(2026, 9, 18) for day in dates))
        self.assertTrue(all(day.weekday() < 5 for day in dates))
        self.assertEqual(len(set(dates)), len(dates))
        own = {datetime.date(2026, 9, d) for d in (14, 15, 16, 17, 18)}
        self.assertFalse(own & set(dates))  # intensivin dərs günlərinə düşmür
        for lesson in self.autos():
            self.assertTrue(lesson.is_passive)
            self.assertEqual(lesson.instructor_id, self.teacher.pk)
        second = self.apply()
        self.assertFalse(any(entry["add"] or entry["remove"] for entry in second["kinds"]))  # idempotent

    def test_manual_passive_lab_counts_toward_seminar(self):
        """Yoxlama 2026-12-06: intensivdə əllə açılmış passiv lab seminar hədəfindən çıxılır (lab = seminar)."""
        self.make(official=(10, 10))
        self.full_plan()
        Lesson.objects.create(
            organization=self.org,
            offering=self.offering,
            date=datetime.date(2026, 9, 2),
            kind="lab",
            hours=2,
            start_time=datetime.time(9, 0),
            end_time=datetime.time(10, 30),
            instructor=self.teacher,
            is_passive=True,
        )
        self.apply()
        self.assertEqual(sum(x.hours for x in self.autos("seminar")), 2)  # 10 − 6 keçilib − 2 əllə passiv lab

    def test_kind_without_intensive_hours_is_filled_fully(self):
        self.make(lecture=0, seminar=6, official=(10, 10))  # yalnız seminar intensivi (dialoqun defoltu kimi)
        self.teach([(datetime.date(2026, 9, d), "seminar") for d in (16, 17, 18)])
        self.apply()
        self.assertEqual(sum(x.hours for x in self.autos("lecture")), 10)
        self.assertEqual(sum(x.hours for x in self.autos("seminar")), 4)

    def test_skips_holiday_and_students_group_timetable(self):
        AcademicHoliday.objects.create(organization=self.org, date=datetime.date(2026, 9, 1), name="Test bayramı")
        other = get_or_create_offering(
            organization=self.org,
            subject=type(self.stack["subject"]).objects.create(organization=self.org, code="INT9", name="Digər"),
            period=self.stack["period"],
            group=self.stack["group"],
        )
        # Tələbənin öz qrupunun çərşənbə (02.09) cədvəli 08:30 və 10:10 — passiv dərs 11:50-yə düşməlidir.
        for start, end in (("08:30", "10:00"), ("10:10", "11:40")):
            ScheduleSlot.objects.create(
                organization=self.org, offering=other, weekday=3, start_time=start, end_time=end
            )
        self.make(official=(10, 10))
        self.full_plan()
        self.apply()
        first = self.autos()[0]
        self.assertEqual((first.date, first.start_time), (datetime.date(2026, 9, 2), datetime.time(11, 50)))
        self.assertNotIn(datetime.date(2026, 9, 1), [x.date for x in self.autos()])

    def test_short_window_reports_unplaced(self):
        self.make(official=(40, 10))  # 36 saat mühazirə passivi — 01–11.09 aralığına sığmır
        self.full_plan()
        report = self.apply()
        self.assertGreater(sum(entry.get("unplaced", 0) for entry in report["kinds"]), 0)
        self.assertTrue(all(x.date <= datetime.date(2026, 9, 18) for x in self.autos()))

    def test_lesson_save_triggers_fill_after_commit(self):
        self.make(official=(10, 10))
        self.full_plan()
        Lesson.objects.filter(offering=self.offering, date=datetime.date(2026, 9, 18)).delete()
        with self.captureOnCommitCallbacks(execute=True):
            Lesson.objects.create(
                organization=self.org, offering=self.offering, date=datetime.date(2026, 9, 21), kind="seminar",
                hours=2, start_time=datetime.time(13, 30), end_time=datetime.time(15, 0), instructor=self.teacher,
            )  # fmt: skip
        self.assertEqual(sum(x.hours for x in self.autos()), 10)

    @override_settings(JOURNAL_PASSIVE_AUTOFILL=True)
    def test_nightly_command_picks_intensive_journal(self):
        from apps.registrar.management.commands.passive_autofill import candidate_offerings

        self.make(official=(10, 10))
        self.assertIn(self.offering.pk, set(candidate_offerings(self.org).values_list("pk", flat=True)))


class IntensiveNormHttpTest(_Base):
    def _client(self, user):
        from django.test import Client

        client = Client()
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def test_norm_action_and_create_with_official(self):
        CurriculumSubject.objects.create(
            organization=self.org, curriculum=self.curriculum, subject=self.stack["subject"], semester_number=1,
            lecture_hours=45, seminar_hours=30,
        )  # fmt: skip
        client = self._client(self.head)
        url = reverse("workload:action")
        base = {"chair": str(self.chair.pk), "subject": str(self.stack["subject"].pk)}
        norm = client.post(url, {"action": "intensive_norm", **base})
        self.assertEqual(norm.status_code, 200, norm.content)
        self.assertEqual(norm.json()["hours"]["total"], 75)
        created = client.post(
            url,
            {
                "action": "intensive_create",
                **base,
                "teacher": str(self.teacher.pk),
                "students": [str(self.student.pk)],
                "lecture_hours": "15",
                "seminar_hours": "10",
                "official_lecture_hours": "45",
                "official_seminar_hours": "30",
                "starts_on": "2026-11-02",
                "ends_on": "2026-11-27",
                "note": "Akademik fərq",
            },
        )
        self.assertEqual(created.status_code, 200, created.content)
        row = TeachingTaskRow.objects.get(pk=created.json()["row_id"])
        self.assertEqual((row.official_lecture_hours, row.official_seminar_hours), (45, 30))
        forbidden = self._client(self.teacher).post(url, {"action": "intensive_norm", **base})
        self.assertEqual(forbidden.status_code, 403)
