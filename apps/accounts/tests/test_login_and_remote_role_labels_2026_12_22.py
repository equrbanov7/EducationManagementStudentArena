"""«Giriş statistikası» və uzaqdan jurnal girişi seçicisi — AZ rol etiketləri (2026-12-22).

Seed-in İngiliscə ``Role.display_name``-i («Teacher», «Student», «Exam Center Staff») və xam açar
istifadəçiyə göstərilmir. Rol süzgəcinin DƏYƏRİ isə rol açarı olaraq qalır (süzgəc ``role__name`` ilə işləyir).
"""

from __future__ import annotations

from django.contrib.auth import get_user_model
from django.test import TestCase

from apps.accounts.services import login_stats as stats
from apps.accounts.services.remote_journal_access import role_labels
from apps.audit.models import AuditLog
from apps.organizations.models import Membership, Organization
from core.constants import AuditAction, OrganizationType
from core.rls import bypass_rls

User = get_user_model()


class RoleLabelTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        owner = User.objects.create_user("rl_owner", "rl_owner@qku.edu.az", "pw")
        with bypass_rls():
            cls.org = Organization.objects.create(
                name="rl-univ",
                slug="rl-univ",
                org_type=OrganizationType.UNIVERSITY,
                owner=owner,
                status="active",
                is_active=True,
            )
            cls.teacher = cls._member("rl_teacher", "teacher")
            cls.student = cls._member("rl_student", "student")
            cls.exam_staff = cls._member("rl_exam", "exam_center_staff")
            for user in (cls.teacher, cls.student, cls.exam_staff):
                AuditLog.objects.create(user=user, action=AuditAction.LOGIN, ip_address="10.1.1.1", user_agent="")

    @classmethod
    def _member(cls, username, role):
        user = User.objects.create_user(username, f"{username}@qku.edu.az", "pw")
        Membership.objects.create(
            user=user, organization=cls.org, role=cls.org.roles.get(name=role), is_primary=True, is_active=True
        )
        return user

    def test_seeded_roles_still_have_english_display_names(self):
        # Ön şərt: data dəyişmir — tərcümə yalnız göstərmədədir.
        self.assertEqual(self.org.roles.get(name="teacher").display_name, "Teacher")

    def test_role_filter_options_are_azerbaijani_and_values_are_keys(self):
        options = {option["value"]: option["label"] for option in stats.role_options(self.org)}
        self.assertEqual(options["teacher"], "Müəllim")
        self.assertEqual(options["student"], "Tələbə")
        self.assertEqual(options["exam_center_staff"], "İmtahan mərkəzi işçisi")
        for label in options.values():
            self.assertNotIn(label, {"Teacher", "Student", "Exam Center Staff"})
            self.assertNotIn("_", label)
        # Süzgəc dəyəri açardır və işləməyə davam edir.
        self.assertEqual(stats.page(self.org, stats.parse_filters({"ls_role": "teacher"}))["total"], 1)

    def test_login_rows_show_azerbaijani_role_text(self):
        rows = stats.page(self.org, stats.parse_filters({}))["rows"]
        by_user = {row["username"]: row["roles"] for row in rows}
        self.assertEqual(by_user["rl_teacher"], "Müəllim")
        self.assertEqual(by_user["rl_student"], "Tələbə")
        self.assertEqual(by_user["rl_exam"], "İmtahan mərkəzi işçisi")

    def test_remote_journal_candidate_meta_is_azerbaijani(self):
        labels = role_labels(self.org, [self.teacher.pk, self.exam_staff.pk])
        self.assertEqual(labels[self.teacher.pk], "Müəllim")
        self.assertEqual(labels[self.exam_staff.pk], "İmtahan mərkəzi işçisi")
