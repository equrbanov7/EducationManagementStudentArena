"""Sahib 2026-12-05 — «Praktiki məşğələ» plan sətrində + sillabus fənnin RƏSMİ saatından.

Sahib: «bəzi fənlərdə seminar yox praktiki məşğələ gedir onu da yaz; buna əsasən sillabus formalaşsın».

1. Plan sətrində «Seminar / Praktiki məşğələ» seçimi (``TeachingTaskRow.seminar_is_practical``) — YALNIZ AD: saxlanan
   növ ``seminar`` qalır; seçim açılışın ``seminar_is_practical`` bayrağına keçir və kafedra adından asılı olmayaraq
   jurnalda «Praktiki məşğələ» göstərilir. Köhnə (yüksüz) bayraq dizayn / dil kafedrası xaricində əvvəlki kimi işləmir.
2. Sillabusun plan saatı sətrin rəsmi saatından (tədris planından və yük payından üstün); qaralama yenilənir,
   təsdiqlənmiş versiya səssizcə yenidən yazılmır.
"""

from __future__ import annotations

import json
from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from apps.audit.models import AuditLog
from apps.registrar import design_practical_scope
from apps.registrar.models import CourseOffering, Lesson
from apps.registrar.plan_hours import plan_hours_for_offering
from apps.registrar.plan_hours_load import official_hours_for_offering, row_group_hours
from apps.registrar.practical_label import PRACTICAL_LABEL, offering_is_practical
from apps.registrar.services import get_or_create_offering
from apps.syllabus.models import Syllabus, SyllabusSection, SyllabusVersion
from apps.workload.models import TeachingTaskRow
from apps.workload.services import resolve_actor
from apps.workload.services.offering_sync import sync_row_offerings, sync_task_offerings
from apps.workload.services.practical_sync import apply_row_practical, flag_offerings
from core.constants import RoleScopeType

from .factories import activate_member, make_org, make_row, make_structure, make_task
from .test_row_edit_amend_2026_10_15 import CHAIR_PERMS

User = get_user_model()


def _fresh(offering):
    return CourseOffering.objects.select_related("subject__chair_unit").get(pk=offering.pk)


class PracticalRowSaveTest(TestCase):
    """Modal yolu: ``row_save`` gövdəsində ``seminar_is_practical``."""

    def setUp(self):
        self.org = make_org("wl-prs")
        self.stack = make_structure(self.org, code="PRS")
        self.task = make_task(self.org, self.stack["chair"])
        self.head = User.objects.create_user("prs_head")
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
        self.offering = get_or_create_offering(
            organization=self.org, subject=self.stack["subject"], period=self.stack["period"], group=self.stack["group"]
        )

    def post(self, **data):
        body = {
            "task_id": str(self.task.pk),
            "subject_id": str(self.stack["subject"].pk),
            "period_id": str(self.stack["period"].pk),
            "group_ids": [str(self.stack["group"].pk)],
            "row_kind": "teaching",
            "lecture_plan": 30,
            "lecture_total": 30,
            "seminar_plan": 15,
            "seminar_total": 15,
            "official_lecture_hours": 30,
            "official_seminar_hours": 15,
            "official_lab_hours": "",
            **data,
        }
        response = self.client.post(
            reverse("workload:row_save"), data=json.dumps(body), content_type="application/json"
        )
        self.assertEqual(response.status_code, 200, response.content)
        return TeachingTaskRow.objects.get(pk=response.json()["row_id"])

    def test_practical_choice_labels_the_journal_without_changing_the_kind(self):
        self.assertFalse(offering_is_practical(_fresh(self.offering)))  # adi (dizayn olmayan) kafedra
        row = self.post(seminar_is_practical="1")
        self.assertTrue(row.seminar_is_practical)
        offering = _fresh(self.offering)
        self.assertTrue(offering.seminar_is_practical)
        self.assertTrue(offering_is_practical(offering))
        lesson = Lesson(organization=self.org, offering=offering, kind="seminar", hours=2)
        self.assertEqual(lesson.kind, "seminar")  # saxlanan növ dəyişmir
        self.assertEqual(lesson.get_kind_display(), str(PRACTICAL_LABEL))
        self.assertTrue(AuditLog.objects.filter(object_id=str(offering.pk), reason__contains="Praktiki").exists())
        # Saatlar və rəsmi hissə əvvəlki kimi saxlanır.
        self.assertEqual((row.seminar_plan, row.official_seminar_hours), (15, 15))

    def test_switching_back_to_seminar_clears_the_flag(self):
        row = self.post(seminar_is_practical="1")
        self.post(row_id=str(row.pk), seminar_is_practical="0")
        offering = _fresh(self.offering)
        self.assertFalse(offering.seminar_is_practical)
        self.assertFalse(offering_is_practical(offering))

    def test_unchanged_seminar_row_keeps_a_flag_set_elsewhere(self):
        row = self.post(seminar_is_practical="0")
        CourseOffering.objects.filter(pk=self.offering.pk).update(seminar_is_practical=True)  # jurnaldan qoyulub
        self.post(row_id=str(row.pk), seminar_is_practical="0", lecture_plan=28)
        self.assertTrue(_fresh(self.offering).seminar_is_practical)

    def test_payload_without_the_choice_does_not_touch_offerings(self):
        CourseOffering.objects.filter(pk=self.offering.pk).update(seminar_is_practical=True)
        row = self.post()
        self.assertFalse(row.seminar_is_practical)
        self.assertTrue(_fresh(self.offering).seminar_is_practical)

    def test_rows_payload_carries_the_choice_for_the_edit_modal(self):
        row = self.post(seminar_is_practical="1")
        from apps.workload.services.queries import serialize_rows

        payload = next(item for item in serialize_rows(self.task) if item["id"] == str(row.pk))
        self.assertIs(payload["seminar_is_practical"], True)


class PracticalScopeTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.org = make_org("wl-psc")
        cls.stack = make_structure(cls.org, code="PSC")
        cls.task = make_task(cls.org, cls.stack["chair"])
        cls.row = make_row(cls.task, cls.stack, lecture_total=30, seminar_total=15)
        cls.offering = get_or_create_offering(
            organization=cls.org, subject=cls.stack["subject"], period=cls.stack["period"], group=cls.stack["group"]
        )

    def test_legacy_flag_without_workload_choice_stays_hidden_outside_design(self):
        CourseOffering.objects.filter(pk=self.offering.pk).update(seminar_is_practical=True)
        self.assertFalse(offering_is_practical(_fresh(self.offering)))

    def test_offering_created_later_is_flagged_by_the_sync(self):
        TeachingTaskRow.objects.filter(pk=self.row.pk).update(seminar_is_practical=True)
        self.assertEqual(flag_offerings([str(self.offering.pk)]), 1)
        self.assertTrue(offering_is_practical(_fresh(self.offering)))
        self.assertEqual(flag_offerings([str(self.offering.pk)]), 0)  # idempotent

    def test_cancelled_task_row_does_not_count(self):
        TeachingTaskRow.objects.filter(pk=self.row.pk).update(seminar_is_practical=True)
        type(self.task).objects.filter(pk=self.task.pk).update(status="cancelled")
        CourseOffering.objects.filter(pk=self.offering.pk).update(seminar_is_practical=True)
        self.assertFalse(offering_is_practical(_fresh(self.offering)))

    def test_another_practical_row_keeps_the_flag_when_one_switches_back(self):
        TeachingTaskRow.objects.filter(pk=self.row.pk).update(seminar_is_practical=True)
        other = make_row(self.task, self.stack)
        TeachingTaskRow.objects.filter(pk=other.pk).update(seminar_is_practical=True)
        CourseOffering.objects.filter(pk=self.offering.pk).update(seminar_is_practical=True)
        other.refresh_from_db()
        other.seminar_is_practical = False
        self.assertEqual(apply_row_practical(other, previous=True), 0)
        self.assertTrue(_fresh(self.offering).seminar_is_practical)

    def test_prime_resolves_workload_choice_with_constant_queries(self):
        TeachingTaskRow.objects.filter(pk=self.row.pk).update(seminar_is_practical=True)
        CourseOffering.objects.filter(pk=self.offering.pk).update(seminar_is_practical=True)
        copies = [_fresh(self.offering) for _ in range(3)]
        # 2 sorğu — kafedrasız fənnin rəsmi kafedrası (köhnə ``_prime_design``), 1 — yük sətri; nüsxə sayından asılı deyil.
        with self.assertNumQueries(3):
            design_practical_scope.prime(copies)
        with self.assertNumQueries(0):
            self.assertTrue(all(offering_is_practical(copy) for copy in copies))


class OfficialHoursSyllabusTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.org = make_org("wl-osy")
        cls.stack = make_structure(cls.org, code="OSY")
        cls.office = User.objects.create_user("osy.office", "osy.office@x.test", "pw")
        activate_member(
            cls.org, cls.office, "teaching_office_head", permissions=["workload.view", "workload.manage"], level=85
        )
        cls.task = make_task(cls.org, cls.stack["chair"], created_by=cls.office)
        # Müəllimin jurnal saatı 25 + 10; fənnin rəsmi saatı 30 + 15.
        cls.row = make_row(cls.task, cls.stack, lecture_total=25, seminar_total=10)
        sync_task_offerings(cls.task, actor=resolve_actor(cls.office, cls.org))
        cls.offering = CourseOffering.objects.get(organization=cls.org, subject=cls.stack["subject"])
        cls.syllabus = Syllabus.objects.create(
            organization=cls.org,
            subject=cls.stack["subject"],
            period=cls.stack["period"],
            offering=cls.offering,
            program=cls.stack["program"],
            chair_unit=cls.stack["chair"],
        )
        cls.approved = cls._version(1, "approved", {"lecture": 25, "seminar": 10})
        cls.draft = cls._version(2, "draft", {"lecture": 25, "seminar": 10})

    @classmethod
    def _version(cls, minor, status, hours):
        version = SyllabusVersion.objects.create(
            organization=cls.org,
            syllabus=cls.syllabus,
            major=1,
            minor=minor,
            status=status,
            approval_source="migration",
            locked_at=timezone.now() if status == "approved" else None,
            plan_hours=dict(hours),
        )
        SyllabusSection.objects.create(
            organization=cls.org, version=version, section_id="week", data={"rows": [{"topic": "Giriş"}]}
        )
        return version

    def _official(self, **fields):
        TeachingTaskRow.objects.filter(pk=self.row.pk).update(**fields)
        self.row.refresh_from_db()

    def test_without_official_hours_the_old_source_is_used(self):
        self.assertEqual(official_hours_for_offering(self.offering), {})
        self.assertEqual(plan_hours_for_offering(self.offering), {"lecture": 25, "seminar": 10})

    def test_official_hours_win_over_teacher_share(self):
        self._official(official_lecture_hours=30, official_seminar_hours=15)
        self.assertEqual(row_group_hours(self.row), {"lecture": 30, "seminar": 15})
        self.assertEqual(official_hours_for_offering(self.offering), {"lecture": 30, "seminar": 15})
        self.assertEqual(plan_hours_for_offering(self.offering), {"lecture": 30, "seminar": 15})

    def test_sync_updates_the_draft_and_keeps_the_approved_version(self):
        self._official(official_lecture_hours=30, official_seminar_hours=15)
        report = sync_row_offerings(self.row, actor=resolve_actor(self.office, self.org), create=True)
        self.assertEqual(report["syllabus_plan_hours_updated"], 1)
        self.draft.refresh_from_db()
        self.approved.refresh_from_db()
        self.assertEqual(self.draft.plan_hours, {"lecture": 30, "seminar": 15})
        self.assertEqual(self.approved.plan_hours, {"lecture": 25, "seminar": 10})
        out = StringIO()
        call_command("fix_syllabus_plan_hours", stdout=out)
        self.assertIn("official_locked_kept:approved: 1", out.getvalue())

    def test_approved_editor_note_shows_the_pending_official_hours(self):
        from apps.accounts.views.syllabus.plan_hours_source import official_pending

        self.assertEqual(official_pending(self.syllabus, self.approved), "")
        self._official(official_lecture_hours=30, official_seminar_hours=15)
        self.assertIn("30", official_pending(self.syllabus, self.approved))
        self.assertEqual(official_pending(self.syllabus, self.draft), "")  # qaralama özü yenilənir

    def test_draft_week_table_is_refitted_to_new_official_hours(self):
        from apps.syllabus.services import seed_week_hours

        self.assertTrue(seed_week_hours(self.draft, {"lecture": 30, "seminar": 15}, refit=True))
        rows = SyllabusSection.objects.get(version=self.draft, section_id="week").data["rows"]
        self.assertEqual(sum(row.get("lecture", 0) for row in rows), 30)
        self.assertEqual(sum(row.get("seminar", 0) for row in rows), 15)
        self.assertEqual(len(rows), 15)  # 1 dərs = 2 saat → ceil(30 / 2)
        self.assertEqual(rows[0]["topic"], "Giriş")  # mövzu qalır
