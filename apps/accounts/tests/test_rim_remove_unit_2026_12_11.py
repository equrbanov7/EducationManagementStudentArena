"""RİM kartı — «Bu bölmədən çıxar» (sahib 2026-12-11): ikinci (artıq) kafedra üzvlüyü deaktiv olur, tarixçə qalır."""

from __future__ import annotations

from apps.audit.models import AuditLog
from apps.organizations.models import Membership

from .test_rim_user_modal_2026_11_04 import PLACEMENT_PERMS, RimModalBase


class RimRemoveUnitTests(RimModalBase):
    def setUp(self):
        super().setUp()
        self.grant(*PLACEMENT_PERMS)
        self.login_operator()
        self.first = self.teacher_membership()
        Membership.objects.filter(pk=self.first.pk).update(scope_unit=self.chair, is_primary=True)
        self.second = Membership.objects.create(
            organization=self.org, user=self.teacher, role=self.teacher_role, scope_unit=self.other_chair
        )

    def remove(self, membership, expected):
        return self.act("remove_unit", self.teacher, membership_id=str(membership.pk), expected_unit_id=expected)

    def test_card_marks_rows_removable_when_two_units(self):
        rows = self.detail(self.teacher).json()["user"]["placement"]["memberships"]
        self.assertEqual(len(rows), 2)
        self.assertTrue(all(row["removable"] for row in rows), rows)

    def test_remove_primary_deactivates_and_moves_primary(self):
        response = self.remove(self.first, str(self.chair.pk))
        self.assertEqual(response.status_code, 200, response.content)
        self.first.refresh_from_db()
        self.second.refresh_from_db()
        self.assertFalse(self.first.is_active)
        self.assertFalse(self.first.is_primary)
        self.assertTrue(self.second.is_active)
        self.assertTrue(self.second.is_primary)
        self.teacher.profile.refresh_from_db()
        self.assertEqual(self.teacher.profile.department, "Riyaziyyat")
        log = AuditLog.objects.get(changes__action="rim.membership_unit_removed")
        self.assertEqual(log.changes["scope_unit_id"], str(self.chair.pk))
        rows = self.detail(self.teacher).json()["user"]["placement"]["memberships"]
        self.assertEqual([row["unit_id"] for row in rows], [str(self.other_chair.pk)])
        self.assertFalse(rows[0]["removable"])

    def test_last_membership_is_never_removed(self):
        self.assertEqual(self.remove(self.second, str(self.other_chair.pk)).status_code, 200)
        last = self.remove(self.first, str(self.chair.pk))
        self.assertEqual(last.status_code, 409, last.content)
        self.assertEqual(last.json()["error"], "placement_last_membership")
        self.first.refresh_from_db()
        self.assertTrue(self.first.is_active)

    def test_stale_expected_unit_is_rejected(self):
        response = self.remove(self.second, str(self.chair.pk))
        self.assertEqual(response.status_code, 409, response.content)
        self.second.refresh_from_db()
        self.assertTrue(self.second.is_active)

    def test_role_assignment_authority_is_required(self):
        self.revoke("role.assign")
        response = self.remove(self.second, str(self.other_chair.pk))
        self.assertEqual(response.status_code, 403, response.content)
        self.second.refresh_from_db()
        self.assertTrue(self.second.is_active)
