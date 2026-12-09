"""Ssenari 7 — ümumi formalar (`core/form_draft.js` + `session_keepalive.js`): elan forması (tam səhifə POST)."""

from __future__ import annotations

from django.urls import reverse

import pytest

from . import builders
from .helpers import Hold, fail_with, wait_until

FORM = "form[data-ems-draft^='announcement-']"
TITLE = f"{FORM} [name=title]"


def _open(login_context, world, context=None):
    context = context or login_context(world["owner"], world["org"].slug)
    page = context.new_page()
    page.goto(reverse("announcements:manage_create"))
    page.wait_for_selector(TITLE)
    page.wait_for_timeout(300)  # form_draft skanı (EMSReady + setTimeout 0)
    return context, page


def _fill(page, title):
    page.locator(TITLE).fill(title)
    page.locator(f"{FORM} [name=summary]").fill("Qısa xülasə")
    body = page.locator(f"{FORM} [name=body]")
    if body.is_visible():
        body.fill("Elanın mətni")
    else:
        page.evaluate(
            "(sel) => { const f = document.querySelector(sel); f.value = 'Elanın mətni';"
            " f.dispatchEvent(new Event('input', {bubbles: true})); }",
            f"{FORM} [name=body]",
        )
    page.wait_for_timeout(900)  # 600 ms qaralama gecikməsi


def _submit(page):
    page.locator(f"{FORM} button[type=submit]").first.click(no_wait_after=True)


def _draft_restored(page, title):
    return page.locator(TITLE).input_value() == title and page.locator("[data-ems-draft-bar]").count() > 0


def test_offline_submit_blocked_draft_restored_then_saved_and_cleared(login_context, prefix):
    world = builders.announcement_world(prefix)
    title = f"Oflayn elan {prefix}"
    context, page = _open(login_context, world)
    _fill(page, title)
    context.set_offline(True)
    _submit(page)
    page.wait_for_timeout(1000)
    assert page.url.endswith(reverse("announcements:manage_create")), "oflayn göndəriş brauzer xəta səhifəsinə getdi"
    toast = page.locator(".app-toast, .ems-toast, [role=alert]").all_inner_texts()
    assert any("İnternet" in text for text in toast), toast
    page.close(run_before_unload=False)
    context.set_offline(False)
    _, page = _open(login_context, world, context=context)
    wait_until(lambda: _draft_restored(page, title), page=page, timeout=5, message="qaralama bərpa olunmadı")
    _submit(page)
    page.wait_for_load_state("load")
    wait_until(lambda: builders.announcements(title) == 1, page=page, timeout=15)
    _, page = _open(login_context, world, context=context)
    assert page.locator(TITLE).input_value() == "", "uğurlu göndərişdən sonra köhnə qaralama yenə bərpa olundu"


@pytest.mark.parametrize("status", [500, 502, 503, 504, 413, 429])
def test_server_error_on_submit_keeps_draft(login_context, prefix, status):
    world = builders.announcement_world(prefix)
    title = f"Xəta {status} {prefix}"
    context, page = _open(login_context, world)
    _fill(page, title)
    fail_with(page, reverse("announcements:manage_create") + "$", status, times=1)
    _submit(page)
    page.wait_for_load_state("load")
    page.wait_for_timeout(800)
    assert builders.announcements(title) == 0
    # Xəta səhifəsindən «Geri» / formanı yenidən açmaq — yazılanlar yerində olmalıdır.
    _, page = _open(login_context, world, context=context)
    wait_until(lambda: _draft_restored(page, title), page=page, timeout=5, message=f"{status}-dən sonra qaralama itdi")


def test_lie_fi_submit_keeps_draft(login_context, prefix):
    world = builders.announcement_world(prefix)
    title = f"Lie-fi elan {prefix}"
    context, page = _open(login_context, world)
    _fill(page, title)
    hold = Hold(page, reverse("announcements:manage_create") + "$")
    _submit(page)
    wait_until(lambda: hold.routes, page=page, timeout=10)
    hold.drop()
    hold.stop()
    page.wait_for_timeout(1000)
    _, page = _open(login_context, world, context=context)
    wait_until(lambda: _draft_restored(page, title), page=page, timeout=5, message="lie-fi-dən sonra qaralama itdi")


def test_double_submit_creates_one(login_context, prefix):
    world = builders.announcement_world(prefix)
    title = f"İki klik {prefix}"
    context, page = _open(login_context, world)
    _fill(page, title)
    page.locator(f"{FORM} button[type=submit]").first.dblclick()
    page.wait_for_load_state("load")
    page.wait_for_timeout(1500)
    assert builders.announcements(title) == 1
