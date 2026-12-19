"""«İmtahan balının daxil edilməsi» — RİM əməkdaşı bal yaza bilməz (sahib 2026-12-19).

Sahib: «RİM əməkdaşı imtahan balı daxil edə bilməsin. Ancaq imtahan mərkəzi rəhbəri, işçi (indi olduğu kimi), bir də
RİM rəhbəri edə bilsin.» Yoxlanan müqavilə:

* ``rim_staff`` — bölmə 403, POST balı yazmır (açar permission-editordan verilmiş olsa da miqrasiya 0101 onu çıxarır);
* ``ikt_rehber`` (RİM rəhbəri), ``exam_center_head``, ``exam_center_staff`` — bölmə açılır, bal yazılır;
* miqrasiya 0101 yalnız ``rim_staff``-dan ``final_score.entry`` / ``final_score.*`` çıxarır, digər açarlara və İM
  rollarına toxunmur, ``*``-siz RİM rəhbərinə açarı əlavə edir.
"""

import importlib

from django.apps import apps as django_apps
from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.urls import reverse

from apps.accounts.tests import test_exam_score_entry_section as fixtures
from apps.organizations.models import Membership
from apps.registrar import exam_score_entry as service
from apps.registrar.models import FinalGrade
from core.rls import bypass_rls

User = get_user_model()

MIGRATION = importlib.import_module("apps.organizations.migrations.0101_rim_staff_no_exam_score_entry")


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=fixtures._MEDIA)
class RimStaffExamScoreGateTest(TestCase):
    _client = fixtures.ExamScoreEntrySectionTest._client

    @classmethod
    def setUpTestData(cls):
        fixtures.ExamScoreEntrySectionTest.setUpTestData.__func__(cls)
        with bypass_rls():
            cls.rim_staff = cls._member("eses_rim_staff", "rim_staff")
            cls.rim_head = cls._member("eses_rim_head_gate", "ikt_rehber")
            cls.center_staff = cls._member("eses_center_staff", "exam_center_staff")

    @classmethod
    def _member(cls, username, role):
        user = User.objects.create_user(username, f"{username}@qku.edu.az", "pw")
        Membership.objects.create(
            user=user, organization=cls.org, role=cls.org.roles.get(name=role), is_primary=True, is_active=True
        )
        return user

    def _role(self, name):
        with bypass_rls():
            return self.org.roles.get(name=name)

    def _save(self, user, value="45"):
        payload = {
            "action": "save_scores",
            "offering_id": str(self.offering.id),
            f"score__{self.enrollment.id}": value,
        }
        return self._client(user).post(reverse("accounts:exam_score_entry"), payload)

    def _score(self):
        with bypass_rls():
            grade = FinalGrade.objects.filter(enrollment=self.enrollment).first()
            return grade.exam_score if grade is not None else None

    # ── şablon ───────────────────────────────────────────────────────────────
    def test_seeded_rim_staff_role_has_no_entry_key(self):
        permissions = self._role("rim_staff").permissions
        self.assertNotIn("final_score.entry", permissions)
        self.assertNotIn("final_score.*", permissions)
        self.assertFalse(service.can_enter_exam_scores(self.rim_staff, self.org))

    def test_allowed_roles_keep_the_entry(self):
        for user in (self.center, self.center_staff, self.rim_head):
            with self.subTest(user=user.username):
                self.assertTrue(service.can_enter_exam_scores(user, self.org))

    # ── səth ─────────────────────────────────────────────────────────────────
    def test_rim_staff_cannot_open_or_save(self):
        client = self._client(self.rim_staff)
        self.assertEqual(client.get(reverse("accounts:exam_score_entry")).status_code, 403)
        self.assertEqual(self._save(self.rim_staff).status_code, 403)
        self.assertIsNone(self._score())

    def test_rim_staff_with_a_stale_grant_is_cleaned_by_the_migration(self):
        role = self._role("rim_staff")
        role.permissions = list(role.permissions) + ["final_score.entry", "final_score.*"]
        with bypass_rls():
            role.save(update_fields=["permissions"])
        self.assertTrue(service.can_enter_exam_scores(self.rim_staff, self.org))  # əvvəlki vəziyyət

        with bypass_rls():
            MIGRATION.forward(django_apps, None)
            MIGRATION.forward(django_apps, None)  # idempotent

        role = self._role("rim_staff")
        self.assertNotIn("final_score.entry", role.permissions)
        self.assertNotIn("final_score.*", role.permissions)
        for kept in ("exam.view", "exam.create", "exam.manage", "journal.view", "user.credentials"):
            self.assertIn(kept, role.permissions, kept)
        self.assertEqual(self._save(self.rim_staff).status_code, 403)
        self.assertIsNone(self._score())

    def test_seeded_exam_center_roles_are_org_wide_with_the_key(self):
        for name in ("exam_center_head", "exam_center_staff"):
            with self.subTest(role=name):
                role = self._role(name)
                self.assertIn("final_score.entry", role.permissions)
                self.assertEqual(role.scope_type, "organization")

    def test_migration_restores_the_key_on_every_allowed_role(self):
        """İM rəhbəri / işçisi və `*`-siz RİM rəhbəri açarı itiribsə — miqrasiya qaytarır, digər açarlar qalır."""
        for name, perms in (
            ("ikt_rehber", ["exam.*", "journal.view"]),
            ("exam_center_head", ["exam.*", "journal.view", "appeal.decide"]),
            ("exam_center_staff", ["exam.*", "journal.view"]),
        ):
            role = self._role(name)
            role.permissions = perms
            with bypass_rls():
                role.save(update_fields=["permissions"])
        for user in (self.rim_head, self.center, self.center_staff):
            self.assertFalse(service.can_enter_exam_scores(user, self.org), user.username)

        with bypass_rls():
            MIGRATION.forward(django_apps, None)
            MIGRATION.forward(django_apps, None)  # idempotent — açar bir dəfə

        for name in ("ikt_rehber", "exam_center_head", "exam_center_staff"):
            permissions = self._role(name).permissions
            self.assertEqual(permissions.count("final_score.entry"), 1, name)
            self.assertIn("exam.*", permissions, name)
        self.assertIn("appeal.decide", self._role("exam_center_head").permissions)
        for user in (self.rim_head, self.center, self.center_staff):
            self.assertTrue(service.can_enter_exam_scores(user, self.org), user.username)
            self.assertTrue(service.offering_in_actor_scope(user, self.org, self.offering), user.username)

    def test_rim_head_can_save(self):
        resp = self._save(self.rim_head, "41")
        self.assertEqual(resp.status_code, 302)
        self.assertEqual(self._score(), 41)

    def test_exam_center_head_can_open_and_save(self):
        page = self._client(self.center).get(reverse("accounts:profile"), {"section": "exam-score-entry"})
        self.assertEqual(page.status_code, 200)
        self.assertContains(page, "data-ese-root")
        resp = self._save(self.center, "42")
        self.assertEqual(resp.status_code, 302)
        self.assertEqual(self._score(), 42)

    def test_exam_center_staff_can_open_and_save(self):
        page = self._client(self.center_staff).get(reverse("accounts:profile"), {"section": "exam-score-entry"})
        self.assertEqual(page.status_code, 200)
        self.assertContains(page, "data-ese-root")
        resp = self._save(self.center_staff, "43")
        self.assertEqual(resp.status_code, 302)
        self.assertEqual(self._score(), 43)
