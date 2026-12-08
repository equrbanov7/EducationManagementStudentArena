"""«Məni yadda saxla» (sahib 2026-12-08, sistem sorğusu: «hər dəfə yenidən daxil olmalıyam»).

İşarələnəndə sessiya brauzer bağlananda bitmir, ``session.remember_days`` gün (mütləq) yaşayır, fəaliyyətsizlik limiti
``session.remember_inactivity_hours``-dur; işarələnməyəndə davranış əvvəlki kimidir. Superadmin heç vaxt; açar
söndürüləndə qutu nəzərə alınmır. İlk giriş (OTP) və admin 2FA addımları qeydi itirmir. Parol dəyişikliyi, blok və
çıxış yadda saxlanmış sessiyanı da bitirir.
"""

from __future__ import annotations

import re
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import SESSION_KEY, get_user_model
from django.core import mail
from django.core.cache import cache
from django.test import Client, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.accounts import session_policy
from apps.accounts.models import RuntimeSetting
from apps.organizations.models import Membership, Organization, Role
from core import runtime_settings as rs
from core.constants import OrganizationType, RoleScopeType

User = get_user_model()

PASSWORD = "Remember-Pass-2026!"
DAY = 86400
LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "remember-me"}}


@override_settings(SESSION_INACTIVITY_TIMEOUT=8 * 3600, SESSION_PRESENCE_MINUTES=30, CACHES=LOCMEM)
class _Base(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.owner = User.objects.create_user("rm_owner", "rm_owner@qku.edu.az", PASSWORD)
        cls.org = Organization.objects.create(
            name="RM Univ", slug="rm-univ", org_type=OrganizationType.UNIVERSITY, owner=cls.owner, status="active"
        )
        cls.teacher = cls._member("rm_teacher", "teacher", 50)
        cls.student = cls._member("rm_student", "student", 10)

    @classmethod
    def _member(cls, username, role_name, level):
        role, _ = Role.objects.update_or_create(
            organization=cls.org,
            name=role_name,
            defaults={"display_name": role_name, "level": level, "scope_type": RoleScopeType.ORGANIZATION},
        )
        user = User.objects.create_user(username, f"{username}@qku.edu.az", PASSWORD)
        Membership.objects.create(user=user, organization=cls.org, role=role, is_primary=True, is_active=True)
        return user

    def setUp(self):
        cache.clear()

    def _login(self, user, *, remember, portal="accounts:staff_login", client=None):
        client = client or Client()
        data = {"username": user.username, "password": PASSWORD}
        if remember:
            data["remember_me"] = "on"
        response = client.post(reverse(portal), data)
        self.assertEqual(
            response.status_code, 302, getattr(response, "context", None) and response.context["form"].errors
        )
        self.assertEqual(str(client.session[SESSION_KEY]), str(user.pk))
        return client, response

    def _age(self, client, key, *, hours=0, minutes=0):
        session = client.session
        session[key] = (timezone.now() - timedelta(hours=hours, minutes=minutes)).isoformat()
        session.save()

    def _logged_in(self, client) -> bool:
        return SESSION_KEY in client.session


class RememberExpiryTest(_Base):
    def test_unchecked_staff_login_keeps_browser_close_expiry(self):
        client, _response = self._login(self.teacher, remember=False)
        session = client.session
        self.assertNotIn(session_policy.REMEMBER_KEY, session)
        self.assertTrue(session.get_expire_at_browser_close())

    def test_unchecked_student_login_keeps_default_cookie_age(self):
        client, _response = self._login(self.student, remember=False, portal="accounts:student_login")
        session = client.session
        self.assertNotIn(session_policy.REMEMBER_KEY, session)
        self.assertFalse(session.get_expire_at_browser_close())
        self.assertEqual(session.get_expiry_age(), settings.SESSION_COOKIE_AGE)

    def test_checked_login_is_persistent_for_thirty_days(self):
        client, response = self._login(self.teacher, remember=True)
        session = client.session
        self.assertIs(session[session_policy.REMEMBER_KEY], True)
        self.assertFalse(session.get_expire_at_browser_close())
        self.assertGreater(session.get_expiry_age(), 30 * DAY - 120)
        self.assertLessEqual(session.get_expiry_age(), 30 * DAY)
        cookie = response.cookies[settings.SESSION_COOKIE_NAME]
        self.assertGreater(int(cookie["max-age"]), 30 * DAY - 120)
        # Kuki bayraqları konfiqurasiyadan gəlir — dəyişmir.
        self.assertTrue(cookie["httponly"])
        self.assertEqual(cookie["samesite"], settings.SESSION_COOKIE_SAMESITE)

    def test_checked_student_is_persistent_too(self):
        client, _response = self._login(self.student, remember=True, portal="accounts:student_login")
        self.assertTrue(client.session.get(session_policy.REMEMBER_KEY))
        self.assertGreater(client.session.get_expiry_age(), 29 * DAY)

    def test_lifetime_is_absolute_and_not_extended_by_requests(self):
        client, _response = self._login(self.teacher, remember=True)
        expiry_before = client.session.get_expiry_date()
        self._age(client, "last_activity", hours=1)  # növbəti sorğu last_activity-ni yeniləyib sessiyanı yazır
        client.get(reverse("home"))
        self.assertTrue(self._logged_in(client))
        self.assertLessEqual(client.session.get_expiry_date(), expiry_before)
        self.assertFalse(client.session.get_expire_at_browser_close())

    @override_settings(SESSION_REMEMBER_DAYS=10)
    def test_days_setting_controls_lifetime(self):
        client, _response = self._login(self.teacher, remember=True)
        self.assertGreater(client.session.get_expiry_age(), 10 * DAY - 120)
        self.assertLessEqual(client.session.get_expiry_age(), 10 * DAY)


class RememberEligibilityTest(_Base):
    def test_superadmin_is_excluded(self):
        admin = User.objects.create_superuser("rm_super", "rm_super@qku.edu.az", PASSWORD)
        client, _response = self._login(admin, remember=True)
        self.assertNotIn(session_policy.REMEMBER_KEY, client.session)
        self.assertTrue(client.session.get_expire_at_browser_close())

    @override_settings(SESSION_REMEMBER_ENABLED=False)
    def test_switch_off_ignores_the_checkbox_and_hides_it(self):
        client, _response = self._login(self.teacher, remember=True)
        self.assertNotIn(session_policy.REMEMBER_KEY, client.session)
        self.assertTrue(client.session.get_expire_at_browser_close())
        page = Client().get(reverse("accounts:staff_login"))
        self.assertNotContains(page, 'name="remember_me"')

    def test_checkbox_is_rendered_unchecked_with_hint(self):
        page = Client().get(reverse("accounts:staff_login"))
        self.assertContains(page, 'name="remember_me"')
        self.assertNotContains(page, 'name="remember_me" checked')
        self.assertContains(page, "auth-remember__hint")

    def test_switching_off_returns_existing_remembered_sessions_to_normal_rules(self):
        client, _response = self._login(self.teacher, remember=True)
        with override_settings(SESSION_REMEMBER_ENABLED=False):
            client.get(reverse("home"))
        self.assertTrue(self._logged_in(client))
        self.assertNotIn(session_policy.REMEMBER_KEY, client.session)
        self.assertTrue(client.session.get_expire_at_browser_close())

    @override_settings(SESSION_REMEMBER_SCOPE="staff")
    def test_scope_staff_ignores_students_and_hides_box_on_student_portal(self):
        client, _response = self._login(self.student, remember=True, portal="accounts:student_login")
        self.assertNotIn(session_policy.REMEMBER_KEY, client.session)
        self.assertNotContains(Client().get(reverse("accounts:student_login")), 'name="remember_me"')
        self.assertContains(Client().get(reverse("accounts:staff_login")), 'name="remember_me"')
        teacher_client, _response = self._login(self.teacher, remember=True)
        self.assertTrue(teacher_client.session.get(session_policy.REMEMBER_KEY))

    @override_settings(SESSION_REMEMBER_SCOPE="students")
    def test_scope_students_ignores_staff(self):
        client, _response = self._login(self.teacher, remember=True)
        self.assertNotIn(session_policy.REMEMBER_KEY, client.session)
        student_client, _response = self._login(self.student, remember=True, portal="accounts:student_login")
        self.assertTrue(student_client.session.get(session_policy.REMEMBER_KEY))


class RememberInactivityTest(_Base):
    def test_remembered_session_survives_the_normal_idle_limit(self):
        client, _response = self._login(self.teacher, remember=True)
        self._age(client, "last_activity", hours=10)
        client.get(reverse("home"))
        self.assertTrue(self._logged_in(client))

    def test_normal_session_still_ends_after_the_normal_idle_limit(self):
        client, _response = self._login(self.teacher, remember=False)
        self._age(client, "last_activity", hours=10)
        client.get(reverse("home"))
        self.assertFalse(self._logged_in(client))

    def test_remembered_session_ends_after_remembered_idle_limit(self):
        client, _response = self._login(self.teacher, remember=True)
        self._age(client, "last_activity", hours=24 * 7 + 1)
        client.get(reverse("home"))
        self.assertFalse(self._logged_in(client))

    def test_presence_limit_does_not_apply_to_remembered_session(self):
        client, _response = self._login(self.teacher, remember=True)
        client.get(reverse("home"))
        self._age(client, session_policy.SEEN_KEY, minutes=120)
        client.get(reverse("home"))
        self.assertTrue(self._logged_in(client))

    def test_presence_limit_still_applies_to_normal_staff_session(self):
        client, _response = self._login(self.teacher, remember=False)
        client.get(reverse("home"))
        self._age(client, session_policy.SEEN_KEY, minutes=120)
        client.get(reverse("home"))
        self.assertFalse(self._logged_in(client))


@override_settings(RUNTIME_SETTINGS_ENABLED=True)
class RememberRuntimeSettingsTest(_Base):
    def setUp(self):
        super().setUp()
        RuntimeSetting.objects.all().delete()
        rs.invalidate()

    def tearDown(self):
        rs.invalidate()

    def test_defaults_and_ranges(self):
        self.assertIs(rs.get("session.remember_enabled"), True)
        self.assertEqual(rs.get("session.remember_scope"), "all")
        self.assertEqual(rs.get("session.remember_days"), 30)
        self.assertEqual(rs.get("session.remember_inactivity_hours"), 168)
        self.assertEqual((rs.SPECS["session.remember_days"].min, rs.SPECS["session.remember_days"].max), (1, 90))
        self.assertIsNone(rs.coerce(rs.SPECS["session.remember_days"], 91))
        self.assertTrue(all(rs.SPECS[key].group == "session" for key in rs.SPECS if key.startswith("session.remember")))

    def test_rim_override_of_inactivity_hours_is_used_by_middleware(self):
        RuntimeSetting.objects.create(key="session.remember_inactivity_hours", value=2)
        rs.invalidate()
        client, _response = self._login(self.teacher, remember=True)
        self._age(client, "last_activity", hours=3)
        client.get(reverse("home"))
        self.assertFalse(self._logged_in(client))

    def test_rim_override_of_days_and_switch(self):
        RuntimeSetting.objects.create(key="session.remember_days", value=5)
        rs.invalidate()
        client, _response = self._login(self.teacher, remember=True)
        self.assertLessEqual(client.session.get_expiry_age(), 5 * DAY)
        RuntimeSetting.objects.create(key="session.remember_enabled", value=False)
        rs.invalidate()
        other, _response = self._login(self.teacher, remember=True)
        self.assertNotIn(session_policy.REMEMBER_KEY, other.session)


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
class RememberThroughSecondStepTest(_Base):
    NEW_PASSWORD = "Brand-New-Pass-2026!"

    def _code(self):
        match = re.search(r"\b(\d{6})\b", mail.outbox[-1].body)
        self.assertIsNotNone(match)
        return match.group(1)

    def test_first_login_otp_flow_keeps_the_remember_flag(self):
        user = self._member("rm_first", "teacher", 50)
        user.profile.password_change_required = True
        user.profile.email_verified = False
        user.profile.save(update_fields=["password_change_required", "email_verified", "updated_at"])
        client, _response = self._login(user, remember=True)
        url = reverse("accounts:set_initial_password")
        client.post(url, {"action": "send_otp", "email": "rm_first_new@qku.edu.az"})
        response = client.post(
            url,
            {
                "action": "set_password",
                "code": self._code(),
                "password1": self.NEW_PASSWORD,
                "password2": self.NEW_PASSWORD,
            },
        )
        self.assertEqual(response.headers["Location"], reverse("accounts:profile"))
        self.assertTrue(self._logged_in(client))
        self.assertTrue(client.session.get(session_policy.REMEMBER_KEY))
        self.assertFalse(client.session.get_expire_at_browser_close())
        self.assertGreater(client.session.get_expiry_age(), 29 * DAY)

    @override_settings(ADMIN_2FA_REQUIRED=True, ADMIN_ALLOWED_IPS=[])
    def test_admin_otp_step_keeps_the_remember_flag(self):
        staff = self._member("rm_staff_admin", "teacher", 50)
        staff.is_staff = True
        staff.save(update_fields=["is_staff"])
        client, _response = self._login(staff, remember=True)
        gate = client.get(reverse("home"))
        self.assertEqual(gate.headers["Location"], reverse("admin:verify-otp"))
        client.get(reverse("admin:verify-otp"))
        verified = client.post(reverse("admin:verify-otp"), {"code": self._code()})
        self.assertEqual(verified.status_code, 302)
        client.get(reverse("home"))
        self.assertTrue(self._logged_in(client))
        self.assertTrue(client.session.get(session_policy.REMEMBER_KEY))
        self.assertGreater(client.session.get_expiry_age(), 29 * DAY)


class RememberSafetyTest(_Base):
    def test_password_change_ends_remembered_sessions_elsewhere(self):
        client, _response = self._login(self.teacher, remember=True)
        user = User.objects.get(pk=self.teacher.pk)
        user.set_password("Changed-Elsewhere-2026!")
        user.save(update_fields=["password"])
        client.get(reverse("home"))
        self.assertFalse(self._logged_in(client))

    def test_logout_clears_the_remembered_session(self):
        client, _response = self._login(self.teacher, remember=True)
        client.post(reverse("accounts:logout"))
        self.assertFalse(self._logged_in(client))
        self.assertNotIn(session_policy.REMEMBER_KEY, client.session)

    def test_blocked_account_is_logged_out_despite_remember(self):
        client, _response = self._login(self.teacher, remember=True)
        user = User.objects.get(pk=self.teacher.pk)
        user.is_active = False  # «Hesabı dayandır» bloku
        user.save(update_fields=["is_active"])
        client.get(reverse("home"))
        self.assertFalse(self._logged_in(client))
