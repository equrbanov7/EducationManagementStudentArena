"""Sahib 2026-12-05 — plan sətrinin iki hissəsi, rəsmi saata qədər «Passiv» avto-doldurma, təkrar plan sətri.

1. Sətir modalı: müəllimin jurnal saatı (``*_plan``) + fənnin RƏSMİ saatı (``official_*_hours``, məcburi; müəllimin
   saatı ondan çox ola bilməz). Köhnə çağırışlar (rəsmi sahəsiz gövdə) dəyişmir.
2. Müəllim öz saatına çatanda qalan hissə passiv dərslərlə dolur: semestrin əvvəlindən, bayram keçilir, müəllimin və
   qrupun cədvəli / dərsləri ilə toqquşmur, həftədə 2 (sonra 3); idempotent; müəllimin dərslərinə toxunmur.
3. Eyni qrup + fənn başqa kafedranın sətrində varsa — 409 + təsdiqlə ``force_duplicate`` (audit).
"""

from __future__ import annotations

import datetime
import json

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.urls import reverse

from apps.audit.models import AuditLog
from apps.organizations.models import AcademicHoliday, OrgUnit
from apps.registrar import passive_autofill
from apps.registrar.models import Lesson, ScheduleSlot
from apps.registrar.services import get_or_create_offering
from apps.workload.models import TeacherAssignment, TeachingTaskRow
from apps.workload.services.passive_targets import passive_targets
from core.constants import OrgUnitType, RoleScopeType

from .factories import TEACHER_PERMS, activate_member, make_org, make_row, make_structure, make_task
from .test_row_edit_amend_2026_10_15 import CHAIR_PERMS

User = get_user_model()
TODAY = datetime.date(2026, 12, 5)


class _Base(TestCase):
    code = "OFP"

    @classmethod
    def setUpTestData(cls):
        cls.org = make_org(f"wl-{cls.code.lower()}")
        cls.stack = make_structure(cls.org, code=cls.code)
        cls.task = make_task(cls.org, cls.stack["chair"])
        cls.teacher = User.objects.create_user(f"{cls.code.lower()}-teacher", first_name="Aysel", last_name="Q")
        activate_member(cls.org, cls.teacher, "teacher", permissions=TEACHER_PERMS)
        cls.group = cls.stack["group"]
        cls.period = cls.stack["period"]  # 2026-09-01 … 2027-01-31
        cls.row = make_row(cls.task, cls.stack, lecture_total=24, seminar_total=10)
        TeachingTaskRow.objects.filter(pk=cls.row.pk).update(official_lecture_hours=30, official_seminar_hours=15)
        for activity, hours in (("lecture", 24), ("seminar", 10)):
            TeacherAssignment.objects.create(
                organization=cls.org, row=cls.row, activity=activity, teacher=cls.teacher, hours=hours
            )
        cls.offering = get_or_create_offering(
            organization=cls.org, subject=cls.stack["subject"], period=cls.period, group=cls.group
        )
        type(cls.offering).objects.filter(pk=cls.offering.pk).update(instructor=cls.teacher)
        cls.offering.refresh_from_db()

    def lesson(self, day, kind="lecture", hours=2, start="08:30", **extra):
        lesson = self.build(day, kind, hours, start, **extra)
        lesson.save()
        return lesson

    def build(self, day, kind="lecture", hours=2, start="08:30", **extra):
        start_time = datetime.time.fromisoformat(start) if start else None
        return Lesson(
            organization=self.org,
            offering=self.offering,
            date=day,
            kind=kind,
            hours=hours,
            start_time=start_time,
            end_time=(
                (datetime.datetime.combine(day, start_time) + datetime.timedelta(minutes=90)).time()
                if start_time
                else None
            ),
            instructor=self.teacher,
            **extra,
        )

    def teach_full_plan(self):
        """Müəllim öz saatını yazıb: mühazirə 12 × 2 = 24, seminar 5 × 2 = 10 — hamısı bazar ertələri/çərşənbələri."""
        monday = datetime.date(2026, 9, 7)
        lessons = [self.build(monday + datetime.timedelta(weeks=week), "lecture") for week in range(12)]
        lessons += [self.build(monday + datetime.timedelta(weeks=week, days=2), "seminar") for week in range(5)]
        Lesson.objects.bulk_create(lessons)  # siqnalsız — tətik testi öz dərsini ayrıca yazır

    def autos(self, kind=None):
        queryset = Lesson.objects.filter(offering=self.offering, auto_passive=True).order_by("date", "start_time")
        return list(queryset.filter(kind=kind) if kind else queryset)

    def apply(self, **kwargs):
        return passive_autofill.apply_offering(self.offering, today=TODAY, **kwargs)


class TargetsProviderTest(_Base):
    code = "OFT"

    def test_provider_returns_plan_official_and_teacher_per_kind(self):
        targets = passive_targets(self.offering)
        self.assertEqual(targets["lecture"], {"official": 30, "plan": 24, "teacher_id": self.teacher.pk})
        self.assertEqual(targets["seminar"], {"official": 15, "plan": 10, "teacher_id": self.teacher.pk})
        self.assertNotIn("lab", targets)

    def test_rows_without_official_hours_give_no_targets(self):
        TeachingTaskRow.objects.filter(pk=self.row.pk).update(official_lecture_hours=0, official_seminar_hours=0)
        self.assertEqual(passive_targets(self.offering), {})
        self.assertEqual(self.apply()["skipped"], "no_official_hours")


class AutofillTest(_Base):
    code = "OFA"

    def test_nothing_happens_before_teacher_reaches_own_hours(self):
        self.lesson(datetime.date(2026, 9, 7))
        report = self.apply()
        self.assertFalse(any(entry["add"] for entry in report["kinds"]))
        self.assertEqual(self.autos(), [])

    def test_fills_remaining_hours_from_semester_start_two_per_week(self):
        self.teach_full_plan()
        self.apply()
        lectures, seminars = self.autos("lecture"), self.autos("seminar")
        self.assertEqual(sum(x.hours for x in lectures), 6)  # 30 − 24
        self.assertEqual(sum(x.hours for x in seminars), 5)  # 15 − 10 → 2 + 2 + 1
        self.assertEqual(sorted(x.hours for x in seminars), [1, 2, 2])
        for lesson in self.autos():
            self.assertTrue(lesson.is_passive)
            self.assertEqual(lesson.instructor_id, self.teacher.pk)
            self.assertLess(lesson.date.weekday(), 5)  # iş günü
        dates = [x.date for x in self.autos()]
        self.assertEqual(dates[0], datetime.date(2026, 9, 1))  # semestrin ilk günü (çərşənbə axşamı)
        self.assertEqual(len(set(dates)), len(dates))  # gündə bir passiv dərs
        weeks = {}
        for day in dates:
            weeks[day.isocalendar()[:2]] = weeks.get(day.isocalendar()[:2], 0) + 1
        self.assertLessEqual(max(weeks.values()), 2)
        teacher_days = set(
            Lesson.objects.filter(offering=self.offering, is_passive=False).values_list("date", flat=True)
        )
        self.assertFalse(teacher_days & set(dates))  # müəllimin dərs günlərinə düşmür

    def test_idempotent_and_teacher_lessons_untouched(self):
        self.teach_full_plan()
        before = set(Lesson.objects.filter(offering=self.offering).values_list("pk", "date", "hours", "is_passive"))
        self.apply()
        created = self.autos()
        second = self.apply()
        self.assertFalse(any(entry["add"] or entry["remove"] for entry in second["kinds"]))
        self.assertEqual([x.pk for x in self.autos()], [x.pk for x in created])
        after = set(Lesson.objects.filter(offering=self.offering).values_list("pk", "date", "hours", "is_passive"))
        self.assertTrue(before <= after)

    def test_dry_run_writes_nothing_but_reports_plan(self):
        self.teach_full_plan()
        report = self.apply(dry_run=True)
        self.assertTrue(report["dry_run"])
        self.assertEqual(sum(h for entry in report["kinds"] for *_x, h in entry["add"]), 11)
        self.assertEqual(self.autos(), [])

    def test_manual_passive_counts_and_surplus_auto_is_removed(self):
        self.teach_full_plan()
        self.apply()
        TeachingTaskRow.objects.filter(pk=self.row.pk).update(official_lecture_hours=26)
        self.apply()
        self.assertEqual(sum(x.hours for x in self.autos("lecture")), 2)
        self.lesson(datetime.date(2026, 10, 2), "seminar", hours=2, is_passive=True)  # müəllimin öz passivi
        self.apply()
        self.assertEqual(sum(x.hours for x in self.autos("seminar")), 3)

    def test_skips_holidays_and_timetable_clashes_of_teacher_and_group(self):
        AcademicHoliday.objects.create(organization=self.org, date=datetime.date(2026, 9, 1), name="Test bayramı")
        other = get_or_create_offering(
            organization=self.org,
            subject=type(self.stack["subject"]).objects.create(organization=self.org, code="OFA9", name="Digər"),
            period=self.period,
            group=self.group,
        )
        # Qrupun çərşənbə (2026-09-02) cədvəli 08:30 və 10:10 — passiv dərs 11:50-yə düşməlidir.
        for start, end in (("08:30", "10:00"), ("10:10", "11:40")):
            ScheduleSlot.objects.create(
                organization=self.org, offering=other, weekday=3, start_time=start, end_time=end
            )
        self.teach_full_plan()
        self.apply()
        first = self.autos()[0]
        self.assertEqual(first.date, datetime.date(2026, 9, 2))
        self.assertEqual(first.start_time, datetime.time(11, 50))
        self.assertNotIn(datetime.date(2026, 9, 1), [x.date for x in self.autos()])

    @override_settings(JOURNAL_PASSIVE_AUTOFILL=False)
    def test_disabled_switch_creates_nothing(self):
        self.teach_full_plan()
        self.assertIsNone(passive_autofill.run(self.offering.pk))
        self.assertEqual(self.autos(), [])

    def test_lesson_save_triggers_autofill_after_commit_and_audits(self):
        self.teach_full_plan()
        Lesson.objects.filter(offering=self.offering).order_by("-date").first().delete()  # 22 < 24
        self.assertEqual(self.autos(), [])
        with self.captureOnCommitCallbacks(execute=True):
            self.lesson(datetime.date(2026, 12, 1), "lecture")  # müəllim 24-ə çatdı
        self.assertEqual(sum(x.hours for x in self.autos()), 11)
        self.assertTrue(
            AuditLog.objects.filter(reason="registrar.passive_autofill", resource_id=str(self.offering.pk)).exists()
        )


class AutofillReviewFixesTest(_Base):
    """Review 2026-12-05: gələcək tarix yox, alt qrup passivi tələbə başına, silmə tətiyi, gecə işi."""

    code = "OFX"

    def test_never_places_lessons_after_today_and_reports_unplaced(self):
        self.teach_full_plan()
        today = datetime.date(2026, 9, 3)  # yalnız 01–03.09 keçib → 3 cüt, 11 saata 6 lazımdır
        report = passive_autofill.apply_offering(self.offering, today=today)
        self.assertTrue(self.autos())
        self.assertTrue(all(x.date <= today for x in self.autos()))
        self.assertGreater(sum(entry.get("unplaced", 0) for entry in report["kinds"]), 0)
        passive_autofill.apply_offering(self.offering, today=TODAY)  # sonrakı tətik qalanı yerləşdirir
        self.assertEqual(sum(x.hours for x in self.autos()), 11)

    def test_manual_passive_in_parallel_subgroups_counts_once_per_student(self):
        self.teach_full_plan()
        for group in (1, 2):  # iki alt qrup üçün eyni 2 saatlıq əl passivi — tələbə başına 2 saat
            self.lesson(datetime.date(2026, 10, 2), "seminar", hours=2, is_passive=True, seminar_group=group)
        self.apply()
        self.assertEqual(sum(x.hours for x in self.autos("seminar")), 3)  # 15 − 10 − 2

    def test_deleting_teacher_lesson_rebalances_after_commit(self):
        from apps.registrar.gradebook_lessons import delete_lesson

        self.teach_full_plan()
        (extra,) = Lesson.objects.bulk_create([self.build(datetime.date(2026, 12, 2), "lecture")])  # 26 s → avto 4
        self.apply()
        self.assertEqual(sum(x.hours for x in self.autos("lecture")), 4)
        with self.captureOnCommitCallbacks(execute=True):
            self.assertTrue(delete_lesson(lesson=extra, full_edit=True))
        self.assertEqual(sum(x.hours for x in self.autos("lecture")), 6)

    def test_nightly_task_applies_and_respects_switch(self):
        from apps.registrar.tasks import passive_autofill_nightly

        self.teach_full_plan()
        with override_settings(JOURNAL_PASSIVE_AUTOFILL=False):
            self.assertEqual(passive_autofill_nightly(), "disabled")
        self.assertEqual(self.autos(), [])
        self.assertIn("mode=apply", passive_autofill_nightly())
        self.assertEqual(sum(x.hours for x in self.autos()), 11)


class OfficialHoursRowSaveTest(TestCase):
    def setUp(self):
        self.org = make_org("wl-ofr")
        self.stack = make_structure(self.org, code="OFR")
        self.task = make_task(self.org, self.stack["chair"])
        self.head = User.objects.create_user("ofr_head")
        activate_member(
            self.org,
            self.head,
            "chair_head",
            permissions=CHAIR_PERMS,
            scope_unit=self.stack["chair"],
            level=70,
            scope_type=RoleScopeType.UNIT,
        )
        self.client.force_login(self.head)

    def post(self, **data):
        body = {
            "task_id": str(self.task.pk),
            "subject_id": str(self.stack["subject"].pk),
            "period_id": str(self.stack["period"].pk),
            "group_ids": [str(self.stack["group"].pk)],
            "row_kind": "teaching",
            "lecture_plan": 25,
            "lecture_total": 25,
            "seminar_plan": 10,
            "seminar_total": 10,
            **data,
        }
        return self.client.post(reverse("workload:row_save"), data=json.dumps(body), content_type="application/json")

    def test_official_hours_are_required_in_modal_payload(self):
        response = self.post(official_lecture_hours="", official_seminar_hours="", official_lab_hours="")
        self.assertEqual(response.status_code, 400, response.content)
        self.assertEqual(response.json()["error"], "workload.official_hours_required")
        self.assertFalse(TeachingTaskRow.objects.filter(task=self.task).exists())

    def test_teacher_hours_cannot_exceed_official(self):
        response = self.post(official_lecture_hours=20, official_seminar_hours=15)
        self.assertEqual(response.status_code, 400, response.content)
        self.assertEqual(response.json()["error"], "workload.official_below_plan")

    def test_both_parts_are_saved_separately(self):
        response = self.post(official_lecture_hours=30, official_seminar_hours=15, official_lab_hours="")
        self.assertEqual(response.status_code, 200, response.content)
        row = TeachingTaskRow.objects.get(pk=response.json()["row_id"])
        self.assertEqual((row.lecture_plan, row.seminar_plan), (25, 10))
        self.assertEqual((row.official_lecture_hours, row.official_seminar_hours, row.official_lab_hours), (30, 15, 0))

    def test_legacy_payload_without_official_fields_still_saves(self):
        response = self.post()
        self.assertEqual(response.status_code, 200, response.content)

    def test_duplicate_plan_row_in_other_chair_warns_then_forced_add(self):
        other_chair = OrgUnit.objects.create(
            organization=self.org,
            name="Başqa kafedra",
            slug="wl-ofr-other-chair",
            unit_type=OrgUnitType.CHAIR,
            parent=self.stack["faculty"],
        )
        make_row(make_task(self.org, other_chair), self.stack)  # eyni fənn + qrup, başqa kafedra
        response = self.post(official_lecture_hours=30, official_seminar_hours=15)
        self.assertEqual(response.status_code, 409, response.content)
        body = response.json()
        self.assertEqual(body["error"], "workload.duplicate_plan_row")
        self.assertEqual(body["duplicates"][0]["chair"], "Başqa kafedra")
        self.assertIn("Başqa kafedra", body["message"])
        self.assertFalse(TeachingTaskRow.objects.filter(task=self.task).exists())
        forced = self.post(official_lecture_hours=30, official_seminar_hours=15, force_duplicate="1")
        self.assertEqual(forced.status_code, 200, forced.content)
        self.assertTrue(AuditLog.objects.filter(reason="workload.duplicate_plan_row_forced").exists())

    def test_view_only_user_gets_403_without_other_chairs_rows(self):
        other_chair = OrgUnit.objects.create(
            organization=self.org,
            name="Başqa kafedra",
            slug="wl-ofr-other-chair3",
            unit_type=OrgUnitType.CHAIR,
            parent=self.stack["faculty"],
        )
        make_row(make_task(self.org, other_chair), self.stack)
        viewer = User.objects.create_user("ofr_viewer")
        activate_member(
            self.org,
            viewer,
            "monitor",
            permissions=["workload.view"],
            scope_unit=self.stack["chair"],
            level=60,
            scope_type=RoleScopeType.UNIT,
        )
        self.client.force_login(viewer)
        response = self.post(official_lecture_hours=30, official_seminar_hours=15, force_duplicate="1")
        self.assertEqual(response.status_code, 403, response.content)
        self.assertNotIn("Başqa kafedra", response.content.decode())
        self.assertFalse(AuditLog.objects.filter(reason="workload.duplicate_plan_row_forced").exists())

    def test_exact_twin_in_same_document_gets_old_refusal_not_confirm(self):
        make_row(self.task, self.stack)  # eyni sənəd, eyni fənn + ixtisas + semestr + qrup dəsti
        response = self.post(official_lecture_hours=30, official_seminar_hours=15)
        self.assertEqual(response.json()["error"], "workload.duplicate_row", response.content)
        self.assertEqual(TeachingTaskRow.objects.filter(task=self.task).count(), 1)

    def test_editing_existing_row_does_not_rewarn_for_already_present_groups(self):
        other_chair = OrgUnit.objects.create(
            organization=self.org,
            name="Başqa kafedra",
            slug="wl-ofr-other-chair2",
            unit_type=OrgUnitType.CHAIR,
            parent=self.stack["faculty"],
        )
        make_row(make_task(self.org, other_chair), self.stack)
        row_id = self.post(official_lecture_hours=30, official_seminar_hours=15, force_duplicate="1").json()["row_id"]
        again = self.post(row_id=row_id, official_lecture_hours=30, official_seminar_hours=20)
        self.assertEqual(again.status_code, 200, again.content)
