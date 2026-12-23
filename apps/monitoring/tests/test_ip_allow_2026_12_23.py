"""«İcazəli IP-lər» (sahib 2026-12-23): yalnız IP blokundan azadolma, izləmə itmir, API və «İzlə»."""

import time
from datetime import timedelta
from io import StringIO
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.management import CommandError, call_command
from django.test import Client, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from asgiref.sync import async_to_sync

from apps.accounts import ws_gate
from apps.audit.models import AuditLog
from apps.monitoring import ip_allow_activity
from apps.monitoring.ip_allow_models import IpAllowRule
from apps.monitoring.ip_block_models import IpBlockRule
from apps.monitoring.ip_block_search import link_users
from apps.monitoring.models import SecurityEvent
from apps.monitoring.security import record_security_event
from apps.monitoring.shield import allow, blocklist, manual, repeat_block
from apps.monitoring.shield.login_watch import SPRAY_THRESHOLD
from apps.monitoring.shield.middleware import blocked_reason
from apps.organizations.models import Membership, Organization, Role

User = get_user_model()
LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
TESTER = "185.100.7.10"
NEIGHBOUR = "185.100.7.11"
STRANGER = "185.100.8.10"
DATACENTER = "3.5.140.10"
LOGIN = "/accounts/login/"
PAYLOAD = LOGIN + "?q=1%27%20union%20select%201"


def _allow(network=TESTER, label="Pentest şirkəti", **extra):
    rule = IpAllowRule.objects.create(network=network, label=label, **extra)
    allow.invalidate()
    return rule


def _get(path, ip=TESTER):
    return Client().get(path, REMOTE_ADDR=ip)


class ValidationTests(TestCase):
    def test_accepts_and_normalizes(self):
        for raw, expected in {
            f" {TESTER} ": TESTER,
            "185.100.7.77/28": "185.100.7.64/28",
            "185.100.7.0/24": "185.100.7.0/24",
            "2001:DB8::1": "2001:db8::1",
            "2001:db8:1:2::5/64": "2001:db8:1:2::/64",
            f"::ffff:{TESTER}": TESTER,
            "10.0.3.7": "10.0.3.7",
        }.items():
            with self.subTest(raw=raw):
                self.assertEqual(allow.validate_target(raw), expected)

    def test_refuses_invalid_protected_and_wide(self):
        bad = ("", "abc", "185.100.7.0/23", "0.0.0.0/0", "2001:db8::/63", "::/0", "127.0.0.1", "::1", "172.18.0.4")
        bad += ("169.254.1.1", "0.0.0.0", "224.0.0.1", "255.255.255.255", "fe80::1", "ff02::1", "::ffff:127.0.0.1")
        bad += ("2001:db8::1%`}", "185.100.7.10`", '185.100.7.10"')
        for raw in bad:
            with self.subTest(raw=raw), self.assertRaises(allow.BlockRuleError):
                allow.validate_target(raw)

    def test_durations(self):
        now = timezone.now()
        self.assertIsNone(allow.expires_for("permanent"))
        for raw, days in {"1d": 1, "": 7, "7d": 7, "30d": 30}.items():
            self.assertAlmostEqual((allow.expires_for(raw) - now).total_seconds(), days * 86400, delta=5)
        with self.assertRaises(allow.BlockRuleError):
            allow.expires_for("1y")


@override_settings(CACHES=LOCMEM, ATTACK_SHIELD_ENABLED=True, ATTACK_SHIELD_BLOCK_THRESHOLD=6)
class ExemptionTests(TestCase):
    def setUp(self):
        cache.clear()

    def test_scanner_is_not_blocked_but_neighbour_is(self):
        _allow()
        for ip in (TESTER, NEIGHBOUR):
            for path in ("/wp-login.php", "/.env", "/.git/config"):
                self.assertIn(_get(path, ip).status_code, (404, 403))
        self.assertEqual(_get("/wp-login.php").status_code, 404)  # kəşfiyyat yolu icazəliyə də 404-dür
        self.assertIsNone(blocklist.get_block(TESTER))
        self.assertNotEqual(_get(LOGIN).status_code, 403)
        self.assertEqual(_get(LOGIN, NEIGHBOUR).status_code, 403)

    def test_all_signals_and_datacenter_first_strike(self):
        with mock.patch("apps.monitoring.shield.datacenter.first_strike_provider", return_value="AWS"):
            _allow(DATACENTER)
            for signal in ("probe", "payload", "decoy_login", "scan_404_flood", "credential_spray"):
                self.assertIsNone(blocklist.add_strike(DATACENTER, signal), signal)
            self.assertIsNotNone(blocklist.add_strike(STRANGER, "credential_spray"))
        self.assertIsNone(blocklist.block_ip(DATACENTER, reason="t"))

    def test_manual_network_block_does_not_apply(self):
        IpBlockRule.objects.create(network="185.100.0.0/16", reason="geniş")
        manual.invalidate()
        self.assertEqual(_get(LOGIN).status_code, 403)
        _allow("185.100.7.8/29")
        self.assertNotEqual(_get(LOGIN).status_code, 403)
        self.assertFalse(allow.is_effectively_blocked(TESTER))
        self.assertEqual(_get(LOGIN, STRANGER).status_code, 403)

    def _ws_codes(self, ip):
        sent, reached = [], []

        async def inner(scope, receive, send):
            reached.append(True)

        async def receive():
            return {"type": "websocket.connect"}

        async def send(message):
            sent.append(message.get("code"))

        scope = {"type": "websocket", "path": "/ws/x/", "headers": [], "client": (ip, 1), "session": {}, "user": None}
        async_to_sync(ws_gate.WebSocketAccessGate(inner))(scope, receive, send)
        return sent, bool(reached)

    def test_websocket_gate(self):
        IpBlockRule.objects.create(network="185.100.0.0/16", reason="geniş")
        manual.invalidate()
        _allow()
        # Qapı ayrıca thread-də işləyir (testin tranzaksiyasını görmür) — qaydalar keşdən oxunsun.
        manual.match(TESTER)
        allow.match(TESTER)
        self.assertEqual(self._ws_codes(TESTER), ([], True))
        self.assertEqual(self._ws_codes(STRANGER), ([ws_gate.WS_CLOSE_IP_BLOCKED], False))

    def test_expired_and_revoked_rules_stop_working(self):
        blocklist.block_ip(TESTER, reason="skan")
        rule = _allow(expires_at=timezone.now() + timedelta(hours=1))
        self.assertIsNone(blocked_reason(TESTER))
        # Keş köhnəlməsə də müddət vaxtında bitir.
        with mock.patch.object(allow.time, "time", return_value=time.time() + 3700):
            self.assertIsNone(allow.match(TESTER))
        rule.revoked_at = timezone.now()
        rule.save()
        allow.invalidate()
        self.assertEqual(blocked_reason(TESTER)[0], "auto")

    def test_revoke_clears_the_cache_again_after_commit(self):
        _allow()
        self.assertIsNotNone(allow.match(TESTER))
        with self.captureOnCommitCallbacks(execute=True):
            stale = cache.get(allow._RULES_KEY)
            IpAllowRule.objects.update(revoked_at=timezone.now())
            allow.invalidate()
            cache.set(allow._RULES_KEY, stale, 60)  # paralel proses commit-dən əvvəl köhnəni qaytarıb
        self.assertIsNone(allow.match(TESTER))

    def test_unreadable_rules_mean_nobody_is_allowed(self):
        _allow()
        with mock.patch.object(allow, "_load", side_effect=RuntimeError("db")):
            self.assertIsNone(allow.match(TESTER))
            _get("/wp-login.php")
            _get("/.env")
        self.assertIsNotNone(blocklist.get_block(TESTER))

    def test_login_lockout_is_untouched(self):
        """İcazə giriş limitlərinə toxunmur: icazəli və adi ünvan eyni cəhddə eyni cavabı alır."""
        User.objects.create_user("ipa_victim", "ipa_victim@test.az", "Duzgun-parol-1")
        _allow()

        def attempts(ip):
            cache.clear()
            codes = []
            for _ in range(25):
                response = Client().post(
                    reverse("accounts:staff_login"), {"username": "ipa_victim", "password": "x"}, REMOTE_ADDR=ip
                )
                codes.append((response.status_code, "form" in (response.context or {})))
            return codes

        self.assertEqual(attempts(TESTER), attempts(STRANGER))


@override_settings(CACHES=LOCMEM, ATTACK_SHIELD_ENABLED=True, ATTACK_SHIELD_404_THRESHOLD=5)
class TrackingTests(TestCase):
    def setUp(self):
        cache.clear()

    def _event(self, event_type, ip=TESTER):
        return SecurityEvent.objects.get(event_type=event_type, ip_address=ip)

    def test_probe_and_payload_events_are_marked(self):
        _allow(label="Pentest şirkəti")
        _get("/wp-login.php")
        _get(PAYLOAD)
        for event_type in ("attack_probe", "attack_payload"):
            self.assertTrue(self._event(event_type).message.endswith("[İcazəli IP: Pentest şirkəti]"))
        _get("/wp-login.php", STRANGER)
        self.assertNotIn("İcazəli", self._event("attack_probe", STRANGER).message)

    def test_flood_of_probes_is_counted_without_a_write_per_request(self):
        _allow()
        with mock.patch("apps.monitoring.security.record_security_event", wraps=record_security_event) as record:
            for _ in range(30):
                _get("/wp-login.php")
        self.assertEqual(record.call_count, 1)
        event = self._event("attack_probe")
        self.assertEqual(event.count, 1)
        pair = (TESTER, "attack_probe")
        self.assertEqual(allow.pending_hits([pair]), {pair: 29})
        cache.delete(f"{allow._pending_key(*pair)}:gate")  # RECORD_INTERVAL keçdi
        _get("/.env")
        event.refresh_from_db()
        self.assertEqual(event.count, 31)
        self.assertEqual(allow.pending_hits([pair]), {})

    @override_settings(ATTACK_SHIELD_ALLOWLIST=[TESTER])
    def test_404_flood_is_recorded_even_for_shield_exempt_address(self):
        for _ in range(6):
            _get("/yoxdur-belə-səhifə/")
        self.assertFalse(SecurityEvent.objects.filter(event_type="scan_404_flood").exists())
        _allow()
        for _ in range(6):
            _get("/yoxdur-belə-səhifə/")
        self.assertIn("İcazəli IP", self._event("scan_404_flood").message)
        self.assertIsNone(blocklist.get_block(TESTER))

    def test_password_spray_is_recorded_without_a_block(self):
        _allow()
        for index in range(SPRAY_THRESHOLD):
            Client().post(
                reverse("accounts:staff_login"), {"username": f"ad{index}", "password": "x"}, REMOTE_ADDR=TESTER
            )
        self.assertIn("İcazəli IP", self._event("credential_spray").message)
        self.assertIsNone(blocklist.get_block(TESTER))

    def test_event_before_and_after_allowing_are_separate_rows(self):
        record_security_event(event_type="attack_probe", ip_address=TESTER, message="əvvəl")
        _allow(label="X" * 300)
        record_security_event(event_type="attack_probe", ip_address=TESTER, message="y" * 600)
        messages = (
            SecurityEvent.objects.filter(event_type="attack_probe").order_by("pk").values_list("message", flat=True)
        )
        self.assertEqual(messages[0], "əvvəl")
        self.assertEqual(len(messages[1]), 500)
        self.assertTrue(messages[1].endswith("X]"))

    def test_account_behind_allowed_ip_is_not_linked_to_blocks(self):
        user = User.objects.create_user("ipa_tester", "ipa_tester@test.az", "Pass123!x")
        AuditLog.objects.create(user=user, action="login", ip_address=TESTER)
        for _ in range(5):
            SecurityEvent.objects.create(event_type="ip_blocked", severity="high", ip_address=TESTER)
        since = timezone.now() - timedelta(days=7)
        self.assertEqual(repeat_block.linked_blocks(user.pk, since), (5, [TESTER]))
        self.assertEqual(link_users([TESTER], since), {TESTER: user.pk})
        _allow()
        self.assertEqual(repeat_block.linked_blocks(user.pk, since), (0, []))
        self.assertEqual(link_users([TESTER], since), {})
        self.assertIsNone(repeat_block.check_ip(TESTER))
        with (
            mock.patch("apps.monitoring.tasks.repeat_block_warning_task.delay") as delay,
            self.captureOnCommitCallbacks(execute=True),
        ):
            repeat_block.queue_check(TESTER)
        delay.assert_not_called()


def _line(ip=TESTER, request="GET /jurnal/ HTTP/1.1", status=200, user="-"):
    return f'{ip} peer={ip} - {user} [23/Dec/2026:10:00:00 +0400] "{request}" {status} 512 "-" "sqlmap/1.8" req_id=- rt=0.01'


@override_settings(CACHES=LOCMEM, ATTACK_SHIELD_ENABLED=True)
class ApiTests(TestCase):
    def setUp(self):
        cache.clear()
        self.admin = User.objects.create_superuser("ipa_admin", "ipa_admin@test.az", "Pass123!x")
        self.org = Organization.objects.create(name="IPA", slug="ipa", org_type="university", owner=self.admin)
        self.client = Client(REMOTE_ADDR="185.1.1.1")
        self.client.force_login(self.admin)
        self.list_url = reverse("monitoring:ip_allow_list")
        self.create_url = reverse("monitoring:ip_allow_create")

    def _member(self, username, role_name):
        user = User.objects.create_user(username, f"{username}@test.az", "Pass123!x")
        role, _ = Role.objects.get_or_create(
            organization=self.org, name=role_name, defaults={"display_name": role_name, "level": 50}
        )
        Membership.objects.create(user=user, organization=self.org, role=role, is_active=True, is_primary=True)
        client = Client(REMOTE_ADDR="185.1.1.1")
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return user, client

    def _create(self, client=None, **fields):
        data = {"target": TESTER, "label": "Pentest şirkəti", "duration": "7d", **fields}
        return (client or self.client).post(self.create_url, data)

    def _activity(self, rule, range_key="24h", client=None):
        url = reverse("monitoring:ip_allow_activity", args=[rule.pk])
        return (client or self.client).get(url, {"range": range_key})

    def test_create_lifts_block_lists_revokes_and_audits(self):
        blocklist.block_ip(TESTER, reason="skan")
        blocklist.block_ip(STRANGER, reason="skan")
        response = self._create()
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["data"]["lifted"], [TESTER])
        self.assertIsNone(blocklist.get_block(TESTER))
        self.assertIsNotNone(blocklist.get_block(STRANGER))
        rule = IpAllowRule.objects.get()
        self.assertEqual((rule.network, rule.created_by), (TESTER, self.admin))
        self.assertAlmostEqual((rule.expires_at - timezone.now()).days, 6, delta=1)
        self.assertEqual(self._create().status_code, 409)

        SecurityEvent.objects.create(event_type="attack_probe", ip_address=TESTER)
        row = self.client.get(self.list_url).json()["data"]["items"][0]
        self.assertEqual((row["network"], row["label"], row["created_by"]), (TESTER, "Pentest şirkəti", "ipa_admin"))
        self.assertIsNotNone(row["last_event"])

        revoke = reverse("monitoring:ip_allow_revoke", args=[rule.pk])
        self.assertEqual(self.client.post(revoke).status_code, 200)
        self.assertEqual(self.client.post(revoke).status_code, 404)
        rule.refresh_from_db()
        self.assertEqual(rule.revoked_by, self.admin)
        self.assertIsNone(allow.match(TESTER))
        data = self.client.get(self.list_url).json()["data"]
        self.assertEqual(([], [rule.pk]), (data["items"], [item["id"] for item in data["history"]]))

        audit = AuditLog.objects.filter(resource_type="monitoring.ip_allow", resource_id=str(rule.pk), user=self.admin)
        self.assertEqual(sorted(audit.values_list("action", flat=True)), ["create", "update"])
        messages = list(SecurityEvent.objects.filter(event_type="ip_allow_change").values_list("message", flat=True))
        self.assertEqual(len(messages), 2)
        self.assertTrue(all(TESTER in message for message in messages))

    def test_network_rule_lifts_every_covered_block(self):
        for ip in (TESTER, NEIGHBOUR, STRANGER):
            blocklist.block_ip(ip, reason="skan")
        lifted = self._create(target="185.100.7.0/24").json()["data"]["lifted"]
        self.assertEqual(sorted(lifted), [TESTER, NEIGHBOUR])

    def test_bad_input_is_refused(self):
        for fields in ({"target": "185.0.0.0/8"}, {"target": "x"}, {"label": " a "}, {"duration": "10y"}):
            with self.subTest(fields=fields):
                response = self._create(**fields)
                self.assertEqual(response.status_code, 400)
                self.assertTrue(response.json()["detail"])
        self.assertFalse(IpAllowRule.objects.exists())

    def test_manual_block_of_allowed_address_is_refused(self):
        _allow("185.100.7.0/28")
        url = reverse("monitoring:ip_block_create")
        for target in (TESTER, "185.100.7.0/28", "185.100.7.8/29"):
            response = self.client.post(url, {"target": target, "duration": "1h", "reason": "skan"})
            self.assertEqual(response.status_code, 400, target)
            self.assertIn("icazəli IP-lər", response.json()["detail"])
        with self.assertRaises(CommandError):
            call_command("security_shield", "block", TESTER, "--reason", "skan", stdout=StringIO())
        self.assertFalse(IpBlockRule.objects.exists())
        # Daha geniş şəbəkə bloklana bilər — icazəli ünvan yenə açıqdır.
        wide = self.client.post(url, {"target": "185.100.0.0/16", "duration": "1h", "reason": "skan"})
        self.assertEqual(wide.status_code, 200, wide.content)
        self.assertIsNone(blocked_reason(TESTER))
        self.assertIsNotNone(blocked_reason(STRANGER))

    def test_only_managers_have_access(self):
        rule = _allow()
        urls = [self.list_url, reverse("monitoring:ip_allow_activity", args=[rule.pk])]
        posts = [self.create_url, reverse("monitoring:ip_allow_revoke", args=[rule.pk])]
        for client, expected in [(Client(), 401)] + [
            (self._member(f"ipa_{role}", role)[1], 403) for role in ("teacher", "rim_support", "student")
        ]:
            for url in urls:
                self.assertEqual(client.get(url).status_code, expected, url)
            for url in posts:
                data = {"target": STRANGER, "label": "özüm", "duration": "7d"}
                self.assertEqual(client.post(url, data).status_code, expected, url)
        rule.refresh_from_db()
        self.assertIsNone(rule.revoked_at)
        self.assertEqual(IpAllowRule.objects.count(), 1)
        self.assertEqual(self.client.get(self.create_url).status_code, 405)

    def test_rim_head_manages_and_sees_the_card(self):
        user, client = self._member("ipa_rim", "ikt_rehber")
        self.assertEqual(self._create(client).status_code, 200)
        self.assertEqual(IpAllowRule.objects.get().created_by, user)
        html = client.get(reverse("accounts:profile") + "?section=ip-blocks").content.decode()
        for expected in ('id="ipa-form"', 'id="ipa-activity"', 'id="ipa-i18n"', "accounts/js/monitoring/ip_allow.js"):
            self.assertIn(expected, html)

    def _loki(self, lines, totals):
        now = time.time_ns()
        values = [[str(now - index * 1_000_000_000), line] for index, line in enumerate(lines)]
        client = mock.Mock()
        client.query_range.return_value = [{"stream": {}, "values": values}]
        client.instant.return_value = totals
        return client

    def test_activity_requests_events_and_accounts(self):
        rule = _allow("185.100.7.0/28")
        AuditLog.objects.create(user=self.admin, action="login", ip_address=TESTER)
        # Jurnal append-only-dir — köhnə sətir saatla yaradılır, sonradan dəyişdirilmir.
        with mock.patch("django.utils.timezone.now", return_value=timezone.now() - timedelta(days=3)):
            AuditLog.objects.create(user=self.admin, action="login", ip_address=NEIGHBOUR)
        for _ in range(3):
            _get("/wp-login.php")
        loki = self._loki(
            [
                _line(request="GET /search/?token=gizli123&username=aysel HTTP/1.1", status=404),
                _line(request="POST /accounts/reset/MTI/abc-def/ HTTP/1.1", user="x [y] z", status=302),
                _line(ip="185.100.99.1"),  # başqa ünvan — Loki filtri buraxsa da göstərilmir
                "qarışıq sətir",
            ],
            [
                {"metric": {"status": "200"}, "value": [0, "90"]},
                {"metric": {"status": "404"}, "value": [0, "8"]},
                {"metric": {"status": "500"}, "value": [0, "2"]},
            ],
        )
        with mock.patch.object(ip_allow_activity, "LokiClient", return_value=loki):
            response = self._activity(rule, "1h")
        self.assertEqual(response.status_code, 200, response.content)
        data = response.json()["data"]
        requests = data["requests"]
        self.assertEqual((requests["status"], requests["total"], requests["errors"]), ("ok", 100, 10))
        self.assertEqual([(row["method"], row["status"]) for row in requests["items"]], [("GET", 404), ("POST", 302)])
        for secret in ("gizli123", "aysel", "abc-def"):
            self.assertNotIn(secret, response.content.decode())
        self.assertTrue(requests["items"][0]["path"].startswith("/search/?token=***"))
        self.assertIn("[3600s]", loki.instant.call_args.args[0])
        probe = next(row for row in data["events"] if "Kəşfiyyat" in row["type"])
        self.assertEqual(probe["hits"], 3)  # 1 yazılmış + 2 hələ keşdə
        self.assertEqual((data["accounts"]["logins"], data["accounts"]["items"][0]["username"]), (1, "ipa_admin"))
        self.assertEqual(data["rule"]["network"], "185.100.7.0/28")

    def test_activity_says_when_loki_is_unavailable(self):
        rule = _allow()
        _get("/wp-login.php")
        with mock.patch("apps.monitoring.clients.requests.get", side_effect=OSError("down")):
            data = self._activity(rule).json()["data"]
        self.assertEqual((data["requests"]["status"], data["requests"]["total"]), ("degraded", None))
        self.assertTrue(data["events"])
        loki = self._loki([_line()], None)  # siyahı gəldi, say gəlmədi
        with mock.patch.object(ip_allow_activity, "LokiClient", return_value=loki):
            data = self._activity(rule).json()["data"]
        self.assertEqual((data["requests"]["status"], data["requests"]["total"]), ("ok", None))
        self.assertEqual(len(data["requests"]["items"]), 1)

    def test_activity_while_monitoring_is_paused(self):
        from apps.monitoring.switches import REASON_DISABLED, MonitoringGate

        rule = _allow()
        gate = MonitoringGate(active=False, reason=REASON_DISABLED, load1=None, threshold=0)
        with (
            mock.patch.object(ip_allow_activity, "current_gate", return_value=gate),
            mock.patch.object(ip_allow_activity, "LokiClient") as loki,
        ):
            data = self._activity(rule).json()["data"]
        loki.assert_not_called()
        self.assertEqual(data["requests"]["status"], "paused")
        self.assertTrue(data["requests"]["message"])

    def test_rim_head_does_not_see_foreign_accounts(self):
        outsider = User.objects.create_user("ipa_yad", "ipa_yad@test.az", "Pass123!x")
        AuditLog.objects.create(user=outsider, action="login", ip_address=TESTER)
        other = Organization.objects.create(name="IPA2", slug="ipa2", org_type="university", owner=self.admin)
        SecurityEvent.objects.create(event_type="attack_probe", ip_address=TESTER, organization=other, message="yad")
        _user, client = self._member("ipa_rim2", "ikt_rehber")
        with mock.patch.object(ip_allow_activity, "LokiClient", return_value=self._loki([], [])):
            data = self._activity(_allow(), client=client).json()["data"]
        self.assertEqual((data["accounts"]["items"], data["accounts"]["hidden"]), ([], 1))
        self.assertEqual(data["events"], [])
        self.assertEqual((data["requests"]["total"], data["requests"]["errors"]), (0, 0))


class SelectorTests(TestCase):
    def test_exact_and_network_selectors(self):
        single = ip_allow_activity.build_selector(TESTER)
        self.assertIn(f'|= "{TESTER} peer="', single)
        self.assertTrue(single.endswith(f'| addr = ip("{TESTER}")'))
        network = ip_allow_activity.build_selector("185.100.7.64/28")
        self.assertIn('|= "185.100.7."', network)
        self.assertTrue(network.endswith('| addr = ip("185.100.7.64/28")'))
        self.assertIn('|= "2001:"', ip_allow_activity.build_selector("2001:db8:1:2::/64"))

    def test_stored_text_never_reaches_the_query(self):
        evil = ('185.1.1.1"} |= "x', "2001:db8::1%`} or {job=`docker", '2001:db8::1%")', "185.1.1.1`", "{}")
        for raw in evil:
            with self.subTest(raw=raw), self.assertRaises(allow.BlockRuleError):
                ip_allow_activity.build_selector(raw)
