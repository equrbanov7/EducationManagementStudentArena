"""Keep Daphne on the private HTTP/1.1 upstream behind the TLS proxy."""

import re
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]


def test_twisted_has_no_public_listener_or_host_network():
    services = yaml.safe_load((ROOT / "docker-compose.prod.yml").read_text())["services"]
    app = services["app"]
    assert not app.get("ports"), "Only the reverse proxy should expose application traffic"
    assert not app.get("network_mode"), "App must remain behind the nginx bridge"
    # Audit 2026-12-19: `coding-net` yalnız app ↔ Piston (kod icrası) üçündür, xarici port yoxdur.
    assert app["networks"] == ["emsarena-network", "coding-net"]


def test_piston_is_isolated_from_data_services():
    """Audit 2026-12-19: imtiyazlı Piston postgres/redis/pgbouncer-ə marşrut görməməlidir."""
    compose = yaml.safe_load((ROOT / "docker-compose.prod.yml").read_text())
    services = compose["services"]
    piston = services["piston"]
    assert piston["networks"] == ["coding-net"]
    assert piston["profiles"] == ["coding"], "Piston must stay opt-in (COMPOSE_PROFILES=coding)"
    assert not piston.get("ports")
    assert "@sha256:" in piston["image"], "Privileged sandbox image must be digest-pinned"
    assert str(piston["environment"]["PISTON_DISABLE_NETWORKING"]).lower() == "true"
    members = sorted(name for name, svc in services.items() if "coding-net" in (svc.get("networks") or []))
    assert members == ["app", "celery_worker_heavy", "piston"]
    for name in ("postgres", "pgbouncer", "redis"):
        assert "coding-net" not in (services[name].get("networks") or [])
    assert compose["networks"]["coding-net"]["ipam"]["config"][0]["subnet"].startswith("${CODING_NETWORK_SUBNET")


def test_app_runner_gate_matches_piston_job_slots():
    """2026-12-19: ümumi icra qapısı = Piston-un paralel iş sayı (növbə gözləməsi HTTP timeout-a düşməsin)."""
    compose = yaml.safe_load((ROOT / "docker-compose.prod.yml").read_text())
    app_env = compose["x-app-env"]
    piston_env = compose["services"]["piston"]["environment"]

    def default(value):
        return re.fullmatch(r"\$\{[A-Z_]+:-([\w:.]+)\}", str(value)).group(1)

    assert default(app_env["CODING_RUNNER_MAX_CONCURRENT"]) == default(piston_env["PISTON_MAX_CONCURRENT_JOBS"])
    assert default(app_env["CODING_EXECUTION_BACKEND"]) == "piston"
    assert default(app_env["CODING_RUNNER_LANGUAGE_WEIGHTS"]) == "java:2"  # bench 2026-12-19: ≤ 8 paralel Java
    assert default(app_env["CODING_PISTON_URL"].replace("http://piston:2000/api/v2", "local")) == "local"


def test_every_nginx_app_proxy_speaks_http11():
    text = (ROOT / "docker/nginx/nginx.conf").read_text()
    lines = [line.split("#", 1)[0].strip() for line in text.splitlines()]
    lines = [line for line in lines if line]
    proxies = [index for index, line in enumerate(lines) if line.startswith("proxy_pass ")]
    assert proxies, "Expected nginx reverse proxy boundary"
    for index in proxies:
        end = next(position for position in range(index + 1, len(lines)) if lines[position] == "}")
        assert "proxy_http_version 1.1;" in lines[index + 1 : end]
    assert not any(re.search(r"(?:grpc_pass|proxy_http_version\s+2|h2c)", line) for line in lines)


def test_daphne_starts_without_a_direct_tls_http2_endpoint():
    text = (ROOT / "docker/prod-entrypoint.sh").read_text()
    command = text.split("exec daphne", 1)[1]
    assert "-p 8000" in command
    assert not re.search(r"(?:^|\s)(?:-e|--endpoint|--ssl)(?:\s|=)", command)
