"""Xəbərdarlıqdan sonra təkrar bloklarda hesabın avtomatik dayandırılması (sahib 2026-12-22, 2-ci addım).

* xəbərdarlıqdan ƏVVƏL dayandırma yoxdur; xəbərdarlıqdan sonra daha 2 blokda (tənzimlənən) — mövcud
  «Hesabı dayandır» axını ilə dayandırılır, sessiyalar bağlanır, audit sətri yazılır, superadmin + RİM rəhbəri
  bildiriş alır;
* RİM rəhbəri, rəhbərlik (səviyyə ≥ 95), təşkilat sahibi dayandırılmır — yalnız bildiriş;
* bir dəfə; açar söndürülübsə heç nə; «Riskli hesablar»da «Avtomatik dayandırılıb».
"""

from django.contrib.auth import get_user_model
from django.contrib.sessions.models import Session
from django.core.cache import cache
from django.test import Client, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.audit.models import AuditLog
from apps.monitoring.models import SecurityEvent
from apps.monitoring.shield import manual
from apps.monitoring.shield.repeat_block import WARNING_RESOURCE, check_ip
from apps.monitoring.shield.repeat_suspend import SUSPEND_REASON, SUSPEND_RESOURCE, check_user
from apps.notifications.models import InAppNotification
from apps.organizations.models import Membership, Organization, Role
from core.constants import AuditAction

User = get_user_model()
LOCMEM_CACHE = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
HOME_IP = "185.200.1.10"
SUSPEND_KIND = "shield_repeat_block_suspension"


@override_settings(
    CACHES=LOCMEM_CACHE,
    ATTACK_SHIELD_ENABLED=True,
    INTERNAL_NETWORKS=["193.50.0.0/24"],
    SHIELD_REPEAT_BLOCK_WARNING_ENABLED=True,
    SHIELD_REPEAT_BLOCK_THRESHOLD=3,
    SHIELD_REPEAT_BLOCK_WINDOW_DAYS=7,
    SHIELD_REPEAT_BLOCK_SUSPEND_ENABLED=True,
    SHIELD_REPEAT_BLOCK_SUSPEND_AFTER=2,
)
class RepeatBlockSuspendTests(TestCase):
    def setUp(self):
        cache.clear()
        manual.invalidate()
        self.admin = User.objects.create_superuser("rbs_admin", "rbs_admin@test.az", "Pass123!x")
        self.org = Organization.objects.create(name="RBS", slug="rbs-org", org_type="university", owner=self.admin)
        self.rim_head = self._member("rbs_rim", "ikt_rehber", 90)
        self.user = User.objects.create_user(
            "nicat.babayev", "nicat@test.az", "Pass123!x", first_name="Nicat", last_name="Babayev"
        )
        AuditLog.objects.create(user=self.user, action=AuditAction.LOGIN, ip_address=HOME_IP)

    def _member(self, username, role_name, level, user=None):
        role, _ = Role.objects.get_or_create(
            organization=self.org, name=role_name, defaults={"display_name": role_name, "level": level}
        )
        user = user or User.objects.create_user(username, f"{username}@test.az", "Pass123!x")
        Membership.objects.create(user=user, organization=self.org, role=role, is_active=True)
        return user

    def _blocks(self, times, ip=HOME_IP):
        result = None
        for _ in range(times):
            SecurityEvent.objects.create(event_type="ip_blocked", severity="high", ip_address=ip, message="skan")
            result = check_ip(ip)
        return result

    def _suspension_rows(self, user=None):
        return AuditLog.objects.filter(resource_type=SUSPEND_RESOURCE, resource_id=str((user or self.user).pk))

    def _notices(self, recipient):
        return InAppNotification.objects.filter(recipient=recipient, metadata__kind=SUSPEND_KIND)

    def test_no_suspension_before_warning(self):
        with self.settings(SHIELD_REPEAT_BLOCK_THRESHOLD=20):
            self._blocks(8)
        self.user.refresh_from_db()
        self.assertTrue(self.user.is_active)
        self.assertIsNone(check_user(self.user, since=timezone.now() - timezone.timedelta(days=7)))
        self.assertFalse(self._suspension_rows().exists())

    def test_suspended_after_warning_plus_two_blocks(self):
        client = Client()
        client.force_login(self.user)
        self.assertTrue(Session.objects.exists())
        self._blocks(3)  # 3-cü blok — xəbərdarlıq
        self.assertTrue(AuditLog.objects.filter(resource_type=WARNING_RESOURCE).exists())
        self._blocks(1)  # xəbərdarlıqdan sonra 1 — hələ yox
        self.user.refresh_from_db()
        self.assertTrue(self.user.is_active)
        self._blocks(1)  # 2-ci — dayandırılır
        self.user.refresh_from_db()
        self.assertFalse(self.user.is_active)
        self.assertEqual(self.user.profile.block_reason, SUSPEND_REASON)
        self.assertEqual(self.user.profile.block_reason_code, "security")
        self.assertEqual(self.user.profile.block_contact_code, "rim")
        self.assertFalse(Session.objects.exists())  # açıq sessiyalar bağlanıb
        row = self._suspension_rows().get()
        self.assertTrue(row.new_values["suspended"])
        self.assertEqual(row.new_values["after_warning"], 2)
        self.assertEqual(row.new_values["ips"], [HOME_IP])
        # Mövcud «Hesabı dayandır» axınının öz audit sətri də var.
        self.assertTrue(AuditLog.objects.filter(resource_type="User", resource_id=str(self.user.pk)).exists())
        for recipient in (self.admin, self.rim_head):
            notice = self._notices(recipient).get()
            self.assertIn("nicat.babayev", notice.message)
            self.assertIn(HOME_IP, notice.message)
        self.assertFalse(self._notices(self.user).exists())

    def test_only_once(self):
        self._blocks(5)
        self._blocks(3)
        self.assertEqual(self._suspension_rows().count(), 1)
        self.assertEqual(self._notices(self.admin).count(), 1)

    def test_rim_head_and_leadership_and_owner_only_notified(self):
        cases = {
            "rim_head": lambda user: self._member("", "ikt_rehber", 90, user=user),
            "leadership": lambda user: self._member("", "rector", 100, user=user),
            "owner": lambda user: Organization.objects.create(
                name=f"RBS {user.username}", slug=f"rbs-{user.username}", org_type="university", owner=user
            ),
        }
        for index, (reason, make) in enumerate(cases.items()):
            with self.subTest(reason=reason):
                user = User.objects.create_user(f"rbs_vip{index}", f"rbs_vip{index}@test.az", "Pass123!x")
                ip = f"185.200.9.{index + 1}"
                AuditLog.objects.create(user=user, action=AuditAction.LOGIN, ip_address=ip)
                make(user)
                self._blocks(5, ip=ip)
                user.refresh_from_db()
                self.assertTrue(user.is_active)
                row = self._suspension_rows(user).get()
                self.assertFalse(row.new_values["suspended"])
                self.assertEqual(row.new_values["exempt"], reason)
                notice = self._notices(self.admin).filter(message__contains=user.username).get()
                self.assertFalse(notice.metadata["suspended"])

    def test_switch_off(self):
        with self.settings(SHIELD_REPEAT_BLOCK_SUSPEND_ENABLED=False):
            self._blocks(8)
        self.user.refresh_from_db()
        self.assertTrue(self.user.is_active)
        self.assertFalse(self._suspension_rows().exists())

    def test_suspend_after_is_a_setting(self):
        with self.settings(SHIELD_REPEAT_BLOCK_SUSPEND_AFTER=4):
            self._blocks(6)
            self.user.refresh_from_db()
            self.assertTrue(self.user.is_active)
            self._blocks(1)
        self.user.refresh_from_db()
        self.assertFalse(self.user.is_active)

    def test_risky_accounts_show_auto_suspended(self):
        self._blocks(5)
        client = Client(REMOTE_ADDR="185.1.1.1")
        client.force_login(self.admin)
        data = client.get(reverse("monitoring:ip_block_search")).json()["data"]
        row = data["risky"]["items"][0]
        self.assertEqual(row["username"], "nicat.babayev")
        self.assertEqual(row["status"], "auto_suspended")
        self.assertTrue(row["warned"]["auto"])
