"""RİM kartı: «Bərpa et» + akademik qeydin səbəbli düzəlişi + doğum tarixi (sahib 2026-12-19).

«Məzun olub, geri qaytarmaq istəyirəm, qəbul ilini dəyişmək istəyirəm — RİM mərkəzi yerində etmək olsun»;
«təhsil haqqı və s. dəyişmək olsun, edit düyməsi olsun, dəyişmək səbəb yazandan mümkün olsun»;
«doğum tarixi redaktə etmək də orda olsun».
"""

from __future__ import annotations

import datetime

from apps.accounts.models import UserProfile
from apps.audit.models import AuditLog
from apps.organizations.models import OrgUnit
from apps.registrar.models import Curriculum, Program, StudentAcademicRecord, StudentMovement
from core.constants import OrgUnitType

from .test_rim_center import add_member, make_user
from .test_rim_user_modal_2026_11_04 import GRADUATION_PERMS, RimModalBase


class RimStudentRecordTests(RimModalBase):
    def setUp(self):
        super().setUp()
        self.grant(*GRADUATION_PERMS)
        self.group = OrgUnit.objects.create(
            organization=self.org, name="231 PM", slug="g-231", unit_type=OrgUnitType.GROUP, parent=self.faculty
        )
        self.program = Program.objects.create(organization=self.org, code="PM", name="Proqram mühəndisliyi")
        self.curriculum = Curriculum.objects.create(organization=self.org, program=self.program, admission_year=2022)
        self.student = make_user("std.grad", first="Nərmin", last="Həsənli", organization=self.org)
        add_member(self.student, self.org, self.student_role)
        self.record = StudentAcademicRecord.objects.create(
            organization=self.org,
            student=self.student,
            program=self.program,
            curriculum=self.curriculum,
            group=self.group,
            admission_year=2022,
            status="enrolled",
        )
        self.login_operator()

    def reinstate(self, **payload):
        payload.setdefault("order_number", "B-7")
        payload.setdefault("order_date", datetime.date.today().isoformat())
        return self.act("reinstate", self.student, **payload)

    def graduate_first(self):
        response = self.act("graduate", self.student, order_number="M-1", order_date=datetime.date.today().isoformat())
        self.assertEqual(response.status_code, 200, response.content)

    def new_group(self, name="2132P"):
        return OrgUnit.objects.create(
            organization=self.org, name=name, slug=name.lower(), unit_type=OrgUnitType.GROUP, parent=self.faculty
        )

    # ── «Bərpa et» ───────────────────────────────────────────────────────────

    def test_graduate_is_reinstated_into_chosen_group_with_access_and_student_role(self):
        target = self.new_group()
        self.graduate_first()
        card = self.detail(self.student).json()["user"]
        self.assertTrue(card["actions"]["reinstate"], card["graduation"])
        self.assertIn(str(target.pk), {row["id"] for row in card["graduation"]["group_options"]})

        response = self.reinstate(record_id=str(self.record.pk), target_group=str(target.pk))
        self.assertEqual(response.status_code, 200, response.content)
        self.record.refresh_from_db()
        self.assertEqual((self.record.status, self.record.group_id), ("enrolled", target.pk))
        self.assertEqual(UserProfile.objects.get(user=self.student).access_state, "active")
        kinds = list(
            StudentMovement.objects.filter(record=self.record).order_by("created_at").values_list("kind", flat=True)
        )
        self.assertEqual(kinds, ["graduation", "reinstatement"])
        user = response.json()["user"]
        self.assertFalse(user["actions"]["reinstate"])
        self.assertEqual(user["status"], "active")

    def test_reinstate_needs_a_target_group(self):
        self.graduate_first()
        response = self.reinstate()
        self.assertEqual(response.status_code, 400, response.content)
        self.assertEqual(response.json()["error"], "target_group_required")
        self.record.refresh_from_db()
        self.assertEqual(self.record.status, "graduated")

    def test_enrolled_student_has_nothing_to_reinstate(self):
        card = self.detail(self.student).json()["user"]
        self.assertFalse(card["actions"]["reinstate"])
        self.assertEqual(card["graduation"]["group_options"], [])
        response = self.reinstate(target_group=str(self.group.pk))
        self.assertEqual(response.status_code, 409, response.content)
        self.assertEqual(response.json()["error"], "no_reinstatable_record")

    def test_reinstate_needs_movement_permission(self):
        self.graduate_first()
        self.revoke("student.movement")
        self.assertFalse(self.detail(self.student).json()["user"]["actions"]["reinstate"])
        response = self.reinstate(target_group=str(self.group.pk))
        self.assertEqual(response.status_code, 403, response.content)
        self.record.refresh_from_db()
        self.assertEqual(self.record.status, "graduated")

    # ── «Redaktə et» (qeyd sahələri) ─────────────────────────────────────────

    def edit(self, **payload):
        payload.setdefault("record_id", str(self.record.pk))
        return self.act("edit_record", self.student, **payload)

    def test_placeholder_year_and_funding_are_corrected_with_reason_and_audit(self):
        StudentAcademicRecord.objects.filter(pk=self.record.pk).update(admission_year=1950, funding_type="paid")
        card = self.detail(self.student).json()["user"]
        self.assertTrue(card["actions"]["edit_record"])
        self.assertIn("funding_type", card["graduation"]["field_options"])

        response = self.edit(admission_year="2021", funding_type="state", reason="Köçürmədə il tapılmayıb")
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["record_result"]["changed"], ["admission_year", "funding_type"])
        self.record.refresh_from_db()
        self.assertEqual((self.record.admission_year, self.record.funding_type), (2021, "state"))
        log = AuditLog.objects.filter(changes__operation="rim_student_record_edit").get()
        self.assertEqual(log.old_values, {"admission_year": 1950, "funding_type": "paid"})
        self.assertEqual(log.changes["reason_text"], "Köçürmədə il tapılmayıb")

    def test_reason_is_mandatory(self):
        response = self.edit(admission_year="2021", reason="  ")
        self.assertEqual(response.status_code, 400, response.content)
        self.assertEqual(response.json()["error"], "reason_required")
        self.record.refresh_from_db()
        self.assertEqual(self.record.admission_year, 2022)

    def test_invalid_values_are_rejected(self):
        self.assertEqual(self.edit(admission_year="1950", reason="x").json()["error"], "admission_year_invalid")
        self.assertEqual(self.edit(funding_type="free", reason="x").json()["error"], "field_value_invalid")
        self.record.refresh_from_db()
        self.assertEqual(self.record.admission_year, 2022)

    def test_status_and_group_are_not_editable_here(self):
        response = self.edit(status="graduated", group=str(self.group.pk), reason="x")
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["record_result"]["changed"], [])
        self.record.refresh_from_db()
        self.assertEqual(self.record.status, "enrolled")

    def test_edit_needs_academic_permission(self):
        self.revoke("people.manage_academic")
        self.assertFalse(self.detail(self.student).json()["user"]["actions"]["edit_record"])
        response = self.edit(admission_year="2021", reason="x")
        self.assertIn(response.status_code, (403, 404), response.content)
        self.record.refresh_from_db()
        self.assertEqual(self.record.admission_year, 2022)

    # ── Doğum tarixi ─────────────────────────────────────────────────────────

    def test_birth_date_is_editable_from_the_card(self):
        response = self.act("edit", self.student, birth_date="2003-05-14", reason="")
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(UserProfile.objects.get(user=self.student).birth_date, datetime.date(2003, 5, 14))
        self.assertEqual(response.json()["user"]["birth_date"], "2003-05-14")
        bad = self.act("edit", self.student, birth_date="2030-01-01", reason="")
        self.assertEqual(bad.status_code, 400, bad.content)
        self.assertEqual(bad.json()["error"], "birth_date_invalid")
