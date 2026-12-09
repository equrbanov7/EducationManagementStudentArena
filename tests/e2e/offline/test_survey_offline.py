"""Ssenari 6 — sorğu cavablandırma (şəxsli + anonim) internet kəsiləndə."""

from __future__ import annotations

import pytest

from . import builders
from .helpers import wait_until

FORM = "form[data-svr-form]"

FILL_JS = """(text) => {
    const form = document.querySelector('form[data-svr-form]');
    const seen = new Set();
    form.querySelectorAll('input[type=radio][name^=q_], input[type=checkbox][name^=q_]').forEach((input) => {
        if (seen.has(input.name)) return;
        seen.add(input.name);
        input.click();
    });
    form.querySelectorAll('input[type=text][name^=q_], textarea[name^=q_]').forEach((field) => {
        field.value = text;
        field.dispatchEvent(new Event('input', {bubbles: true}));
    });
    return seen.size;
}"""

TEXT_JS = """() => document.querySelector('form[data-svr-form] textarea[name^=q_]').value"""


def _open(login_context, ns, context=None):
    context = context or login_context(ns.student, ns.org.slug)
    page = context.new_page()
    page.goto(builders.survey_url(ns))
    page.wait_for_selector(FORM)
    return context, page


def _submit(page):
    page.locator(f"{FORM} [type=submit]").last.click()


@pytest.mark.parametrize("anonymous", [False, True])
def test_offline_answers_kept_submit_blocked_then_online_submit(login_context, prefix, anonymous):
    ns = builders.survey(prefix, anonymous=anonymous)
    context, page = _open(login_context, ns)
    context.set_offline(True)
    assert page.evaluate(FILL_JS, "Oflayn yazdım") > 0
    page.wait_for_timeout(1500)
    _submit(page)
    wait_until(lambda: page.locator("[data-svr-offline]").first.is_visible(), page=page, timeout=10)
    assert "survey" not in page.url or page.url.endswith(builders.survey_url(ns))
    assert builders.survey_state(ns)["participated"] == 0
    # Tab bağlanır, onlayn yenidən açılır — cavablar cihazdan bərpa olunur.
    page.close(run_before_unload=False)
    context.set_offline(False)
    _, page = _open(login_context, ns, context=context)
    wait_until(
        lambda: page.evaluate(TEXT_JS) == "Oflayn yazdım", page=page, timeout=10, message="cavablar bərpa olunmadı"
    )
    _submit(page)
    wait_until(lambda: builders.survey_state(ns)["participated"] == 1, page=page, timeout=20)
    state = builders.survey_state(ns)
    if anonymous:
        assert state["named"] == 0, f"anonim sorğu şəxsə bağlandı: {state}"
        assert state["drafts"] == 0, f"anonim sorğu serverdə qaralama saxladı: {state}"
        assert state["anonymous"] + state["pending"] == 1, state
    else:
        assert state["named"] == 1, state

    # Uğurdan sonra cihazdakı nüsxə silinir.
    def device_copies():
        try:
            return page.evaluate("() => Object.keys(localStorage).filter(k => k.startsWith('ems-survey-')).length")
        except Exception:  # noqa: BLE001 — «Təşəkkür» səhifəsinə keçid gedir
            return -1

    wait_until(lambda: device_copies() == 0, page=page, timeout=10, message="cihazdakı nüsxə silinmədi")


def test_lie_fi_submit_fails_then_back_and_resubmit_once(login_context, prefix):
    from .helpers import Hold

    ns = builders.survey(prefix, anonymous=False)
    context, page = _open(login_context, ns)
    page.evaluate(FILL_JS, "Wi-Fi var, internet yox")
    page.wait_for_timeout(1500)
    hold = Hold(page, builders.survey_url(ns) + "$")
    _submit(page)
    wait_until(lambda: hold.routes, page=page, timeout=10)
    hold.drop()
    hold.stop()
    page.wait_for_timeout(1500)
    assert builders.survey_state(ns)["participated"] == 0
    _, page = _open(login_context, ns, context=context)
    wait_until(lambda: page.evaluate(TEXT_JS) == "Wi-Fi var, internet yox", page=page, timeout=10)
    _submit(page)
    wait_until(lambda: builders.survey_state(ns)["participated"] == 1, page=page, timeout=20)
    assert builders.survey_state(ns)["named"] == 1


def test_response_lost_after_commit_not_double_counted(login_context, prefix):
    from .helpers import Hold

    ns = builders.survey(prefix, anonymous=True)
    context, page = _open(login_context, ns)
    page.evaluate(FILL_JS, "bir dəfə")
    page.wait_for_timeout(1200)
    hold = Hold(page, builders.survey_url(ns) + "$")
    _submit(page)
    wait_until(lambda: hold.routes, page=page, timeout=10)
    assert hold.deliver_and_lose() == 1
    hold.stop()
    assert builders.survey_state(ns)["participated"] == 1
    page = context.new_page()
    page.goto(builders.survey_url(ns))
    page.wait_for_timeout(1500)
    if page.locator(FORM).count():
        _submit(page)
        page.wait_for_timeout(2000)
    state = builders.survey_state(ns)
    assert state["participated"] == 1 and state["anonymous"] + state["pending"] == 1, state
