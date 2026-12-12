"""SECAUDIT 2026-12-12 (backend, BACKEND-02) — REGRESSION: the PIN-entry per-account throttle is keyed on the account.

Before the fix: final/midterm PIN-entry per-account throttle was keyed on ``lower()`` only.

``find_login_user`` resolves the account with NFKC + email aliasing, but both throttles
(``final_center.entry._rate_limited`` and ``student_pins.student_pin_login_rate_limited``) key the bucket on
``username.strip().lower()``. Compatibility variants (full-width letters) and the e-mail alias reach the SAME
account through FRESH buckets — the per-account PIN-guess budget is not per account. Same class as the 2026-10-07
login NFKC fix, not applied to the exam-hall PIN paths.
"""

from __future__ import annotations

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import RequestFactory, TestCase, override_settings

from apps.exams.services import student_pins
from apps.exams.services.final_center import entry
from apps.exams.services.login_identity import find_login_user

User = get_user_model()


@override_settings(
    FINAL_EXAM_ENTRY_RATE_PER_MINUTE=3,
    FINAL_EXAM_STUDENT_PIN_RATE_PER_MINUTE=3,
    CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "secaudit-pin"}},
)
class PinThrottleBucketBypassTest(TestCase):
    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user("victim01", "victim01@x.test", "pw")
        self.factory = RequestFactory()

    def _req(self, ip):
        return self.factory.post("/exams/final/", REMOTE_ADDR=ip)

    def test_variant_usernames_share_the_account_bucket(self):
        # Exhaust the per-account bucket with the plain username (fresh IP each time so only the user key binds).
        for i in range(3):
            self.assertFalse(entry._rate_limited(self._req(f"10.0.0.{i + 1}"), "victim01"))
            self.assertFalse(student_pins.student_pin_login_rate_limited("victim01"))
        self.assertTrue(entry._rate_limited(self._req("10.0.0.9"), "victim01"))
        self.assertTrue(student_pins.student_pin_login_rate_limited("victim01"))

        fullwidth = "ｖictim01"  # 'ｖictim01' — NFKC → 'victim01'
        for variant in (fullwidth, "victim01@x.test"):
            self.assertEqual(find_login_user(variant), self.user)  # same account
            self.assertTrue(entry._rate_limited(self._req("10.0.1.1" if variant == fullwidth else "10.0.1.2"), variant))
            self.assertTrue(student_pins.student_pin_login_rate_limited(variant))

    def test_unknown_username_still_throttled_by_canonical_text(self):
        for _ in range(3):
            self.assertFalse(student_pins.student_pin_login_rate_limited("nobody01"))
        self.assertTrue(student_pins.student_pin_login_rate_limited("ＮＯＢＯＤＹ01"))
