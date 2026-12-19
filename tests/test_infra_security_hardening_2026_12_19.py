"""Sərtləşdirmə 2026-12-19 — compose / nginx / monitorinq hissəsi (docs/ops/SECURITY_HARDENING_2026_12_19.md).

Repo faylları oxunur (PyYAML / regex), Docker işlədilmir:

* nginx ikinci (təhlükəsizlik) access logu: «combined» formatı (CrowdSec/fail2ban parser-i), sorğu sətri yox, 444
  rədləri də yazılır; host qovluğu nginx-ə rw, crowdsec-ə ro mount olunur;
* CrowdSec yalnız aşkarlama: bouncer yox, port publish yox, LAN whitelist nginx `geo` daxili zonası ilə eyni;
* ClamAV: daxili clamd, pin-lənmiş image, tətbiq ondan ASILI DEYİL; app env açarları defoltda sönük;
* Prometheus: crowdsec scrape + yeni alertlər yalnız `core/security_metrics.py` EVENTS adlarını işlədir.
"""

from __future__ import annotations

import ast
import re
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[1]
COMPOSE = ROOT / "docker-compose.prod.yml"
NGINX = ROOT / "docker/nginx/nginx.conf"
ACQUIS = ROOT / "docker/crowdsec/acquis.yaml"
WHITELIST = ROOT / "docker/crowdsec/parsers/s02-enrich/emsarena-lan-whitelist.yaml"
PROMETHEUS = ROOT / "docker/prometheus/prometheus.yml"
ALERTS = ROOT / "docker/prometheus/alerts.yml"
METRICS = ROOT / "core/security_metrics.py"
DOC = ROOT / "docs/ops/SECURITY_HARDENING_2026_12_19.md"
RUNTIME = ("app", "celery_worker", "celery_worker_heavy", "celery_beat")
SECLOG_HOST = "${NGINX_SECLOG_DIR:-/var/log/emsarena-nginx}"
SECLOG_FILE = "/var/log/nginx-sec/access.log"
_DEFAULT_RE = re.compile(r"^\$\{[A-Z0-9_]+:-(?P<default>[^}]*)\}$")
# crowdsecurity/nginx-logs grok-unun (hub, s01-parse) Python ekvivalenti — yalnız bizim işlətdiyimiz hissə.
_GROK_NGINX = re.compile(
    r"^(?P<remote_addr>[0-9a-fA-F.:]+) - (?P<remote_user>[a-zA-Z0-9.@\-+_%]+ )?\[(?P<time_local>[^\]]+)\] "
    r'"(?P<verb>[A-Z]+) (?P<request>.*?) HTTP/(?P<http_version>[0-9.]+)" (?P<status>\d+) (?P<bytes>\d+) '
    r'"(?P<referer>[^"]*)" "(?P<ua>[^"]*)"'
)


def _read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def _services() -> dict:
    return yaml.safe_load(_read(COMPOSE))["services"]


def _default(value) -> str:
    match = _DEFAULT_RE.match(str(value).strip())
    assert match, f"`${{VAR:-default}}` formasında deyil: {value!r}"
    return match.group("default")


def _block(text: str, opener: str) -> str:
    start = text.index(opener)
    depth = 0
    for index in range(text.index("{", start), len(text)):
        if text[index] == "{":
            depth += 1
        elif text[index] == "}":
            depth -= 1
            if depth == 0:
                return text[start : index + 1]
    raise AssertionError(opener)


def _strip_comments(text: str) -> str:
    return re.sub(r"#[^\n]*", "", text)


def _main_server() -> str:
    text = _strip_comments(_read(NGINX))
    start = text.rindex("server {", 0, text.index("listen 443 ssl;"))
    return _block(text[start:], "server {")


def _security_events() -> set[str]:
    tree = ast.parse(_read(METRICS))
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign) and any(getattr(t, "id", None) == "EVENTS" for t in node.targets):
            return {elt.value for elt in ast.walk(node.value) if isinstance(elt, ast.Constant)}
    raise AssertionError("EVENTS tapılmadı")


def _rules() -> dict:
    groups = yaml.safe_load(_read(ALERTS))["groups"]
    return {rule["alert"]: rule for group in groups for rule in group["rules"] if "alert" in rule}


# ── App env ─────────────────────────────────────────────────────────────────


@pytest.mark.parametrize("service", RUNTIME)
def test_runtime_containers_get_totp_and_clamav_switches_with_safe_defaults(service):
    env = _services()[service]["environment"]
    assert _default(env["PRIVILEGED_OUTSIDE_TOTP_REQUIRED"]) == "True"
    assert _default(env["NETWORK_ZONE_SUPERADMIN_OUTSIDE_TOTP"]) == "True"
    # Sahib clamav sağlam olandan sonra açır; fail-closed ayrıca addımdır.
    assert _default(env["CLAMAV_ENABLED"]) == "false"
    assert _default(env["CLAMAV_FAIL_CLOSED"]) == "false"
    assert _default(env["CLAMAV_HOST"]) == "clamav"
    assert _default(env["CLAMAV_PORT"]) == "3310"


def test_nothing_depends_on_the_optional_security_sidecars():
    for name, svc in _services().items():
        deps = svc.get("depends_on") or {}
        assert not {"clamav", "crowdsec"} & set(deps), f"{name}: ölü clamav/crowdsec deploy-u dayandırmamalıdır"


# ── ClamAV ──────────────────────────────────────────────────────────────────


def test_clamav_is_internal_pinned_and_health_checked():
    svc = _services()["clamav"]
    assert re.fullmatch(r"clamav/clamav:1\.4\.\d+", svc["image"]), svc["image"]
    assert "ports" not in svc, "clamd yalnız daxili şəbəkədə olmalıdır"
    assert svc["networks"] == ["emsarena-network"]
    assert "clamav_db:/var/lib/clamav" in svc["volumes"]
    assert "clamav_db" in yaml.safe_load(_read(COMPOSE))["volumes"]
    assert svc["healthcheck"]["test"] == ["CMD", "clamdcheck.sh"]
    assert svc["environment"]["CLAMD_CONF_ConcurrentDatabaseReload"] == "no", "baza yenilənəndə yaddaş ikiqat artır"
    assert svc["deploy"]["resources"]["limits"]["memory"] == "${CLAMAV_MEM_LIMIT:-1536M}"


# ── CrowdSec ────────────────────────────────────────────────────────────────


def test_crowdsec_is_detect_only_internal_and_pinned():
    services = _services()
    svc = services["crowdsec"]
    assert re.fullmatch(r"crowdsecurity/crowdsec:v\d+\.\d+\.\d+", svc["image"]), svc["image"]
    assert "ports" not in svc, "LAPI / metrik portu host-a publish olunmur"
    crowdsec_images = {name for name, other in services.items() if "crowdsec" in str(other.get("image", ""))}
    assert crowdsec_images == {"crowdsec"}, "yalnız aşkarlama — bouncer servisi yoxdur"
    env = svc["environment"]
    assert env["COLLECTIONS"].split() == [
        "crowdsecurity/nginx",
        "crowdsecurity/base-http-scenarios",
        "crowdsecurity/http-cve",
    ]
    assert not [key for key in env if key.startswith("BOUNCER_KEY")]
    volumes = svc["volumes"]
    assert "crowdsec_data:/var/lib/crowdsec/data" in volumes
    assert "crowdsec_config:/etc/crowdsec" in volumes
    assert "./docker/crowdsec/acquis.yaml:/etc/crowdsec/acquis.yaml:ro" in volumes
    assert f"{SECLOG_HOST}:/var/log/nginx-sec:ro" in volumes
    assert svc["deploy"]["resources"]["limits"]["memory"] == "${CROWDSEC_MEM_LIMIT:-512M}"
    assert "no-new-privileges:true" in svc["security_opt"]


def test_crowdsec_acquisition_reads_the_nginx_security_log():
    acquis = yaml.safe_load(_read(ACQUIS))
    assert acquis["filenames"] == [SECLOG_FILE]
    assert acquis["labels"] == {"type": "nginx"}


def test_crowdsec_whitelist_mount_and_ranges_match_the_internal_zone():
    mounts = _services()["crowdsec"]["volumes"]
    target = "/etc/crowdsec/parsers/s02-enrich/emsarena-lan-whitelist.yaml"
    assert f"./{WHITELIST.relative_to(ROOT)}:{target}:ro" in mounts
    whitelist = yaml.safe_load(_read(WHITELIST))["whitelist"]
    geo = re.search(r"geo \$ems_zone \{(.*?)\}", _read(NGINX), re.S).group(1)
    internal = set(re.findall(r"^\s*([0-9a-f.:/]+)\s+internal;", geo, re.M))
    assert set(whitelist["cidr"]) == internal == {"10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "127.0.0.0/8"}


# ── nginx təhlükəsizlik logu ────────────────────────────────────────────────


def test_nginx_writes_the_security_log_to_the_host_directory():
    assert f"{SECLOG_HOST}:/var/log/nginx-sec" in _services()["nginx"]["volumes"], "nginx yazmalıdır (rw)"


def test_security_access_log_is_server_level_and_covers_the_444_reject():
    server = _main_server()
    stdout_log = "access_log /var/log/nginx/access.log emsarena_main;"
    sec_log = f"access_log {SECLOG_FILE} emsarena_sec"
    assert stdout_log in server and sec_log in server
    assert server.index(sec_log) < server.index("if ($ems_reject_host) { return 444; }")
    # Heç bir location server səviyyəli log-u əzmir (əks halda həmin yol fail2ban/CrowdSec-dən gizlənər).
    assert server.count("access_log") == 2


def test_security_log_format_is_combined_without_query_strings():
    text = _read(NGINX)
    fmt = re.search(r"log_format emsarena_sec((?:\s*'[^']*')+);", text).group(1)
    fmt = "".join(re.findall(r"'([^']*)'", fmt))
    for leak in ("$request ", '$request"', "$args", "$query_string", "$request_uri", "$is_args"):
        assert leak not in fmt, f"sorğu sətri (PII) loga düşür: {leak}"
    path_map = _block(_strip_comments(text), "map $request_uri $ems_sec_path")
    assert re.search(r'"~\^\(\?<(\w+)>\[\^\?\]\*\)\\\?"\s+\$\1;', path_map), "map `?`-dan sonrasını kəsməlidir"
    sample = (
        fmt.replace("$remote_addr", "203.0.113.7")
        .replace("$remote_user", "-")
        .replace("$time_local", "19/Dec/2026:10:00:00 +0400")
        .replace("$request_method", "GET")
        .replace("$ems_sec_path", "/wp-login.php/%2e%2e/x")
        .replace("$server_protocol", "HTTP/1.1")
        .replace("$status", "444")
        .replace("$body_bytes_sent", "0")
        .replace("$http_referer", "-")
        .replace("$http_user_agent", "Mozilla/5.0")
    )
    assert "$" not in sample, sample
    match = _GROK_NGINX.match(sample)
    assert match, f"CrowdSec nginx parser-i bu sətri tanımır: {sample}"
    assert match.group("remote_addr") == "203.0.113.7"
    assert match.group("status") == "444"


# ── Prometheus ──────────────────────────────────────────────────────────────


def test_prometheus_scrapes_crowdsec_metrics_on_the_internal_network():
    jobs = {job["job_name"]: job for job in yaml.safe_load(_read(PROMETHEUS))["scrape_configs"]}
    assert jobs["emsarena-crowdsec"]["static_configs"] == [{"targets": ["crowdsec:6060"]}]


EXPECTED_ALERTS = {
    "SecurityLoginFailuresSpike": "warning",
    "SecurityTotpFailures": "warning",
    "SecuritySuperadminOutsideLogin": "warning",
    "SecurityZoneDeniedSpike": "warning",
    "SecurityUploadMalware": "critical",
    "SecurityAvDown": "warning",
    "CrowdSecAlerts": "warning",
    "CrowdSecNoNginxLog": "warning",
}


@pytest.mark.parametrize("name, severity", sorted(EXPECTED_ALERTS.items()))
def test_hardening_alerts_exist_with_azerbaijani_annotations(name, severity):
    rule = _rules()[name]
    assert rule["labels"]["severity"] == severity
    assert rule["annotations"]["summary"] and rule["annotations"]["description"]


def test_hardening_alerts_only_use_known_security_event_names():
    events = _security_events()
    used: set[str] = set()
    for rule in _rules().values():
        expr = rule["expr"]
        for selector in re.findall(r'ems_hardening_events_total\{[^}]*\bevent(=~?)"([^"]+)"', expr):
            used.update(selector[1].split("|"))
    assert used, "yeni alertlər ems_hardening_events_total{event=...} oxumalıdır"
    assert used <= events, f"core/security_metrics.EVENTS-də olmayan hadisə: {sorted(used - events)}"


def test_hardening_doc_covers_owner_steps():
    doc = _read(DOC)
    for needle in (
        "CLAMAV_ENABLED",
        "CLAMAV_FAIL_CLOSED",
        "cscli alerts list",
        "NGINX_SECLOG_DIR",
        "copytruncate",
        "bouncer",
    ):
        assert needle in doc, needle
