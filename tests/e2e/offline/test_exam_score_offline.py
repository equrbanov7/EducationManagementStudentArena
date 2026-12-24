"""Ssenari 2 — «İmtahan balının daxil edilməsi» (Midterm + Final) internet kəsiləndə / zəif şəbəkədə.

Baza yoxlaması: hər tələbəyə DƏQİQ bir yazı (`ExamScoreEntry`), bal = son daxil edilən."""

from __future__ import annotations

import os
from decimal import Decimal

import pytest
from playwright.sync_api import Error as PlaywrightError

from . import builders
from .helpers import Hold, wait_until

LOCK = "[data-ese-offline]"  # «İnternet kəsilib» pəncərəsi (sahib 2026-12-24)

# Bal sual sütunlarına paylanır (Midterm 1 × 30, Final 5 × 10): 41 → 10+10+10+10+1. Qaytarır: cəm.
SET_Q_JS = """([enrollment, value]) => {
    const selects = [...document.querySelectorAll(`select[name^="q__${enrollment}__"]`)].filter(s => !s.disabled);
    let left = Number(value);
    selects.forEach((select) => {
        const part = Math.min(left, Number(select.getAttribute('data-max')));
        left -= part;
        select.value = String(part);
        select.dispatchEvent(new Event('input', {bubbles: true}));
        select.dispatchEvent(new Event('change', {bubbles: true}));
    });
    return String(selects.reduce((sum, s) => sum + Number(s.value || 0), 0));
}"""
Q_VALUE_JS = """(enrollment) => {
    const selects = [...document.querySelectorAll(`select[name^="q__${enrollment}__"]`)].filter(s => !s.disabled);
    if (selects.every(s => s.value === '')) return '';
    return String(selects.reduce((sum, s) => sum + Number(s.value || 0), 0));
}"""


def _open(login_context, ns, assessment="midterm", user=None, context=None):
    context = context or login_context(user or ns.center, ns.org.slug)
    page = context.new_page()
    page.goto(builders.exam_score_url(ns, assessment))
    page.wait_for_selector("[data-ese-root][data-ese-draft-ready='1']")
    return context, page


def _set(page, enrollment, value):
    assert page.evaluate(SET_Q_JS, [str(enrollment.pk), str(value)]) == str(value)


def _value(page, enrollment):
    return page.evaluate(Q_VALUE_JS, str(enrollment.pk))


def _entries(ns, enrollment):
    from apps.registrar.models import ExamScoreEntry

    with builders.bypass_rls():
        return list(
            ExamScoreEntry.objects.filter(enrollment=enrollment)
            .exclude(kind="concession")
            .values_list("new_score", flat=True)
        )


def _score(ns, enrollment, assessment):
    from apps.registrar import interim_components
    from apps.registrar.models import ComponentScore, FinalGrade

    with builders.bypass_rls():
        if assessment == "midterm":
            component = interim_components.ensure_kollokviums(ns.offering)[0]
            row = ComponentScore.objects.filter(component=component, enrollment=enrollment).first()
            return row.score if row else None
        row = FinalGrade.objects.filter(enrollment=enrollment).first()
        return row.exam_score if row else None


def _dialog_error(page):
    box = page.locator("[data-ese-dialog-error]")
    return box.inner_text() if box.count() and box.is_visible() else ""


def _open_dialog(page):
    page.locator("[data-ese-save]").first.click()
    page.wait_for_selector("#eseSaveDialog:not([hidden])")


def _wait_draft_local(page):
    wait_until(lambda: "cihazda" in page.locator("[data-ese-draft-status]").first.inner_text(), page=page)


@pytest.mark.parametrize("assessment,a,b", [("midterm", 21, 17), ("final", 41, 33)])
def test_offline_type_reload_restore_confirm_blocked_then_saved(login_context, prefix, assessment, a, b):
    ns = builders.exam_scores(prefix)
    e1, e2 = ns.enrollments
    context, page = _open(login_context, ns, assessment)
    context.set_offline(True)
    _set(page, e1, a)
    _set(page, e2, b)
    _wait_draft_local(page)
    # Oflayn səhifə bağlıdır: «Yadda saxla» basıla bilmir, ballar ekranda qalır.
    page.wait_for_selector(LOCK, state="visible")
    with pytest.raises(PlaywrightError):
        page.locator("[data-ese-save]").first.click(timeout=800)
    assert page.url.endswith("ese_full=1")
    assert (_value(page, e1), _value(page, e2)) == (str(a), str(b))
    assert _entries(ns, e1) == []
    # Tab bağlanır (oflayn), sonra onlayn yeni tab — qaralama bərpa olunur.
    page.close(run_before_unload=False)
    context.set_offline(False)
    _, page = _open(login_context, ns, assessment, context=context)
    wait_until(lambda: _value(page, e1) == str(a), page=page, message="qaralama bərpa olunmadı")
    assert _value(page, e2) == str(b)
    _open_dialog(page)
    page.locator("[data-ese-confirm]").click()
    page.wait_for_load_state("load")
    wait_until(lambda: _score(ns, e1, assessment) == Decimal(a), page=page, timeout=20)
    assert _score(ns, e2, assessment) == Decimal(b)
    assert _entries(ns, e1) == [Decimal(a)] and _entries(ns, e2) == [Decimal(b)]
    # Uğurdan sonra köhnə qaralama yenidən bərpa olunmur.
    _, page = _open(login_context, ns, assessment, context=context)
    page.wait_for_timeout(1500)
    assert page.locator("[data-ese-draftbar]").count() == 0


@pytest.mark.parametrize("assessment,a", [("midterm", 21), ("final", 41)])
def test_offline_locks_then_reloads_with_scores_in_place(login_context, prefix, assessment, a):
    """İnternet kəsilir → səhifə bağlanır; qayıdır → təzə açılır, yazılan ballar xanalarda qalır, sonra yazılır."""
    ns = builders.exam_scores(prefix)
    e1, e2 = ns.enrollments
    context, page = _open(login_context, ns, assessment)
    _set(page, e1, a)
    context.set_offline(True)
    page.wait_for_selector(LOCK, state="visible")
    if os.environ.get("E2E_SHOT"):
        page.screenshot(path=os.environ["E2E_SHOT"].replace(".png", f"-bal-{assessment}.png"))
    page.evaluate("() => { window.__old = true; }")
    context.set_offline(False)
    page.wait_for_function("() => !window.__old", timeout=20000)
    page.wait_for_selector("[data-ese-root][data-ese-draft-ready='1']")
    wait_until(lambda: _value(page, e1) == str(a), page=page, message="yenilənmədən sonra bal itdi")
    page.wait_for_selector(LOCK, state="hidden")
    wait_until(lambda: page.get_by_text("amma hələ sistemə yazılmayıb").count(), page=page, timeout=8)
    if os.environ.get("E2E_SHOT"):
        page.screenshot(path=os.environ["E2E_SHOT"].replace(".png", f"-bal-{assessment}-sonra.png"))
    assert _entries(ns, e1) == []
    _open_dialog(page)
    page.locator("[data-ese-confirm]").click()
    wait_until(lambda: _entries(ns, e1) == [Decimal(a)], page=page, timeout=20)
    assert _entries(ns, e2) == []


def test_lie_fi_confirm_post_fails_then_back_restores_and_saves_once(login_context, prefix):
    """Ping keçir, amma tam səhifə POST yolda qırılır → xəta səhifəsi; «Geri» → ballar yerində; ikinci cəhd — bir yazı."""
    ns = builders.exam_scores(prefix)
    e1, _ = ns.enrollments
    context, page = _open(login_context, ns)
    _set(page, e1, 19)
    page.wait_for_timeout(1600)
    hold = Hold(page, r"/accounts/imtahan-bali/$")
    _open_dialog(page)
    page.locator("[data-ese-confirm]").click()
    wait_until(lambda: hold.routes, page=page, timeout=15)
    hold.drop()
    hold.stop()
    page.wait_for_timeout(1000)
    assert _entries(ns, e1) == []
    page.go_back()
    page.wait_for_timeout(500)
    if "ese_full" not in page.url:  # xəta səhifəsi tarixçədə ayrıca qeyd deyilsə
        page.goto(builders.exam_score_url(ns))
    page.wait_for_selector("[data-ese-root][data-ese-draft-ready='1']")
    wait_until(lambda: _value(page, e1) == "19", page=page, message="«Geri»dən sonra bal itdi")
    _open_dialog(page)
    page.locator("[data-ese-confirm]").click()
    wait_until(lambda: _entries(ns, e1) == [Decimal(19)], page=page, timeout=20)


def test_response_lost_after_commit_is_not_double_applied(login_context, prefix):
    ns = builders.exam_scores(prefix)
    e1, _ = ns.enrollments
    context, page = _open(login_context, ns)
    _set(page, e1, 25)
    page.wait_for_timeout(1600)
    hold = Hold(page, r"/accounts/imtahan-bali/$")
    _open_dialog(page)
    page.locator("[data-ese-confirm]").click()
    wait_until(lambda: hold.routes, page=page, timeout=15)
    assert hold.deliver_and_lose() == 1
    hold.stop()
    assert _entries(ns, e1) == [Decimal(25)]
    # İstifadəçi «yazılmadı» düşünüb səhifəyə qayıdır və yenidən təsdiqləməyə çalışır.
    _, page = _open(login_context, ns, context=context)
    page.wait_for_timeout(1500)
    assert _value(page, e1) == "25"  # bazadakı dəyər; köhnəlmiş qaralama üstünə yazılmır
    page.locator("[data-ese-save]").first.click()
    page.wait_for_timeout(800)
    assert _entries(ns, e1) == [Decimal(25)]


def test_double_click_confirm_writes_once(login_context, prefix):
    ns = builders.exam_scores(prefix)
    e1, e2 = ns.enrollments
    context, page = _open(login_context, ns)
    _set(page, e1, 11)
    _set(page, e2, 12)
    _open_dialog(page)
    page.locator("[data-ese-confirm]").dblclick()
    page.wait_for_timeout(300)
    try:
        page.locator("[data-ese-confirm]").click(timeout=1500)
    except Exception:  # noqa: BLE001 — düymə kilidlidir / səhifə gedib
        pass
    wait_until(lambda: _entries(ns, e1) == [Decimal(11)], page=page, timeout=20)
    page.wait_for_timeout(2000)
    assert _entries(ns, e1) == [Decimal(11)] and _entries(ns, e2) == [Decimal(12)]


def test_session_expired_confirm_says_session_not_offline_then_relogin_saves(login_context, prefix):
    from django.contrib.sessions.models import Session

    ns = builders.exam_scores(prefix)
    e1, _ = ns.enrollments
    context, page = _open(login_context, ns)
    _set(page, e1, 23)
    page.wait_for_timeout(1600)
    Session.objects.filter(session_key=context.cookies()[0]["value"]).delete()
    _open_dialog(page)
    page.locator("[data-ese-confirm]").click()
    wait_until(lambda: _dialog_error(page), page=page)
    text = _dialog_error(page)
    assert "Sessiya" in text and "İnternet" not in text
    # Yenidən giriş (yeni sessiya kukisi) → səhifə → qaralama → təsdiq.
    from .conftest import session_cookie

    context.add_cookies([session_cookie(ns.center, ns.org.slug)])
    _, page = _open(login_context, ns, context=context)
    wait_until(lambda: _value(page, e1) == "23", page=page, message="girişdən sonra qaralama bərpa olunmadı")
    _open_dialog(page)
    page.locator("[data-ese-confirm]").click()
    wait_until(lambda: _entries(ns, e1) == [Decimal(23)], page=page, timeout=20)


def test_offline_session_ping_does_not_claim_session_expired(login_context, prefix):
    ns = builders.exam_scores(prefix)
    e1, _ = ns.enrollments
    context, page = _open(login_context, ns)
    _set(page, e1, 9)
    context.set_offline(True)
    page.evaluate("() => window.EMSSession && window.EMSSession.ping(true)")
    page.wait_for_timeout(1500)
    assert page.evaluate("() => window.EMSSession.isExpired()") is False
    assert page.locator("[data-ems-session]").first.is_hidden()


def test_new_tab_full_mode_survives_reload(login_context, prefix):
    ns = builders.exam_scores(prefix)
    e1, _ = ns.enrollments
    context, page = _open(login_context, ns)
    assert page.locator(".profile-page--full").count() == 1
    _set(page, e1, 14)
    page.wait_for_timeout(1600)
    page.reload()
    page.wait_for_selector("[data-ese-root][data-ese-draft-ready='1']")
    assert page.locator(".profile-page--full").count() == 1
    wait_until(lambda: _value(page, e1) == "14", page=page)


def test_client_clock_ahead_does_not_hide_open_window(login_context, prefix):
    """Yazıdan sonra 1 saatlıq pəncərə: kompüter saatı 70 dəq. irəlidirsə sətir dərhal «Yekun» olmamalıdır."""
    import datetime

    ns = builders.exam_scores(prefix)
    e1, _ = ns.enrollments
    context, page = _open(login_context, ns)
    _set(page, e1, 20)
    _open_dialog(page)
    page.locator("[data-ese-confirm]").click()
    wait_until(lambda: _entries(ns, e1) == [Decimal(20)], page=page, timeout=20)
    skewed = context.new_page()
    skewed.clock.set_system_time(datetime.datetime.now() + datetime.timedelta(minutes=70))
    skewed.goto(builders.exam_score_url(ns))
    skewed.wait_for_selector("[data-ese-root][data-ese-draft-ready='1']")
    skewed.wait_for_timeout(1500)
    row = skewed.locator(f"[data-ese-row][data-enrollment='{e1.pk}']")
    assert row.get_attribute("data-final") == "0", "saat fərqi açıq pəncərəni bağladı"


def test_client_clock_behind_offline_draft_beats_older_server_draft(login_context, prefix):
    """Server qaralaması (onlayn) → oflayn düzəliş (saat 2 saat GERİ) → yenilə: oflayn düzəliş itməməlidir."""
    import datetime

    ns = builders.exam_scores(prefix)
    e1, _ = ns.enrollments
    context = login_context(ns.center, ns.org.slug)
    page = context.new_page()
    page.clock.set_system_time(datetime.datetime.now() - datetime.timedelta(hours=2))
    page.goto(builders.exam_score_url(ns))
    page.wait_for_selector("[data-ese-root][data-ese-draft-ready='1']")
    _set(page, e1, 10)
    wait_until(lambda: "Qaralama saxlanıldı" in page.locator("[data-ese-draft-status]").first.inner_text(), page=page)
    context.set_offline(True)
    _set(page, e1, 27)
    _wait_draft_local(page)
    page.close(run_before_unload=False)
    context.set_offline(False)
    page = context.new_page()
    page.clock.set_system_time(datetime.datetime.now() - datetime.timedelta(hours=2))
    page.goto(builders.exam_score_url(ns))
    page.wait_for_selector("[data-ese-root][data-ese-draft-ready='1']")
    page.wait_for_timeout(1500)
    assert _value(page, e1) == "27", "oflayn düzəliş köhnə server qaralaması ilə əvəz olundu"


def test_edit_window_closes_while_offline_change_is_not_silently_dropped(login_context, prefix):
    """1 saatlıq pəncərə oflayn ikən bağlanır: yazılmamış düzəliş SƏSSİZ itmir — ad, köhnə → yeni, yol göstərilir;
    tab bağlanıb yenidən açılanda da."""
    import datetime

    from django.utils import timezone

    from apps.registrar.models import ExamScoreEntry

    ns = builders.exam_scores(prefix)
    e1, _ = ns.enrollments
    context, page = _open(login_context, ns)
    _set(page, e1, 20)
    _open_dialog(page)
    page.locator("[data-ese-confirm]").click()
    wait_until(lambda: _entries(ns, e1) == [Decimal(20)], page=page, timeout=20)
    _, page = _open(login_context, ns, context=context)
    row = f"[data-ese-row][data-enrollment='{e1.pk}']"
    assert page.locator(row).get_attribute("data-edit-until")
    context.set_offline(True)
    _set(page, e1, 25)
    _wait_draft_local(page)
    with builders.bypass_rls():  # vaxt keçir: server və brauzer üçün pəncərə bağlanır
        ExamScoreEntry.objects.filter(enrollment=e1).update(created_at=timezone.now() - datetime.timedelta(hours=2))
    page.evaluate(
        "(sel) => document.querySelector(sel).setAttribute('data-edit-until', new Date(Date.now() - 1000).toISOString())",
        row,
    )
    warning = page.locator("[data-ese-window-lost]")
    wait_until(lambda: warning.count() and warning.is_visible(), page=page, timeout=5, message="xəbərdarlıq yoxdur")
    text = warning.inner_text()
    assert "20 → 25" in text and ns.enrollments[0].student.username in text, text
    page.close(run_before_unload=False)
    context.set_offline(False)
    _, page = _open(login_context, ns, context=context)
    warning = page.locator("[data-ese-window-lost]")
    wait_until(lambda: warning.count() and "20 → 25" in warning.inner_text(), page=page, timeout=5)
    assert _entries(ns, e1) == [Decimal(20)]


def test_concession_submit_offline_keeps_input_and_tells_user(login_context, prefix, tmp_path):
    from apps.registrar.models import ExamScoreEntry

    ns = builders.exam_scores(prefix)
    e1, _ = ns.enrollments
    context, page = _open(login_context, ns, "final")
    _set(page, e1, 31)
    _open_dialog(page)
    page.locator("[data-ese-confirm]").click()
    wait_until(lambda: _entries(ns, e1) == [Decimal(31)], page=page, timeout=20)
    _, page = _open(login_context, ns, "final", context=context)
    page.locator(f"[data-ese-concession-open='grant'][data-enrollment='{e1.pk}']").click()
    dialog = page.locator("#eseConcessionDialog")
    wait_until(lambda: dialog.is_visible(), page=page, timeout=5)
    pdf = tmp_path / "qerar.pdf"
    pdf.write_bytes(b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n")
    dialog.locator("[name=amount]").fill("2")
    granter = dialog.locator("[name=granter_name]")
    if granter.is_visible():
        granter.fill("Rəşad Əliyev")
    dialog.locator("[name=note]").last.fill("Rektorluğun qərarı")
    dialog.locator("[name=evidence]").set_input_files(str(pdf))
    context.set_offline(True)
    page.wait_for_selector(LOCK, state="visible")
    with pytest.raises(PlaywrightError):
        dialog.locator("[type=submit]").click(timeout=800)
    assert "ese_full=1" in page.url, "oflayn göndəriş xəta səhifəsinə getdi"
    assert dialog.is_visible(), "dialoq bağlandı"
    assert dialog.locator("[name=amount]").input_value() == "2"
    assert page.evaluate("() => document.querySelector('#eseConcessionDialog [name=evidence]').files.length") == 1
    context.set_offline(False)
    page.wait_for_selector(LOCK, state="hidden", timeout=15000)  # açıq dialoq var — səhifə yenilənmir
    assert dialog.is_visible() and dialog.locator("[name=amount]").input_value() == "2"
    dialog.locator("[type=submit]").click()
    page.wait_for_load_state("load")
    with builders.bypass_rls():
        wait_until(
            lambda: ExamScoreEntry.objects.filter(enrollment=e1, kind="concession").count() == 1, page=page, timeout=15
        )
