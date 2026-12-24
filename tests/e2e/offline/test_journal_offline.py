"""Ssenari 1 — jurnal grid-i (davamiyyət i/e · q/b, bal) internet kəsiləndə / zəif şəbəkədə.

Hər testin sonunda BAZA yoxlanılır: xana DƏQİQ bir dəfə, son yazılan dəyərlə."""

from __future__ import annotations

import os
from decimal import Decimal

import pytest
from playwright.sync_api import Error as PlaywrightError

from . import builders
from .helpers import Hold, cell_value, fail_with, set_cell, wait_until

STATUS = "[data-jd-autosave-status]"
LOCK = "[data-jd-offline]"
SAVE_POST = r"/registrar/.*|/jurnal/.*"


def _open(login_context, ns, **ctx):
    context = login_context(ns.teacher, ns.org.slug, **ctx)
    page = context.new_page()
    page.goto(_url(ns))
    try:
        page.wait_for_selector("form[data-jd-autosave]")
    except Exception:
        raise AssertionError(f"jurnal açılmadı: {page.url}\n{page.inner_text('body')[:1500]}")
    return context, page


def _url(ns):
    from django.urls import reverse

    return reverse("registrar:journal_detail", args=[ns.offering.id])


def _status(page):
    return page.locator(STATUS).first.inner_text()


def _db(ns, lesson=None):
    return {e: (s, sc) for e, s, sc in builders.marks(lesson or ns.lesson)}


def _wait_saved(page, ns, expected: dict, lesson=None, timeout=20):
    """expected: {enrollment: (status, score|None)}."""

    def ok():
        got = _db(ns, lesson)
        return all(got.get(e.id) == v for e, v in expected.items())

    wait_until(ok, timeout=timeout, page=page, message=f"bazada gözlənilən yoxdur: {_db(ns, lesson)}")


def _assert_once(ns, lesson=None):
    rows = builders.marks(lesson or ns.lesson)
    ids = [row[0] for row in rows]
    assert len(ids) == len(set(ids)), f"dublikat xana: {rows}"


def test_offline_type_reload_reconnect_saves_once(login_context, prefix):
    ns = builders.journal(prefix, students=3)
    e1, e2, e3 = ns.enrollments
    context, page = _open(login_context, ns)
    context.set_offline(True)
    set_cell(page, ns.lesson, e1, "qb")
    set_cell(page, ns.lesson, e2, "8")
    set_cell(page, ns.lesson, e3, "ie")
    wait_until(lambda: "İnternet" in _status(page), page=page, message="oflayn mesajı görünmədi")
    # Səhifədən çıxış xəbərdarlığı (beforeunload) — oflayn və yazılmamış xana var.
    assert page.evaluate("() => window.EMSJournalAutosave.atRisk()") is True
    # Oflayn yenilə: brauzer səhifəni yükləyə bilmir — eyni tabda xəta. Onlayn qayıdıb yenilə → qaralama bərpa.
    assert _db(ns) == {}
    context.set_offline(False)
    page.reload()  # beforeunload dialoqu headless-də avtomatik qəbul olunur
    page.wait_for_selector("form[data-jd-autosave]")
    _wait_saved(page, ns, {e1: ("absent", None), e2: ("present", Decimal("8")), e3: ("present", None)})
    _assert_once(ns)


def test_offline_then_online_event_flushes_without_reload(login_context, prefix):
    ns = builders.journal(prefix, students=2)
    e1, e2 = ns.enrollments
    context, page = _open(login_context, ns)
    context.set_offline(True)
    set_cell(page, ns.lesson, e1, "7")
    page.wait_for_timeout(1500)
    set_cell(page, ns.lesson, e1, "9")  # oflayn düzəliş — son dəyər qalmalıdır
    set_cell(page, ns.lesson, e2, "qb")
    page.wait_for_timeout(1200)
    assert "İnternet" in _status(page)
    context.set_offline(False)
    _wait_saved(page, ns, {e1: ("present", Decimal("9")), e2: ("absent", None)})
    # Qeydlər çatandan sonra jurnal təzə məlumatla özü açılır (2026-12-24).
    page.wait_for_selector(LOCK, state="hidden", timeout=20000)
    page.wait_for_selector("form[data-jd-autosave]")
    assert cell_value(page, ns.lesson, e1) == "9"
    _assert_once(ns)


def test_offline_locks_page_and_reconnect_reloads_fresh(login_context, prefix):
    """İnternet kəsiləndə jurnal bağlanır; qayıdanda qeyd yazılır və səhifə yenilənir (sahib 2026-12-24)."""
    ns = builders.journal(prefix, students=2)
    e1, _ = ns.enrollments
    context, page = _open(login_context, ns)
    page.evaluate("() => { window.__old = true; }")
    set_cell(page, ns.lesson, e1, "8")
    context.set_offline(True)
    page.wait_for_selector(LOCK, state="visible", timeout=3000)
    assert "İnternet kəsilib" in page.locator(LOCK).inner_text()
    assert page.evaluate("() => document.querySelector('.jd-page').inert") is True
    shot = os.environ.get("E2E_SHOT")
    if shot:
        page.screenshot(path=shot)
    context.set_offline(False)
    _wait_saved(page, ns, {e1: ("present", Decimal("8"))})
    page.wait_for_function("() => !window.__old && document.readyState === 'complete'", timeout=30000)
    assert not page.locator(LOCK).is_visible()
    assert cell_value(page, ns.lesson, e1) == "8"
    _assert_once(ns)


def test_wifi_without_internet_is_detected(login_context, prefix):
    ns = builders.journal(prefix, students=1)
    context, page = _open(login_context, ns)
    context.route("**/journal_idle_close*.css?t=*", lambda route: route.abort())
    page.wait_for_selector(LOCK, state="visible", timeout=30000)
    context.unroute("**/journal_idle_close*.css?t=*")
    page.wait_for_selector(LOCK, state="hidden", timeout=20000)


def test_reload_while_offline_keeps_draft_then_restores(login_context, prefix):
    """Oflayn yazılır, tab BAĞLANIR (brauzer «öldürülür»), yeni tab onlayn açılır → qaralama bərpa olunur və yazılır."""
    ns = builders.journal(prefix, students=2)
    e1, e2 = ns.enrollments
    context, page = _open(login_context, ns)
    context.set_offline(True)
    set_cell(page, ns.lesson, e1, "6")
    set_cell(page, ns.lesson, e2, "qb")
    page.wait_for_timeout(1200)
    page.close(run_before_unload=False)  # tab birdən bağlanır
    context.set_offline(False)
    page = context.new_page()
    page.goto(_url(ns))
    page.wait_for_selector("form[data-jd-autosave]")
    assert cell_value(page, ns.lesson, e1) == "6"
    _wait_saved(page, ns, {e1: ("present", Decimal("6")), e2: ("absent", None)})
    _assert_once(ns)


def test_lie_fi_request_hangs_then_lost_response_retry_not_conflict(login_context, prefix):
    """navigator.onLine=true, sorğu ilişir; sonra serverə çatır amma cavab itir → təkrar «toqquşma» sayılmır."""
    ns = builders.journal(prefix, students=1)
    (e1,) = ns.enrollments
    context, page = _open(login_context, ns)
    hold = Hold(page, _url(ns) + "$")
    set_cell(page, ns.lesson, e1, "5")
    wait_until(lambda: hold.routes, page=page, message="göndəriş olmadı")
    # İstifadəçi yazmağa davam edir (sorğu uçuşdadır).
    set_cell(page, ns.lesson, e1, "6")
    page.wait_for_timeout(1000)
    assert hold.deliver_and_lose() == 1  # server 5 yazdı, cavab itdi
    wait_until(lambda: _db(ns).get(e1.id) == ("present", Decimal("5")), page=page)
    hold.stop()
    # Təkrar cəhd (geri çəkilmə ≤ 2-4 s) — 6 yazılmalı, «toqquşma» yox.
    _wait_saved(page, ns, {e1: ("present", Decimal("6"))}, timeout=30)
    wait_until(lambda: "Yadda saxlanıldı" in _status(page), page=page, timeout=15)
    _assert_once(ns)


def test_lie_fi_request_timeout_shows_offline_and_retries(login_context, prefix):
    ns = builders.journal(prefix, students=1)
    (e1,) = ns.enrollments
    context, page = _open(login_context, ns)
    hold = Hold(page, _url(ns) + "$")
    set_cell(page, ns.lesson, e1, "4")
    wait_until(lambda: hold.routes, page=page)
    # 20 s ilişən sorğu kəsilir → «İnternet yoxdur» (onLine=true olsa da), sonra təkrar.
    wait_until(lambda: "İnternet" in _status(page), page=page, timeout=30)
    hold.drop()
    hold.stop()
    _wait_saved(page, ns, {e1: ("present", Decimal("4"))}, timeout=40)
    _assert_once(ns)


@pytest.mark.parametrize("status", [500, 502, 503, 504, 429])
def test_server_errors_keep_and_retry(login_context, prefix, status):
    ns = builders.journal(prefix, students=1)
    (e1,) = ns.enrollments
    context, page = _open(login_context, ns)
    counter = fail_with(page, _url(ns) + "$", status, times=2)
    set_cell(page, ns.lesson, e1, "qb")
    wait_until(lambda: counter["n"] >= 1, page=page)
    wait_until(lambda: "Xəta" in _status(page) or "İnternet" in _status(page), page=page)
    _wait_saved(page, ns, {e1: ("absent", None)}, timeout=40)
    _assert_once(ns)


def test_413_keeps_draft_and_tells_user(login_context, prefix):
    ns = builders.journal(prefix, students=1)
    (e1,) = ns.enrollments
    context, page = _open(login_context, ns)
    fail_with(page, _url(ns) + "$", 413, times=1)
    set_cell(page, ns.lesson, e1, "3")
    wait_until(lambda: page.locator("[data-jd-autosave-retry]").first.is_visible(), page=page)
    kept = page.evaluate("() => window.EMSJournalUnsent.list().length")  # brauzer seyfi (2026-12-23)
    assert kept == 1
    page.locator("[data-jd-autosave-retry]").first.click()
    _wait_saved(page, ns, {e1: ("present", Decimal("3"))})


def test_two_tabs_second_tab_is_locked_and_takes_over_fresh(login_context, prefix):
    """Bir jurnal — bir vərəq (2026-12-23): ikinci vərəq bağlıdır, «Burada davam et» təzə dəyərlə açır."""
    ns = builders.journal(prefix, students=1)
    (e1,) = ns.enrollments
    context, page_a = _open(login_context, ns)
    page_b = context.new_page()
    page_b.goto(_url(ns))
    page_b.wait_for_selector("[data-jd-tablock]", state="visible", timeout=10000)
    set_cell(page_a, ns.lesson, e1, "7")
    _wait_saved(page_a, ns, {e1: ("present", Decimal("7"))})
    page_b.locator("[data-jd-tablock-take]").click()
    page_b.wait_for_selector("[data-jd-tablock]", state="hidden", timeout=20000)
    page_b.wait_for_selector("form[data-jd-autosave]")
    assert cell_value(page_b, ns.lesson, e1) == "7"
    page_a.wait_for_selector("[data-jd-tablock]", state="visible", timeout=10000)
    _assert_once(ns)


def test_two_devices_stale_cell_is_not_overwritten(login_context, prefix):
    """İki cihaz (ayrı kontekstlər, ayrı localStorage): B köhnə vərəqdən yazır → A-nın dəyəri qalır, B-yə deyilir."""
    ns = builders.journal(prefix, students=1)
    (e1,) = ns.enrollments
    _, page_a = _open(login_context, ns)
    ctx_b, page_b = _open(login_context, ns)
    set_cell(page_a, ns.lesson, e1, "9")
    _wait_saved(page_a, ns, {e1: ("present", Decimal("9"))})
    set_cell(page_b, ns.lesson, e1, "2")
    page_b.wait_for_timeout(3500)
    assert _db(ns)[e1.id] == ("present", Decimal("9"))
    assert "dəyişdirilib" in page_b.locator(STATUS).first.inner_text()


def test_large_grid_offline_flush_all_in_one_go(login_context, prefix):
    ns = builders.journal(prefix, students=120)
    context, page = _open(login_context, ns)
    context.set_offline(True)
    values = ["qb", "ie"] + [str(n) for n in range(0, 11)]
    expected = {}
    for index, enrollment in enumerate(ns.enrollments):
        value = values[index % len(values)]
        set_cell(page, ns.lesson, enrollment, value)
        expected[enrollment] = (
            ("absent", None) if value == "qb" else ("present", None if value == "ie" else Decimal(value))
        )
    page.wait_for_timeout(1500)
    context.set_offline(False)
    _wait_saved(page, ns, expected, timeout=60)
    assert len(builders.marks(ns.lesson)) == 120
    _assert_once(ns)


def test_double_save_button_click_writes_once(login_context, prefix):
    ns = builders.journal(prefix, students=1)
    (e1,) = ns.enrollments
    context, page = _open(login_context, ns)
    set_cell(page, ns.lesson, e1, "8")
    save = page.locator("form[data-jd-autosave] button[type=submit]").first
    if save.count():
        save.dblclick()
        page.wait_for_load_state("domcontentloaded")
    _wait_saved(page, ns, {e1: ("present", Decimal("8"))})
    _assert_once(ns)


def test_bfcache_back_with_pending_reloads_fresh(login_context, prefix):
    ns = builders.journal(prefix, students=1)
    (e1,) = ns.enrollments
    context, page = _open(login_context, ns)
    context.set_offline(True)
    set_cell(page, ns.lesson, e1, "qb")
    page.wait_for_timeout(1200)
    context.set_offline(False)
    page.goto("/")  # başqa səhifə (beacon göndərilir)
    try:
        page.go_back(wait_until="commit")
    except PlaywrightError as err:  # qayıdan səhifə özü dərhal yenilənir — brauzer əvvəlki keçidi «ABORTED» sayır
        assert "ERR_ABORTED" in str(err)
    page.wait_for_selector("form[data-jd-autosave]")
    _wait_saved(page, ns, {e1: ("absent", None)})
    assert cell_value(page, ns.lesson, e1) == "qb"
    _assert_once(ns)


def test_lie_fi_full_save_button_does_not_lose_draft(login_context, prefix):
    """«Yadda saxla» (tam POST) yolda qırılır → brauzer xəta səhifəsi. Qayıdanda yazılan xanalar itməməlidir."""
    ns = builders.journal(prefix, students=2)
    e1, e2 = ns.enrollments
    context, page = _open(login_context, ns)
    hold = Hold(page, _url(ns) + "$")
    set_cell(page, ns.lesson, e1, "qb")
    set_cell(page, ns.lesson, e2, "6")
    page.evaluate("() => document.querySelector('form[data-jd-autosave] button[type=submit]').click()")
    wait_until(lambda: hold.routes, page=page)
    page.wait_for_timeout(500)
    hold.drop()
    hold.stop()
    page.wait_for_timeout(1000)
    assert _db(ns) == {}
    page.goto(_url(ns))  # internet qayıdıb — müəllim jurnalı yenidən açır
    page.wait_for_selector("form[data-jd-autosave]")
    _wait_saved(page, ns, {e1: ("absent", None), e2: ("present", Decimal("6"))})
    _assert_once(ns)


def test_session_expired_while_offline_then_relogin_saves(login_context, prefix):
    from django.contrib.sessions.models import Session

    from .conftest import session_cookie

    ns = builders.journal(prefix, students=1)
    (e1,) = ns.enrollments
    context, page = _open(login_context, ns)
    context.set_offline(True)
    set_cell(page, ns.lesson, e1, "5")
    page.wait_for_timeout(1500)
    assert "İnternet" in _status(page)
    Session.objects.filter(session_key=context.cookies()[0]["value"]).delete()  # oflayn ikən sessiya bitir
    context.set_offline(False)
    wait_until(lambda: "Sessiya" in _status(page), page=page, timeout=20, message=f"status: {_status(page)}")
    assert _db(ns) == {}
    context.add_cookies([session_cookie(ns.teacher, ns.org.slug)])  # yenidən giriş
    page.goto(_url(ns))
    page.wait_for_selector("form[data-jd-autosave]")
    _wait_saved(page, ns, {e1: ("present", Decimal("5"))})


def test_empty_cell_window_expires_while_offline_user_is_told(login_context, prefix):
    """Oflayn ikən boş xananın yazma müddəti bitir → server yazmır; xana səssizcə itmir — mətn göstərilir."""
    import datetime

    from apps.registrar.models import Lesson

    ns = builders.journal(prefix, students=1)
    (e1,) = ns.enrollments
    context, page = _open(login_context, ns)
    context.set_offline(True)
    set_cell(page, ns.lesson, e1, "qb")
    page.wait_for_timeout(1500)
    with builders.bypass_rls():
        old = ns.lesson.created_at - datetime.timedelta(days=30)
        Lesson.objects.filter(pk=ns.lesson.pk).update(created_at=old, date=ns.lesson.date - datetime.timedelta(days=30))
    context.set_offline(False)
    page.wait_for_timeout(5000)
    status = _status(page)
    got = _db(ns)
    print("STATUS", status, got)
    assert got == {} or got == {e1.id: ("absent", None)}
    if not got:
        assert status and "Yadda saxlanıldı" != status.split(" · ")[0], "yazılmayan xana barədə mətn yoxdur"
