"""«Tələbə dəstək mərkəzi» rolları — şablon, miqrasiya 0099 pariteti (sahib 2026-12-18).

Sahib: dəstək mərkəzi rol təyinatında «yoxdur» kimi görünürdü; mərkəzin öz vəzifələri olsun, rəhbərin sol menyusu
dəyişməsin (dəst əvvəlki iki rolun birləşməsidir — ``default_roles_student_support``).
"""

from __future__ import annotations

from importlib import import_module

from django.apps import apps as django_apps
from django.contrib.auth import get_user_model
from django.test import SimpleTestCase, TestCase

from apps.organizations.default_roles_student_support import (
    STUDENT_SUPPORT_PERMISSIONS,
    STUDENT_SUPPORT_ROLE_NAMES,
    STUDENT_SUPPORT_ROLES,
)
from apps.organizations.default_roles_university import UNIVERSITY_ROLES
from apps.organizations.models import Organization, Role
from apps.organizations.permissions import validate_permissions
from core.constants import OrganizationType, RoleScopeType
from core.rls import bypass_rls

_MIGRATION = import_module("apps.organizations.migrations.0099_student_support_roles")


class TemplateTest(SimpleTestCase):
    def test_roles_are_in_the_university_set_below_the_admin_alias(self):
        by_name = {role["name"]: role for role in UNIVERSITY_ROLES}
        self.assertEqual({role["name"] for role in STUDENT_SUPPORT_ROLES}, set(STUDENT_SUPPORT_ROLE_NAMES))
        self.assertEqual(by_name["student_support_head"]["level"], 70)
        self.assertEqual(by_name["student_support_staff"]["level"], 60)
        self.assertEqual(by_name["student_support_head"]["display_name"], "Tələbə dəstək mərkəzinin rəhbəri")
        for name in STUDENT_SUPPORT_ROLE_NAMES:
            self.assertEqual(by_name[name]["scope_type"], RoleScopeType.ORGANIZATION)
            # 2026-12-26: elektron sənəd yaratmaq — öz miqrasiyası ilə (esd 0003, ``permissions_esd``).
            self.assertIn("esd.create", by_name[name]["permissions"])
            self.assertEqual(set(by_name[name]["permissions"]) - {"esd.create"}, set(STUDENT_SUPPORT_PERMISSIONS))

    def test_every_key_is_known(self):
        for key in STUDENT_SUPPORT_PERMISSIONS:
            self.assertTrue(validate_permissions([key]), key)

    def test_migration_spec_is_frozen_in_line_with_the_template(self):
        for spec in _MIGRATION.ROLE_SPECS:
            template = next(role for role in STUDENT_SUPPORT_ROLES if role["name"] == spec["name"])
            # 2026-12-26: elektron sənəd yaratmaq — öz miqrasiyası ilə (esd 0003, ``permissions_esd``).
            self.assertEqual(set(spec["permissions"]), set(template["permissions"]) - {"esd.create"})
            self.assertEqual(spec["level"], template["level"])
            self.assertEqual(spec["display_name"], template["display_name"])


class MigrationTest(TestCase):
    def test_existing_university_gets_both_roles_idempotently(self):
        owner = get_user_model().objects.create_user(username="sup-owner", password="x-Long-Pass-123")
        with bypass_rls():
            organization = Organization.objects.create(
                name="Köhnə universitet", slug="sup-old-uni", org_type=OrganizationType.UNIVERSITY, owner=owner
            )
            Role.objects.filter(organization=organization, name__in=STUDENT_SUPPORT_ROLE_NAMES).delete()
            _MIGRATION.forward(django_apps, None)
            _MIGRATION.forward(django_apps, None)
            roles = Role.objects.filter(organization=organization, name__in=STUDENT_SUPPORT_ROLE_NAMES)
            self.assertEqual(roles.count(), 2)
            head = roles.get(name="student_support_head")
            self.assertIn("application.handle", head.permissions)
            self.assertEqual(len(head.permissions), len(set(head.permissions)))
