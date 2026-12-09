"""Ssenari 5 — sillabus redaktoru internet kəsiləndə: bölmə cihazda qalır, bağlantı ilə yazılır; serverdəki
daha yeni redaksiyanın üstünə yazılmır."""

from __future__ import annotations

from . import builders
from .helpers import Hold, wait_until

FIELD = "[data-syllabus-editor] input[data-field='office_hours']"


def _open(login_context, ns, context=None):
    context = context or login_context(ns.teacher, ns.org.slug)
    page = context.new_page()
    page.goto(builders.syllabus_url(ns))
    page.wait_for_selector(FIELD)
    return context, page


def _type(page, text):
    page.locator(FIELD).fill(text)
    page.locator(FIELD).dispatch_event("change")


def _db(ns):
    data, revision = builders.syllabus_section(ns, "info")
    return data.get("office_hours"), revision


def _methods(page):
    return page.evaluate("() => document.querySelector('[data-syllabus-editor]').getAttribute('data-save-state')")


def test_offline_edit_then_online_saves(login_context, prefix):
    ns = builders.syllabus(prefix)
    context, page = _open(login_context, ns)
    context.set_offline(True)
    _type(page, "Oflayn: cümə 10:00")
    page.wait_for_timeout(2500)
    assert _db(ns)[0] != "Oflayn: cümə 10:00"
    keys = page.evaluate("() => Object.keys(localStorage).filter(k => k.startsWith('syl-draft:'))")
    assert keys, "bölmə cihazda saxlanmadı"
    context.set_offline(False)
    wait_until(lambda: _db(ns)[0] == "Oflayn: cümə 10:00", page=page, timeout=45, message=str(_db(ns)))


def test_tab_closed_offline_reopened_restores_and_saves(login_context, prefix):
    ns = builders.syllabus(prefix)
    context, page = _open(login_context, ns)
    context.set_offline(True)
    _type(page, "Bağlanmadan əvvəl yazıldı")
    page.wait_for_timeout(2500)
    page.close(run_before_unload=False)
    context.set_offline(False)
    _, page = _open(login_context, ns, context=context)
    wait_until(lambda: _db(ns)[0] == "Bağlanmadan əvvəl yazıldı", page=page, timeout=30, message=str(_db(ns)))
    wait_until(lambda: page.locator(FIELD).input_value() == "Bağlanmadan əvvəl yazıldı", page=page, timeout=15)


def test_newer_server_revision_is_not_overwritten(login_context, prefix):
    from apps.syllabus import services

    ns = builders.syllabus(prefix)
    context, page = _open(login_context, ns)
    context.set_offline(True)
    _type(page, "Köhnə cihazdan")
    page.wait_for_timeout(2500)
    page.close(run_before_unload=False)
    with builders.bypass_rls():  # başqa cihaz eyni bölməni yazır → revizya artır
        data, _ = builders.syllabus_section(ns, "info")
        services.save_section(
            version=ns.version, section_id="info", data={**data, "office_hours": "Yeni cihazdan"}, actor=ns.actor
        )
    context.set_offline(False)
    _, page = _open(login_context, ns, context=context)
    page.wait_for_timeout(4000)
    assert _db(ns)[0] == "Yeni cihazdan"
    assert page.locator(FIELD).input_value() == "Yeni cihazdan"


def test_lie_fi_lost_response_no_conflict_and_saved_once(login_context, prefix):
    ns = builders.syllabus(prefix)
    context, page = _open(login_context, ns)
    url = ns_save = page.evaluate(
        "() => document.querySelector('[data-syllabus-editor]').getAttribute('data-save-url')"
    )
    hold = Hold(page, ns_save.replace("/", r"\/") + ".*", method="POST")
    hold_patch = Hold(page, url.replace("/", r"\/") + ".*", method="PATCH")
    _type(page, "Birinci")
    wait_until(lambda: hold.routes or hold_patch.routes, page=page, timeout=20)
    _type(page, "Birinci + düzəliş")
    delivered = hold.deliver_and_lose() + hold_patch.deliver_and_lose()
    assert delivered >= 1
    hold.stop()
    hold_patch.stop()
    wait_until(lambda: _db(ns)[0] == "Birinci + düzəliş", page=page, timeout=60, message=str(_db(ns)))
    page.wait_for_timeout(1500)
    state = _methods(page)
    assert state != "conflict", f"redaktor «toqquşma» göstərir: {state}"


def test_server_503_keeps_and_retries(login_context, prefix):
    from .helpers import fail_with

    ns = builders.syllabus(prefix)
    context, page = _open(login_context, ns)
    url = page.evaluate("() => document.querySelector('[data-syllabus-editor]').getAttribute('data-save-url')")
    counter = fail_with(page, url.replace("/", r"\/") + ".*", 503, method="PATCH", times=2)
    counter_post = fail_with(page, url.replace("/", r"\/") + ".*", 503, method="POST", times=2)
    _type(page, "503-dən sonra")
    wait_until(lambda: counter["n"] + counter_post["n"] >= 1, page=page, timeout=20)
    wait_until(lambda: _db(ns)[0] == "503-dən sonra", page=page, timeout=90, message=str(_db(ns)))
