"""Hücum qalxanı (SOC 2026-12-15): imzalar, avtomatik/əl ilə IP bloku, login analitikası, API, bildiriş."""

from io import StringIO

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.management import call_command
from django.test import Client, TestCase, override_settings
from django.urls import Resolver404, resolve, reverse

import pytest

from apps.monitoring.ip_block_models import IpBlockRule
from apps.monitoring.models import SecurityEvent
from apps.monitoring.shield import blocklist, manual
from apps.monitoring.shield.login_watch import SPRAY_THRESHOLD, SUCCESS_AFTER_FAILURES
from apps.monitoring.shield.rules import classify, classify_path, classify_payload

User = get_user_model()
LOCMEM_CACHE = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
EXTERNAL = "185.100.1.10"
EXTERNAL_2 = "185.100.1.11"
INTERNAL = "10.0.0.5"

PROBES = [
    "/wp-login.php",
    "/wp-admin/setup-config.php",
    "/.env",
    "/.git/config",
    "/.aws/credentials",
    "/phpmyadmin/index.php",
    "/vendor/phpunit/src/Util/PHP/eval-stdin.php",
    "/cgi-bin/luci",
    "/actuator/env",
    "/xmlrpc.php",
    "/backup.sql",
    "/HNAP1/",
    "/boaform/admin/formLogin",
    "/server-status",
    "/owa/auth/logon.aspx",
    "/index.jsp",
]
BENIGN_PATHS = [
    "/",
    "/accounts/login/",
    "/accounts/profile/",
    "/jurnal/",
    "/static/app.js",
    "/media/uploads/backup.sql",
    "/.well-known/security.txt",
    "/api/superadmin/monitoring/ip-blocks/",
]


class RuleTests(TestCase):
    def test_probe_samples_match_and_never_hit_a_real_route(self):
        for path in PROBES:
            with self.subTest(path=path):
                match = classify_path(path)
                self.assertIsNotNone(match)
                self.assertEqual(match.kind, "probe")
                with self.assertRaises(Resolver404):
                    resolve(path)

    def test_real_paths_are_not_probes(self):
        for path in BENIGN_PATHS:
            with self.subTest(path=path):
                self.assertIsNone(classify_path(path))

    def test_payload_signatures(self):
        cases = {
            "q=1%27%20UNION%20SELECT%20password%20FROM%20users": "sql_injection",
            "file=../../etc/passwd": "path_traversal",
            "x=${jndi:ldap://evil/a}": "log4shell",
            "q=%3Cscript%3Ealert(1)%3C/script%3E": "xss",
            "id=1%3B%20cat%20/etc/hosts%20": "sensitive_file",
            "q=%252e%252e%252f%252e%252e%252fwin.ini": "path_traversal",
        }
        for query, signature in cases.items():
            with self.subTest(query=query):
                match = classify_payload("/search/", query)
                self.assertIsNotNone(match)
                self.assertEqual(match.signature, signature)

    def test_normal_searches_are_clean(self):
        for query in ("q=JavaScript%3A+%C9%99saslar", "q=union", "q=select+fənn", "q=SQL+sorğuları", "next=/accounts/"):
            with self.subTest(query=query):
                self.assertIsNone(classify("/search/", query))


@override_settings(CACHES=LOCMEM_CACHE, ATTACK_SHIELD_ENABLED=True, ATTACK_SHIELD_BLOCK_THRESHOLD=6)
class MiddlewareTests(TestCase):
    def setUp(self):
        cache.clear()
        manual.invalidate()

    def _get(self, path, ip=EXTERNAL, **extra):
        return Client().get(path, REMOTE_ADDR=ip, **extra)

    def test_probe_returns_404_records_event_and_second_probe_blocks(self):
        first = self._get("/wp-login.php")
        self.assertEqual(first.status_code, 404)
        self.assertTrue(SecurityEvent.objects.filter(event_type="attack_probe", ip_address=EXTERNAL).exists())
        self.assertIsNone(blocklist.get_block(EXTERNAL))
        self.assertEqual(self._get("/.env").status_code, 404)
        self.assertIsNotNone(blocklist.get_block(EXTERNAL))
        self.assertTrue(SecurityEvent.objects.filter(event_type="ip_blocked", ip_address=EXTERNAL).exists())
        blocked = self._get("/accounts/login/")
        self.assertEqual(blocked.status_code, 403)
        self.assertIn("Retry-After", blocked)
        # Başqa IP təsirlənmir; sağlamlıq yolu bloklanmış IP üçün də açıqdır.
        self.assertNotEqual(self._get("/accounts/login/", ip=EXTERNAL_2).status_code, 403)
        self.assertEqual(self._get("/ping/").status_code, 200)

    def test_internal_network_is_never_auto_blocked(self):
        for path in PROBES[:6]:
            self._get(path, ip=INTERNAL)
        self.assertIsNone(blocklist.is_blocked(INTERNAL))
        self.assertNotEqual(self._get("/accounts/login/", ip=INTERNAL).status_code, 403)
        self.assertTrue(SecurityEvent.objects.filter(event_type="attack_probe", ip_address=INTERNAL).exists())

    def test_payload_with_session_cookie_gets_no_strikes(self):
        client = Client()
        for _ in range(5):
            # Etibarsız sessiya kukisini Django cavabda silir — real istifadəçinin kukisi kimi hər dəfə qoyulur.
            client.cookies["sessionid"] = "x"
            client.get("/accounts/login/?q=1%27%20union%20select%201", REMOTE_ADDR=EXTERNAL)
        self.assertIsNone(blocklist.get_block(EXTERNAL))
        self.assertTrue(SecurityEvent.objects.filter(event_type="attack_payload", ip_address=EXTERNAL).exists())

    def test_anonymous_payloads_block(self):
        for _ in range(3):
            self._get("/accounts/login/?q=1%27%20union%20select%201")
        self.assertIsNotNone(blocklist.get_block(EXTERNAL))

    def test_escalating_durations(self):
        first = blocklist.block_ip(EXTERNAL, reason="t")
        blocklist.unblock_ip(EXTERNAL)  # əl ilə açılış səviyyəni sıfırlayır
        again = blocklist.block_ip(EXTERNAL, reason="t")
        self.assertEqual(first.level, again.level)
        third = blocklist.block_ip(EXTERNAL, reason="t")
        self.assertGreater(third.until - third.blocked_at, again.until - again.blocked_at)

    @override_settings(ATTACK_SHIELD_BLOCK_ENABLED=False)
    def test_block_switch_keeps_detection(self):
        self._get("/wp-login.php")
        self._get("/.env")
        self._get("/.git/config")
        self.assertIsNone(blocklist.is_blocked(EXTERNAL))
        self.assertEqual(SecurityEvent.objects.get(event_type="attack_probe", ip_address=EXTERNAL).count, 3)

    def test_manual_rule_blocks_network_including_internal_single(self):
        rule = IpBlockRule.objects.create(network="185.100.1.0/24", reason="test")
        IpBlockRule.objects.create(network=INTERNAL, reason="laboratoriya kompüteri")
        manual.invalidate()
        self.assertEqual(self._get("/accounts/login/").status_code, 403)
        self.assertEqual(self._get("/accounts/login/", ip=INTERNAL).status_code, 403)
        self.assertEqual(self._get("/ping/").status_code, 200)
        self.assertTrue(SecurityEvent.objects.filter(event_type="blocked_ip_hit", ip_address=EXTERNAL).exists())
        rule.revoked_at = rule.created_at
        rule.save()
        manual.invalidate()
        self.assertNotEqual(self._get("/accounts/login/").status_code, 403)


class ValidateTargetTests(TestCase):
    INTERNAL_NETS = ["10.0.0.0/8"]

    def _check(self, raw, actor="185.1.1.1"):
        return manual.validate_target(raw, actor_ip=actor, internal_networks=self.INTERNAL_NETS)

    def test_accepts_and_normalizes(self):
        self.assertEqual(self._check("185.100.1.10"), "185.100.1.10")
        self.assertEqual(self._check("185.100.1.10/24"), "185.100.1.0/24")
        self.assertEqual(self._check("10.0.3.7"), "10.0.3.7")
        self.assertEqual(self._check("2001:db8::1"), "2001:db8::1")

    def test_refuses_dangerous_targets(self):
        for raw in ("", "abc", "185.0.0.0/8", "127.0.0.1", "172.18.0.4", "10.0.3.0/24", "185.1.1.0/24", "::1"):
            with self.subTest(raw=raw), self.assertRaises(manual.BlockRuleError):
                self._check(raw)


@override_settings(CACHES=LOCMEM_CACHE, ATTACK_SHIELD_ENABLED=True)
class ApiTests(TestCase):
    def setUp(self):
        cache.clear()
        manual.invalidate()
        self.admin = User.objects.create_superuser("ipb_admin", "ipb_admin@test.az", "Pass123!x")
        self.client = Client(REMOTE_ADDR="185.1.1.1")
        self.client.force_login(self.admin)

    def test_non_superadmin_is_refused(self):
        user = User.objects.create_user("ipb_user", "ipb_user@test.az", "Pass123!x")
        client = Client()
        client.force_login(user)
        self.assertEqual(client.get(reverse("monitoring:ip_blocks")).status_code, 403)
        response = client.post(
            reverse("monitoring:ip_block_create"), {"target": EXTERNAL, "duration": "1h", "reason": "x y z"}
        )
        self.assertEqual(response.status_code, 403)
        self.assertFalse(IpBlockRule.objects.exists())

    def _member(self, username, role_name):
        from django.utils.crypto import get_random_string

        from apps.organizations.models import Membership, Organization, Role

        user = User.objects.create_user(username, f"{username}@test.az", "Pass123!x")
        organization = Organization.objects.create(
            name=f"IPB {username}", slug=f"ipb-{get_random_string(8).lower()}", org_type="university", owner=self.admin
        )
        role, _ = Role.objects.get_or_create(
            organization=organization, name=role_name, defaults={"display_name": role_name, "level": 50}
        )
        Membership.objects.create(user=user, organization=organization, role=role, is_active=True, is_primary=True)
        client = Client(REMOTE_ADDR="185.1.1.1")
        client.force_login(user)
        session = client.session
        session["active_organization"] = organization.slug
        session.save()
        return user, client

    def test_rim_head_manages_and_sees_sidebar_link(self):
        """Sahib 2026-12-15: bölmə «Sistem idarəetməsi»ndə RİM rəhbərinə də açıqdır."""
        user, client = self._member("ipb_rim", "ikt_rehber")
        html = client.get(reverse("accounts:profile") + "?section=ip-blocks").content.decode()
        self.assertIn('id="ipb-root"', html)
        self.assertIn('data-section="ip-blocks"', html)
        self.assertEqual(client.get(reverse("monitoring:ip_blocks")).status_code, 200)
        created = client.post(
            reverse("monitoring:ip_block_create"), {"target": EXTERNAL, "duration": "1h", "reason": "skan"}
        )
        self.assertEqual(created.status_code, 200, created.content)
        rule = IpBlockRule.objects.get()
        self.assertEqual(rule.created_by, user)
        self.assertEqual(client.post(reverse("monitoring:ip_block_revoke", args=[rule.pk])).status_code, 200)

    def test_other_roles_do_not_see_or_manage(self):
        for role in ("teacher", "rim_support"):
            _user, client = self._member(f"ipb_{role}", role)
            html = client.get(reverse("accounts:profile")).content.decode()
            self.assertNotIn('data-section="ip-blocks"', html)
            self.assertEqual(client.get(reverse("monitoring:ip_blocks")).status_code, 403)
        self.assertFalse(IpBlockRule.objects.exists())

    def test_view_as_session_is_refused(self):
        from types import SimpleNamespace

        from apps.monitoring.permissions import can_manage_ip_blocks

        request = SimpleNamespace(user=self.admin, organization=None, is_view_as=True)
        self.assertFalse(can_manage_ip_blocks(request))
        request.is_view_as = False
        self.assertTrue(can_manage_ip_blocks(request))

    def test_create_list_revoke_and_audit(self):
        url = reverse("monitoring:ip_block_create")
        response = self.client.post(url, {"target": EXTERNAL, "duration": "permanent", "reason": "parol təxmini"})
        self.assertEqual(response.status_code, 200, response.content)
        rule = IpBlockRule.objects.get()
        self.assertIsNone(rule.expires_at)
        self.assertEqual(rule.created_by, self.admin)
        self.assertEqual(
            self.client.post(url, {"target": EXTERNAL, "duration": "1h", "reason": "yenə"}).status_code, 409
        )
        self.assertEqual(Client().get("/accounts/login/", REMOTE_ADDR=EXTERNAL).status_code, 403)

        data = self.client.get(reverse("monitoring:ip_blocks")).json()["data"]
        self.assertEqual([row["network"] for row in data["manual"]], [EXTERNAL])
        self.assertEqual(data["my_ip"], "185.1.1.1")
        self.assertIn("permanent", data["durations"])

        revoke = self.client.post(reverse("monitoring:ip_block_revoke", args=[rule.pk]))
        self.assertEqual(revoke.status_code, 200)
        self.assertNotEqual(Client().get("/accounts/login/", REMOTE_ADDR=EXTERNAL).status_code, 403)
        self.assertEqual(SecurityEvent.objects.filter(event_type="ip_block_manual").count(), 1)  # dedup: 2 → count

    def test_attacker_types_are_not_repeated(self):
        for username in ("a", "b", "c"):
            SecurityEvent.objects.create(
                event_type="login_failed", severity="low", ip_address=EXTERNAL, username_hint=username, message=username
            )
        row = self.client.get(reverse("monitoring:ip_blocks")).json()["data"]["attackers"][0]
        self.assertEqual((row["ip"], len(row["types"])), (EXTERNAL, 1))

    def test_self_lockout_refused(self):
        response = self.client.post(
            reverse("monitoring:ip_block_create"), {"target": "185.1.1.0/24", "duration": "1h", "reason": "özüm"}
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("öz IP", response.json()["detail"])

    def test_auto_unblock(self):
        blocklist.block_ip(EXTERNAL, reason="skan")
        data = self.client.get(reverse("monitoring:ip_blocks")).json()["data"]
        self.assertEqual([row["ip"] for row in data["auto"]], [EXTERNAL])
        response = self.client.post(reverse("monitoring:ip_block_auto_unblock"), {"ip": EXTERNAL})
        self.assertTrue(response.json()["data"]["was_blocked"])
        self.assertIsNone(blocklist.get_block(EXTERNAL))

    def test_expired_auto_block_stays_in_history(self):
        """Sahib 2026-12-17: bildirişdə bloklanan IP görünür, 15 dəq sonra səhifədə yox idi."""
        blocklist.block_ip(EXTERNAL, reason="skan")
        SecurityEvent.objects.create(event_type="ip_blocked", severity="high", ip_address=EXTERNAL, message="skan")
        url = reverse("monitoring:ip_blocks")
        data = self.client.get(url).json()["data"]
        self.assertEqual([(row["ip"], row["blocked"]) for row in data["auto_history"]], [(EXTERNAL, True)])
        cache.clear()  # müddət bitdi — blok yalnız keşdə idi
        data = self.client.get(url).json()["data"]
        self.assertEqual(data["auto"], [])
        self.assertEqual([(row["ip"], row["blocked"]) for row in data["auto_history"]], [(EXTERNAL, False)])

    def test_section_renders_for_superadmin_with_sidebar_link(self):
        response = self.client.get(reverse("accounts:profile") + "?section=ip-blocks")
        self.assertEqual(response.status_code, 200)
        html = response.content.decode()
        self.assertIn('id="ipb-root"', html)
        self.assertIn('data-section="ip-blocks"', html)
        self.assertIn("accounts/js/monitoring/ip_blocks.js", html)


@override_settings(CACHES=LOCMEM_CACHE, ATTACK_SHIELD_ENABLED=True)
class LoginWatchTests(TestCase):
    def setUp(self):
        cache.clear()
        self.url = reverse("accounts:staff_login")

    def _fail(self, username, ip=EXTERNAL):
        Client().post(self.url, {"username": username, "password": "yanlis-parol"}, REMOTE_ADDR=ip)

    def test_spray_from_one_ip(self):
        for index in range(SPRAY_THRESHOLD):
            self._fail(f"tələbə{index}")
        self.assertTrue(SecurityEvent.objects.filter(event_type="credential_spray", ip_address=EXTERNAL).exists())

    def test_decoy_username_records_and_strikes(self):
        self._fail("admin")
        self.assertTrue(SecurityEvent.objects.filter(event_type="decoy_login", ip_address=EXTERNAL).exists())

    def test_success_after_failures(self):
        user = User.objects.create_user("hedef_user", "hedef_user@test.az", "Duzgun-parol-123")
        user.must_change_password = False
        for index in range(SUCCESS_AFTER_FAILURES):
            self._fail("hedef_user", ip=f"185.100.2.{index + 1}")
        self.assertTrue(SecurityEvent.objects.filter(event_type="account_targeted").exists())
        from django.contrib.auth.signals import user_logged_in

        user_logged_in.send(sender=User, user=user, request=None)
        self.assertTrue(SecurityEvent.objects.filter(event_type="login_after_failures", user=user).exists())

    def test_high_event_notifies_superadmins(self):
        from apps.monitoring.security import record_security_event
        from apps.notifications.models import InAppNotification

        admin = User.objects.create_superuser("bildiris_admin", "bildiris_admin@test.az", "Pass123!x")
        with self.captureOnCommitCallbacks(execute=True):
            record_security_event(event_type="credential_spray", severity="high", ip_address=EXTERNAL)
        self.assertTrue(InAppNotification.objects.filter(recipient=admin, title__startswith="TƏHLÜKƏSİZLİK").exists())
        with self.captureOnCommitCallbacks(execute=True):
            cache.delete(f"monitoring:sec:credential_spray:{EXTERNAL}:-")
            record_security_event(event_type="credential_spray", severity="high", ip_address=EXTERNAL)
        self.assertEqual(InAppNotification.objects.filter(recipient=admin).count(), 1)  # throttled

    def test_rim_head_gets_platform_and_own_org_alerts(self):
        """Sahib 2026-12-16: təhlükəsizlik xəbərdarlıqları RİM rəhbərinə də gəlsin."""
        from apps.monitoring.shield.notify import deliver
        from apps.notifications.models import InAppNotification
        from apps.organizations.models import Membership, Organization, Role

        owner = User.objects.create_superuser("alert_admin", "alert_admin@test.az", "Pass123!x")

        def org(slug):
            return Organization.objects.create(name=slug, slug=slug, org_type="university", owner=owner)

        def member(user, organization, role_name, active=True):
            role, _ = Role.objects.get_or_create(
                organization=organization, name=role_name, defaults={"display_name": role_name, "level": 50}
            )
            Membership.objects.create(user=user, organization=organization, role=role, is_active=active)

        def person(name):
            return User.objects.create_user(name, f"{name}@test.az", "Pass123!x")

        first, second = org("alert-a"), org("alert-b")
        head, other_head, support, former = (person(f"alert_{n}") for n in ("head", "other", "support", "former"))
        member(head, first, "ikt_rehber")
        member(owner, first, "ikt_rehber")  # həm superadmin, həm RİM rəhbəri — tək bildiriş
        member(other_head, second, "ikt_rehber")
        member(support, first, "rim_support")
        member(former, first, "ikt_rehber", active=False)

        def recipients(organization, ip):
            event = SecurityEvent.objects.create(
                event_type="ip_blocked", severity="high", ip_address=ip, organization=organization
            )
            delivered = deliver(event.pk)
            names = list(
                InAppNotification.objects.filter(metadata__security_event_id=event.pk)
                .order_by("recipient__username")
                .values_list("recipient__username", flat=True)
            )
            self.assertEqual(delivered, len(names))
            return names

        self.assertEqual(recipients(None, EXTERNAL), ["alert_admin", "alert_head", "alert_other"])
        self.assertEqual(recipients(first, EXTERNAL_2), ["alert_admin", "alert_head"])


@override_settings(CACHES=LOCMEM_CACHE, ATTACK_SHIELD_ENABLED=True)
class OpsTests(TestCase):
    def setUp(self):
        cache.clear()
        manual.invalidate()

    def test_security_txt(self):
        self.assertEqual(Client().get("/.well-known/security.txt").status_code, 404)
        with override_settings(SECURITY_TXT_CONTACT="mailto:it@example.edu"):
            response = Client().get("/.well-known/security.txt")
        self.assertEqual(response.status_code, 200)
        self.assertIn("Contact: mailto:it@example.edu", response.content.decode())
        self.assertIn("Expires: ", response.content.decode())

    def test_management_command(self):
        out = StringIO()
        call_command("security_shield", "block", EXTERNAL, "--duration", "1h", "--reason", "konsol", stdout=out)
        self.assertEqual(Client().get("/accounts/login/", REMOTE_ADDR=EXTERNAL).status_code, 403)
        call_command("security_shield", "list", stdout=out)
        self.assertIn(EXTERNAL, out.getvalue())
        call_command("security_shield", "unblock", EXTERNAL, stdout=out)
        self.assertNotEqual(Client().get("/accounts/login/", REMOTE_ADDR=EXTERNAL).status_code, 403)

    def test_ws_gate_sees_manual_block(self):
        from apps.accounts.ws_gate import _ip_blocked

        IpBlockRule.objects.create(network=EXTERNAL, reason="ws")
        manual.invalidate()
        self.assertTrue(_ip_blocked({"type": "websocket", "client": (EXTERNAL, 1234), "headers": []}))
        self.assertFalse(_ip_blocked({"type": "websocket", "client": (EXTERNAL_2, 1234), "headers": []}))


@pytest.mark.parametrize("path", PROBES)
def test_probe_list_is_documented(path):
    assert classify_path(path) is not None
