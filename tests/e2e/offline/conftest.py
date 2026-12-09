"""Oflayn / zəif şəbəkə E2E dəsti (sahib 2026-12-09: «internet kəsiləndə nə olur — real yoxla»).

Bu qovluq ADİ e2e axınında (`pytest tests/e2e/`, prod Docker yığını) TOPLANMIR: testlər brauzerdən əlavə
bazaya birbaşa baxır (yazı neçə dəfə düşdü, hansı dəyər qaldı) və öz serverini qaldırır. Yalnız açıq seçimlə:

    E2E_OFFLINE=1 \
    DATABASE_URL=postgres://…@127.0.0.1:55432/ems_<test_bazası> USE_REDIS=False DEBUG=True SECRET_KEY=… \
    venv/bin/python -m pytest tests/e2e/offline --ds=config.settings.local -p no:cacheprovider -q

* Baza QORUNUR: ad `ems_`/`test_` ilə başlamalı, port 5432 (pgbouncer → real baza) OLMAMALIDIR — əks halda dəst
  dayanır. Fiksturlar hər işləyişdə təsadüfi prefikslə yaradılır (baza təmizlənmir).
* Server: `manage.py runserver 127.0.0.1:$E2E_OFFLINE_PORT --noreload` (defolt 8731) — eyni env ilə.
* Brauzer: Playwright Chromium; `E2E_BROWSER_CHANNEL=chrome` — quraşdırılmış Google Chrome.
* Giriş parolsuzdur: sessiya server tərəfində (`SessionStore`) yaradılır, `sessionid` kukisi kontekstə qoyulur.
"""

from __future__ import annotations

import os
import re
import secrets
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from urllib.parse import urlsplit

import pytest

ENABLED = os.environ.get("E2E_OFFLINE") == "1"

if not ENABLED:
    # Adi `pytest tests/e2e/` (CI smoke) və vahid testlər bu qovluğu ümumiyyətlə toplamasın.
    collect_ignore_glob = ["test_*.py"]

ROOT = Path(__file__).resolve().parents[3]
PORT = int(os.environ.get("E2E_OFFLINE_PORT", "8731"))
BASE = f"http://127.0.0.1:{PORT}"


def _assert_disposable_db() -> None:
    url = os.environ.get("DATABASE_URL", "")
    parts = urlsplit(url)
    name = (parts.path or "").lstrip("/")
    if parts.port in (None, 5432) or not re.match(r"^(ems_|test_)", name):
        pytest.exit(
            f"E2E_OFFLINE: təhlükəli baza ({parts.hostname}:{parts.port}/{name}) — yalnız sandbox test bazası", 2
        )


@pytest.fixture(autouse=True)
def require_reachable_base_url():  # valideyn conftest-in BASE_URL yoxlamasını əvəz edir — server bizimdir
    yield


@pytest.fixture(scope="session", autouse=True)
def _offline_db(django_db_blocker):
    """Test bazası YARADILMIR — konfiqurasiya olunmuş sandbox bazası birbaşa işlədilir (server ilə eyni)."""
    _assert_disposable_db()
    os.environ.setdefault("DJANGO_ALLOW_ASYNC_UNSAFE", "true")  # Playwright sync API öz event loop-unu işlədir
    django_db_blocker.unblock()
    from apps.accounts.runtime_settings_models import RuntimeSetting

    # Fikstur istifadəçilərində FİN / telefon yoxdur — məcburi profil qapısı test serverində söndürülür
    # (vahid testlərdə `PROFILE_COMPLETION_ENABLED=False` ilə eyni).
    RuntimeSetting.objects.update_or_create(key="profile.required_fields_enabled", defaults={"value": False})
    yield
    django_db_blocker.restore()


def _port_open() -> bool:
    try:
        with socket.create_connection(("127.0.0.1", PORT), timeout=0.5):
            return True
    except OSError:
        return False


@pytest.fixture(scope="session")
def server(_offline_db):
    if _port_open():
        pytest.exit(f"E2E_OFFLINE: port {PORT} artıq məşğuldur", 2)
    env = dict(os.environ)
    env.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.local")
    log = open(
        Path(tempfile.gettempdir()) / f"e2e-offline-server-{PORT}.log", "w"
    )  # noqa: SIM115 — prosesin ömrü boyu açıq
    proc = subprocess.Popen(
        [sys.executable, "manage.py", "runserver", f"127.0.0.1:{PORT}", "--noreload"],
        cwd=ROOT,
        env=env,
        stdout=log,
        stderr=subprocess.STDOUT,
    )
    deadline = time.time() + 90
    while time.time() < deadline and not _port_open():
        if proc.poll() is not None:
            pytest.exit("E2E_OFFLINE: runserver qalxmadı — loga bax", 2)
        time.sleep(0.5)
    yield BASE
    proc.terminate()
    try:
        proc.wait(10)
    except subprocess.TimeoutExpired:
        proc.kill()
    log.close()


@pytest.fixture(scope="session")
def pw():
    from playwright.sync_api import sync_playwright

    with sync_playwright() as playwright:
        yield playwright


@pytest.fixture(scope="session")
def browser(pw):
    channel = os.environ.get("E2E_BROWSER_CHANNEL") or None
    headless = os.environ.get("E2E_HEADED") != "1"
    browser = pw.chromium.launch(channel=channel, headless=headless)
    yield browser
    browser.close()


@pytest.fixture
def prefix():
    return "off" + secrets.token_hex(3)


def session_cookie(user, org_slug: str | None = None) -> dict:
    """Parolsuz giriş: sessiya server tərəfində yaradılır (Client.force_login ilə eyni yol)."""
    from django.conf import settings
    from django.test import Client

    client = Client()
    client.force_login(user)
    session = client.session
    if org_slug:
        session["active_organization"] = org_slug
    session.save()
    return {
        "name": settings.SESSION_COOKIE_NAME,
        "value": session.session_key,
        "domain": "127.0.0.1",
        "path": "/",
        "httpOnly": True,
    }


@pytest.fixture
def login_context(browser, server):
    """`login_context(user, org_slug)` → yeni brauzer konteksti (öz kukiləri, öz localStorage-i)."""
    contexts = []

    def make(user, org_slug=None, **kwargs):
        context = browser.new_context(base_url=server, locale="az-AZ", **kwargs)
        context.add_cookies([session_cookie(user, org_slug)])
        context.set_default_timeout(15000)
        contexts.append(context)
        return context

    yield make
    for context in contexts:
        try:
            context.close()
        except Exception:  # noqa: BLE001 — artıq bağlanıb
            pass
