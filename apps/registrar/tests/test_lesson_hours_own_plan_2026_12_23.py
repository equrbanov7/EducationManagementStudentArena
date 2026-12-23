"""Sahib 2026-12-23: müəllim növ üzrə ÖZ planından (jurnal başlığındakı rəqəm) artıq saat yaza bilmir.

«Müəllimin seminar planı 15-dirsə 15-dən, mühazirə planı 30-dursa 30-dan artıq yaza bilməsin; bütün sistemi yoxla,
artıq gedənləri fənn-fənn ardıcıl yaz.» Hədd, modal göstəricisi və yoxlama skripti eyni hesabdan
(``lesson_hours_state``) işləyir.
"""

from __future__ import annotations

import base64
import csv
import datetime
import gzip
import io
import os
import runpy
import threading
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import connections
from django.test import Client, TestCase, TransactionTestCase, skipUnlessDBFeature
from django.urls import reverse
from django.utils import timezone

from apps.registrar import gradebook, lesson_backfill, lesson_hours_cap
from apps.registrar.gradebook import LessonRuleError
from apps.registrar.journal_teaching_heading import summarize
from apps.registrar.models import CourseOffering, JournalShare, LabGroup, Lesson, ScheduleSlot
from apps.workload.models import TeacherAssignment
from apps.workload.tests.factories import TEACHER_PERMS, activate_member, make_org, make_row, make_structure, make_task

YESTERDAY = timezone.localdate() - datetime.timedelta(days=1)
SCRIPT = Path(settings.BASE_DIR) / "scripts" / "prod_ops" / "lesson_hours_over_plan.py"


def _teacher(cls, name):
    user = get_user_model().objects.create_user(name, first_name="Test", last_name=name)
    activate_member(cls.org, user, "teacher", permissions=TEACHER_PERMS)
    return user


def _assign(cls, teacher, activity, hours, **extra):
    TeacherAssignment.objects.create(
        organization=cls.org, row=cls.row, teacher=teacher, activity=activity, hours=hours, **extra
    )


def _world(cls, slug, *, own=None, seminar=30, lecture=30, lab=0):
    """Fənnin rəsmi saatı ``lecture`` / ``seminar`` / ``lab``; ``own`` — müəllimin öz yükü ``{növ: saat}``."""
    cls.org = make_org(slug)
    cls.stack = make_structure(cls.org, code=slug.upper()[:8])
    cls.task = make_task(cls.org, cls.stack["chair"], status="amended")
    cls.row = make_row(cls.task, cls.stack, lecture_total=lecture, seminar_total=seminar, lab_total=lab)
    if lab:
        cls.row.lab_plan = lab
        cls.row.save(update_fields=["lab_plan"])
    cls.teacher = _teacher(cls, f"{slug}-t")
    for activity, hours in (own or {}).items():
        _assign(cls, cls.teacher, activity, hours)
    cls.course = CourseOffering.objects.create(
        organization=cls.org,
        subject=cls.stack["subject"],
        group=cls.stack["group"],
        period=cls.stack["period"],
        instructor=cls.teacher,
        lesson_hours=lecture + seminar + lab,
    )


def _lessons(cls, kind, total, *, teacher=None, passive=False, **extra):
    """``total`` saatlıq dərs (2 saatlıqlar + lazım olsa 1 saatlıq)."""
    hours = [2] * (total // 2) + [1] * (total % 2)
    Lesson.objects.bulk_create(
        [
            Lesson(
                organization=cls.org,
                offering=cls.course,
                kind=kind,
                instructor=teacher or cls.teacher,
                hours=value,
                date=YESTERDAY - datetime.timedelta(days=index),
                is_passive=passive,
                **extra,
            )
            for index, value in enumerate(hours)
        ]
    )


def _fresh(course):
    return CourseOffering.objects.get(pk=course.pk)


def _create(case, kind, hours, *, teacher=None, **extra):
    return gradebook.create_lesson(
        offering=_fresh(case.course),
        date=YESTERDAY,
        kind=kind,
        hours=hours,
        instructor=teacher or case.teacher,
        allow_past=True,
        **extra,
    )


def _update(lesson, **changes):
    return gradebook.update_lesson(
        lesson=Lesson.objects.get(pk=lesson.pk), allow_past=True, allow_locked=True, **changes
    )


class OwnPlanTests(TestCase):
    """Seminar yükü 15 (fənnin rəsmi saatı 30 — fərq «Passiv»dir), mühazirə 30."""

    @classmethod
    def setUpTestData(cls):
        _world(cls, "own1223", own={"lecture": 30, "seminar": 15})

    def test_seminar_stops_at_own_fifteen_with_partial_remainder(self):
        _lessons(self, "seminar", 14)
        with self.assertRaises(LessonRuleError) as ctx:
            _create(self, "seminar", 2)
        text = str(ctx.exception)
        self.assertIn("15 saat nəzərdə tutulub", text)
        self.assertIn("yalnız 1 saat qalıb", text)
        self.assertEqual(1, _create(self, "seminar", 1).hours)  # dəqiq dolur: 15 / 15
        with self.assertRaises(LessonRuleError) as ctx:
            _create(self, "seminar", 1)
        self.assertIn("(15 / 15)", str(ctx.exception))

    def test_lecture_stops_at_thirty_exact_fit(self):
        _lessons(self, "lecture", 28)
        self.assertEqual(2, _create(self, "lecture", 2).hours)
        with self.assertRaises(LessonRuleError):
            _create(self, "lecture", 1)
        self.assertTrue(_create(self, "seminar", 2))  # başqa növ açıqdır

    def test_numbers_match_the_journal_heading(self):
        _lessons(self, "seminar", 15)
        heading = summarize(_fresh(self.course), personal_actor=self.teacher)
        shown = {row["kind"]: (row["planned"], row["held"]) for row in heading["kinds"]}
        budget = lesson_hours_cap.modal_budgets(_fresh(self.course), lesson_hours_cap.KINDS, teacher=self.teacher)
        rows = {row["kind"]: row for row in budget}
        self.assertEqual((15, 15), shown["seminar"])
        self.assertIn("15 / 15", rows["seminar"]["text"])
        self.assertTrue(rows["seminar"]["full"] and rows["seminar"]["kind_full"])
        self.assertEqual(30, rows["lecture"]["left"])

    def test_passive_lessons_neither_count_nor_stop(self):
        _lessons(self, "seminar", 20, passive=True)
        _lessons(self, "seminar", 13)
        self.assertTrue(_create(self, "seminar", 2))
        self.assertTrue(_create(self, "seminar", 2, passive=True).is_passive)

    def test_over_plan_journal_stays_editable_but_cannot_grow(self):
        _lessons(self, "seminar", 21)
        _lessons(self, "lecture", 2)
        long = Lesson.objects.filter(offering=self.course, kind="seminar", hours=2).first()
        short = Lesson.objects.get(offering=self.course, kind="seminar", hours=1)
        lecture = Lesson.objects.get(offering=self.course, kind="lecture")
        self.assertTrue(_update(long, topic="Düzəliş"))
        self.assertTrue(_update(long, hours=1))
        with self.assertRaises(LessonRuleError):
            _update(short, hours=2)
        with self.assertRaises(LessonRuleError):
            _update(lecture, kind="seminar")
        self.assertTrue(_update(long, kind="lecture"))
        Lesson.objects.get(pk=short.pk).delete()

    def test_modal_post_is_refused_and_full_kind_is_marked(self):
        _lessons(self, "seminar", 15)
        client = Client()
        client.force_login(self.teacher)
        url = reverse("registrar:journal_detail", args=[self.course.pk])
        data = {
            "action": "add_lesson",
            "lesson_topic": "Mövzu",
            "lesson_date": timezone.localdate().isoformat(),
            "lesson_kind": "seminar",
            "lesson_hours": "1",
            "lesson_time": "13:35|15:05",
        }
        response = client.post(url, data, follow=True)
        self.assertFalse(Lesson.objects.filter(offering=self.course, date=timezone.localdate()).exists())
        self.assertTrue(any("15 saat nəzərdə tutulub" in str(m) for m in response.context["messages"]))
        self.assertContains(response, "data-kind-full", count=1)
        self.assertContains(response, 'data-left="30"')

    def test_automatic_backfill_skips_instead_of_failing(self):
        _lessons(self, "seminar", 15)
        slot = ScheduleSlot.objects.create(
            organization=self.org,
            offering=self.course,
            weekday=YESTERDAY.isoweekday(),
            start_time=datetime.time(13, 35),
            end_time=datetime.time(15, 5),
            kind="seminar",
        )
        lesson, reason = lesson_backfill._create(_fresh(self.course), YESTERDAY, slot, self.teacher, [], {})
        self.assertIsNone(lesson)
        self.assertTrue(reason.startswith("lesson_rule:"), reason)


class PlanSourceTests(TestCase):
    def test_unknown_plan_is_not_zero(self):
        _world(self, "unk1223", own={"seminar": 15})
        self.row.delete()  # nə yük, nə rəsmi saat — plan naməlumdur
        CourseOffering.objects.filter(pk=self.course.pk).update(lesson_hours=0)
        _lessons(self, "seminar", 40)
        self.assertTrue(_create(self, "seminar", 2))

    def test_teacher_without_load_uses_subject_hours(self):
        _world(self, "noload1223", own={})
        _lessons(self, "seminar", 30)
        with self.assertRaises(LessonRuleError) as ctx:
            _create(self, "seminar", 1)
        self.assertIn("30 saat nəzərdə tutulub", str(ctx.exception))

    def test_co_teachers_have_separate_own_plans(self):
        _world(self, "co1223", own={"seminar": 15}, seminar=30)
        other = _teacher(self, "co1223-b")
        _assign(self, other, "seminar", 15)
        JournalShare.objects.create(organization=self.org, offering=self.course, teacher=other, kinds=["seminar"])
        _lessons(self, "seminar", 15)
        with self.assertRaises(LessonRuleError):
            _create(self, "seminar", 1)
        self.assertTrue(_create(self, "seminar", 2, teacher=other))

    def test_patok_partner_uses_lead_lecture_plan(self):
        _world(self, "patok1223", own={"lecture": 30})
        partner = make_row(self.task, self.stack, lecture_total=30, seminar_total=0)
        group = self.stack["group"]
        second = type(group).objects.create(
            organization=self.org, parent=group.parent, name="Patok-2", unit_type="group", code="PTK2"
        )
        partner.groups.set([second])
        type(partner).objects.filter(pk=partner.pk).update(patok_lead=self.row)
        self.course = CourseOffering.objects.create(
            organization=self.org,
            subject=self.stack["subject"],
            group=second,
            period=self.stack["period"],
            instructor=self.teacher,
            lesson_hours=60,
        )
        _lessons(self, "lecture", 30)
        with self.assertRaises(LessonRuleError):
            _create(self, "lecture", 1)


class SubgroupTests(TestCase):
    """Lab 30 saat, müəllim iki alt qrupu aparır: hər alt qrupa 30, başlıqda cəmi 60."""

    @classmethod
    def setUpTestData(cls):
        _world(cls, "sub1223", lecture=0, seminar=0, lab=30)
        cls.row.subgroup_count = 2
        cls.row.lab_total = cls.row.total_hours = 60
        cls.row.save(update_fields=["subgroup_count", "lab_total", "total_hours"])
        for number in (1, 2):
            _assign(cls, cls.teacher, "lab", 30, sub_number=number)
            LabGroup.objects.create(organization=cls.org, offering=cls.course, number=number)

    def test_full_subgroup_does_not_close_the_other(self):
        _lessons(self, "lab", 32, lab_group=1)  # Lab-1 plandan çoxdur
        _lessons(self, "lab", 28, lab_group=2)
        with self.assertRaises(LessonRuleError):
            _create(self, "lab", 1, lab_group=1)
        self.assertTrue(_create(self, "lab", 2, lab_group=2))
        with self.assertRaises(LessonRuleError):
            _create(self, "lab", 1, lab_group=2)

    def test_modal_shows_each_subgroup(self):
        _lessons(self, "lab", 30, lab_group=1)
        rows = lesson_hours_cap.modal_budgets(_fresh(self.course), ("lab",), teacher=self.teacher)
        self.assertEqual([(1, True, 0), (2, False, 30)], [(r["group"], r["full"], r["left"]) for r in rows])
        self.assertFalse(any(row["kind_full"] for row in rows))


@skipUnlessDBFeature("has_select_for_update")
class ConcurrentCreateTests(TransactionTestCase):
    def test_two_simultaneous_requests_cannot_both_take_the_last_hours(self):
        _world(self, "race1223", own={"lecture": 30, "seminar": 15})
        _lessons(self, "seminar", 13)
        barrier, results = threading.Barrier(2), []

        def worker():
            try:
                barrier.wait(10)
                _create(self, "seminar", 2)
                results.append("ok")
            except LessonRuleError:
                results.append("refused")
            except Exception as exc:  # pragma: no cover — diaqnostika
                results.append(repr(exc))
            finally:
                connections.close_all()

        threads = [threading.Thread(target=worker) for _ in range(2)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(30)
        self.assertEqual(["ok", "refused"], sorted(results))


class AuditScriptTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        _world(cls, "audit1223", own={"lecture": 30, "seminar": 15})
        _lessons(cls, "seminar", 21)
        _lessons(cls, "seminar", 10, passive=True)
        _lessons(cls, "lecture", 30)

    def _run(self, options=""):
        buffer = io.StringIO()
        with mock.patch.dict(os.environ, {"PROBE_ORG": self.org.slug, "PROBE_SUBJECTS": options}):
            with redirect_stdout(buffer):
                runpy.run_path(str(SCRIPT))
        return buffer.getvalue()

    def test_lists_only_the_exceeded_kind_with_the_enforced_numbers(self):
        output = self._run()
        self.assertIn("Plandan artıq: 1 jurnal, 1 sətir, cəmi 6 saat", output)
        self.assertIn("Seminar: plan 15, yazılıb 21, artıq 6", output)
        self.assertIn(f"## {self.stack['faculty'].name} | {self.stack['chair'].name}", output)
        self.assertNotIn("Mühazirə: plan", output)

    def test_csv_round_trip_and_unknown_plan_count(self):
        self.row.delete()
        output = self._run("format=csv")
        self.assertIn("Planı naməlum jurnal (hədd tətbiq olunmur): 1", output)
        packed = "".join(line[4:] for line in output.splitlines() if line.startswith("CSV:"))
        rows = list(csv.reader(io.StringIO(gzip.decompress(base64.b64decode(packed)).decode("utf-8-sig"))))
        self.assertEqual("Plan naməlum", rows[1][0])
        self.assertEqual("51", rows[1][9])

    def test_college_and_other_period_are_left_out(self):
        self.stack["chair"].name = "Kollec kafedrası"
        self.stack["chair"].save(update_fields=["name"])
        self.assertIn("Jurnal: 0 (dərsi olan 0; kollec çıxarılıb: 1)", self._run())
        self.assertIn("Təşkilat və ya dövr tapılmadı", self._run("period=previous"))

    def test_script_writes_nothing(self):
        before = list(Lesson.objects.order_by("pk").values_list("pk", "updated_at"))
        self._run("format=csv")
        self.assertEqual(before, list(Lesson.objects.order_by("pk").values_list("pk", "updated_at")))
