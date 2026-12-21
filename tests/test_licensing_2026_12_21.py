"""Mənbə qoruması — lisenziya nişanı, qapı middleware-i və canary (2026-12-21).

Qapı icazəli prod-u pozmamalı, icazəsiz nüsxəni isə bağlamalıdır. Test/dev-də defolt `off`.
"""

from __future__ import annotations

import base64
import json
import runpy
import time
from pathlib import Path

from django.core.exceptions import MiddlewareNotUsed
from django.test import RequestFactory, override_settings

import pytest
import yaml
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from core.licensing import InvalidLicense, License, load_public_key, verify_license

ROOT = Path(__file__).resolve().parents[1]


def _b64u(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def _make(host: str = "ems.wcu.edu.az", exp: int = 0):
    priv = Ed25519PrivateKey.generate()
    payload = {"host": host, "exp": exp, "iss": "wcu", "iat": int(time.time())}
    message = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode()
    token = _b64u(message) + "." + _b64u(priv.sign(message))
    return _b64u(priv.public_key().public_bytes_raw()), token


# ── sırf yoxlama məntiqi ────────────────────────────────────────────────────


def test_valid_token_verifies_and_returns_host():
    pub, token = _make("ems.wcu.edu.az")
    lic = verify_license(token, load_public_key(pub))
    assert isinstance(lic, License) and lic.host == "ems.wcu.edu.az" and lic.exp == 0


def test_tampered_payload_fails():
    pub, token = _make("ems.wcu.edu.az")
    message, signature = token.split(".")
    forged = json.dumps({"host": "evil.com", "exp": 0}, separators=(",", ":"), sort_keys=True).encode()
    bad = _b64u(forged) + "." + signature
    with pytest.raises(InvalidLicense):
        verify_license(bad, load_public_key(pub))


def test_wrong_key_fails():
    _, token = _make("ems.wcu.edu.az")
    other_pub, _ = _make("ems.wcu.edu.az")
    with pytest.raises(InvalidLicense):
        verify_license(token, load_public_key(other_pub))


def test_expired_token_fails():
    pub, token = _make("ems.wcu.edu.az", exp=int(time.time()) - 10)
    with pytest.raises(InvalidLicense):
        verify_license(token, load_public_key(pub))


def test_empty_and_malformed_tokens_fail():
    pub, _ = _make()
    key = load_public_key(pub)
    for bad in ("", "no-dot", "a.b.c"):
        with pytest.raises(InvalidLicense):
            verify_license(bad, key)


def test_public_key_must_be_32_bytes():
    with pytest.raises(InvalidLicense):
        load_public_key(_b64u(b"too-short"))


def test_committed_public_key_loads():
    from django.conf import settings

    # exec ilə base-ə yığıldığı üçün settings-dən oxuyuruq.
    load_public_key(settings.LICENSE_PUBLIC_KEY)  # xəta atmamalıdır


# ── qapı middleware-i ────────────────────────────────────────────────────────


class _GateResult:
    """İstifadə: `with _gate(...) as (call, sentinel): resp = call(host)`.

    override_settings yalnız with-blokun İÇİNDƏ qüvvədədir — middleware HƏM qurulub, HƏM
    çağırılmalıdır blokun içində (əks halda ALLOWED_HOSTS geri qayıdıb get_host-u pozur).
    """


def _gate(**over):
    from core.license_gate import LicenseGateMiddleware

    base = {
        "LICENSE_CANARY_URL": "",
        "LICENSE_HOST": "ems.wcu.edu.az",
        "ALLOWED_HOSTS": ["ems.wcu.edu.az", "127.0.0.1", "nginx", "kopya.example.com", "testserver"],
    }
    base.update(over)
    sentinel = object()
    ctx = override_settings(**base)
    ctx.enable()
    try:
        gate = LicenseGateMiddleware(lambda request: sentinel)
    except BaseException:
        ctx.disable()
        raise

    def call(host):
        return gate(RequestFactory().get("/", HTTP_HOST=host))

    return ctx, call, sentinel


def test_off_mode_disables_middleware():
    with pytest.raises(MiddlewareNotUsed):
        _gate(LICENSE_MODE="off")


def test_enforce_blocks_when_unlicensed():
    ctx, call, _ = _gate(LICENSE_MODE="enforce", LICENSE_PUBLIC_KEY=_make()[0], LICENSE_TOKEN="")
    try:
        assert call("ems.wcu.edu.az").status_code == 503
    finally:
        ctx.disable()


def test_enforce_allows_licensed_host_and_loopback():
    pub, token = _make("ems.wcu.edu.az")
    ctx, call, sentinel = _gate(LICENSE_MODE="enforce", LICENSE_PUBLIC_KEY=pub, LICENSE_TOKEN=token)
    try:
        for host in ("ems.wcu.edu.az", "127.0.0.1", "nginx"):
            assert call(host) is sentinel
    finally:
        ctx.disable()


def test_enforce_blocks_foreign_host_even_when_licensed():
    pub, token = _make("ems.wcu.edu.az")
    ctx, call, _ = _gate(LICENSE_MODE="enforce", LICENSE_PUBLIC_KEY=pub, LICENSE_TOKEN=token)
    try:
        assert call("kopya.example.com").status_code == 503
    finally:
        ctx.disable()


def test_monitor_mode_never_blocks():
    ctx, call, sentinel = _gate(LICENSE_MODE="monitor", LICENSE_PUBLIC_KEY=_make()[0], LICENSE_TOKEN="")
    try:
        assert call("kopya.example.com") is sentinel
    finally:
        ctx.disable()


# ── konfiqurasiya müqaviləsi ─────────────────────────────────────────────────


def test_default_mode_is_off_so_tests_and_ci_are_not_blocked():
    from django.conf import settings

    assert settings.LICENSE_MODE == "off"


def test_compose_anchor_exposes_license_vars_defaulting_off():
    compose = yaml.safe_load((ROOT / "docker-compose.prod.yml").read_text(encoding="utf-8"))
    env = compose["x-app-env"]
    assert env["LICENSE_MODE"] == "${LICENSE_MODE:-off}"
    for key in ("LICENSE_HOST", "LICENSE_TOKEN", "LICENSE_PUBLIC_KEY", "LICENSE_CANARY_URL"):
        assert key in env


def test_empty_compose_values_fall_back_to_shipped_defaults(monkeypatch):
    # compose `${LICENSE_PUBLIC_KEY:-}` boş sətir ötürür; boş açar prod deploy-unu ləğv etmişdi.
    monkeypatch.setenv("LICENSE_PUBLIC_KEY", "")
    monkeypatch.setenv("LICENSE_CANARY_URL", "")
    values = runpy.run_path(str(ROOT / "config/settings/components/licensing.py"))
    load_public_key(values["LICENSE_PUBLIC_KEY"])
    assert values["LICENSE_CANARY_URL"].startswith("https://")


def test_gate_runs_before_heavy_middleware():
    from django.conf import settings

    mw = list(settings.MIDDLEWARE)
    assert "core.license_gate.LicenseGateMiddleware" in mw
    assert mw.index("core.license_gate.LicenseGateMiddleware") < mw.index(
        "django.contrib.sessions.middleware.SessionMiddleware"
    )


# ── canary qəbulu ────────────────────────────────────────────────────────────


@pytest.mark.django_db
def test_beacon_accepts_post_and_rejects_get(client):
    assert client.post("/sistem/lisenziya-siqnali/", data="{}", content_type="application/json").status_code == 204
    assert client.get("/sistem/lisenziya-siqnali/").status_code == 405
