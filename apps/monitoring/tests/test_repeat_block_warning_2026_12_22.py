"""Təkrar avtomatik bloklarda hesaba RİM adından xəbərdarlıq (sahib 2026-12-22).

* blok hesaba ünvandan UĞURLU giriş ilə bağlanır (``AuditLog(action=login)``) — yalnız TƏK hesab varsa;
* 1-ci və 2-ci blokda heç nə getmir, 3-cüdə (7 gün ərzində) xəbərdarlıq gedir — bir dəfə;
* daxili şəbəkə, heç kimin daxil olmadığı (anonim) və ortaq ünvan, pəncərədən köhnə bloklar sayılmır;
* ``ip_blocked`` hadisəsi yazılanda yoxlama avtomatik işləyir; «IP blokları» tarixçəsində nişan görünür.
"""

from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import Client, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.audit.models import AuditLog
from apps.monitoring.models import SecurityEvent
from apps.monitoring.security import record_security_event
from apps.monitoring.shield import manual
from apps.monitoring.shield.repeat_block import (
    SENDER_LABEL,
    WARNING_KIND,
    WARNING_RESOURCE,
    check_ip,
    linked_user_id,
)
from apps.notifications.models import InAppNotification
from core.constants import AuditAction

User = get_user_model()
LOCMEM_CACHE = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
HOME_IP = "185.200.1.10"
HOME_IP_2 = "185.200.1.11"
CAMPUS_IP = "193.50.0.10"


@override_settings(
    CACHES=LOCMEM_CACHE,
    ATTACK_SHIELD_ENABLED=True,
    INTERNAL_NETWORKS=["193.50.0.0/24"],
    SHIELD_REPEAT_BLOCK_WARNING_ENABLED=True,
    SHIELD_REPEAT_BLOCK_THRESHOLD=3,
    SHIELD_REPEAT_BLOCK_WINDOW_DAYS=7,
)
class RepeatBlockWarningTests(TestCase):
    def setUp(self):
        cache.clear()
        manual.invalidate()
        self.user = User.objects.create_user(
            "nicat.babayev", "nicat@test.az", "Pass123!x", first_name="Nicat", last_name="Babayev"
        )

    def _login(self, user, ip, *, days_ago=0):
        log = AuditLog.objects.create(user=user, action=AuditAction.LOGIN, ip_address=ip)
        if days_ago:
            AuditLog.objects.filter(pk=log.pk).update(created_at=timezone.now() - timedelta(days=days_ago))

    def _block(self, ip, *, days_ago=0):
        event = SecurityEvent.objects.create(event_type="ip_blocked", severity="high", ip_address=ip, message="skan")
        if days_ago:
            SecurityEvent.objects.filter(pk=event.pk).update(last_seen_at=timezone.now() - timedelta(days=days_ago))

    def _warnings(self, user=None):
        return InAppNotification.objects.filter(recipient=user or self.user, metadata__kind=WARNING_KIND)

    def test_no_warning_on_first_and_second_block_warning_on_third_only_once(self):
        self._login(self.user, HOME_IP)
        self._block(HOME_IP)
        self.assertIsNone(check_ip(HOME_IP))
        self._block(HOME_IP)
        self.assertIsNone(check_ip(HOME_IP))
        self.assertFalse(self._warnings().exists())

        self._block(HOME_IP)
        self.assertEqual(check_ip(HOME_IP), self.user.pk)
        notification = self._warnings().get()
        self.assertEqual(notification.metadata["severity"], "warning")
        self.assertEqual(notification.metadata["sender_label"], SENDER_LABEL)
        self.assertIn("Nicat Babayev", notification.message)
        self.assertIn("hesabınız bağlanacaq", notification.message)
        self.assertNotIn("IP", notification.message)
        audit = AuditLog.objects.get(resource_type=WARNING_RESOURCE, resource_id=str(self.user.pk))
        self.assertEqual(audit.new_values["ips"], [HOME_IP])
        self.assertEqual(audit.new_values["blocks"], 3)

        self._block(HOME_IP)
        self.assertIsNone(check_ip(HOME_IP))
        self.assertEqual(self._warnings().count(), 1)

    def test_blocks_on_several_own_addresses_add_up(self):
        self._login(self.user, HOME_IP)
        self._login(self.user, HOME_IP_2)
        self._block(HOME_IP)
        self._block(HOME_IP_2)
        self.assertIsNone(check_ip(HOME_IP_2))
        self._block(HOME_IP_2)
        self.assertEqual(check_ip(HOME_IP_2), self.user.pk)

    def test_internal_network_is_never_linked(self):
        self._login(self.user, CAMPUS_IP)
        for _ in range(4):
            self._block(CAMPUS_IP)
        self.assertIsNone(linked_user_id(CAMPUS_IP, timezone.now() - timedelta(days=7)))
        self.assertIsNone(check_ip(CAMPUS_IP))
        self.assertFalse(self._warnings().exists())

    def test_anonymous_and_shared_addresses_are_not_linked(self):
        for _ in range(3):
            self._block(HOME_IP)
        self.assertIsNone(check_ip(HOME_IP))  # heç kim daxil olmayıb
        other = User.objects.create_user("qonsu", "qonsu@test.az", "Pass123!x")
        self._login(self.user, HOME_IP)
        self._login(other, HOME_IP)
        self.assertIsNone(check_ip(HOME_IP))  # ortaq ünvan — günahsız adama getməsin
        self.assertFalse(InAppNotification.objects.filter(metadata__kind=WARNING_KIND).exists())

    def test_blocks_outside_the_window_do_not_count(self):
        self._login(self.user, HOME_IP)
        self._block(HOME_IP, days_ago=10)
        self._block(HOME_IP, days_ago=9)
        self._block(HOME_IP)
        self.assertIsNone(check_ip(HOME_IP))

    @override_settings(SHIELD_REPEAT_BLOCK_THRESHOLD=2)
    def test_threshold_is_a_setting(self):
        self._login(self.user, HOME_IP)
        self._block(HOME_IP)
        self._block(HOME_IP)
        self.assertEqual(check_ip(HOME_IP), self.user.pk)

    @override_settings(SHIELD_REPEAT_BLOCK_WARNING_ENABLED=False)
    def test_switched_off(self):
        self._login(self.user, HOME_IP)
        for _ in range(3):
            self._block(HOME_IP)
        self.assertIsNone(check_ip(HOME_IP))

    def test_recording_the_third_block_event_sends_the_warning(self):
        self._login(self.user, HOME_IP)
        self._block(HOME_IP)
        self._block(HOME_IP)
        with self.captureOnCommitCallbacks(execute=True):
            record_security_event(event_type="ip_blocked", severity="high", ip_address=HOME_IP, message="skan")
        self.assertEqual(self._warnings().count(), 1)

    def test_history_shows_warned_user(self):
        self._login(self.user, HOME_IP)
        for _ in range(3):
            self._block(HOME_IP)
        check_ip(HOME_IP)
        admin = User.objects.create_superuser("ipb_admin", "ipb_admin@test.az", "Pass123!x")
        client = Client(REMOTE_ADDR="185.1.1.1")
        client.force_login(admin)
        data = client.get(reverse("monitoring:ip_blocks")).json()["data"]
        rows = [row for row in data["auto_history"] if row["ip"] == HOME_IP]
        self.assertTrue(rows)
        self.assertTrue(all(row["warned"] == ["nicat.babayev"] for row in rows))
