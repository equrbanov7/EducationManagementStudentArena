"""RİM əməkdaşı rolu (`rim_staff`) — səlahiyyət ayrılığı qapısı (2026-09-06)."""

from __future__ import annotations

from django.test import SimpleTestCase, TestCase

from apps.organizations.default_roles import get_default_roles_for_org_type
from apps.organizations.default_roles_rim import RIM_STAFF_ROLES
from apps.organizations.models import Organization
from core.constants import OrganizationType
from core.rls import bypass_rls
from core.roles import ProfileRole


class RimStaffTemplateTest(SimpleTestCase):
    def test_role_is_part_of_the_university_template(self):
        names = {role["name"] for role in get_default_roles_for_org_type(OrganizationType.UNIVERSITY)}
        self.assertIn("rim_staff", names)

    def test_level_stays_below_the_org_admin_alias_threshold(self):
        spec = RIM_STAFF_ROLES[0]
        self.assertEqual(spec["level"], 60)
        self.assertLess(spec["level"], 80, "60-dan yuxarı səviyyə implicit org_admin aliası verərdi")
        self.assertEqual(ProfileRole.LEVELS[ProfileRole.RIM_STAFF], 60)

    def test_privileged_keys_are_absent(self):
        permissions = set(RIM_STAFF_ROLES[0]["permissions"])
        for forbidden in (
            "role.*",
            "role.assign",
            "role.edit",
            "user.soft_delete",
            "user.import",
            "user.import_staff",
            "journal.correct",
            "journal.close",
            "member.invite",
            "unit.tree_manage",
            "people.manage_status",
            # «people.manage_academic» — sahib 2026-12-19: RİM əməkdaşı hərəkət əmri yaza bilir (miqrasiya 0100).
            "*",
            # Sahib 2026-12-19: RİM əməkdaşı imtahan balını daxil edə bilməz (miqrasiya 0101).
            "final_score.entry",
            "final_score.*",
            "exam.*",
            # Sahib 2026-12-19: RİM əməkdaşı imtahan balını daxil edə bilməz (miqrasiya 0101).
            "final_score.entry",
            "final_score.*",
            "exam.*",
        ):
            self.assertNotIn(forbidden, permissions, forbidden)

    def test_support_surface_is_present(self):
        permissions = set(RIM_STAFF_ROLES[0]["permissions"])
        # `qa.view` 2026-09-14-də kataloqdan çıxarıldı (audit F-06) — yerinə `audit.export`.
        for expected in ("unit.view", "exam.view", "audit.export", "audit.view", "people.view_students"):
            self.assertIn(expected, permissions, expected)


class RimStaffSeedTest(TestCase):
    def test_new_organization_gets_the_role(self):
        from django.contrib.auth import get_user_model

        owner = get_user_model().objects.create_user("rim_owner", "rim_owner@qku.edu.az", "pw")
        with bypass_rls():
            organization = Organization.objects.create(
                name="RİM Univ",
                slug="rim-univ",
                org_type=OrganizationType.UNIVERSITY,
                owner=owner,
                status="active",
                is_active=True,
            )
            role = organization.roles.get(name="rim_staff")
        self.assertEqual(role.level, 60)
        self.assertTrue(role.is_system)
        self.assertIn("exam.view", role.permissions)
        # 2026-11-12 (sahib): gündəlik iş — RİM mərkəzi / parol, yük bölgüsü, fənn təhvili, jurnal redaktəsi.
        for key in ("user.credentials", "account.password_reset", "workload.distribute", "journal.direct_edit"):
            self.assertIn(key, role.permissions, key)
        self.assertNotIn("user.soft_delete", role.permissions)
