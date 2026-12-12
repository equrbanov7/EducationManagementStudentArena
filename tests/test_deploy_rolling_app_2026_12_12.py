"""Fasiləsiz deploy (sahib 2026-12-12: «deploy zamanı 500/502 heç vaxt olmasın»).

Köhnə yol `up -d --scale app=N` yeni image ilə bütün replikaları eyni anda yenidən yaradırdı —
yenilər hazır olana qədər nginx-in arxasında heç kim yox idi (11:09 / 11:55 UTC 500/502).
`rolling_app_update` köhnələri yenilər sağlam olana qədər saxlayır. Davranış lokal docker
stack-ında yoxlanılıb (PR təsviri); burada axın sırası və təhlükəsizlik qaydaları statik qorunur.
"""

from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts/deploy/remote_deploy.sh"


def _body(name: str) -> str:
    text = SCRIPT.read_text(encoding="utf-8")
    match = re.search(rf"^{re.escape(name)}\(\) \{{\n.*?^\}}\n", text, flags=re.MULTILINE | re.DOTALL)
    assert match, name
    return match.group(0)


def test_rolling_runs_after_release_and_before_the_full_up():
    body = _body("docker_deploy")
    assert body.index("/app/docker/release.sh") < body.index("rolling_app_update") < body.index("--remove-orphans")
    # sağlam olmayan yeni release köhnə replikaları dayandırmadan deploy-u kəsir
    assert '"$rolling_rc" -eq 2' in body and "exit 1" in body


def test_new_replicas_start_next_to_old_ones_without_recreating():
    body = _body("rolling_app_update")
    assert "--no-recreate" in body and "--no-deps" in body and '--scale app="$target"' in body
    assert "target=$((${#old_ids[@]} + APP_REPLICAS))" in body


def test_old_replicas_leave_only_after_new_ones_are_healthy_and_dns_settles():
    body = _body("rolling_app_update")
    healthy = body.index('[ "$status" = "healthy" ]')
    settle = body.index("DEPLOY_ROLLING_DNS_SETTLE_SECONDS")
    stop = body.index('docker stop "${old_ids[@]}"')
    assert healthy < settle < stop
    # dayanmış köhnə konteynerlər (və json logları) diskdə qalmır
    assert 'docker rm -f "${old_ids[@]}"' in body


def test_unhealthy_new_release_is_removed_and_old_kept():
    body = _body("rolling_app_update")
    failure = body[body.index("did not become healthy") :]
    assert 'docker rm -f "${new_ids[@]}"' in failure
    assert "return 2" in failure
    assert 'docker stop "${old_ids[@]}"' not in failure.split("return 2")[0]


def test_rolling_can_be_switched_off():
    assert "DEPLOY_ROLLING_APP:-true" in _body("rolling_app_update")


def test_nginx_reloads_while_old_replicas_exit_so_dead_ips_leave_the_dns_cache():
    body = _body("rolling_app_update")
    drain = body[body.index("Draining") :]
    assert drain.count("nginx -s reload") >= 2
    assert drain.index("nginx -s reload") < drain.index('docker rm -f "${old_ids[@]}"')


def test_nginx_fails_over_quickly_from_a_dead_replica_ip():
    conf = (ROOT / "docker/nginx/nginx.conf").read_text(encoding="utf-8")
    assert "resolver 127.0.0.11 valid=5s ipv6=off;" in conf
    timeouts = re.findall(r"proxy_connect_timeout\s+(\d+)s;", conf)
    assert timeouts and all(int(value) <= 3 for value in timeouts)
