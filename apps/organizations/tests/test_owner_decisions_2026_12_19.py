"""Sahibin 2026-12-19 qərarları (QA hesabatından sonra): RİM əməkdaşı hərəkət əmri yaza bilir."""

from __future__ import annotations

import importlib

from django.apps import apps as django_apps
from django.db import connection
from django.test import TestCase

from apps.organizations.models import Role
from apps.organizations.permissions_rim_staff import RIM_STAFF_DAILY_PERMISSIONS
from apps.syllabus.tests.factories import make_org
from core.rls import bypass_rls


class RimStaffMovementPairKeyTest(TestCase):
    def test_template_carries_both_movement_keys(self):
        self.assertIn("student.movement", RIM_STAFF_DAILY_PERMISSIONS)
        self.assertIn("people.manage_academic", RIM_STAFF_DAILY_PERMISSIONS)

    def test_migration_is_idempotent_and_reversible(self):
        migration = importlib.import_module("apps.organizations.migrations.0100_rim_staff_manage_academic")
        with bypass_rls():
            org = make_org("rim-0100")
            role, _ = Role.objects.get_or_create(
                organization=org, name="rim_staff", defaults={"display_name": "RİM", "level": 60}
            )
            role.permissions = ["student.movement"]
            role.save(update_fields=["permissions"])
            editor = connection.schema_editor()
            migration.forward(django_apps, editor)
            migration.forward(django_apps, editor)
            role.refresh_from_db()
            self.assertEqual(role.permissions.count("people.manage_academic"), 1)
            migration.backward(django_apps, editor)
            role.refresh_from_db()
            self.assertEqual(role.permissions, ["student.movement"])
