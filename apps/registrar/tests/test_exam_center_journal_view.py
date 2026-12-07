"""İmtahan Mərkəzinin real standart rolları: bütün jurnallara oxu, tenant sərhədi, yazı rəddi (sahib 2026-12-07)."""

from importlib import import_module

from django.apps import apps
from django.contrib.auth import get_user_model
from django.test import Client, TestCase, override_settings
from django.urls import reverse

from apps.organizations.models import Membership, Role
from apps.registrar import journal_access
from apps.syllabus.tests.factories import activate_member, make_academic_stack, make_offering, make_org
from core.constants import RoleScopeType
from core.rls import bypass_rls

User = get_user_model()
migration = import_module("apps.organizations.migrations.0096_exam_center_journal_view")

EXAM_CENTER_ROLES = ("exam_center_head", "exam_center_staff")
WRITE_KEYS = ("journal.correct", "journal.close", "journal.*", "grade.input", "journal.roster", "journal.lessons_unit")


class ExamCenterJournalViewTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            cls.org = make_org("im-journal")
            cls.other_org = make_org("other-im-journal")
            cls.viewers = {}
            for role_name in EXAM_CENTER_ROLES:
                user = User.objects.create_user(f"im-{role_name}", password="pw")
                Membership.objects.create(
                    organization=cls.org,
                    user=user,
                    role=cls.org.roles.get(name=role_name),
                    is_primary=True,
                    is_active=True,
                )
                cls.viewers[role_name] = user
            cls.offerings = []
            for org in (cls.org, cls.other_org):
                teacher = User.objects.create_user(f"teacher-{org.slug}", password="pw")
                activate_member(org, teacher, "teacher", permissions=["grade.input", "course.view"])
                stack = make_academic_stack(org)
                cls.offerings.append(make_offering(org, stack, teacher))

    def _client(self, user):
        client = Client()
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def test_default_roles_add_only_observation_permission(self):
        offering = self.offerings[0]
        for role_name, user in self.viewers.items():
            with self.subTest(role=role_name):
                role = self.org.roles.get(name=role_name)
                self.assertEqual(role.scope_type, RoleScopeType.ORGANIZATION)
                self.assertIn("journal.view", role.permissions)
                for key in WRITE_KEYS:
                    self.assertNotIn(key, role.permissions)
                self.assertTrue(journal_access.can_observe_journal(user, offering))
                self.assertFalse(journal_access.can_edit_journal(user, offering))
                self.assertFalse(journal_access.is_direct_editor(user, offering))

    def test_lists_and_opens_other_teachers_journals_only_in_active_tenant(self):
        for role_name, user in self.viewers.items():
            with self.subTest(role=role_name):
                client = self._client(user)
                response = client.get(reverse("registrar:journal_list"), {"year": "2025/2026", "season": "Payız"})
                self.assertEqual(response.status_code, 200)
                self.assertEqual({row.pk for row in response.context["offerings"]}, {self.offerings[0].pk})
                own = client.get(reverse("registrar:journal_detail", args=[self.offerings[0].pk]))
                self.assertEqual(own.status_code, 200)
                other = client.get(reverse("registrar:journal_detail", args=[self.offerings[1].pk]))
                self.assertEqual(other.status_code, 404)

    def test_observer_cannot_add_lesson_or_write_marks(self):
        url = reverse("registrar:journal_detail", args=[self.offerings[0].pk])
        for role_name, user in self.viewers.items():
            client = self._client(user)
            for action in ("add_lesson", "save_marks", "delete_lesson"):
                with self.subTest(role=role_name, action=action):
                    self.assertEqual(client.post(url, {"action": action}).status_code, 404)

    @override_settings(UNIVERSITY_MODE=True)
    def test_sidebar_shows_journal_link(self):
        for role_name, user in self.viewers.items():
            with self.subTest(role=role_name):
                response = self._client(user).get(reverse("accounts:profile"))
                self.assertEqual(response.status_code, 200)
                self.assertIn("my-journal", set(response.context["allowed_sections"]))

    def test_existing_tenant_migration_is_idempotent_and_reversible(self):
        with bypass_rls():
            legacy = Role.objects.create(
                organization=self.org,
                name="exam_center",
                display_name="Exam Center",
                level=85,
                scope_type=RoleScopeType.ORGANIZATION,
                permissions=["exam.*", "grade.view"],
                is_system=False,
                is_active=True,
            )
            roles = [self.org.roles.get(name=name) for name in EXAM_CENTER_ROLES] + [legacy]
            before = {}
            for role in roles:
                role.permissions = [key for key in role.permissions if key != "journal.view"]
                role.save(update_fields=["permissions"])
                before[role.pk] = list(role.permissions)
            unrelated_role = self.org.roles.get(name="student")
            unrelated = list(unrelated_role.permissions)
            migration.forward(apps, None)
            migration.forward(apps, None)
            for role in roles:
                role.refresh_from_db()
                self.assertEqual(role.permissions, before[role.pk] + ["journal.view"])
            unrelated_role.refresh_from_db()
            self.assertEqual(unrelated_role.permissions, unrelated)
            migration.backward(apps, None)
            for role in roles:
                role.refresh_from_db()
                self.assertEqual(role.permissions, before[role.pk])

    def test_migration_preserves_custom_wildcards_and_scope(self):
        with bypass_rls():
            head = self.org.roles.get(name="exam_center_head")
            staff = self.org.roles.get(name="exam_center_staff")
            head.permissions = ["journal.*", "exam.*"]
            head.save(update_fields=["permissions"])
            staff.permissions = ["*"]
            staff.save(update_fields=["permissions"])
            scopes = {head.pk: head.scope_type, staff.pk: staff.scope_type}
            migration.forward(apps, None)
            migration.backward(apps, None)
            head.refresh_from_db()
            staff.refresh_from_db()
            self.assertEqual(head.permissions, ["journal.*", "exam.*"])
            self.assertEqual(staff.permissions, ["*"])
            self.assertEqual(head.scope_type, scopes[head.pk])
            self.assertEqual(staff.scope_type, scopes[staff.pk])
