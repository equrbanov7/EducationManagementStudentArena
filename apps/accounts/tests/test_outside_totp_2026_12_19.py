"""Sərtləşdirmə 2026-12-19 (sahib qərarı): kənardan giriş üçün Authenticator (TOTP) — superadmin + RİM rəhbəri.

Qayda: kənar zonadan superadmin və RİM rəhbəri (``ikt_rehber``) parol + Authenticator kodu ilə girir; daxildən heç nə
dəyişmir; rektor və digər ``*`` rolları e-poçt kodunda (PLAT-05) qalır; superadmin qoşulmayıbsa kənardan bloklanır
(qoşulma yalnız daxildən); RİM rəhbəri kənardan ilk dəfə əvvəl e-poçt kodu, sonra QR. Qapı ``NETWORK_ZONE_ENFORCED``-dən
asılı deyil. WebSocket da eyni qaydaya tabedir.
"""

import base64
import re
import time
from io import StringIO

from django.contrib.sessions.backends.db import SessionStore
from django.core import mail
from django.core.management import call_command
from django.test import SimpleTestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.accounts import outside_totp
from apps.accounts import totp as totp_math
from apps.accounts.totp_models import TOTPDevice
from apps.accounts.ws_gate import REASON_TOTP, WS_CLOSE_NETWORK_ZONE, NeedsDatabase, ScopeRequest, evaluate_ws_access
from apps.audit.models import AuditLog
from core import rate_limit as rate_limit_module

from .test_view_as import PASSWORD, User, ViewAsTestBase, _add_member, _make_role

EXT = "85.132.1.1"
INT = "10.0.2.50"
BASE = {
    "INTERNAL_NETWORKS": ["10.0.0.0/8", "127.0.0.0/8"],
    "EMAIL_BACKEND": "django.core.mail.backends.locmem.EmailBackend",
    "PRIVILEGED_OUTSIDE_TOTP_REQUIRED": True,
    "NETWORK_ZONE_SUPERADMIN_OUTSIDE_TOTP": True,
    "PRIVILEGED_OUTSIDE_OTP_REQUIRED": True,
    "OTP_VERIFY_RATE_LIMIT": "5/10m",
}
RFC_SECRET = base64.b32encode(b"12345678901234567890").decode()  # RFC 6238 əlavə B test vektoru


class TOTPMathTest(SimpleTestCase):
    def test_rfc6238_sha1_vectors(self):
        key = b"12345678901234567890"
        self.assertEqual(totp_math.hotp(key, 59 // 30, digits=8), "94287082")
        self.assertEqual(totp_math.hotp(key, 1111111109 // 30, digits=8), "07081804")
        self.assertEqual(totp_math.code_at(RFC_SECRET, at=59), "287082")
        self.assertEqual(totp_math.code_at(RFC_SECRET, at=1111111109), "081804")

    def test_window_and_replay(self):
        now = 1_700_000_000
        code = totp_math.code_at(RFC_SECRET, at=now)
        step = totp_math.verify(RFC_SECRET, code, None, at=now)
        self.assertEqual(step, now // 30)
        self.assertIsNone(totp_math.verify(RFC_SECRET, code, step, at=now), "eyni kod ikinci dəfə — replay")
        previous = totp_math.code_at(RFC_SECRET, at=now - 30)
        self.assertEqual(totp_math.verify(RFC_SECRET, previous, None, at=now), step - 1)
        self.assertIsNone(totp_math.verify(RFC_SECRET, previous, step, at=now), "köhnə addım last_step-dən geri")
        self.assertIsNone(totp_math.verify(RFC_SECRET, totp_math.code_at(RFC_SECRET, at=now - 90), None, at=now))
        self.assertIsNone(totp_math.verify(RFC_SECRET, "12345", None, at=now))
        self.assertIsNone(totp_math.verify("", code, None, at=now))

    def test_secret_uri_and_encryption(self):
        secret = totp_math.generate_secret()
        self.assertEqual(len(secret), 32)
        self.assertNotEqual(secret, totp_math.generate_secret())
        stored = totp_math.encrypt_secret(secret)
        self.assertNotIn(secret, stored)
        self.assertEqual(totp_math.decrypt_secret(stored), secret)
        self.assertEqual(totp_math.decrypt_secret("broken"), "")
        uri = totp_math.provisioning_uri(secret, "rim.head")
        self.assertTrue(uri.startswith("otpauth://totp/WCU%20E-Universitet%3Arim.head?"), uri)
        self.assertIn(f"secret={secret}", uri)
        self.assertEqual(totp_math.grouped("ABCDEFGHIJ"), "ABCD EFGH IJ")
        self.assertTrue(totp_math.qr_svg_data_uri(uri).startswith("data:image/svg+xml;base64,"))


@override_settings(**BASE, NETWORK_ZONE_ENFORCED=True)
class OutsideTOTPGateTest(ViewAsTestBase):
    def setUp(self):
        super().setUp()
        rate_limit_module._RATE_LIMIT_FALLBACK_CACHE.clear()
        self.rim = User.objects.create_user("rim_head", "rim.head@example.com", PASSWORD)
        _add_member(self.rim, self.org, _make_role(self.org, "ikt_rehber", 90, permissions=["*"]))
        self.rector = User.objects.create_user("rector1", "rector@example.com", PASSWORD)
        _add_member(self.rector, self.org, _make_role(self.org, "rector", 95, permissions=["*"]))
        self.profile = reverse("accounts:profile")
        self.verify_url = reverse("accounts:totp_verify")
        self.enroll_url = reverse("accounts:totp_enroll")

    # ── köməkçilər ─────────────────────────────────────────────────────────

    def _enroll(self, user):
        secret = totp_math.generate_secret()
        TOTPDevice.objects.update_or_create(
            user=user,
            defaults={"secret_encrypted": totp_math.encrypt_secret(secret), "confirmed_at": timezone.now()},
        )
        return secret

    def _get(self, path, ip=EXT, **extra):
        return self.client.get(path, REMOTE_ADDR=ip, **extra)

    def _post(self, path, data, ip=EXT):
        return self.client.post(path, data, REMOTE_ADDR=ip)

    def _mail_code(self):
        match = re.search(r"\b(\d{6})\b", mail.outbox[-1].body)
        self.assertIsNotNone(match)
        return match.group(1)

    def _reasons(self):
        return set(AuditLog.objects.filter(resource_type="accounts.outside_totp").values_list("reason", flat=True))

    # ── daxili zona ────────────────────────────────────────────────────────

    def test_internal_zone_is_untouched(self):
        for user in (self.rim, self.superadmin, self.rector):
            self._login(user)
            self.assertEqual(self._get(self.profile, ip=INT).status_code, 200, user.username)
        self.assertEqual(len(mail.outbox), 0)

    # ── RİM rəhbəri ────────────────────────────────────────────────────────

    def test_rim_head_outside_enrolled_goes_to_code_page_and_code_unlocks(self):
        secret = self._enroll(self.rim)
        self._login(self.rim)
        response = self._get(self.profile, HTTP_SEC_FETCH_DEST="document")
        self.assertEqual(response.status_code, 302)
        self.assertTrue(response["Location"].startswith(self.verify_url), response["Location"])
        self.assertEqual(self._get(self.verify_url).status_code, 200)
        self.assertEqual(len(mail.outbox), 0, "TOTP hesabına e-poçt kodu GETMİR")
        wrong = self._post(self.verify_url, {"code": "000000" if totp_math.code_at(secret) != "000000" else "111111"})
        self.assertEqual(wrong.status_code, 302)
        self.assertEqual(self._get(self.profile).status_code, 302)
        ok = self._post(self.verify_url, {"code": totp_math.code_at(secret)})
        self.assertEqual(ok.status_code, 302)
        self.assertEqual(ok["Location"], self.profile)
        self.assertEqual(self._get(self.profile).status_code, 200)
        self.assertTrue({"totp_failed", "totp_verified"} <= self._reasons())

    def test_same_code_cannot_be_replayed_in_a_new_session(self):
        secret = self._enroll(self.rim)
        code = totp_math.code_at(secret)
        self._login(self.rim)
        self._post(self.verify_url, {"code": code})
        self.assertEqual(self._get(self.profile).status_code, 200)
        self.client.logout()
        self._login(self.rim)
        self._post(self.verify_url, {"code": code})
        self.assertEqual(self._get(self.profile).status_code, 302)

    def test_xhr_gets_json_403(self):
        self._enroll(self.rim)
        self._login(self.rim)
        response = self._get(self.profile, HTTP_X_REQUESTED_WITH="XMLHttpRequest")
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()["detail"], "totp_required")

    def test_rate_limit_locks_after_five_wrong_codes(self):
        secret = self._enroll(self.rim)
        self._login(self.rim)
        good = totp_math.code_at(secret)
        wrong = "000000" if good != "000000" else "111111"
        for _ in range(5):
            self._post(self.verify_url, {"code": wrong})
        locked = self._post(self.verify_url, {"code": good})
        self.assertEqual(locked.status_code, 429)
        self.assertEqual(self._get(self.profile).status_code, 302)
        self.assertIn("totp_rate_limited", self._reasons())

    def test_rim_head_outside_enrollment_requires_email_code_first(self):
        self._login(self.rim)
        response = self._get(self.profile)
        self.assertTrue(response["Location"].startswith(self.enroll_url), response["Location"])
        page = self._get(self.enroll_url)
        self.assertEqual(page.status_code, 200)
        self.assertEqual(page.context["step"], "email")
        self.assertEqual(len(mail.outbox), 1)
        # E-poçt kodu olmadan QR təsdiqi qəbul olunmur.
        self._post(self.enroll_url, {"action": "confirm", "code": "123456"})
        self.assertFalse(TOTPDevice.objects.filter(user=self.rim, confirmed_at__isnull=False).exists())
        self._post(self.enroll_url, {"action": "verify_email", "code": self._mail_code()})
        qr = self._get(self.enroll_url)
        self.assertEqual(qr.context["step"], "qr")
        self.assertContains(qr, "data:image/svg+xml;base64,")
        secret = TOTPDevice.objects.get(user=self.rim).pending_secret()
        self.assertContains(qr, totp_math.grouped(secret))
        done = self._post(self.enroll_url, {"action": "confirm", "code": totp_math.code_at(secret)})
        self.assertEqual(done.status_code, 302)
        device = TOTPDevice.objects.get(user=self.rim)
        self.assertTrue(device.is_confirmed)
        self.assertEqual(device.secret(), secret)
        self.assertNotIn(secret, device.secret_encrypted)
        self.assertEqual(self._get(self.profile).status_code, 200)
        self.assertTrue({"totp_enroll_email_verified", "totp_enrolled"} <= self._reasons())

    def test_inside_reenrollment_requires_current_code_and_outside_reenrollment_is_refused(self):
        secret = self._enroll(self.rim)
        self._login(self.rim)
        page = self._get(self.enroll_url, ip=INT)
        self.assertEqual(page.context["step"], "current")
        self._post(self.enroll_url, {"action": "verify_current", "code": totp_math.code_at(secret)}, ip=INT)
        self.assertEqual(self._get(self.enroll_url, ip=INT).context["step"], "qr")
        self.client.logout()
        self._login(self.rim)
        outside = self._get(self.enroll_url)
        self.assertEqual(outside.status_code, 302)
        self.assertTrue(outside["Location"].startswith(self.verify_url))

    def test_profile_card_shows_only_for_eligible_accounts(self):
        section = self.profile + "?section=change-password"
        self._login(self.rim)
        self.assertContains(self._get(section, ip=INT), self.enroll_url)
        self._login(self.teacher)
        self.assertNotContains(self._get(section, ip=INT), self.enroll_url)

    # ── rektor: e-poçt qapısı qalır ────────────────────────────────────────

    def test_rector_keeps_the_email_gate_not_totp(self):
        self._login(self.rector)
        response = self._get(self.profile)
        self.assertEqual(response.status_code, 302)
        self.assertTrue(response["Location"].startswith(reverse("accounts:privileged_otp")), response["Location"])
        self.assertFalse(outside_totp.totp_required_for(self.rector))
        self.assertTrue(outside_totp.totp_required_for(self.rim))

    # ── superadmin ─────────────────────────────────────────────────────────

    def test_superadmin_outside_not_enrolled_is_blocked_and_logged_out(self):
        self._login(self.superadmin)
        response = self._get(self.profile)
        self.assertEqual(response.status_code, 302)
        blocked = self.client.get(response["Location"], REMOTE_ADDR=EXT)
        self.assertEqual(blocked.status_code, 403)
        self.assertContains(blocked, "İki addımlı təsdiq qoşulmayıb", status_code=403)
        self.assertNotIn("_auth_user_id", self.client.session)
        self.assertIn("totp_blocked_unenrolled", self._reasons())

    def test_superadmin_enrollment_from_outside_is_refused(self):
        self._login(self.superadmin)
        response = self._get(self.enroll_url)
        self.assertEqual(response.status_code, 403)
        self.assertNotIn("_auth_user_id", self.client.session)
        self.assertFalse(TOTPDevice.objects.filter(user=self.superadmin).exists())

    def test_superadmin_enrolled_outside_verifies_and_uses_the_cabinet(self):
        secret = self._enroll(self.superadmin)
        self._login(self.superadmin)
        self.assertTrue(self._get(self.profile)["Location"].startswith(self.verify_url))
        self._post(self.verify_url, {"code": totp_math.code_at(secret)})
        self.assertEqual(self._get(self.profile).status_code, 200)

    @override_settings(ADMIN_2FA_REQUIRED=True)
    def test_superadmin_outside_with_admin_email_otp_has_no_redirect_loop(self):
        """Review 2026-12-19 #1: prod-da ADMIN_2FA_REQUIRED=True — əvvəl TOTP, sonra admin e-poçt OTP, dövr yoxdur."""
        secret = self._enroll(self.superadmin)
        self._login(self.superadmin)
        admin_otp = reverse("admin:verify-otp")
        seen, path = [], self.profile
        for _ in range(6):
            response = self._get(path)
            if response.status_code != 302:
                break
            seen.append(path)
            path = response["Location"].split("?")[0]
            self.assertNotIn(path, seen, f"yönləndirmə dövrü: {seen + [path]}")
        self.assertEqual(path, self.verify_url)
        self.assertEqual(response.status_code, 200)
        self._post(self.verify_url, {"code": totp_math.code_at(secret)})
        after = self._get(self.profile)
        self.assertEqual(after.status_code, 302)
        self.assertTrue(after["Location"].startswith(admin_otp), after["Location"])
        self.assertEqual(self._get(admin_otp).status_code, 200, "TOTP-dən sonra admin e-poçt OTP səhifəsi açılır")

    def test_superadmin_enrolls_from_inside(self):
        self._login(self.superadmin)
        page = self._get(self.enroll_url, ip=INT)
        self.assertEqual(page.context["step"], "qr")
        secret = TOTPDevice.objects.get(user=self.superadmin).pending_secret()
        self._post(self.enroll_url, {"action": "confirm", "code": totp_math.code_at(secret)}, ip=INT)
        self.assertTrue(TOTPDevice.objects.get(user=self.superadmin).is_confirmed)

    @override_settings(NETWORK_ZONE_ENFORCED=False)
    def test_gate_works_when_zone_enforcement_is_off(self):
        self._login(self.superadmin)
        self.assertEqual(self._get(self.profile).status_code, 302)
        self._login(self.rim)
        self.assertEqual(self._get(self.profile).status_code, 302)

    @override_settings(NETWORK_ZONE_SUPERADMIN_OUTSIDE_TOTP=False)
    def test_superadmin_outside_totp_off_restores_hard_deny(self):
        self._enroll(self.superadmin)
        self._login(self.superadmin)
        response = self._get(self.profile)
        self.assertEqual(response.status_code, 403)
        self.assertTemplateUsed(response, "errors/network_zone.html")

    @override_settings(PRIVILEGED_OUTSIDE_TOTP_REQUIRED=False)
    def test_totp_off_restores_previous_behaviour(self):
        self._login(self.rim)
        response = self._get(self.profile)
        self.assertTrue(response["Location"].startswith(reverse("accounts:privileged_otp")), response["Location"])
        self._login(self.superadmin)
        self.assertEqual(self._get(self.profile).status_code, 403)

    # ── WebSocket ──────────────────────────────────────────────────────────

    def _ws_request(self, user, session):
        return ScopeRequest(
            {
                "type": "websocket",
                "path": "/ws/exams/final/room/1/",
                "headers": [(b"x-forwarded-for", EXT.encode())],
                "client": ("172.18.0.5", 50000),
                "user": user,
                "session": session,
            }
        )

    def test_websocket_from_outside_needs_a_verified_session(self):
        self._enroll(self.rim)
        session = SessionStore()
        request = self._ws_request(self.rim, session)
        with self.assertRaises(NeedsDatabase):
            evaluate_ws_access(request, allow_db=False)
        self.assertEqual(evaluate_ws_access(request, allow_db=True), (WS_CLOSE_NETWORK_ZONE, REASON_TOTP, "staff"))
        session[outside_totp.SESSION_NEED] = [str(self.rim.pk), True, False, int(time.time())]
        self.assertEqual(evaluate_ws_access(request, allow_db=False)[1], REASON_TOTP)
        session[outside_totp.SESSION_VERIFIED] = str(self.rim.pk)
        with self.assertNumQueries(0):
            self.assertIsNone(evaluate_ws_access(request, allow_db=False))
        superadmin_request = self._ws_request(self.superadmin, SessionStore())
        self.assertEqual(evaluate_ws_access(superadmin_request, allow_db=True)[1], REASON_TOTP)
        teacher_request = self._ws_request(self.teacher, SessionStore())
        self.assertIsNone(evaluate_ws_access(teacher_request, allow_db=True))


@override_settings(**BASE, NETWORK_ZONE_ENFORCED=False)
class ResetTOTPCommandTest(ViewAsTestBase):
    def test_dry_run_then_apply(self):
        TOTPDevice.objects.create(
            user=self.superadmin, secret_encrypted=totp_math.encrypt_secret("A" * 32), confirmed_at=timezone.now()
        )
        out = StringIO()
        call_command("reset_totp", self.superadmin.username, stdout=out)
        self.assertIn("state=would_reset", out.getvalue())
        self.assertTrue(TOTPDevice.objects.filter(user=self.superadmin).exists())
        out = StringIO()
        call_command("reset_totp", self.superadmin.username, "--apply", "--reason", "telefon itib", stdout=out)
        self.assertIn("state=reset", out.getvalue())
        self.assertFalse(TOTPDevice.objects.filter(user=self.superadmin).exists())
        row = AuditLog.objects.filter(resource_type="accounts.outside_totp").latest("id")
        self.assertEqual(row.resource_id, str(self.superadmin.pk))
        self.assertNotIn("A" * 32, out.getvalue())
