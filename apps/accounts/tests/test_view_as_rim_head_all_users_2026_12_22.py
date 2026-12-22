"""«İstifadəçi profilinə bax» — RİM rəhbəri BÜTÜN istifadəçilərə baxır (sahib 2026-12-22).

* ``ikt_rehber`` (95) rektor (100), prorektor (95), İmtahan Mərkəzi rəhbəri (85), org sahibi
  daxil hər aktiv üzvü tapır və açır;
* öz səviyyəsində / yuxarıdakı hədəf və org sahibi YALNIZ-OXU, aşağıdakılar əvvəlki kimi FULL;
* superadmin və aktorun özü hədəf deyil; arxiv qaydası dəyişmir;
* READONLY altında yazma bloklanır və audit edilir; nested view-as yoxdur;
* başqa rol (dekan) rektoru hələ də hədəf seçə bilmir; rolun səviyyəsi dəyişmir.
"""

from __future__ import annotations

import secrets
from datetime import datetime, timedelta
from datetime import timezone as dt_timezone

from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.urls import reverse

from apps.accounts.models import ProfileRole, UserProfile
from apps.accounts.services.view_as import (
    MODE_FULL,
    MODE_READONLY,
    VIEW_AS_SESSION_KEY,
    resolve_actor_access,
    validate_target,
)
from apps.audit.models import AuditLog
from apps.organizations.models import Membership, Organization, OrgUnit, Role
from core.constants import OrganizationType, OrgUnitType, RoleScopeType

User = get_user_model()


def _secret() -> str:
    """Testə xas parol — kodda sabit parol saxlanmır (gitleaks)."""
    return secrets.token_urlsafe(12) + "aA7!"


def _role(organization, name, level, permissions=(), scope_type=RoleScopeType.ORGANIZATION):
    return Role.objects.update_or_create(
        organization=organization,
        name=name,
        defaults={
            "display_name": name,
            "level": level,
            "scope_type": scope_type,
            "permissions": list(permissions),
            "is_system": False,
            "is_active": True,
        },
    )[0]


def _user(username, organization, role, *, first=""):
    user = User.objects.create_user(username, f"{username}@rim.example.com", _secret())
    if first:
        user.first_name = first
        user.save(update_fields=["first_name"])
    membership = Membership.objects.create(
        user=user, organization=organization, role=role, is_active=True, is_primary=True
    )
    return user, membership


class RimHeadAllUsersBase(TestCase):
    def setUp(self):
        self.client = Client()
        self.owner = User.objects.create_user("rim_owner", "rim_owner@rim.example.com", _secret())
        self.org = Organization.objects.create(
            name="RİM Univ", org_type=OrganizationType.UNIVERSITY, owner=self.owner, status="active", is_active=True
        )
        Membership.objects.create(
            user=self.owner,
            organization=self.org,
            role=_role(self.org, ProfileRole.ORG_OWNER, 90),
            is_active=True,
            is_primary=True,
        )
        self.ikt_role = _role(self.org, ProfileRole.IKT_REHBER, 95, ["member.view"])
        self.rim_head, _ = _user("rim.rehber", self.org, self.ikt_role)
        self.rector, _ = _user("rektor", self.org, _role(self.org, "rector", 100), first="Rektor")
        self.vice_rector, _ = _user("prorektor", self.org, _role(self.org, "vice_rector", 95))
        self.exam_head, _ = _user("imtahan.rehber", self.org, _role(self.org, ProfileRole.EXAM_CENTER_HEAD, 85))
        self.teacher, _ = _user("muellim", self.org, _role(self.org, ProfileRole.TEACHER, 60))
        self.student, student_membership = _user("telebe", self.org, _role(self.org, ProfileRole.STUDENT, 10))
        self.unit = OrgUnit.objects.create(
            organization=self.org, unit_type=OrgUnitType.FACULTY, name="Fakültə", slug="fakulte", is_active=True
        )
        dean_role = _role(self.org, "dean", 90, ["member.view"], scope_type=RoleScopeType.UNIT)
        self.dean, dean_membership = _user("dekan", self.org, dean_role)
        for membership in (dean_membership, student_membership):
            membership.scope_unit = self.unit
            membership.save(update_fields=["scope_unit"])
        self.superuser = User.objects.create_superuser("rim_root", "rim_root@rim.example.com", _secret())
        # Superadmin profil rolu (is_superuser-siz) — o da hədəf deyil (SA-04).
        self.profile_superadmin, _ = _user("profil.superadmin", self.org, _role(self.org, "custom_role", 50))
        profile, _ = UserProfile.objects.get_or_create(user=self.profile_superadmin)
        profile.role = ProfileRole.SUPERADMIN
        profile.save(update_fields=["role"])

    def login(self, user):
        self.client.force_login(user)
        session = self.client.session
        session["active_organization"] = self.org.slug
        session.save()

    def search_ids(self, **params):
        response = self.client.get(reverse("accounts:view_as_search"), {"type": "users", **params})
        self.assertEqual(response.status_code, 200)
        return {row["id"] for row in response.json()["results"]}

    def start(self, target):
        return self.client.post(reverse("accounts:view_as_start"), {"user_id": target.pk})


class RimHeadTargetRuleTests(RimHeadAllUsersBase):
    def test_role_level_and_mode_are_unchanged(self):
        mode, level, _m = resolve_actor_access(self.rim_head, self.org)
        self.assertEqual(mode, MODE_FULL)
        self.assertEqual(level, 95)
        self.ikt_role.refresh_from_db()
        self.assertEqual(self.ikt_role.level, 95)

    def test_search_finds_higher_and_lower_users(self):
        self.login(self.rim_head)
        ids = self.search_ids()
        for user in (self.rector, self.vice_rector, self.exam_head, self.dean, self.teacher, self.student, self.owner):
            with self.subTest(user=user.username):
                self.assertIn(user.pk, ids)

    def test_search_excludes_self_and_superadmins(self):
        self.login(self.rim_head)
        ids = self.search_ids()
        self.assertNotIn(self.rim_head.pk, ids)
        self.assertNotIn(self.superuser.pk, ids)
        self.assertNotIn(self.profile_superadmin.pk, ids)

    def test_admin_filter_returns_rector(self):
        self.login(self.rim_head)
        self.assertIn(self.rector.pk, self.search_ids(role="admin"))

    def test_mode_readonly_at_or_above_own_level_full_below(self):
        cases = (
            (self.rector, MODE_READONLY),
            (self.vice_rector, MODE_READONLY),  # eyni səviyyə (95)
            (self.owner, MODE_READONLY),  # org sahibi — əvvəl çatılmırdı
            (self.exam_head, MODE_FULL),
            (self.dean, MODE_FULL),
            (self.teacher, MODE_FULL),
            (self.student, MODE_FULL),
        )
        for target, expected in cases:
            with self.subTest(target=target.username):
                found, mode = validate_target(self.rim_head, self.org, target.pk)
                self.assertEqual(getattr(found, "pk", None), target.pk)
                self.assertEqual(mode, expected)

    def test_self_and_superadmins_are_rejected(self):
        for target in (self.rim_head, self.superuser, self.profile_superadmin):
            with self.subTest(target=target.username):
                self.assertEqual(validate_target(self.rim_head, self.org, target.pk), (None, None))

    def test_inactive_target_is_rejected(self):
        self.rector.is_active = False
        self.rector.save(update_fields=["is_active"])
        self.assertEqual(validate_target(self.rim_head, self.org, self.rector.pk), (None, None))

    def test_archived_rule_is_unchanged(self):
        profile, _ = UserProfile.objects.get_or_create(user=self.teacher)
        profile.access_state = UserProfile.AccessState.ARCHIVED
        profile.save(update_fields=["access_state"])
        _target, mode = validate_target(self.rim_head, self.org, self.teacher.pk)
        self.assertEqual(mode, MODE_READONLY)

    def test_inactive_ikt_role_gives_nothing(self):
        self.ikt_role.is_active = False
        self.ikt_role.save(update_fields=["is_active"])
        self.assertEqual(validate_target(self.rim_head, self.org, self.rector.pk), (None, None))


class OtherRolesUnchangedTests(RimHeadAllUsersBase):
    def test_dean_cannot_target_rector(self):
        self.assertEqual(validate_target(self.dean, self.org, self.rector.pk), (None, None))
        self.login(self.dean)
        self.assertNotIn(self.rector.pk, self.search_ids())

    def test_vice_rector_still_cannot_target_rector_or_owner(self):
        self.assertEqual(validate_target(self.vice_rector, self.org, self.rector.pk), (None, None))
        self.assertEqual(validate_target(self.vice_rector, self.org, self.owner.pk), (None, None))
        _target, mode = validate_target(self.vice_rector, self.org, self.teacher.pk)
        self.assertEqual(mode, MODE_FULL)

    def test_superadmin_keeps_full_mode(self):
        _target, mode = validate_target(self.superuser, self.org, self.rector.pk)
        self.assertEqual(mode, MODE_FULL)
        _target, mode = validate_target(self.superuser, self.org, self.owner.pk)
        self.assertEqual(mode, MODE_FULL)


class RimHeadSessionTests(RimHeadAllUsersBase):
    def test_start_on_rector_is_readonly_and_audited(self):
        self.login(self.rim_head)
        before = AuditLog.objects.filter(reason="view_as_start").count()
        self.start(self.rector)
        state = self.client.session[VIEW_AS_SESSION_KEY]
        self.assertEqual(state["target_id"], str(self.rector.pk))
        self.assertEqual(state["mode"], MODE_READONLY)
        self.assertEqual(AuditLog.objects.filter(reason="view_as_start").count(), before + 1)
        entry = AuditLog.objects.filter(reason="view_as_start").order_by("-id").first()
        self.assertEqual(entry.user, self.rim_head)
        self.assertEqual(entry.changes.get("mode"), MODE_READONLY)

        response = self.client.get(reverse("accounts:profile"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.context["user"].pk, self.rector.pk)
        self.assertEqual(response.context["view_as"]["mode"], MODE_READONLY)

    def test_start_on_exam_center_head_is_full(self):
        self.login(self.rim_head)
        self.start(self.exam_head)
        self.assertEqual(self.client.session[VIEW_AS_SESSION_KEY]["mode"], MODE_FULL)

    def test_start_on_superuser_is_refused(self):
        self.login(self.rim_head)
        self.start(self.superuser)
        self.assertNotIn(VIEW_AS_SESSION_KEY, self.client.session)

    def test_write_under_readonly_is_blocked_and_audited(self):
        self.login(self.rim_head)
        self.start(self.rector)
        before = AuditLog.objects.filter(reason="view_as_action_blocked").count()

        response = self.client.post(reverse("accounts:profile"), {"profile_form": "edit-profile", "first_name": "Hack"})
        self.assertEqual(response.status_code, 302)
        json_response = self.client.post(
            reverse("accounts:profile"),
            {"profile_form": "edit-profile", "first_name": "Hack"},
            HTTP_X_REQUESTED_WITH="XMLHttpRequest",
        )
        self.assertEqual(json_response.status_code, 403)

        self.rector.refresh_from_db()
        self.assertEqual(self.rector.first_name, "Rektor")
        self.assertEqual(AuditLog.objects.filter(reason="view_as_action_blocked").count(), before + 2)
        entry = AuditLog.objects.filter(reason="view_as_action_blocked").order_by("-id").first()
        self.assertEqual(entry.user, self.rim_head)
        self.assertEqual(entry.changes.get("mode"), MODE_READONLY)

    def test_nested_view_as_is_not_possible(self):
        self.login(self.rim_head)
        self.start(self.rector)
        self.start(self.vice_rector)
        self.assertEqual(self.client.session[VIEW_AS_SESSION_KEY]["target_id"], str(self.rector.pk))
        response = self.client.get(reverse("accounts:view_as_search"), {"type": "users"})
        self.assertEqual(response.status_code, 403)

    def test_periodic_recheck_keeps_readonly_session(self):
        self.login(self.rim_head)
        self.start(self.rector)
        session = self.client.session
        state = dict(session[VIEW_AS_SESSION_KEY])
        state["checked_at"] = (datetime.now(dt_timezone.utc) - timedelta(minutes=5)).isoformat()
        session[VIEW_AS_SESSION_KEY] = state
        session.save()

        response = self.client.get(reverse("accounts:profile"))
        self.assertEqual(response.context["user"].pk, self.rector.pk)
        self.assertEqual(self.client.session[VIEW_AS_SESSION_KEY]["mode"], MODE_READONLY)
