"""Könüllü iki addımlı giriş (sahib 2026-12-24): istəyən hesab özü qoşur; defolt heç kimdən heç nə soruşulmur."""

import re

from django.core import mail
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone

from apps.accounts import outside_totp
from apps.accounts import totp as totp_math
from apps.accounts import two_step
from apps.accounts.totp_models import TOTPDevice
from apps.accounts.two_step_models import TwoStepPreference
from apps.accounts.ws_gate import REASON_TOTP, WS_CLOSE_NETWORK_ZONE, ScopeRequest, evaluate_ws_access
from apps.audit.models import AuditLog
from core import rate_limit as rate_limit_module

from .test_outside_totp_2026_12_19 import BASE, EXT, INT
from .test_view_as import PASSWORD, User, ViewAsTestBase, _add_member, _make_role


@override_settings(**BASE, NETWORK_ZONE_ENFORCED=True)
class TwoStepTestBase(ViewAsTestBase):
    """Ortaq qurma (testsiz) — ``test_three_step_login_2026_12_26`` də istifadə edir."""

    def setUp(self):
        super().setUp()
        rate_limit_module._RATE_LIMIT_FALLBACK_CACHE.clear()
        self.person = User.objects.create_user("ts_student", "ts.student@example.com", PASSWORD)
        _add_member(self.person, self.org, _make_role(self.org, "ts_role", 10, permissions=[]))
        self.settings_url = reverse("accounts:two_step")
        self.verify_url = reverse("accounts:two_step_verify")
        self.profile = reverse("accounts:profile")

    def get(self, path, ip=EXT, **extra):
        return self.client.get(path, REMOTE_ADDR=ip, **extra)

    def post(self, path, ip=EXT, **data):
        return self.client.post(path, data, REMOTE_ADDR=ip)

    def login(self):
        self.client.logout()
        self.client.force_login(self.person)

    def mail_code(self):
        return re.search(r"\b(\d{6})\b", mail.outbox[-1].body).group(1)

    def unlock(self):
        return self.post(self.settings_url, action="password", password=PASSWORD)

    def codes(self, response):
        return re.findall(r"<code>([A-Z2-9]{5}-[A-Z2-9]{5})</code>", response.content.decode())

    def enable_email(self):
        self.unlock()
        self.get(self.settings_url + "?m=email")
        return self.post(self.settings_url, action="confirm_email", code=self.mail_code())

    def gated(self, ip=EXT):
        response = self.get(self.profile, ip)
        return response.status_code == 302 and response["Location"].startswith(self.verify_url)


class VoluntaryTwoStepTest(TwoStepTestBase):
    def test_off_by_default(self):
        self.login()
        self.assertFalse(self.gated())
        self.assertFalse(TwoStepPreference.objects.exists())

    def test_password_is_asked_before_any_change(self):
        self.login()
        self.assertContains(self.get(self.settings_url), 'type="password"')
        self.post(self.settings_url, action="confirm_email", code="123456")
        self.post(self.settings_url, action="password", password="wrong-one")
        self.assertContains(self.get(self.settings_url), 'type="password"')
        self.unlock()
        self.assertContains(self.get(self.settings_url), 'data-two-step-method="email"')
        self.assertFalse(TwoStepPreference.objects.exists())

    def test_email_method_from_enrolment_to_login(self):
        self.login()
        self.unlock()
        self.get(self.settings_url + "?m=email")
        code = self.mail_code()
        self.post(self.settings_url, action="confirm_email", code="000000" if code != "000000" else "111111")
        self.assertEqual(two_step.methods_for(self.person), [])
        shown = self.post(self.settings_url, action="confirm_email", code=code)
        self.assertEqual(len(self.codes(shown)), 10)
        self.assertFalse(self.gated(), "qoşan sessiya təsdiqli sayılır")

        self.login()
        self.assertTrue(self.gated())
        self.assertFalse(self.gated(INT), "universitet daxilində kod soruşulmur")
        ajax = self.get(self.profile, HTTP_X_REQUESTED_WITH="XMLHttpRequest")
        self.assertEqual((ajax.status_code, ajax.json()["detail"]), (403, "two_step_required"))
        mail.outbox.clear()
        with self.settings(AUTH_OTP_RESEND_COOLDOWN_SECONDS=0):
            self.assertContains(self.get(self.verify_url), 'name="code"')
        if not mail.outbox:  # son 60 saniyənin kodu təkrar göndərilmir
            from apps.accounts.models import EmailOTP

            EmailOTP.objects.all().delete()
            self.post(self.verify_url, action="send", method="email")
        passed = self.post(self.verify_url, method="email", code=self.mail_code())
        self.assertEqual(passed.status_code, 302)
        self.assertFalse(self.gated())

    def test_authenticator_method(self):
        # Sahib 2026-12-26: e-poçtu olan hesabda Authenticator üçüncü addımdır; ünvansız hesab onu birbaşa qoşur.
        User.objects.filter(pk=self.person.pk).update(email="")
        self.person.refresh_from_db()
        self.login()
        self.unlock()
        self.assertContains(self.get(self.settings_url + "?m=totp"), "data:image/svg+xml")
        secret = TOTPDevice.objects.get(user=self.person).pending_secret()
        shown = self.post(self.settings_url, action="confirm_totp", code=totp_math.code_at(secret))
        self.assertEqual(len(self.codes(shown)), 10)
        self.login()
        self.assertTrue(self.gated())
        self.post(self.verify_url, method="totp", code="000000")
        self.assertTrue(self.gated())
        TOTPDevice.objects.update(last_used_step=None)
        self.post(self.verify_url, method="totp", code=totp_math.code_at(secret))
        self.assertFalse(self.gated())

    def test_recovery_code_works_once_and_is_stored_hashed(self):
        self.login()
        code = self.codes(self.enable_email())[0]
        self.assertNotIn(code.replace("-", ""), str(TwoStepPreference.objects.get().recovery_hashes))
        self.login()
        self.assertTrue(self.gated())
        self.post(self.verify_url, method="recovery", code=code.lower())
        self.assertFalse(self.gated())
        self.assertEqual(len(TwoStepPreference.objects.get().recovery_hashes), 9)
        self.login()
        self.post(self.verify_url, method="recovery", code=code)
        self.assertTrue(self.gated())

    def test_wrong_codes_are_limited(self):
        self.login()
        self.enable_email()
        self.login()
        for _ in range(5):
            self.post(self.verify_url, method="recovery", code="AAAAA-AAAAA")
        self.assertEqual(self.post(self.verify_url, method="recovery", code="AAAAA-AAAAA").status_code, 429)

    def test_disable_and_audit(self):
        self.login()
        self.enable_email()
        self.post(self.settings_url, action="disable_email")
        self.assertFalse(TwoStepPreference.objects.exists())
        self.login()
        self.assertFalse(self.gated())
        reasons = set(AuditLog.objects.filter(resource_type="accounts.outside_totp").values_list("reason", flat=True))
        self.assertTrue({"two_step_email_enabled", "two_step_email_disabled"} <= reasons, reasons)

    def test_websocket_waits_for_the_second_step(self):
        two_step.enable(self.person, "email")
        self.login()
        scope = {"type": "websocket", "path": "/ws/x/", "headers": [], "client": (EXT, 1)}
        scope.update(user=self.person, session=self.client.session)
        denied = evaluate_ws_access(ScopeRequest(scope), allow_db=True)
        self.assertEqual(denied[:2], (WS_CLOSE_NETWORK_ZONE, REASON_TOTP))
        session = self.client.session
        session[two_step.SESSION_VERIFIED] = str(self.person.pk)
        scope["session"] = session
        self.assertIsNone(evaluate_ws_access(ScopeRequest(scope), allow_db=True))

    def test_required_role_cannot_switch_it_off_here(self):
        head = User.objects.create_user("ts_rim", "ts.rim@example.com", PASSWORD)
        _add_member(head, self.org, _make_role(self.org, "ikt_rehber", 120, permissions=["*"]))
        TOTPDevice.objects.create(
            user=head,
            secret_encrypted=totp_math.encrypt_secret(totp_math.generate_secret()),
            confirmed_at=timezone.now(),
        )
        self.client.force_login(head)
        page = self.get(self.settings_url, INT)
        self.assertContains(page, reverse("accounts:totp_enroll"))
        self.post(self.settings_url, INT, action="disable_totp")
        self.assertTrue(TOTPDevice.objects.filter(user=head).exists())
        self.assertTrue(outside_totp.requirement_for(head)[0])

    def test_rim_reset_clears_the_voluntary_choice(self):
        from apps.accounts.services.rim import two_step as rim_two_step
        from apps.accounts.services.rim.policy import SUPERADMIN_LEVEL, RimActor

        two_step.enable(self.person, "email")
        root = User.objects.create_superuser("ts_root", "ts.root@example.com", PASSWORD)
        actor = RimActor(user=root, organization=self.org, level=SUPERADMIN_LEVEL, is_superadmin=True)
        card = rim_two_step.card(actor, self.person, manageable=True)
        self.assertEqual((card["enrolled"], card["can_reset"]), (True, True))
        rim_two_step.reset(actor, self.person, reason="Telefon itib, şəxs müraciət edib")
        self.assertEqual(two_step.methods_for(self.person), [])

    def test_menu_link_is_last(self):
        self.login()
        html = self.get(self.profile, INT).content.decode()
        self.assertIn("data-two-step-link", html)
        self.assertGreater(html.index("data-two-step-link"), html.rindex('data-section="change-password"'))
