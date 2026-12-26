"""Şəxsi elektron imzanın tam yolu əsl brauzerdə: müraciət → iki təsdiq → nümunə imza → parolun dəyişməsi → yenə imza
→ dayandırma → ləğv.

ADİ dəstdə işləmir (brauzer, işləyən server və ayrıca baza lazımdır). Açıq seçimlə::

    ESIGN_E2E=1 ESIGN_E2E_SHOTS=/yol DATABASE_URL=postgres://…:55432/ems_<ayrıca_baza> USE_REDIS=False DEBUG=True \\
    venv/bin/python -m pytest apps/digital_signatures/tests/e2e --ds=config.settings.local -p no:cacheprovider -q

Baza ``ems_``/``test_`` ilə başlamalıdır və 5432 portunda (real baza) olmamalıdır; sətirlər təmizlənmir.
İmza parollarının HEÇ BİR sorğuda serverə getmədiyi də burada yoxlanılır.
"""

from __future__ import annotations

import base64
import json
import os
import re
import secrets
import shutil
import socket
import subprocess
import sys
import time
from pathlib import Path
from urllib.parse import urlsplit

import pytest

pytestmark = pytest.mark.skipif(os.environ.get("ESIGN_E2E") != "1", reason="ESIGN_E2E=1 ilə, ayrıca bazada işləyir")

ROOT = Path(__file__).resolve().parents[4]
PORT = int(os.environ.get("ESIGN_E2E_PORT", "8032"))
BASE = f"http://127.0.0.1:{PORT}"
SHOTS = os.environ.get("ESIGN_E2E_SHOTS", "")
ACCOUNT_PASSWORD = "x"  # nosec B105 — `world.make_user`
FIRST = "mavi çinar yarpağı 7"
SECOND = "sakit dəniz fanarı 4"
DESKTOP = {"width": 1366, "height": 900}
PHONE = {"width": 375, "height": 812}


@pytest.fixture(scope="module")
def database(django_db_blocker):
    parts = urlsplit(os.environ.get("DATABASE_URL", ""))
    if parts.port in (None, 5432) or not re.match(r"^/(ems_|test_)", parts.path):
        pytest.exit("ESIGN_E2E: yalnız ayrıca sınaq bazası", 2)
    os.environ.setdefault("DJANGO_ALLOW_ASYNC_UNSAFE", "true")
    with django_db_blocker.unblock():
        from apps.accounts.runtime_settings_models import RuntimeSetting

        RuntimeSetting.objects.update_or_create(key="profile.required_fields_enabled", defaults={"value": False})
        yield


def _listening() -> bool:
    try:
        with socket.create_connection(("127.0.0.1", PORT), timeout=0.5):
            return True
    except OSError:
        return False


@pytest.fixture(scope="module")
def server(database, tmp_path_factory):
    if _listening():
        pytest.exit(f"ESIGN_E2E: port {PORT} məşğuldur", 2)
    log = open(tmp_path_factory.mktemp("esign") / "server.log", "w")  # noqa: SIM115 — prosesin ömrü boyu açıq
    command = [sys.executable, "manage.py", "runserver", f"127.0.0.1:{PORT}", "--noreload"]
    env = {**os.environ, "DJANGO_SETTINGS_MODULE": "config.settings.local"}
    process = subprocess.Popen(command, cwd=ROOT, env=env, stdout=log, stderr=subprocess.STDOUT)
    deadline = time.time() + 90
    while not _listening():
        if process.poll() is not None or time.time() > deadline:
            process.kill()
            pytest.exit(f"ESIGN_E2E: server qalxmadı — {log.name}", 2)
        time.sleep(0.5)
    yield BASE
    process.terminate()
    process.wait(10)
    log.close()


@pytest.fixture(scope="module")
def browser(server):
    from playwright.sync_api import sync_playwright

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel=os.environ.get("E2E_BROWSER_CHANNEL") or None)
        yield browser
        browser.close()


class Person:
    """Bir istifadəçinin brauzeri; konsol xətaları, CSP pozuntuları və bütün sorğu gövdələri yığılır."""

    def __init__(self, browser, user, organization, viewport=DESKTOP):
        from django.conf import settings
        from django.test import Client

        client = Client()
        client.force_login(user)
        session = client.session
        session["active_organization"] = organization.slug
        session.save()
        self.context = browser.new_context(base_url=BASE, locale="az-AZ", viewport=viewport, accept_downloads=True)
        cookie = {"name": settings.SESSION_COOKIE_NAME, "value": session.session_key, "domain": "127.0.0.1"}
        self.context.add_cookies([{**cookie, "path": "/", "httpOnly": True}])
        self.context.set_default_timeout(20_000)
        self.page = self.context.new_page()
        self.problems, self.bodies = [], []
        self.page.on("console", lambda m: self.problems.append(m.text) if m.type == "error" else None)
        self.page.on("pageerror", lambda error: self.problems.append(str(error)))
        self.page.on("request", lambda r: self.bodies.append(f"{r.url}\n{r.post_data or ''}"))

    def open(self, section, extra=""):
        self.page.goto(f"/accounts/profile/?section={section}{extra}")
        self.page.wait_for_selector(f'[data-profile-section-panel="{section}"]')

    def shot(self, name):
        if not SHOTS:
            return
        for label, size in (("desktop", DESKTOP), ("phone", PHONE)):
            self.page.set_viewport_size(size)
            self.page.wait_for_timeout(350)
            wide = self.page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
            assert wide <= 0, f"{name}/{label}: səhifə {wide}px enə daşır"
            self.page.screenshot(path=str(Path(SHOTS) / f"{name}_{label}.png"), full_page="dialog" not in name)
        self.page.set_viewport_size(DESKTOP)

    def fill(self, scope, **values):
        for name, value in values.items():
            self.page.fill(f'{scope} [data-esign-field="{name}"]', value)


@pytest.fixture(scope="module")
def world(server):
    from django.utils import timezone

    from apps.accounts import totp
    from apps.accounts.totp_models import TOTPDevice
    from apps.digital_signatures.tests.people import add_member
    from apps.digital_signatures.tests.world import make_centre, make_organization

    slug = "esb" + secrets.token_hex(3)
    organization = make_organization(slug)
    make_centre(organization)
    person = add_member(organization, f"{slug}_p")
    secret = totp.generate_secret()
    device = TOTPDevice.objects.create(
        user=person, secret_encrypted=totp.encrypt_secret(secret), confirmed_at=timezone.now()
    )

    def code():
        TOTPDevice.objects.filter(pk=device.pk).update(last_used_step=0)  # kod birdəfəlikdir, 30 s gözləmirik
        return totp.code_at(secret)

    officer = {"first": "Nigar"}
    return {
        "organization": organization,
        "person": person,
        "code": code,
        "checker": add_member(organization, f"{slug}_c", permissions=["esign.issue"], last="Yoxlayanova", **officer),
        "approver": add_member(
            organization, f"{slug}_a", permissions=["esign.approve", "esign.revoke"], last="Təsdiqova", **officer
        ),
    }


def _check_pdf(world, data: bytes, tmp_path, name):
    from apps.digital_signatures.public import inspect_pdf

    report = inspect_pdf(data, organization=world["organization"])
    assert report.is_valid, report
    path = tmp_path / name
    path.write_bytes(data)
    if shutil.which("pdfsig"):
        output = subprocess.run(["pdfsig", "-nocert", str(path)], capture_output=True, text=True, timeout=60).stdout
        assert "Signature is Valid." in output, output


def _sign_sample(who, world, password, tmp_path, name):
    page, dialog = who.page, "#esignSampleDialog"
    page.click('[data-ems-overlay-open="esignSampleDialog"]')
    who.fill(dialog, signature="tamam başqa bir parol", account=ACCOUNT_PASSWORD, code=world["code"]())
    page.click(f'{dialog} [type="submit"]')
    page.locator(f"{dialog} [data-ems-form-error]", has_text="yanlış").wait_for()
    # Yanlış imza parolundan sonra hesab parolu və kod yenidən istənilmir.
    who.fill(dialog, signature=password)
    with page.expect_response("**/kabinet/**") as answer:
        page.click(f'{dialog} [type="submit"]')
    assert answer.value.ok, answer.value.text()
    page.wait_for_selector("[data-esign-sample-result]:not([hidden])")
    with page.expect_download() as download:
        page.click("[data-esign-result-file]")
    data = Path(download.value.path()).read_bytes()
    assert data == base64.b64decode(answer.value.json()["pdf"])
    _check_pdf(world, data, tmp_path, name)


def test_whole_life_of_a_signature(browser, world, tmp_path):
    organization = world["organization"]
    person = Person(browser, world["person"], organization)
    page = person.page
    person.open("my-esign")
    person.shot("01_enrol_step1")

    step = '[data-esign-enrol-step="1"]'
    for new, repeat, expected in (("qısa", "qısa", "12 simvol"), (FIRST, SECOND, "eyni deyil")):
        person.fill(step, new=new, repeat=repeat)
        page.click(f"{step} [type=submit]")
        assert expected in page.inner_text(f"{step} [data-ems-form-error]")
    person.fill(step, new=FIRST, repeat=FIRST)
    page.keyboard.press("Enter")
    step = '[data-esign-enrol-step="2"]'
    page.wait_for_selector(f"{step}:not([hidden])")
    person.fill(step, account=FIRST, code="123456")
    page.click(f"{step} [type=submit]")
    page.locator(f"{step} [data-ems-form-error]", has_text="fərqli").wait_for()
    person.shot("02_enrol_step2")
    person.fill(step, account=ACCOUNT_PASSWORD, code=world["code"]())
    page.click(f"{step} [type=submit]")
    page.wait_for_selector("[data-esign-compare-code]")
    compare = page.inner_text("[data-esign-compare-code]").strip()
    person.shot("03_waiting")

    checker = Person(browser, world["checker"], organization)
    checker.open("esign-centre")
    assert compare not in checker.page.content()
    checker.shot("04_centre_waiting")
    checker.page.click('[data-esign-open="esignCheckDialog"]')
    checker.fill("#esignCheckDialog", compare_code=compare)
    checker.page.click("#esignCheckDialog [type=submit]")
    checker.page.wait_for_selector("#esignCheckDialog [data-ems-form-error]:not([hidden])")
    checker.page.check("#esignCheckDialog [data-esign-confirm]")
    checker.shot("05_centre_check_dialog")
    with checker.page.expect_navigation():
        checker.page.click("#esignCheckDialog [type=submit]")

    approver = Person(browser, world["approver"], organization)
    approver.open("esign-centre")
    approver.page.click('[data-esign-open="esignApproveDialog"]')
    approver.fill("#esignApproveDialog", compare_code=compare.lower())
    approver.page.check("#esignApproveDialog [data-esign-confirm]")
    with approver.page.expect_navigation():
        approver.page.click("#esignApproveDialog [type=submit]")
    approver.open("esign-centre", "&esign_tab=active")
    approver.shot("06_centre_active")

    person.open("my-esign")
    page.wait_for_selector('[data-esign-certificate="active"]')
    _sign_sample(person, world, FIRST, tmp_path, "first.pdf")
    assert page.locator("[data-esign-signatures] tbody tr").count() == 1
    person.shot("07_signed_sample")

    page.click('[data-ems-overlay-open="esignPasswordDialog"]')
    dialog = "#esignPasswordDialog"
    values = {"signature": FIRST, "new": SECOND, "repeat": SECOND}
    person.fill(dialog, **values, account=ACCOUNT_PASSWORD, code=world["code"]())
    person.shot("08_password_dialog")
    page.click(f"{dialog} [type=submit]")
    page.wait_for_selector(dialog, state="hidden")
    assert page.input_value(f'{dialog} [data-esign-field="new"]') == ""
    person.open("my-esign")
    _sign_sample(person, world, SECOND, tmp_path, "second.pdf")
    person.open("my-esign")
    assert page.locator("[data-esign-signatures] tbody tr").count() == 2
    person.shot("09_my_signatures")

    page.click('[data-esign-suspend="misuse"]')
    person.shot("10_suspend_dialog")
    with page.expect_navigation():
        page.click("#esignSuspendDialog [type=submit]")
    page.wait_for_selector('[data-esign-certificate="suspended"]')
    person.shot("11_suspended")

    approver.open("esign-centre", "&esign_tab=suspended")
    approver.page.click('[data-esign-open="esignRevokeDialog"]')
    assert approver.page.is_checked('[name="esign_cause"][value="misuse"]')
    approver.page.fill("#esignRevokeDialog [data-ems-reason-field]", "Parol başqasının əlinə keçib, şəxs özü bildirib.")
    approver.shot("12_centre_revoke_dialog")
    with approver.page.expect_navigation():
        approver.page.click("#esignRevokeDialog [type=submit]")
    approver.open("esign-centre", "&esign_tab=revoked")
    approver.shot("13_centre_revoked")
    approver.open("esign-centre", "&esign_tab=journal")
    approver.page.set_viewport_size(PHONE)
    approver.page.reload()
    tab = approver.page.locator('[data-esign-centre] [aria-current="page"]').bounding_box()
    assert 0 <= tab["x"] and tab["x"] + tab["width"] <= PHONE["width"], tab
    approver.shot("14_centre_journal")

    # İmza parolları (heç bir yazılışda) brauzerdən çıxmayıb; saxlancda da yoxdur.
    for password in (FIRST, SECOND):
        forms = {password, json.dumps(password)[1:-1], base64.b64encode(password.encode()).decode()}
        for body in person.bodies:
            assert not any(form in body for form in forms), body[:200]
        stored = page.evaluate("JSON.stringify([{...localStorage}, {...sessionStorage}, document.cookie])")
        assert password not in stored
    outside = [b.split("\n")[0] for b in person.bodies if not b.startswith((BASE, "blob:", "data:"))]
    assert outside == []
    # 4xx cavabı Chrome konsola yazır; bu axında gözlənilən rədd yoxdur, ona görə siyahı boş olmalıdır.
    assert [person.problems, checker.problems, approver.problems] == [[], [], []]
