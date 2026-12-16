"""«IP blokları» → IP-yə klik: həmin ünvandan kim daxil olub (sahib 2026-12-16)."""

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import Client, TestCase, override_settings
from django.urls import reverse

from apps.audit.models import AuditLog
from apps.monitoring.models import SecurityEvent
from apps.organizations.models import Membership, Organization, Role

User = get_user_model()
IP = "185.100.9.7"
OTHER_IP = "185.100.9.8"
LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}


@override_settings(CACHES=LOCMEM, ATTACK_SHIELD_ENABLED=True)
class IpDetailTests(TestCase):
    def setUp(self):
        cache.clear()
        self.url = reverse("monitoring:ip_block_detail")
        self.owner = User.objects.create_superuser("ipd_admin", "ipd_admin@test.az", "Pass123!x")
        self.org = self._org("ipd-a")
        self.other_org = self._org("ipd-b")
        self.head = self._user("ipd_rim", self.org, "ikt_rehber", "RİM rəhbəri")
        self.student = self._user("ipd_telebe", self.org, "student", "Tələbə", first="Aysel", last="Quliyeva")
        self.victim = self._user("ipd_muellim", self.org, "teacher", "Müəllim")
        self.foreign = self._user("ipd_yad", self.other_org, "teacher", "Müəllim")

    def _org(self, slug):
        return Organization.objects.create(name=slug, slug=slug, org_type="university", owner=self.owner)

    def _user(self, name, organization, role_name, label, first="", last=""):
        user = User.objects.create_user(name, f"{name}@test.az", "Pass123!x", first_name=first, last_name=last)
        role, _ = Role.objects.get_or_create(
            organization=organization, name=role_name, defaults={"display_name": label, "level": 50}
        )
        Membership.objects.create(user=user, organization=organization, role=role, is_active=True, is_primary=True)
        return user

    def _login(self, user, ip=IP, times=1):
        for _ in range(times):
            AuditLog.objects.create(user=user, action="login", ip_address=ip)

    def _failed(self, name, count=1, ip=IP, event_type="login_failed", organization=None):
        SecurityEvent.objects.create(
            event_type=event_type, username_hint=name, ip_address=ip, count=count, organization=organization
        )

    def _client(self, user, organization=None):
        client = Client(REMOTE_ADDR="185.1.1.1")
        client.force_login(user)
        if organization is not None:
            session = client.session
            session["active_organization"] = organization.slug
            session.save()
        return client

    def _data(self, ip=IP, client=None):
        response = (client or self._client(self.head, self.org)).get(self.url, {"ip": ip})
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()["data"]

    def test_accounts_are_grouped_with_name_role_and_count(self):
        self._login(self.student, times=3)
        self._login(self.victim, ip=OTHER_IP)
        accounts = self._data()["accounts"]
        self.assertEqual((accounts["total"], accounts["logins"], accounts["hidden"]), (1, 3, 0))
        row = accounts["items"][0]
        self.assertEqual(
            (row["username"], row["full_name"], row["role"], row["count"]),
            ("ipd_telebe", "Aysel Quliyeva", "Tələbə", 3),
        )

    def test_attempts_are_matched_to_real_accounts(self):
        self._login(self.student)
        self._failed("IPD_Telebe", count=2)
        self._failed("ipd_muellim@test.az", count=9)
        self._failed("root", count=1, event_type="decoy_login")
        attempts = {row["typed"]: row for row in self._data()["attempts"]["items"]}
        self.assertEqual(list(attempts), ["ipd_muellim@test.az", "ipd_telebe", "root"])  # ən çox sınanan əvvəl
        self.assertTrue(attempts["ipd_telebe"]["signed_in"])
        self.assertEqual(attempts["ipd_muellim@test.az"]["username"], "ipd_muellim")
        self.assertFalse(attempts["ipd_muellim@test.az"]["signed_in"])
        self.assertFalse(attempts["root"]["matched"])

    def test_rim_head_never_sees_other_tenant_names(self):
        self._login(self.foreign)
        self._failed("ipd_yad")
        self._failed("gizli", organization=self.other_org)
        data = self._data()
        self.assertEqual(data["accounts"]["items"], [])
        self.assertEqual(data["accounts"]["hidden"], 1)
        self.assertEqual([(r["typed"], r["matched"]) for r in data["attempts"]["items"]], [("ipd_yad", False)])
        self.assertEqual([row["hits"] for row in data["events"]], [1])
        platform = self._data(client=self._client(self.owner))
        self.assertEqual([row["username"] for row in platform["accounts"]["items"]], ["ipd_yad"])

    def test_network_rule_and_bad_input(self):
        self._login(self.student)
        self._login(self.victim, ip=OTHER_IP)
        from django.db import connection

        if connection.vendor == "postgresql":
            self.assertEqual(self._data(ip="185.100.9.0/24")["accounts"]["total"], 2)
        client = self._client(self.head, self.org)
        for bad in ("", "abc", "1.2.3.4'--"):
            self.assertEqual(client.get(self.url, {"ip": bad}).status_code, 400, bad)

    def test_access_is_the_same_as_the_section(self):
        self.assertEqual(Client().get(self.url, {"ip": IP}).status_code, 401)
        self.assertEqual(self._client(self.victim, self.org).get(self.url, {"ip": IP}).status_code, 403)

    def test_section_contains_the_dialog(self):
        client = self._client(self.head, self.org)
        html = client.get(reverse("accounts:profile") + "?section=ip-blocks").content.decode()
        self.assertIn('id="ipb-detail"', html)
        self.assertIn("accounts/js/monitoring/ip_blocks_detail.js", html)
