"""Açarların verilişi, miqrasiya ↔ şablon uyğunluğu və real middleware zənciri ilə giriş."""

from importlib import import_module

from django.apps import apps as django_apps
from django.db import connection
from django.urls import reverse

from apps.esd.constants import ALL_PERMISSIONS
from apps.organizations.default_roles_university import UNIVERSITY_ROLES
from apps.organizations.models import Role
from apps.organizations.permissions_esd import ESD_GRANTS, ESD_PERMISSION_LABELS
from apps.organizations.public import get_all_permissions

from .factories import EsdTestCase

MIGRATION = import_module("apps.esd.migrations.0003_seed_kinds_and_permissions")
NO_KEYS = {"student", "lead_student", "alumni", "member", "monitoring_head", "monitoring_staff"}


class PermissionTest(EsdTestCase):
    def test_catalog_template_and_migration_agree(self):
        self.assertEqual(set(ESD_PERMISSION_LABELS), set(ALL_PERMISSIONS))
        self.assertLessEqual(set(ALL_PERMISSIONS), set(get_all_permissions()))
        self.assertEqual(MIGRATION._GRANTS, ESD_GRANTS)
        for role in UNIVERSITY_ROLES:
            expected = {key for key, names in ESD_GRANTS.items() if role["name"] in names}
            with self.subTest(role=role["name"]):
                self.assertEqual({key for key in role["permissions"] if key.startswith("esd.")}, expected)

    def test_students_guests_and_read_only_roles_get_nothing(self):
        granted = {name for names in ESD_GRANTS.values() for name in names}
        self.assertFalse(granted & NO_KEYS)
        self.assertFalse({"esd.manage", "esd.view_confidential"} & set(ESD_GRANTS))

    def test_trustee_gets_only_the_overview_key(self):
        """Sahib 2026-12-26: qəyyum bütün oxu açarlarını daşıyır, yazı və məxfi sənəd açarını yox."""
        self.assertEqual([key for key, names in ESD_GRANTS.items() if "trustee" in names], ["esd.view_all"])
        role = Role.objects.get(organization=self.org, name="trustee")
        with connection.schema_editor() as editor:
            MIGRATION.backward(django_apps, editor)
            role.refresh_from_db()
            self.assertFalse([key for key in role.permissions if key.startswith("esd.")])
            for _ in range(2):
                MIGRATION.forward(django_apps, editor)
        role.refresh_from_db()
        self.assertEqual([key for key in role.permissions if key.startswith("esd.")], ["esd.view_all"])

    def test_migration_is_idempotent_and_reversible(self):
        role = Role.objects.get(organization=self.org, name="hr")
        before = [key for key in role.permissions if not key.startswith("esd.")]
        with connection.schema_editor() as editor:
            MIGRATION.backward(django_apps, editor)
            role.refresh_from_db()
            self.assertEqual(role.permissions, before)
            for _ in range(2):
                MIGRATION.forward(django_apps, editor)
        role.refresh_from_db()
        self.assertEqual(role.permissions, [*before, "esd.create", "esd.register", "esd.view_all"])

    def test_real_client_sees_only_its_documents(self):
        document = self.submitted((1, "sign", self.signer))
        for user, status in ((self.signer, 200), (self.approver, 404)):
            self.client.force_login(user)
            session = self.client.session
            session["active_organization"] = self.org.slug
            session.save()
            with self.subTest(status=status):
                response = self.client.get(reverse("esd:detail", args=[document.pk]))
                self.assertEqual(response.status_code, status)
