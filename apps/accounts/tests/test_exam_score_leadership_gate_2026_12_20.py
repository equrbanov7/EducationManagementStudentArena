"""İmtahan balını rektor / prorektor / idarə heyəti sədri daxil edə BİLMƏZ (sahib 2026-12-20).

Sahib: «rektor, prorektor daxil edə bilməsin, ancaq İM mərkəzi və RİM rəhbəri edə bilsin». ``final_score.entry``
``*`` ilə verilmir (``core.permissions.EXPLICIT_ONLY_PERMISSIONS``); RİM rəhbərinə açıq yazılır (org 0102).
"""

import importlib

from django.contrib.auth import get_user_model
from django.test import SimpleTestCase, TestCase, override_settings
from django.urls import reverse

from apps.accounts.tests import test_exam_score_entry_section as fixtures
from apps.organizations.models import Membership
from apps.organizations.permissions import expand_wildcard_permissions
from apps.registrar import exam_score_entry as service
from apps.registrar.models import FinalGrade
from core.permissions import has_permission
from core.rls import bypass_rls

User = get_user_model()
MIGRATION = importlib.import_module("apps.organizations.migrations.0102_exam_score_entry_explicit_only")


class ExplicitOnlyKeyTest(SimpleTestCase):
    def test_star_does_not_grant_exam_score_entry_but_grants_others(self):
        self.assertFalse(has_permission(["*"], "final_score.entry"))
        self.assertTrue(has_permission(["*"], "exam.view"))
        self.assertTrue(has_permission(["*", "final_score.entry"], "final_score.entry"))
        self.assertTrue(has_permission(["final_score.*"], "final_score.entry"))
        self.assertNotIn("final_score.entry", expand_wildcard_permissions(["*"]))
        self.assertIn("final_score.entry", expand_wildcard_permissions(["*", "final_score.entry"]))


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=fixtures._MEDIA)
class LeadershipExamScoreGateTest(TestCase):
    _client = fixtures.ExamScoreEntrySectionTest._client

    @classmethod
    def setUpTestData(cls):
        fixtures.ExamScoreEntrySectionTest.setUpTestData.__func__(cls)
        with bypass_rls():
            cls.leaders = [
                cls._member("eslg_rector", "rector"),
                cls._member("eslg_vice", "vice_rector"),
                cls._member("eslg_board", "board_chair"),
            ]
            cls.rim_head = cls._member("eslg_rim_head", "ikt_rehber")
            cls.center_staff = cls._member("eslg_center_staff", "exam_center_staff")

    @classmethod
    def _member(cls, username, role):
        user = User.objects.create_user(username, f"{username}@qku.edu.az", "pw")
        Membership.objects.create(
            user=user, organization=cls.org, role=cls.org.roles.get(name=role), is_primary=True, is_active=True
        )
        return user

    def _save(self, user, value="45"):
        payload = {"action": "save_scores", "offering_id": str(self.offering.id), f"score__{self.enrollment.id}": value}
        return self._client(user).post(reverse("accounts:exam_score_entry"), payload)

    def _score(self):
        with bypass_rls():
            grade = FinalGrade.objects.filter(enrollment=self.enrollment).first()
            return grade.exam_score if grade is not None else None

    def test_rector_vice_rector_board_chair_cannot_enter(self):
        for user in self.leaders:
            with self.subTest(user=user.username):
                self.assertFalse(service.can_enter_exam_scores(user, self.org))
                self.assertIn(self._save(user).status_code, (302, 403))
        self.assertIsNone(self._score())

    def test_exam_center_and_rim_head_still_enter(self):
        for user in (self.center, self.center_staff, self.rim_head):
            with self.subTest(user=user.username):
                self.assertTrue(service.can_enter_exam_scores(user, self.org))

    def test_migration_gives_rim_head_explicit_key_and_strips_leaders(self):
        with bypass_rls():
            rim = self.org.roles.get(name="ikt_rehber")
            rim.permissions = ["*"]
            rim.save(update_fields=["permissions"])
            vice = self.org.roles.get(name="vice_rector")
            vice.permissions = list(vice.permissions) + ["final_score.entry"]
            vice.save(update_fields=["permissions"])
            MIGRATION.forward(__import__("django.apps", fromlist=["apps"]).apps, None)
            rim.refresh_from_db()
            vice.refresh_from_db()
        self.assertEqual(rim.permissions, ["*", "final_score.entry"])
        self.assertNotIn("final_score.entry", vice.permissions)
        self.assertIn("exam.*", vice.permissions)
