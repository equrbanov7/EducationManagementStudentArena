"""Pilləli giriş (sahib 2026-12-26): menyuda yanılı / sönülü göstərici, e-poçt = 2 addım, + Authenticator = 3 addım."""

from __future__ import annotations

from django.utils import timezone

from apps.accounts import outside_totp
from apps.accounts import totp as totp_math
from apps.accounts import two_step
from apps.accounts.models import EmailOTP
from apps.accounts.totp_models import TOTPDevice
from apps.accounts.ws_gate import REASON_TOTP, ScopeRequest, evaluate_ws_access

from .test_outside_totp_2026_12_19 import EXT, INT
from .test_two_step_voluntary_2026_12_24 import TwoStepTestBase
from .test_view_as import PASSWORD, User, _add_member, _make_role


class ThreeStepLoginTest(TwoStepTestBase):
    def enable_both(self):
        shown = self.enable_email()
        self.get(self.settings_url + "?m=totp")
        self.secret = TOTPDevice.objects.get(user=self.person).pending_secret()
        self.post(self.settings_url, action="confirm_totp", code=totp_math.code_at(self.secret))
        TOTPDevice.objects.update(last_used_step=None)
        EmailOTP.objects.all().delete()
        return self.codes(shown)

    def pass_email(self):
        self.get(self.verify_url)
        return self.post(self.verify_url, method="email", code=self.mail_code())

    def lamp(self, level):
        self.assertContains(self.get(self.profile, INT), f'data-two-step-lamp="{level}"')

    def test_lamp_follows_the_level(self):
        self.login()
        self.lamp(0)
        self.enable_email()
        self.lamp(2)
        self.get(self.settings_url + "?m=totp")
        secret = TOTPDevice.objects.get(user=self.person).pending_secret()
        self.post(self.settings_url, action="confirm_totp", code=totp_math.code_at(secret))
        self.lamp(3)
        self.post(self.settings_url, action="disable_totp")
        self.lamp(2)
        self.post(self.settings_url, action="disable_email")
        self.lamp(0)

    def test_off_opens_the_activation_screen_and_goes_to_the_email_code(self):
        self.login()
        page = self.get(self.settings_url, INT)
        self.assertContains(page, 'data-two-step-level="0"')
        self.assertContains(page, "Aktivləşdir")
        self.assertEqual(self.unlock()["Location"], f"{self.settings_url}?m=email")

    def test_authenticator_is_the_third_step_after_email(self):
        self.login()
        self.unlock()
        self.assertNotContains(self.get(self.settings_url + "?m=totp"), "data:image/svg+xml")
        self.assertFalse(TOTPDevice.objects.exists())
        self.enable_email()
        self.assertContains(self.get(self.settings_url + "?m=totp"), "data:image/svg+xml")

    def test_both_codes_are_asked_in_order(self):
        self.login()
        self.enable_both()
        self.login()
        self.assertTrue(self.gated())
        self.assertContains(self.get(self.verify_url), "ünvanına göndərilən")
        self.post(self.verify_url, method="totp", code=totp_math.code_at(self.secret))
        self.assertTrue(self.gated(), "Authenticator təkbaşına kifayət deyil")
        self.pass_email()
        self.assertTrue(self.gated(), "e-poçt kodu təkbaşına kifayət deyil")
        self.assertContains(self.get(self.verify_url), "Authenticator tətbiqindəki 6 rəqəmli kodu")
        self.post(self.verify_url, method="email", code="123456")
        self.assertTrue(self.gated())
        self.post(self.verify_url, method="totp", code=totp_math.code_at(self.secret))
        self.assertFalse(self.gated())

    def test_one_recovery_code_replaces_one_step(self):
        self.login()
        codes = self.enable_both()
        self.login()
        self.pass_email()
        self.post(self.verify_url, method="recovery", code=codes[0])
        self.assertFalse(self.gated())
        self.login()
        self.post(self.verify_url, method="recovery", code=codes[1])
        self.assertTrue(self.gated())
        self.post(self.verify_url, method="recovery", code=codes[1])
        self.assertTrue(self.gated(), "eyni kod ikinci addımı keçirmir")
        self.post(self.verify_url, method="recovery", code=codes[2])
        self.assertFalse(self.gated())

    def test_steps_do_not_pass_to_another_account(self):
        self.login()
        self.enable_both()
        self.login()
        self.pass_email()
        stored = self.client.session[two_step.SESSION_STEPS]
        self.assertEqual(stored, [str(self.person.pk), ["email"]])
        other = User.objects.create_user("ts_other", "ts.other@example.com", PASSWORD)
        self.assertEqual(two_step.passed_steps(self.client.session, other), set())

    def test_websocket_waits_for_both_steps(self):
        self.login()
        self.enable_both()
        self.login()
        self.pass_email()
        scope = {"type": "websocket", "path": "/ws/x/", "headers": [], "client": (EXT, 1)}
        scope.update(user=self.person, session=self.client.session)
        self.assertEqual(evaluate_ws_access(ScopeRequest(scope), allow_db=True)[1], REASON_TOTP)
        self.post(self.verify_url, method="totp", code=totp_math.code_at(self.secret))
        scope["session"] = self.client.session
        self.assertIsNone(evaluate_ws_access(ScopeRequest(scope), allow_db=True))

    def test_account_without_email_uses_authenticator_as_second_step(self):
        User.objects.filter(pk=self.person.pk).update(email="")
        self.person.refresh_from_db()
        self.login()
        self.assertEqual(self.unlock()["Location"], self.settings_url)
        self.assertContains(self.get(self.settings_url + "?m=totp"), "data:image/svg+xml")
        secret = TOTPDevice.objects.get(user=self.person).pending_secret()
        self.post(self.settings_url, action="confirm_totp", code=totp_math.code_at(secret))
        self.lamp(2)

    def test_required_role_sees_the_lamp_and_can_add_email(self):
        head = User.objects.create_user("ts_rim3", "ts.rim3@example.com", PASSWORD)
        _add_member(head, self.org, _make_role(self.org, "ikt_rehber", 120, permissions=["*"]))
        secret = totp_math.generate_secret()
        TOTPDevice.objects.create(
            user=head, secret_encrypted=totp_math.encrypt_secret(secret), confirmed_at=timezone.now()
        )
        self.person = head
        self.login()
        self.lamp(2)
        self.post(self.settings_url, INT, action="password", password=PASSWORD)
        self.post(self.settings_url, INT, action="disable_totp")
        self.assertTrue(TOTPDevice.objects.filter(user=head).exists())
        self.get(self.settings_url + "?m=email", INT)
        self.post(self.settings_url, INT, action="confirm_email", code=self.mail_code())
        self.lamp(3)
        EmailOTP.objects.all().delete()

        self.login()
        session = self.client.session
        session[outside_totp.SESSION_VERIFIED] = str(head.pk)  # məcburi qapı keçilib
        session.save()
        self.assertTrue(self.gated())
        self.pass_email()
        self.assertFalse(self.gated())

    def test_menu_does_not_read_the_database_for_the_lamp(self):
        self.login()
        # Sessiya özü oxunmuş olur (sadə lüğət) — sayılan yalnız göstəricinin öz sorğularıdır.
        request = type("R", (), {"session": dict(self.client.session.items()), "user": self.person})()
        with self.assertNumQueries(0):
            self.assertEqual(two_step.login_level(request, self.person), 0)
