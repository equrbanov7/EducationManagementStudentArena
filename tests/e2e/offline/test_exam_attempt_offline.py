"""Ssenari 3 — tələbənin onlayn (yazılı) imtahanı: internet imtahanın ortasında kəsilir.

Baza yoxlaması: hər sualın cavabı serverdə son yazılan mətndir; cəhdin statusu."""

from __future__ import annotations

from datetime import timedelta

from django.utils import timezone

import pytest

from . import builders
from .helpers import Hold, wait_until

TYPE_JS = """([qid, text]) => {
    const area = document.querySelector(`textarea[name="q_${qid}"]`);
    area.value = text;
    area.dispatchEvent(new Event('input', {bubbles: true}));
    area.dispatchEvent(new Event('change', {bubbles: true}));
    return area.value;
}"""


def _open(login_context, ns, context=None):
    context = context or login_context(ns.student, ns.org.slug)
    page = context.new_page()
    page.goto(builders.take_exam_url(ns))
    page.wait_for_selector("#exam-form")
    return context, page


def _type(page, question, text):
    assert page.evaluate(TYPE_JS, [question.id, text]) == text


def _saved(ns, expected):
    got = builders.answers(ns)
    return all(got.get(q.id) == text for q, text in expected.items())


def _finish(page):
    page.locator("#finish-btn").click()
    page.locator("#confirmFinishBtn").click()


def test_offline_mid_exam_answers_reach_server_after_reconnect(login_context, prefix):
    ns = builders.written_exam(prefix)
    q1, q2, q3 = ns.questions
    context, page = _open(login_context, ns)
    _type(page, q1, "onlayn cavab")
    wait_until(lambda: _saved(ns, {q1: "onlayn cavab"}), page=page, timeout=40)
    context.set_offline(True)
    _type(page, q2, "oflayn cavab 2")
    _type(page, q3, "oflayn cavab 3")
    _type(page, q1, "oflayn düzəliş 1")
    page.wait_for_timeout(3000)
    assert builders.answers(ns)[q2.id] == ""
    context.set_offline(False)
    wait_until(
        lambda: _saved(ns, {q1: "oflayn düzəliş 1", q2: "oflayn cavab 2", q3: "oflayn cavab 3"}),
        page=page,
        timeout=60,
        message=f"cavablar çatmadı: {builders.answers(ns)}",
    )
    assert builders.attempt_status(ns) == "in_progress"


def test_reload_same_tab_after_offline_restores_and_saves(login_context, prefix):
    """Oflayn yazılır, tab YENİLƏNİR (eyni tab): sessionStorage qaralaması bərpa olunur və serverə gedir."""
    ns = builders.written_exam(prefix)
    q1, q2, _ = ns.questions
    context, page = _open(login_context, ns)
    context.set_offline(True)
    _type(page, q1, "yenilənmədən əvvəl")
    _type(page, q2, "ikinci")
    page.wait_for_timeout(2500)
    context.set_offline(False)
    page.reload()
    page.wait_for_selector("#exam-form")
    wait_until(
        lambda: _saved(ns, {q1: "yenilənmədən əvvəl", q2: "ikinci"}),
        page=page,
        timeout=60,
        message=f"qaralama serverə çatmadı: {builders.answers(ns)}",
    )


@pytest.mark.xfail(
    strict=True,
    reason="MƏLUM HƏD: imtahan cavab qaralaması qəsdən sessionStorage-dədir (paylaşılan zal kompüterində növbəti "
    "tələbə oxumasın) — oflayn ikən TAB BAĞLANARSA son avtomatik yazıdan sonrakı cavablar itir.",
)
def test_tab_closed_offline_reopened_online_restores_and_saves(login_context, prefix):
    ns = builders.written_exam(prefix)
    q1, q2, _ = ns.questions
    context, page = _open(login_context, ns)
    context.set_offline(True)
    _type(page, q1, "bağlanmadan əvvəl")
    _type(page, q2, "ikinci")
    page.wait_for_timeout(2500)
    page.close(run_before_unload=False)
    context.set_offline(False)
    _, page = _open(login_context, ns, context=context)
    wait_until(lambda: _saved(ns, {q1: "bağlanmadan əvvəl", q2: "ikinci"}), page=page, timeout=30)


def test_finish_while_offline_then_reconnect_inside_window(login_context, prefix):
    ns = builders.written_exam(prefix)
    q1, q2, _ = ns.questions
    context, page = _open(login_context, ns)
    context.set_offline(True)
    _type(page, q1, "bitirəndə oflayn")
    _type(page, q2, "son söz")
    _finish(page)
    wait_until(lambda: page.locator("#examOfflineFinish").is_visible(), page=page, timeout=15)
    assert builders.attempt_status(ns) == "in_progress"
    context.set_offline(False)
    wait_until(lambda: _saved(ns, {q1: "bitirəndə oflayn", q2: "son söz"}), page=page, timeout=60)
    wait_until(lambda: builders.attempt_status(ns) != "in_progress", page=page, timeout=30)


def test_time_runs_out_offline_reconnect_within_late_window(login_context, prefix):
    """Vaxt oflayn ikən bitir (brauzer və server saatı eyni); grace-dən sonra, 15 dəq. pəncərə daxilində bağlantı
    qayıdır → cavablar yazılır, cəhd bağlanır."""
    from apps.exams.models import ExamAttempt

    ns = builders.written_exam(prefix)
    with builders.bypass_rls():  # ~25 san. qalıb
        ExamAttempt.objects.filter(pk=ns.attempt.pk).update(
            started_at=timezone.now() - timedelta(minutes=60) + timedelta(seconds=25)
        )
    q1, _, _ = ns.questions
    context, page = _open(login_context, ns)
    context.set_offline(True)
    _type(page, q1, "son dəqiqə")
    wait_until(lambda: page.locator("#examOfflineFinish").is_visible(), page=page, timeout=90)
    page.wait_for_timeout(25000)  # grace (15 s) keçir — oflayn pəncərə yolu
    context.set_offline(False)
    # Nəzarət statusu sorğusu cəhdi «expired» bağlaya bilər — oflayn təhvil ondan sonra gəlib yenə də yazılmalıdır.
    wait_until(lambda: _saved(ns, {q1: "son dəqiqə"}), page=page, timeout=60, message=str(builders.answers(ns)))
    assert builders.attempt_status(ns) == "expired"


def test_reconnect_after_late_window_is_refused_and_told(login_context, prefix):
    """Pəncərədən (15 dəq.) sonra: cavablar YAZILMIR, tələbəyə səbəb deyilir, göndərilən AuditLog-a düşür."""
    from django.apps import apps as django_apps

    ns = builders.written_exam(prefix)
    q1, _, _ = ns.questions
    context, page = _open(login_context, ns)
    context.set_offline(True)
    _type(page, q1, "gec gələn")
    from apps.exams.models import ExamAttempt

    with builders.bypass_rls():
        ExamAttempt.objects.filter(pk=ns.attempt.pk).update(started_at=timezone.now() - timedelta(minutes=60 + 20))
        ExamAttempt.objects.get(pk=ns.attempt.pk).expire_if_time_limit_reached()
    _finish(page)
    wait_until(lambda: page.locator("#examOfflineFinish").is_visible(), page=page, timeout=15)
    context.set_offline(False)
    wait_until(lambda: page.locator("[data-offline-finish-ok]").is_visible(), page=page, timeout=60)
    text = page.locator("#examOfflineFinish").inner_text()
    print("REFUSED-TEXT", text)
    assert builders.answers(ns)[q1.id] == ""
    AuditLog = django_apps.get_model("audit", "AuditLog")
    with builders.bypass_rls():
        assert AuditLog.objects.filter(object_id=str(ns.attempt.pk), reason__startswith="exam_attempt_offline").exists()


def test_lie_fi_autosave_response_lost_no_conflict(login_context, prefix):
    ns = builders.written_exam(prefix)
    q1, _, _ = ns.questions
    context, page = _open(login_context, ns)
    hold = Hold(page, builders.take_exam_url(ns) + "$")
    _type(page, q1, "birinci")
    wait_until(lambda: hold.routes, page=page, timeout=40)
    _type(page, q1, "birinci + düzəliş")
    assert hold.deliver_and_lose() >= 1
    hold.stop()
    wait_until(lambda: _saved(ns, {q1: "birinci + düzəliş"}), page=page, timeout=60, message=str(builders.answers(ns)))
    page.wait_for_timeout(2000)
    conflict = page.locator(".exam-tab-conflict, [data-tab-conflict]:not([hidden])")
    assert conflict.count() == 0 or not conflict.first.is_visible()


def test_double_click_finish_single_close(login_context, prefix):
    ns = builders.written_exam(prefix)
    q1, _, _ = ns.questions
    context, page = _open(login_context, ns)
    _type(page, q1, "cavab")
    page.locator("#finish-btn").click()
    page.locator("#confirmFinishBtn").dblclick()
    wait_until(lambda: builders.attempt_status(ns) != "in_progress", page=page, timeout=30)
    assert _saved(ns, {q1: "cavab"})
