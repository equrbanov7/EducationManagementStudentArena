"""Data mərkəzi IP-si ilk şübhəli hadisədə bloklanır (sahib 2026-12-22) — ``apps/monitoring/shield/datacenter.py``."""

import ipaddress
import json
import random
import tempfile
from dataclasses import replace
from io import StringIO
from pathlib import Path
from unittest import mock

from django.apps import apps
from django.core.cache import cache
from django.core.management import call_command
from django.test import Client, SimpleTestCase, TestCase, override_settings
from django.urls import reverse

from apps.monitoring.models import SecurityEvent
from apps.monitoring.shield import blocklist, datacenter, datacenter_sources, manual
from apps.monitoring.shield.login_watch import SPRAY_THRESHOLD
from core import runtime_settings
from core.runtime_settings_shield_datacenter import KEY_ENABLED

LOCMEM_CACHE = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "dc-shield"}}
DC_IP = "34.80.1.10"  # fiksturda «Google Cloud»
DC_AZURE = "20.42.0.7"  # fiksturda «Microsoft Azure» (GitHub-hosted runner kimi)
DC_V6 = "2600:1f18::10"  # fiksturda «AWS»
RESIDENTIAL = "185.100.1.10"
FIXTURE = (
    "# test fiksturu\n"
    "34.80.0.0/16\tGoogle Cloud\n"
    "20.42.0.0/16\tMicrosoft Azure\n"
    "3.5.140.0/22\tAWS\n"
    "2600:1f18::/32\tAWS\n"
    "pozuq sətir\n"
)


def _fixture_file() -> str:
    handle = tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False, encoding="utf-8")
    handle.write(FIXTURE)
    handle.close()
    return handle.name


FIXTURE_FILE = _fixture_file()


class _CountingStarts:
    """``bisect`` üçün ardıcıllıq: neçə elementin oxunduğunu sayır."""

    def __init__(self, values):
        self.values, self.reads = values, 0

    def __len__(self):
        return len(self.values)

    def __getitem__(self, index):
        self.reads += 1
        return self.values[index]


class LookupTests(SimpleTestCase):
    def _table(self, lines):
        return datacenter.build_table(datacenter.parse_lines(lines))

    def test_ipv4_edges(self):
        table = self._table(["3.5.140.0/22\tAWS", "35.190.0.0/17\tGoogle Cloud"])
        cases = {
            "3.5.139.255": None,
            "3.5.140.0": "AWS",
            "3.5.143.255": "AWS",
            "3.5.144.0": None,
            "35.190.0.0": "Google Cloud",
            "35.190.127.255": "Google Cloud",
            "35.190.128.0": None,
            "0.0.0.0": None,
            "255.255.255.255": None,
        }
        for ip, expected in cases.items():
            with self.subTest(ip=ip):
                self.assertEqual(table.lookup(ipaddress.ip_address(ip)), expected)

    def test_ipv6_edges_and_families_do_not_mix(self):
        table = self._table(["2600:1f18::/32\tAWS", "3.5.140.0/22\tAWS"])
        self.assertEqual(table.lookup(ipaddress.ip_address("2600:1f18::")), "AWS")
        self.assertEqual(table.lookup(ipaddress.ip_address("2600:1f18:ffff:ffff:ffff:ffff:ffff:ffff")), "AWS")
        self.assertIsNone(table.lookup(ipaddress.ip_address("2600:1f17:ffff:ffff:ffff:ffff:ffff:ffff")))
        self.assertIsNone(table.lookup(ipaddress.ip_address("2600:1f19::")))
        # IPv6 ədədi IPv4 intervalına düşmür (ayrı massivlər).
        self.assertIsNone(table.lookup(ipaddress.ip_address("::305:8c00")))

    def test_overlaps_nested_and_adjacent(self):
        table = self._table(["3.0.0.0/8\tAWS", "3.5.0.0/16\tBaşqa", "3.4.0.0/16\tAWS", "4.0.0.0/8\tAWS"])
        self.assertEqual(table.lookup(ipaddress.ip_address("3.5.0.1")), "AWS")  # ilk gələn provayder qalır
        self.assertEqual(table.lookup(ipaddress.ip_address("3.200.0.1")), "AWS")  # iç-içə intervaldan SONRA
        self.assertEqual(table.lookup(ipaddress.ip_address("4.0.0.1")), "AWS")
        self.assertEqual(len(table.v4.starts), 1)  # 3/8 + 4/8 qonşu, eyni provayder → bir interval

    def test_provider_for_inputs(self):
        with override_settings(ATTACK_SHIELD_DATACENTER_FILE=FIXTURE_FILE):
            datacenter.cache_clear()
            self.assertEqual(datacenter.provider_for(DC_IP), "Google Cloud")
            self.assertEqual(datacenter.provider_for(DC_V6), "AWS")
            self.assertEqual(datacenter.provider_for("::ffff:34.80.1.10"), "Google Cloud")
            self.assertEqual(datacenter.provider_for(f" {DC_IP} "), "Google Cloud")
            for value in (RESIDENTIAL, "10.0.0.5", "127.0.0.1", "::1", "", None, "salam", "34.80.1"):
                with self.subTest(value=value):
                    self.assertIsNone(datacenter.provider_for(value))
        datacenter.cache_clear()

    def test_missing_file_fails_open(self):
        with override_settings(ATTACK_SHIELD_DATACENTER_FILE="/yoxdur/datacenter.txt"):
            datacenter.cache_clear()
            self.assertIsNone(datacenter.provider_for(DC_IP))
        datacenter.cache_clear()

    def test_shipped_dataset_loads_and_excludes_proxies_and_crawlers(self):
        datacenter.cache_clear()
        table = datacenter.table()
        self.assertGreater(len(table), 3000)
        providers = set(table.v4.providers) | set(table.v6.providers)
        for name in ("AWS", "Google Cloud", "Microsoft Azure", "Oracle Cloud", "DigitalOcean", "Hetzner", "OVH"):
            self.assertIn(name, providers)
        self.assertTrue(table.v6.starts)
        # Cloudflare (1.1.1.1, 104.16/13), Googlebot (66.249.64/19), Google DNS — DAXİL DEYİL.
        for ip in ("1.1.1.1", "104.16.0.1", "66.249.66.1", "8.8.8.8"):
            with self.subTest(ip=ip):
                self.assertIsNone(datacenter.provider_for(ip))

    def test_lookup_of_10k_ips_is_fast(self):
        """Sürət saatla yox, müqayisə sayı ilə ölçülür: CI-da coverage 1 saniyəlik həddi təsadüfən aşırdı."""
        datacenter.cache_clear()
        real = datacenter.table()
        v4, v6 = _CountingStarts(real.v4.starts), _CountingStarts(real.v6.starts)
        counted = datacenter.RangeTable(v4=replace(real.v4, starts=v4), v6=replace(real.v6, starts=v6))
        rng = random.Random(20261222)
        ips = [str(ipaddress.IPv4Address(rng.getrandbits(32))) for _ in range(9000)]
        ips += [str(ipaddress.IPv6Address((0x2600 << 112) | rng.getrandbits(112))) for _ in range(1000)]
        with mock.patch.object(datacenter, "table", return_value=counted):
            for ip in ips:
                before = v4.reads + v6.reads
                datacenter.provider_for(ip)
                # O(log n): ~4000 diapazonda ən çox 12-13 müqayisə; xətti axtarış minlərlə olardı.
                self.assertLessEqual(v4.reads + v6.reads - before, max(len(v4), len(v6)).bit_length(), ip)
        self.assertGreater(v4.reads, 0)
        self.assertGreater(v6.reads, 0)

    def test_table_is_read_from_disk_once(self):
        datacenter.cache_clear()
        for ip in ("34.80.1.10", "20.42.0.7", "185.100.1.10"):
            datacenter.provider_for(ip)
        self.assertEqual(datacenter._table_for.cache_info().misses, 1)


@override_settings(
    CACHES=LOCMEM_CACHE,
    ATTACK_SHIELD_ENABLED=True,
    ATTACK_SHIELD_BLOCK_THRESHOLD=6,
    ATTACK_SHIELD_DATACENTER_ENABLED=True,
    ATTACK_SHIELD_DATACENTER_FILE=FIXTURE_FILE,
)
class DatacenterFirstStrikeTests(TestCase):
    def setUp(self):
        cache.clear()
        manual.invalidate()
        runtime_settings.invalidate()
        datacenter.cache_clear()

    def tearDown(self):
        datacenter.cache_clear()
        runtime_settings.invalidate()

    def _get(self, path, ip=DC_IP, **extra):
        return Client().get(path, REMOTE_ADDR=ip, **extra)

    def test_datacenter_ip_one_probe_blocks_immediately_with_provider(self):
        self.assertEqual(self._get("/wp-login.php").status_code, 404)
        block = blocklist.get_block(DC_IP)
        self.assertIsNotNone(block)
        self.assertEqual(block.level, 1)
        self.assertEqual(int(block.until - block.blocked_at), 900)  # mövcud pilləli müddət
        self.assertIn("Google Cloud", block.reason)
        event = SecurityEvent.objects.get(event_type="ip_blocked", ip_address=DC_IP)
        self.assertIn("data mərkəzi IP-si (Google Cloud)", event.message)
        self.assertEqual(self._get("/accounts/login/").status_code, 403)

    def test_ipv6_datacenter_probe_blocks(self):
        self._get("/.env", ip=DC_V6)
        self.assertIn("AWS", blocklist.get_block(DC_V6).reason)

    def test_repeat_uses_existing_escalation(self):
        self._get("/wp-login.php")
        cache.delete(blocklist._key("block", DC_IP))  # birinci blokun müddəti bitdi
        self._get("/.env")
        block = blocklist.get_block(DC_IP)
        self.assertEqual(block.level, 2)
        self.assertEqual(int(block.until - block.blocked_at), 3600)

    def test_residential_ip_one_probe_keeps_old_scoring(self):
        self._get("/wp-login.php", ip=RESIDENTIAL)
        self.assertIsNone(blocklist.get_block(RESIDENTIAL))
        self._get("/.env", ip=RESIDENTIAL)  # 3 + 3 = 6 xal → köhnə qayda ilə blok
        self.assertNotIn("data mərkəzi", blocklist.get_block(RESIDENTIAL).reason)

    def test_datacenter_ip_normal_requests_are_not_blocked(self):
        for path in ("/", "/accounts/login/", "/accounts/login/?next=/jurnal/", "/yoxdur-sehife/", "/static/x.js"):
            self.assertNotEqual(self._get(path).status_code, 403)
        self.assertIsNone(blocklist.get_block(DC_IP))
        self.assertFalse(SecurityEvent.objects.filter(ip_address=DC_IP).exists())

    def test_anonymous_payload_blocks_but_session_payload_does_not(self):
        client = Client()
        for _ in range(3):
            client.cookies["sessionid"] = "x"
            client.get("/accounts/login/?q=1%27%20union%20select%201", REMOTE_ADDR=DC_IP)
        self.assertIsNone(blocklist.get_block(DC_IP))
        self.assertTrue(SecurityEvent.objects.filter(event_type="attack_payload", ip_address=DC_IP).exists())
        response = self._get("/accounts/login/?q=1%27%20union%20select%201")
        self.assertEqual(response.status_code, 403)
        self.assertIsNotNone(blocklist.get_block(DC_IP))

    @override_settings(ATTACK_SHIELD_404_THRESHOLD=3)
    def test_404_flood_blocks_at_first_flood_event_only(self):
        self._get("/yoxdur-1/")
        self._get("/yoxdur-2/")
        self.assertIsNone(blocklist.get_block(DC_IP))
        self._get("/yoxdur-3/")
        self.assertIn("404 seli", blocklist.get_block(DC_IP).reason)

    def test_health_path_from_github_runner_range_is_never_inspected(self):
        # uptime-external.yml GitHub-hosted runner-dən (Azure) yalnız /ping/ açır.
        for _ in range(3):
            self.assertEqual(self._get("/ping/", ip=DC_AZURE).status_code, 200)
        self.assertFalse(SecurityEvent.objects.filter(ip_address=DC_AZURE).exists())
        blocklist.block_ip(DC_AZURE, reason="t")
        self.assertEqual(self._get("/ping/", ip=DC_AZURE).status_code, 200)

    @override_settings(INTERNAL_NETWORKS=["34.80.6.0/24"], ATTACK_SHIELD_ALLOWLIST=["34.80.5.0/24"])
    def test_internal_allowlist_and_private_never_blocked(self):
        for ip in ("34.80.6.6", "34.80.5.5", "10.0.0.5", "127.0.0.1"):
            with self.subTest(ip=ip):
                self._get("/wp-login.php", ip=ip)
                self._get("/.env", ip=ip)
                self.assertIsNone(blocklist.is_blocked(ip))
                self.assertIsNone(blocklist.get_block(ip))
        self.assertTrue(SecurityEvent.objects.filter(event_type="attack_probe", ip_address="34.80.5.5").exists())

    @override_settings(ATTACK_SHIELD_DATACENTER_ENABLED=False)
    def test_env_switch_off_restores_old_scoring(self):
        self._get("/wp-login.php")
        self.assertIsNone(blocklist.get_block(DC_IP))

    @override_settings(RUNTIME_SETTINGS_ENABLED=True)
    def test_runtime_switch_off_restores_old_scoring(self):
        apps.get_model("accounts", "RuntimeSetting").objects.update_or_create(
            key=KEY_ENABLED, defaults={"value": False}
        )
        runtime_settings.invalidate()
        self.assertFalse(datacenter.enabled())
        self._get("/wp-login.php")
        self.assertIsNone(blocklist.get_block(DC_IP))

    @override_settings(ATTACK_SHIELD_BLOCK_ENABLED=False)
    def test_auto_block_switch_off_wins(self):
        self._get("/wp-login.php")
        self.assertIsNone(blocklist.get_block(DC_IP))


@override_settings(
    CACHES=LOCMEM_CACHE,
    ATTACK_SHIELD_ENABLED=True,
    ATTACK_SHIELD_DATACENTER_ENABLED=True,
    ATTACK_SHIELD_DATACENTER_FILE=FIXTURE_FILE,
)
class DatacenterLoginTests(TestCase):
    def setUp(self):
        cache.clear()
        datacenter.cache_clear()
        self.url = reverse("accounts:staff_login")

    def tearDown(self):
        datacenter.cache_clear()

    def _fail(self, username, ip):
        Client().post(self.url, {"username": username, "password": "yanlis-parol"}, REMOTE_ADDR=ip)

    def test_decoy_login_from_datacenter_blocks_immediately(self):
        self._fail("admin", DC_IP)
        self.assertIn("Google Cloud", blocklist.get_block(DC_IP).reason)
        self.assertTrue(SecurityEvent.objects.filter(event_type="ip_blocked", ip_address=DC_IP).exists())

    def test_decoy_login_from_residential_only_strikes(self):
        self._fail("admin", RESIDENTIAL)
        self.assertIsNone(blocklist.get_block(RESIDENTIAL))

    def test_credential_spray_blocks_datacenter_only(self):
        for index in range(SPRAY_THRESHOLD):
            self._fail(f"tələbə{index}", DC_IP)
            self._fail(f"tələbə{index}", RESIDENTIAL)
        self.assertTrue(SecurityEvent.objects.filter(event_type="credential_spray", ip_address=DC_IP).exists())
        self.assertIn("parol çiləmə", blocklist.get_block(DC_IP).reason)
        self.assertIsNone(blocklist.get_block(RESIDENTIAL))


class SourceParserTests(SimpleTestCase):
    def test_aws(self):
        text = json.dumps(
            {
                "prefixes": [{"ip_prefix": "3.5.140.0/22"}, {"ip_prefix": "3.5.140.0/23"}, {"ip_prefix": "10.0.0.0/8"}],
                "ipv6_prefixes": [{"ipv6_prefix": "2600:1f18::/32"}],
            }
        )
        self.assertEqual(datacenter_sources.parse_aws(text), ["3.5.140.0/22", "2600:1f18::/32"])

    def test_google_cloud(self):
        text = json.dumps({"prefixes": [{"ipv4Prefix": "34.80.0.0/15"}, {"ipv6Prefix": "2600:1900::/35"}]})
        self.assertEqual(datacenter_sources.parse_google_cloud(text), ["34.80.0.0/15", "2600:1900::/35"])

    def test_azure_only_azurecloud_tag(self):
        text = json.dumps(
            {
                "values": [
                    {"name": "AzureFrontDoor.Frontend", "properties": {"addressPrefixes": ["13.107.0.0/16"]}},
                    {"name": "AzureCloud", "properties": {"addressPrefixes": ["20.42.0.0/16", "2603:1000::/24"]}},
                ]
            }
        )
        self.assertEqual(datacenter_sources.parse_azure(text), ["20.42.0.0/16", "2603:1000::/24"])
        html = '..."url":"https://download.microsoft.com/download/7/1/d/abc/ServiceTags_Public_20261214.json"...'
        self.assertTrue(datacenter_sources.azure_json_url(html).endswith("ServiceTags_Public_20261214.json"))
        self.assertIsNone(datacenter_sources.azure_json_url("<html></html>"))

    def test_oracle_geofeed_ripestat(self):
        oracle = json.dumps({"regions": [{"cidrs": [{"cidr": "129.146.0.0/21"}]}]})
        self.assertEqual(datacenter_sources.parse_oracle(oracle), ["129.146.0.0/21"])
        feed = "# şərh\n5.101.96.0/21,NL,NL-NH,Amsterdam,1098 XH\n2600:3c00::/32,US,US-TX,Richardson,\n\n"
        self.assertEqual(datacenter_sources.parse_geofeed(feed), ["5.101.96.0/21", "2600:3c00::/32"])
        ripe = json.dumps({"data": {"prefixes": [{"prefix": "5.9.0.0/16"}, {"prefix": "5.9.1.0/24"}]}})
        self.assertEqual(datacenter_sources.parse_ripestat(ripe), ["5.9.0.0/16"])

    def test_cloudflare_and_googlebot_are_not_sources(self):
        urls = " ".join(url for source in datacenter_sources.SOURCES for url in source.urls)
        self.assertNotIn("cloudflare", urls.lower())
        self.assertNotIn("goog.json", urls)
        self.assertNotIn("googlebot", urls.lower())


class RefreshCommandTests(SimpleTestCase):
    def _responses(self, url, timeout):
        if "amazonaws" in url:
            return json.dumps({"prefixes": [{"ip_prefix": "3.5.140.0/22"}], "ipv6_prefixes": []})
        if "gstatic" in url:
            raise OSError("şəbəkə yoxdur")
        return json.dumps({})  # qalanları boş → «alınmadı»

    def test_writes_file_and_keeps_previous_entries_of_failed_source(self):
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp) / "ranges.txt"
            output.write_text("34.80.0.0/16\tGoogle Cloud\n", encoding="utf-8")
            with mock.patch(
                "apps.monitoring.management.commands.refresh_datacenter_ranges.Command._get",
                side_effect=self._responses,
            ):
                call_command("refresh_datacenter_ranges", output=str(output), stdout=StringIO(), stderr=StringIO())
            entries = datacenter.parse_lines(output.read_text(encoding="utf-8").splitlines())
            self.assertIn((ipaddress.ip_network("3.5.140.0/22"), "AWS"), entries)
            self.assertIn((ipaddress.ip_network("34.80.0.0/16"), "Google Cloud"), entries)

    def test_dry_run_does_not_write(self):
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp) / "ranges.txt"
            with mock.patch(
                "apps.monitoring.management.commands.refresh_datacenter_ranges.Command._get",
                side_effect=self._responses,
            ):
                call_command(
                    "refresh_datacenter_ranges", output=str(output), dry_run=True, stdout=StringIO(), stderr=StringIO()
                )
            self.assertFalse(output.exists())
