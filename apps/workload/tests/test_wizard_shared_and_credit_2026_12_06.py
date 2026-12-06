"""Sahib 2026-12-06 — üç kiçik qayda.

* Bölgü sehrbazı: kartda qrupsuz (bütün sətrə) yazılmış seminar bölgüsü sehrbazda «təyin olunmayıb» görünürdü.
  Server indi qeydi sətrin TƏK qrupunu göstərən bölgüyə ``note_group_id`` verir (JS ilkin təklifi üçün).
* ``row_credit.prepare_credit``: dərs sətri kreditsiz saxlanmır; «Plandakı kredit» mətnindən ədəd götürülür.
* ``guest_roster.period_allows_roster``: hələ başlamamış gələcək dövr bağlı sayılmır (keçmiş dövr bağlı qalır).
"""

from __future__ import annotations

import datetime
from types import SimpleNamespace

from django.test import SimpleTestCase
from django.utils import timezone

from apps.organizations.models import OrgUnit
from apps.registrar import guest_roster
from apps.workload.constants import RowKind
from apps.workload.models import TeacherAssignment
from apps.workload.services.row_credit import CREDITS_REQUIRED, prepare_credit
from apps.workload.services.scoping import WorkloadDenied
from core.constants import OrgUnitType

from .test_split_wizard_2026_11_26 import WizardBase


class WizardSharedAssignmentTests(WizardBase):
    code = "SH"

    def setUp(self):
        self.other = OrgUnit.objects.create(
            organization=self.org,
            name="SH 235 K",
            slug=f"{self.org.slug}-sh-other",
            unit_type=OrgUnitType.GROUP,
            parent=self.stack["specialty"],
        )
        self.row.groups.add(self.other)

    def _assignments(self):
        payload = self._state().json()
        row = next(item for item in payload["rows"] if item["id"] == str(self.row.pk))
        return {item["id"]: item for item in row["assignments"]}

    def test_group_less_assignment_is_shared_and_noted_one_is_mapped(self):
        shared = TeacherAssignment.objects.create(
            organization=self.org, row=self.row, activity="seminar", teacher=self.teachers[0], hours=30
        )
        noted = TeacherAssignment.objects.create(
            organization=self.org,
            row=self.row,
            activity="lab",
            teacher=self.teachers[1],
            hours=15,
            groups_note=self.other.name,
        )
        items = self._assignments()
        self.assertEqual(items[str(shared.pk)]["group_id"], "")
        self.assertEqual(items[str(shared.pk)]["note_group_id"], "")
        self.assertEqual(items[str(noted.pk)]["note_group_id"], str(self.other.pk))


class RowCreditTests(SimpleTestCase):
    def test_missing_credit_is_refused(self):
        with self.assertRaises(WorkloadDenied) as caught:
            prepare_credit({"credits": "", "credits_value": "0", "row_kind": RowKind.TEACHING})
        self.assertEqual(caught.exception.code, CREDITS_REQUIRED)

    def test_credit_is_taken_from_plan_text(self):
        data = prepare_credit({"credits": "6 / 7", "credits_value": "", "row_kind": RowKind.TEACHING})
        self.assertEqual(data["credits_value"], 6)

    def test_value_fills_empty_text(self):
        data = prepare_credit({"credits": "", "credits_value": "5", "row_kind": RowKind.TEACHING})
        self.assertEqual(data["credits"], "5")

    def test_other_row_kinds_and_untouched_payloads_pass(self):
        self.assertEqual(
            prepare_credit({"credits_value": "0", "row_kind": "practice"}),
            {
                "credits_value": "0",
                "row_kind": "practice",
            },
        )
        self.assertEqual(prepare_credit({"lecture_total": 20}), {"lecture_total": 20})


class RosterPeriodGateTests(SimpleTestCase):
    def _period(self, *, days, current=False, active=True):
        return SimpleNamespace(
            is_current=current,
            is_active=active,
            start_date=timezone.localdate() + datetime.timedelta(days=days),
        )

    def test_current_and_future_open_past_closed(self):
        self.assertTrue(guest_roster.period_allows_roster(self._period(days=-90, current=True)))
        self.assertTrue(guest_roster.period_allows_roster(self._period(days=60)))
        self.assertFalse(guest_roster.period_allows_roster(self._period(days=-300)))
        self.assertFalse(guest_roster.period_allows_roster(self._period(days=60, active=False)))
        self.assertFalse(guest_roster.period_allows_roster(None))
