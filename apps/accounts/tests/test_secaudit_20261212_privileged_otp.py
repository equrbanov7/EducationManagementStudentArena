"""PLAT-05 (təhlükəsizlik auditi 2026-12-12, sahib təsdiqi): kənardan girən ``*`` rollu hesab e-poçt kodu ilə.

Qayda: RİM rəhbəri / rektor / QŞ sədri və ``*`` / ``user.grant_privileged`` açarlı rol universitet şəbəkəsindən
kənardan girəndə parol keçəndən sonra «Giriş təsdiqi» səhifəsində e-poçt kodunu daxil edir. Daxildən, adi müəllim
və tələbə üçün heç nə dəyişmir.
"""

import re

from django.core import mail
from django.test import override_settings
from django.urls import reverse

from apps.accounts import privileged_login_otp as policy

from .test_view_as import PASSWORD, User, ViewAsTestBase, _add_member, _make_role

ZONE = {
    "NETWORK_ZONE_ENFORCED": True,
    "PRIVILEGED_OUTSIDE_OTP_REQUIRED": True,
    "INTERNAL_NETWORKS": ["10.0.0.0/8", "127.0.0.0/8"],
    "EMAIL_BACKEND": "django.core.mail.backends.locmem.EmailBackend",
}
EXT = "85.132.1.1"
INT = "10.0.2.50"


@override_settings(**ZONE)
class PrivilegedOutsideOTPTest(ViewAsTestBase):
    def setUp(self):
        super().setUp()
        self.rim_role = _make_role(self.org, "ikt_rehber", 90, permissions=["*"])
        self.rim = User.objects.create_user("rim_head", "rim.head@example.com", PASSWORD)
        _add_member(self.rim, self.org, self.rim_role)
        self.profile_url = reverse("accounts:profile")
        self.otp_url = reverse("accounts:privileged_otp")

    def _get(self, user, path, ip=EXT, **extra):
        self._login(user)
        return self.client.get(path, REMOTE_ADDR=ip, HTTP_HOST="testserver", **extra)

    def _code(self):
        match = re.search(r"\b(\d{6})\b", mail.outbox[-1].body)
        self.assertIsNotNone(match, mail.outbox[-1].body)
        return match.group(1)

    def test_rim_head_outside_is_sent_to_code_page(self):
        response = self._get(self.rim, self.profile_url)
        self.assertEqual(response.status_code, 302)
        self.assertTrue(response["Location"].startswith(self.otp_url), response["Location"])
        api = self.client.get(self.profile_url, REMOTE_ADDR=EXT, HTTP_X_REQUESTED_WITH="XMLHttpRequest")
        self.assertEqual(api.status_code, 403)
        self.assertTrue(api.json()["privileged_otp_required"])

    def test_code_unlocks_the_session_and_wrong_code_does_not(self):
        self._get(self.rim, self.profile_url)
        page = self.client.get(self.otp_url, REMOTE_ADDR=EXT)
        self.assertEqual(page.status_code, 200)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ["rim.head@example.com"])
        self.assertContains(page, "r•••")
        code = self._code()
        wrong = "000000" if code != "000000" else "111111"
        self.client.post(self.otp_url, {"action": "verify", "code": wrong}, REMOTE_ADDR=EXT)
        self.assertEqual(self.client.get(self.profile_url, REMOTE_ADDR=EXT).status_code, 302)
        ok = self.client.post(self.otp_url, {"action": "verify", "code": code}, REMOTE_ADDR=EXT)
        self.assertEqual(ok.status_code, 302)
        self.assertEqual(self.client.get(self.profile_url, REMOTE_ADDR=EXT).status_code, 200)
        from apps.audit.models import AuditLog

        reasons = set(AuditLog.objects.filter(resource_type="accounts.privileged_otp").values_list("reason", flat=True))
        self.assertTrue({"privileged_otp_sent", "privileged_otp_failed", "privileged_otp_verified"} <= reasons)

    def test_background_manifest_fetch_does_not_hijack_next(self):
        """2026-12-13 (sahibin telefonu): OTP səhifəsinin ``<link rel="manifest">`` sorğusu ``next``-i əvəz edirdi →
        təsdiqdən sonra istifadəçi ``/site.webmanifest`` JSON-una düşürdü."""
        wanted = self.profile_url + "?tab=1"
        first = self._get(self.rim, wanted, HTTP_SEC_FETCH_DEST="document")
        self.client.get(first["Location"], REMOTE_ADDR=EXT, HTTP_SEC_FETCH_DEST="document")
        manifest = self.client.get("/site.webmanifest", REMOTE_ADDR=EXT, HTTP_SEC_FETCH_DEST="manifest")
        self.assertEqual(manifest.status_code, 200)
        image = self.client.get(self.otp_url + "?next=/media/x.png", REMOTE_ADDR=EXT, HTTP_SEC_FETCH_DEST="image")
        self.assertEqual(image.status_code, 200)
        ok = self.client.post(self.otp_url, {"action": "verify", "code": self._code()}, REMOTE_ADDR=EXT)
        self.assertEqual(ok.status_code, 302)
        self.assertEqual(ok["Location"], wanted)

    def test_reopening_the_page_does_not_send_a_second_mail(self):
        self._get(self.rim, self.otp_url)
        self.client.get(self.otp_url, REMOTE_ADDR=EXT)
        self.assertEqual(len(mail.outbox), 1)

    def test_inside_university_and_ordinary_accounts_are_untouched(self):
        self.assertEqual(self._get(self.rim, self.profile_url, ip=INT).status_code, 200)
        self.client.logout()
        self.assertEqual(self._get(self.teacher, self.profile_url).status_code, 200)
        self.client.logout()
        self.assertEqual(self._get(self.student, self.profile_url).status_code, 200)
        self.assertEqual(len(mail.outbox), 0)

    def test_grant_privileged_key_counts_and_gate_off_switch(self):
        holder = User.objects.create_user("granter", "granter@example.com", PASSWORD)
        _add_member(holder, self.org, _make_role(self.org, "role_admin_x", 70, permissions=["user.grant_privileged"]))
        self.assertTrue(policy.holds_privileged_role(holder))
        self.assertFalse(policy.holds_privileged_role(self.teacher))
        with override_settings(PRIVILEGED_OUTSIDE_OTP_REQUIRED=False):
            self.assertEqual(self._get(self.rim, self.profile_url).status_code, 200)
        with override_settings(NETWORK_ZONE_ENFORCED=False):
            self.assertEqual(self._get(self.rim, self.profile_url).status_code, 200)

    def test_account_without_email_sees_explanation_only(self):
        User.objects.filter(pk=self.rim.pk).update(email="")
        self.rim.refresh_from_db()
        response = self._get(self.rim, self.otp_url)
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "e-poçt ünvanı yoxdur")
        self.assertEqual(len(mail.outbox), 0)
        self.assertEqual(self.client.get(self.profile_url, REMOTE_ADDR=EXT).status_code, 302)

    def test_masked_email(self):
        self.assertEqual(policy.masked_email("rim.head@example.com"), "r•••••••@example.com")
        self.assertEqual(policy.masked_email("ab@x.az"), "a••@x.az")
        self.assertEqual(policy.masked_email(""), "")
