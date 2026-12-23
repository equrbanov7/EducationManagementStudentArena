"""Host hardening — təhlükəsizlik dalğası 2026-12-19 (SSH, fail2ban web jail-ləri, logrotate, audit görünüşü).

Repo faylları oxunur (PyYAML / configparser / regex / ``bash -n`` / ``shellcheck`` / ``sshd -t``):

* ``prod-host-maint.yml``: ``fail2ban-web`` (F2B), ``harden-ssh`` (SSH), ``fail2ban-unban`` (UNBAN) — hər biri job
  ``if``-də VƏ addımın özündə confirm tələb edir; input-lar ``run:``-a interpolasiya olunmur; status sshd/ufw/fail2ban
  göstərir.
* ``server_hardening.sh``: sshd drop-in ``sshd -t`` ilə yoxlanır (uğursuzsa bərpa), parol girişi yalnız açar varsa
  bağlanır, ufw 22 yalnız özəl şəbəkələrdən, 80/443 və körpü qaydalarına toxunulmur.
* fail2ban: ban ``DOCKER-USER`` zəncirində, ``backend = polling``, ignoreip özəl aralıqlar; filter regex-ləri
  fail2ban-ın tarix kəsmə qaydası ilə real nginx sətirlərində yoxlanır.
* ``prod_audit.sh`` §14 yalnız ağ siyahıdakı .env açarlarını çap edir.
"""

from __future__ import annotations

import configparser
import re
import shutil
import subprocess
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[1]
WORKFLOW = ROOT / ".github/workflows/prod-host-maint.yml"
HARDENING = ROOT / "scripts/ops/server_hardening.sh"
PROD_AUDIT = ROOT / "scripts/ops/prod_audit.sh"
F2B = ROOT / "scripts/ops/fail2ban"
DOC = ROOT / "docs/ops/SERVER_HARDENING.md"
PRIVATE_NETS = ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")
NEW_ACTIONS = {"fail2ban-web": "F2B", "harden-ssh": "SSH", "fail2ban-unban": "UNBAN"}


def _read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def _workflow() -> dict:
    return yaml.safe_load(_read(WORKFLOW))


def _host_steps() -> list[dict]:
    return _workflow()["jobs"]["host"]["steps"]


def _code(script: str) -> str:
    return "\n".join(line for line in script.splitlines() if not line.lstrip().startswith("#"))


def _shell_function(name: str) -> str:
    text = _read(HARDENING)
    match = re.search(rf"^{re.escape(name)}\(\) \{{.*?^\}}$", text, re.S | re.M)
    assert match, f"{name}() server_hardening.sh-da tapılmadı"
    return match.group(0)


# ── workflow ────────────────────────────────────────────────────────────────


def test_new_actions_are_offered_and_guarded_by_confirm_in_the_job_if():
    workflow = _workflow()
    on = workflow.get(True, workflow.get("on"))
    inputs = on["workflow_dispatch"]["inputs"]
    assert set(NEW_ACTIONS) <= set(inputs["action"]["options"])
    assert inputs["ip"]["required"] is False
    job_if = workflow["jobs"]["host"]["if"]
    for action, word in NEW_ACTIONS.items():
        assert f"(github.event.inputs.action != '{action}' || github.event.inputs.confirm == '{word}')" in job_if
        assert word in inputs["confirm"]["description"]


def test_hardening_step_rechecks_confirm_and_runs_the_shared_script_from_checkout():
    steps = _host_steps()
    checkout = [s for s in steps if str(s.get("uses", "")).startswith("actions/checkout@")]
    assert len(checkout) == 1 and checkout[0]["with"]["persist-credentials"] is False
    assert "'fail2ban-web'" in checkout[0]["if"] and "'harden-ssh'" in checkout[0]["if"]
    hardening = [s for s in steps if "run" in s and "'harden-ssh'" in str(s.get("if", ""))]
    assert len(hardening) == 1
    step = hardening[0]
    assert "'fail2ban-web'" in step["if"]
    assert "${{" not in step["run"], "input-lar run:-a interpolasiya olunmur, env ilə ötürülür"
    assert step["env"] == {
        "ACTION": "${{ github.event.inputs.action }}",
        "CONFIRM": "${{ github.event.inputs.confirm }}",
    }
    run = step["run"]
    assert "fail2ban-web) mode=fail2ban-web; need=F2B" in run
    assert "harden-ssh) mode=ssh; need=SSH" in run
    assert 'if [ "$CONFIRM" != "$need" ]' in run
    assert 'SCRIPT="$GITHUB_WORKSPACE/scripts/ops/server_hardening.sh"' in run
    assert 'bash -n "$SCRIPT"' in run and 'host bash "$SCRIPT" "$mode"' in run
    assert "[!WARNING]" in run and 'exit "$rc"' in run
    for needle in ("secrets.", ".env", "printenv", "set -x", "docker compose config", "docker inspect"):
        assert needle not in _code(run), needle


def test_unban_step_validates_ip_and_confirm_before_touching_the_host():
    steps = [s for s in _host_steps() if "'fail2ban-unban'" in str(s.get("if", "")) and "run" in s]
    assert len(steps) == 1
    step = steps[0]
    assert "${{" not in step["run"]
    assert step["env"]["UNBAN_IP"] == "${{ github.event.inputs.ip }}"
    assert step["env"]["CONFIRM"] == "${{ github.event.inputs.confirm }}"
    run = step["run"]
    assert run.index('[ "$CONFIRM" != "UNBAN" ]') < run.index("ipaddress.ip_address") < run.index("host() {")
    assert 'host fail2ban-client unban "$ip"' in run
    assert '"$UNBAN_IP"' not in run.split("host() {", 1)[1], "host-a yalnız yoxlanmış $ip gedir"


def test_status_shows_sshd_ufw_numbered_and_fail2ban_counts_without_ip_lists():
    status = _host_steps()[0]["run"]
    assert "sshd -T" in status and "passwordauthentication|permitrootlogin|maxauthtries" in status
    assert "host ufw status numbered" in status
    assert "Currently banned" in status and "Jail list" in status
    assert "Banned IP list" not in status


@pytest.mark.skipif(shutil.which("actionlint") is None, reason="actionlint yoxdur")
def test_workflow_passes_actionlint():
    result = subprocess.run(["actionlint", str(WORKFLOW)], capture_output=True, text=True, check=False)
    assert result.returncode == 0, result.stdout + result.stderr


# ── server_hardening.sh ─────────────────────────────────────────────────────


def test_hardening_script_parses_is_strict_and_dispatches_modes():
    text = _read(HARDENING)
    assert text.startswith("#!/usr/bin/env bash\n") and "\nset -euo pipefail\n" in text
    assert "set -x" not in text
    subprocess.run(["bash", "-n", str(HARDENING)], check=True)
    dispatch = text[text.rindex('case "$MODE" in') :]
    assert "all) all ;;" in dispatch and "fail2ban-web) install_fail2ban_web ;;" in dispatch
    assert re.search(r"ssh\)\s+harden_ssh\s+ufw_ssh_lan_only\s+ufw_report", dispatch)


@pytest.mark.skipif(shutil.which("shellcheck") is None, reason="shellcheck yoxdur")
def test_hardening_script_is_shellcheck_clean():
    result = subprocess.run(["shellcheck", str(HARDENING)], capture_output=True, text=True, check=False)
    assert result.returncode == 0, result.stdout


def test_sshd_dropin_is_validated_before_reload_and_restored_on_failure():
    body = _shell_function("harden_ssh")
    assert body.index("write_ssh_dropin") < body.index("if ! sshd -t; then") < body.index("reload_sshd")
    failure = body[body.index("if ! sshd -t; then") : body.index('echo "   sshd -t: OK"')]
    assert 'cp -p "$backup/current.conf" "$SSH_DROPIN"' in failure and "exit 1" in failure
    assert 'cp -p "$backup/legacy.conf" "$SSH_LEGACY_DROPIN"' in failure
    assert "sshd -T" in body, "reload-dan sonra effektiv dəyərlər yoxlanır"
    assert "/etc/ssh/sshd_config.d/00-emsarena-hardening.conf" in _read(HARDENING)


def test_password_auth_is_disabled_only_when_a_login_user_has_a_valid_key():
    body = _shell_function("harden_ssh")
    assert 'users="$(ssh_key_users' in body
    assert re.search(r'if \[ -n "\$\{users// /\}" \]; then\s+pw_off=yes', body)
    assert "WARNING:" in body and "PasswordAuthentication AÇIQ saxlanıldı" in body
    users = _shell_function("ssh_key_users")
    assert '[ "$name" != "root" ] || continue' in users, "root sayılmır: PermitRootLogin no"
    assert "*/nologin | */false" in users and "-ge 1000" in users
    assert "valid_key_file" in users and "strict_modes_ok" in users
    assert "ssh-keygen -l -f" in _shell_function("valid_key_file")


def _render_dropin(tmp_path: Path, pw_off: str) -> str:
    target = tmp_path / f"dropin-{pw_off}.conf"
    script = _shell_function("write_ssh_dropin") + f'\nwrite_ssh_dropin {pw_off} "{target}"\n'
    subprocess.run(["bash", "-c", script], check=True)
    return target.read_text(encoding="utf-8")


def test_dropin_content_and_password_switch(tmp_path):
    with_keys = _render_dropin(tmp_path, "yes")
    without_keys = _render_dropin(tmp_path, "no")
    for directive in (
        "PermitRootLogin no",
        "MaxAuthTries 3",
        "LoginGraceTime 30",
        "X11Forwarding no",
        "PermitEmptyPasswords no",
        "KbdInteractiveAuthentication no",
    ):
        assert f"\n{directive}\n" in with_keys and f"\n{directive}\n" in without_keys
    assert "\nPasswordAuthentication no\n" in with_keys
    assert not re.search(r"^PasswordAuthentication", without_keys, re.M)


@pytest.mark.skipif(shutil.which("sshd") is None and not Path("/usr/sbin/sshd").exists(), reason="sshd yoxdur")
@pytest.mark.skipif(shutil.which("ssh-keygen") is None, reason="ssh-keygen yoxdur")
def test_dropin_is_accepted_by_sshd_t(tmp_path):
    sshd = shutil.which("sshd") or "/usr/sbin/sshd"
    key = tmp_path / "hostkey"
    subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", str(key)], check=True)
    for pw_off in ("yes", "no"):
        config = tmp_path / f"dropin-{pw_off}.conf"
        _render_dropin(tmp_path, pw_off)
        result = subprocess.run(
            [sshd, "-t", "-f", str(config), "-h", str(key)], capture_output=True, text=True, check=False
        )
        if result.returncode != 0 and "Bad configuration option" not in result.stderr:
            pytest.skip(f"sshd -t bu mühitdə işləmir: {result.stderr.strip()[:200]}")
        assert result.returncode == 0, result.stderr


def test_ufw_ssh_is_lan_only_and_never_touches_web_or_bridge_rules():
    body = _shell_function("ufw_ssh_lan_only")
    assert all(net in _read(HARDENING).split("PRIVATE_NETS=", 1)[1].splitlines()[0] for net in PRIVATE_NETS)
    assert 'ufw allow proto tcp from "$net" to any port 22' in body
    assert body.index('ufw allow proto tcp from "$net"') < body.index('ufw --force delete "$verb" "$spec"')
    assert "for verb in allow limit" in body and "22/tcp 22 ssh OpenSSH" in body
    for port in ("80", "443", "9100", "8953"):
        assert not re.search(rf"\b{port}\b", body), port
    assert "Anywhere" in _shell_function("ufw_report") and "ufw status numbered" in _shell_function("ufw_report")
    all_mode = _shell_function("all")
    assert "ufw allow 22/tcp" not in all_mode, "təzə serverdə də 22 yalnız LAN"
    assert all_mode.index("ufw_ssh_lan_only") < all_mode.index("ufw enable")


def test_fail2ban_install_validates_and_restores_on_failure():
    body = _shell_function("install_fail2ban_web")
    assert 'install -d -m 0755 "$NGINX_LOG_DIR"' in body and "install -m 0640 /dev/null" in body
    assert body.index("ensure_docker_user_chain") < body.index("fail2ban-client -t")
    assert body.index("fail2ban-client -t") < body.index("fail2ban-client reload")
    test_block = body[body.index("if ! fail2ban-client -t") : body.index('echo "   fail2ban-client -t:')]
    assert "restore_f2b" in test_block and "exit 1" in test_block
    assert "logrotate -d /etc/logrotate.d/emsarena-nginx" in body
    chain = _shell_function("ensure_docker_user_chain")
    assert "iptables -w -n -L DOCKER-USER" in chain and "iptables -w -I FORWARD 1 -j DOCKER-USER" in chain
    text = _read(HARDENING)
    for name in (
        "emsarena-common.conf",
        "emsarena-scan.conf",
        "emsarena-badhost.conf",
        "emsarena-flood.conf",
        "emsarena-web.local",
        "emsarena-allowed-ip.sh",
        "emsarena-nginx.logrotate",
        "fail2ban-after-docker.conf",
    ):
        assert f'"{name}:' in text and (F2B / name).is_file(), name


# ── fail2ban fayları ────────────────────────────────────────────────────────


def _jails() -> configparser.RawConfigParser:
    parser = configparser.RawConfigParser()
    parser.read_string(_read(F2B / "emsarena-web.local"))
    return parser


@pytest.mark.parametrize(
    "jail,maxretry,findtime,bantime",
    [
        ("emsarena-scan", "3", "10m", "24h"),
        ("emsarena-badhost", "5", "10m", "6h"),
        ("emsarena-flood", "300", "5m", "15m"),
    ],
)
def test_jail_thresholds_chain_backend_and_ignoreip(jail, maxretry, findtime, bantime):
    section = _jails()[jail]
    assert section["enabled"] == "true" and section["filter"] == jail
    assert section["logpath"] == "/var/log/emsarena-nginx/access.log"
    assert section["backend"] == "polling", "jail.local-dakı backend=systemd fayl oxumur"
    assert (section["maxretry"], section["findtime"], section["bantime"]) == (maxretry, findtime, bantime)
    assert section["chain"] == "DOCKER-USER"
    assert section["action"].startswith("iptables-allports[") and 'chain="DOCKER-USER"' in section["action"]
    assert 'name="%(__name__)s"' in section["action"], "hər jail öz f2b-<jail> zənciri"
    ignore = section["ignoreip"].split()
    assert {"127.0.0.0/8", "::1", *PRIVATE_NETS} <= set(ignore)
    assert section["ignorecommand"] == "/bin/sh /usr/local/lib/emsarena/allowed-ip.sh <ip>"


# ── «İcazəli IP-lər» (2026-12-23): fail2ban saytın siyahısını oxuyur ────────


@pytest.mark.parametrize(
    "ip,answer,docker_rc,ignored",
    [
        ("203.0.113.7", "1", 0, True),
        ("2001:db8::1", "1", 0, True),
        ("203.0.113.7", "", 0, False),
        ("203.0.113.7", "1", 1, False),  # baza xətası — qoruma sönmür
        ("1'; DROP TABLE x; --", "1", 0, False),
        ("", "1", 0, False),
    ],
)
def test_allowed_ip_script_fails_closed(tmp_path, ip, answer, docker_rc, ignored):
    log = tmp_path / "args"
    for name, body in {
        "docker": f'cat >/dev/null; printf "%s\\n" "$@" >"{log}"; echo "{answer}"; exit {docker_rc}',
        "timeout": 'shift; exec "$@"',
    }.items():
        fake = tmp_path / name
        fake.write_text(f"#!/bin/sh\n{body}\n", encoding="utf-8")
        fake.chmod(0o755)
    run = subprocess.run(
        ["/bin/sh", str(F2B / "emsarena-allowed-ip.sh"), ip],
        env={"PATH": f"{tmp_path}:/usr/bin:/bin"},
        capture_output=True,
        timeout=30,
    )
    assert (run.returncode == 0) is ignored
    if ignored:
        assert log.read_text(encoding="utf-8").splitlines()[-1] == ip


def test_allowed_ip_query_matches_the_model():
    sql = _read(F2B / "emsarena-allowed-ip.sh")
    models = _read(ROOT / "apps/monitoring/ip_allow_models.py")
    assert "FROM monitoring_ipallowrule" in sql and "class IpAllowRule(" in models and "db_table" not in models
    for field in ("network", "expires_at", "revoked_at"):
        assert field in sql and f"{field} = models." in models


def test_scan_jail_bantime_increments():
    section = _jails()["emsarena-scan"]
    assert section["bantime.increment"] == "true" and section["bantime.maxtime"] == "30d"


def test_logrotate_and_systemd_ordering():
    rotate = _read(F2B / "emsarena-nginx.logrotate")
    assert "/var/log/emsarena-nginx/*.log {" in rotate
    for word in ("daily", "rotate 14", "compress", "delaycompress", "missingok", "notifempty", "copytruncate"):
        assert re.search(rf"^\s+{word}$", rotate, re.M), word
    unit = configparser.RawConfigParser()
    unit.optionxform = str
    unit.read_string(_read(F2B / "fail2ban-after-docker.conf"))
    assert unit["Unit"]["After"] == "docker.service"


def _failregex(filter_name: str) -> re.Pattern:
    """fail2ban-ın interpolasiyası: [DEFAULT] (common) + [Definition], %(x)s, %% → %, <HOST>."""
    values: dict[str, str] = {}
    for name, section in (("emsarena-common.conf", "DEFAULT"), (filter_name, "Definition")):
        parser = configparser.RawConfigParser()
        parser.read_string(_read(F2B / name))
        source = parser.defaults() if section == "DEFAULT" else parser[section]
        values.update({key: value for key, value in source.items()})
    if filter_name != "emsarena-common.conf":
        include = configparser.RawConfigParser()
        include.read_string(_read(F2B / filter_name))
        assert include["INCLUDES"]["before"] == "emsarena-common.conf"
    assert values["datepattern"] == "%%d/%%b/%%Y:%%H:%%M:%%S %%z"
    regex = values["failregex"]
    for _ in range(5):
        regex = re.sub(r"%\((\w+)\)s", lambda m: values[m.group(1)], regex)
    regex = regex.replace("%%", "%").replace("<HOST>", r"(?P<host>[0-9A-Fa-f.:]+)")
    return re.compile(regex)


def _line(ip: str, request: str, status: int, peer: str | None = None, fmt: str = "sec") -> str:
    """``emsarena_sec`` (security log, defolt) və ya ``emsarena_main`` (``peer=`` sahəsi ilə) sətri."""
    head = f"{ip} peer={peer or ip}" if fmt == "main" else ip
    raw = f'{head} - - [19/Dec/2026:10:00:00 +0400] "{request}" {status} 153 "-" "Mozilla/5.0"'
    if fmt == "main":
        raw += " req_id=- rt=0.003"
    # fail2ban tarixi (datepattern-in tutduğu hissəni) sətirdən kəsir: «[…]» → «[]».
    return re.sub(r"\d{2}/\w{3}/\d{4}:\d{2}:\d{2}:\d{2} [+-]\d{4}", "", raw, count=1)


@pytest.mark.parametrize(
    "request_line,status",
    [
        ("GET /.env HTTP/1.1", 404),
        ("GET /api/.env.bak HTTP/1.1", 404),
        ("GET /.git/config HTTP/1.1", 404),
        ("POST /wp-login.php HTTP/1.1", 404),
        ("GET /WP-ADMIN/ HTTP/1.1", 404),
        ("POST /xmlrpc.php HTTP/1.1", 405),
        ("GET /phpmyadmin/index.php HTTP/1.1", 404),
        ("GET /cgi-bin/luci HTTP/1.1", 404),
        ("GET /index.php HTTP/1.1", 404),
        ("GET /actuator/health HTTP/1.1", 404),
        ("GET /server-status HTTP/1.1", 404),
        ("POST /vendor/phpunit/phpunit/src/Util/PHP/eval-stdin.php HTTP/1.1", 404),
        ("GET /.aws/credentials HTTP/1.1", 404),
        ("GET /config.json HTTP/1.1", 404),
        ("GET /.env HTTP/1.1", 444),
    ],
)
def test_scan_filter_matches_scanner_requests_and_bans_the_tcp_peer(request_line, status):
    for fmt in ("sec", "main"):
        match = _failregex("emsarena-scan.conf").search(_line("203.0.113.7", request_line, status, fmt=fmt))
        assert match and match.group("host") == "203.0.113.7", fmt


@pytest.mark.parametrize(
    "request_line,status",
    [
        ("GET /.env HTTP/1.1", 200),  # 2xx/3xx heç vaxt sayılmır
        ("GET /wp-login.php HTTP/1.1", 302),
        ("GET /jurnal/ HTTP/1.1", 404),
        ("GET /static/css/base.css HTTP/1.1", 404),
        ("GET /.github/ HTTP/1.1", 404),
        ("GET /accounts/login/ HTTP/1.1", 403),
        ("GET /environment/ HTTP/1.1", 404),
    ],
)
def test_scan_filter_ignores_application_traffic(request_line, status):
    assert not _failregex("emsarena-scan.conf").search(_line("203.0.113.7", request_line, status))


def test_badhost_and_flood_filters_match_only_their_status():
    badhost = _failregex("emsarena-badhost.conf")
    flood = _failregex("emsarena-flood.conf")
    assert badhost.search(_line("198.51.100.4", "GET / HTTP/1.1", 444)).group("host") == "198.51.100.4"
    assert not badhost.search(_line("198.51.100.4", "GET / HTTP/1.1", 404))
    assert flood.search(_line("2001:db8::1", "GET /jurnal/ HTTP/2.0", 429)).group("host") == "2001:db8::1"
    for status in (200, 403, 444, 4290):
        assert not flood.search(_line("198.51.100.4", "GET /jurnal/ HTTP/1.1", status)), status
    # XFF/peer saxtalaşdırılmır: ban edilən <HOST> sətrin əvvəlindəki $remote_addr-dır.
    spoof = _line("198.51.100.9", "GET / HTTP/1.1", 444, peer="10.0.0.5", fmt="main")
    assert badhost.search(spoof).group("host") == "198.51.100.9"


# ── prod_audit.sh §14 + sənəd ───────────────────────────────────────────────

AUDIT_ENV_WHITELIST = {
    "NETWORK_ZONE_ENFORCED",
    "NETWORK_ZONE_TRUST_HEADER",
    "NETWORK_ZONE_STAFF_INTERNAL_ONLY",
    "NETWORK_ZONE_SUPERADMIN_INTERNAL_ONLY",
    "NETWORK_ZONE_SUPERADMIN_OUTSIDE_TOTP",
    "PRIVILEGED_OUTSIDE_OTP_REQUIRED",
    "PRIVILEGED_OUTSIDE_TOTP_REQUIRED",
    "INTERNAL_NETWORKS",
    "CLAMAV_ENABLED",
    "CLAMAV_FAIL_CLOSED",
}


def test_prod_audit_security_layers_section_is_read_only_and_prints_only_whitelisted_env():
    text = _read(PROD_AUDIT)
    section = text[text.index('section "14. Təhlükəsizlik qatları') : text.index('section "Yekun"')]
    loop = re.search(r"for k in ([A-Z_ ]+); do", section)
    assert loop and set(loop.group(1).split()) == AUDIT_ENV_WHITELIST
    assert set(re.findall(r"dotenv ([A-Z_]+)", section)) <= AUDIT_ENV_WHITELIST
    code = _code(section)
    for needle in ("cat .env", "printenv", "env |", "docker inspect", "set -x", "Banned IP list"):
        assert needle not in code, needle
    for needle in ("fail2ban-client status", "emsarena-scan emsarena-badhost emsarena-flood", "crowdsec|clamav"):
        assert needle in section, needle
    assert "passwordauthentication" in section and "/var/log/emsarena-nginx/access.log" in section
    for forbidden in ("fail2ban-client unban", "fail2ban-client reload", "ufw allow", "ufw delete", "systemctl reload"):
        assert forbidden not in code, forbidden
    subprocess.run(["bash", "-n", str(PROD_AUDIT)], check=True)


def test_runbook_covers_order_verification_rollback_and_unban():
    doc = _read(DOC)
    for needle in (
        "fail2ban-web",
        "harden-ssh",
        "fail2ban-unban",
        "DOCKER-USER",
        "ufw allow 22/tcp",
        "00-emsarena-hardening.conf",
        "fail2ban-client unban",
        "CGNAT",
        "sshd -t",
    ):
        assert needle in doc, needle
    assert doc.index("**Kodu deploy et.**") < doc.index("**`fail2ban-web`**") < doc.index("**`harden-ssh`**")
