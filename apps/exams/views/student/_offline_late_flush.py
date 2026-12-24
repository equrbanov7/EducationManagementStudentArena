"""Oflayn təhvilin (``offline_flush=1``) kilid altındakı view qatı (Sahib 2026-12-05).

Qərar qaydaları və sübut yazısı ``apps/exams/services/offline_late_flush.py``-dadır; burada:

* bitmiş cəhdə gələn oflayn təhvil — uyğunluq → yazan tab yoxlaması (OCC «eyni writer» qaydası) →
  cavabların adi yazı döngüsü ilə (``_answer_write_loop``, deadline-sız, sual taymeri yenə qüvvədə)
  tətbiqi, bal, revision, yenidən yekunlaşdırma — və ya sübutla imtina;
* açıq cəhdin deadline-dan sonrakı oflayn təhvili başqa tabla OCC konfliktinə düşəndə 409 əvəzinə cəhd
  «expired» bağlanır və təhvil ``writer_mismatch`` sübutu ilə rədd edilir (brauzer sonsuz gözləməsin).

Cavab JSON-u (brauzer müqaviləsi):
``{"success": true, "finished": true, "offline_synced": true, "message", "redirect_url"}`` və ya
``{"success": true, "finished": true, "already_finished": true, "offline_synced": false,
"offline_refused": "<kod>", "message", "redirect_url"}``.
"""

from django.contrib import messages
from django.db import transaction
from django.http import JsonResponse
from django.shortcuts import redirect
from django.utils import timezone

from apps.exams.domain.question_kinds import exam_has_choice_questions
from apps.exams.services.offline_late_flush import (
    REFUSED_NOT_ELIGIBLE,
    REFUSED_WRITER_MISMATCH,
    record_refusal,
    refinalize_after_late_sync,
    refusal_code,
    refusal_message,
    synced_message,
)

from ._answer_write_loop import _answers_by_question_id, _attempt_answers_queryset, write_posted_answers
from ._autosave_writer import current_writer_state, own_stale_write_allowed, request_writer
from ._helpers import build_exam_result_url, bump_autosave_revision, remember_autosave_write
from .access_guard import USER_EXCLUDED_ANNOTATION

#: Cəhdi bağlayan təhvilin (adi «Bitir» və ya oflayn tətbiq) izi — cavabı itən təhvilin təkrarı rədd sayılmır.
_REPLAY_TTL = 2 * 60 * 60


def _is_ajax(request):
    return request.headers.get("x-requested-with") == "XMLHttpRequest"


def _replay_key(attempt):
    return f"exam:offline_flush:done:{attempt.pk}"


def _request_fingerprint(request):
    """Yazan tab + base revision. ``autosave_seq`` daxil DEYİL: brauzer onu hər göndərişdə (təkrarda da) artırır;
    təkrar zamanı sahələr kilidlidir, yəni eyni tab + eyni base = eyni məzmun."""
    writer, _seq = request_writer(request)
    return {"writer": writer, "base": (request.POST.get("autosave_revision") or "").strip()}


def _is_replay(request, attempt):
    from django.core.cache import cache

    try:
        done = cache.get(_replay_key(attempt))
    except Exception:  # noqa: BLE001 — keş yoxdursa adi yol
        return False
    fingerprint = _request_fingerprint(request)
    return bool(isinstance(done, dict) and fingerprint["writer"] and done == fingerprint)


def remember_finish_replay(request, attempt):
    """Cəhdi BAĞLAYAN «finish» sorğusunun izini saxla (writer-siz köhnə formada iz yoxdur).

    Commit-dən SONRA yazılır: tranzaksiya geri qayıdıbsa cavablar yazılmayıb və təkrar uğur sayılmamalıdır."""
    fingerprint = _request_fingerprint(request)
    if not fingerprint["writer"]:
        return

    def _store():
        from django.core.cache import cache

        try:
            cache.set(_replay_key(attempt), fingerprint, _REPLAY_TTL)
        except Exception:  # noqa: BLE001 — keş yoxdursa təkrar adi qaydalarla yoxlanılır
            pass

    transaction.on_commit(_store)


def same_writer_allowed(request, attempt) -> bool:
    """Oflayn təhvil cəhdin SON yazanından (eyni tab) gəlir və onun öz yazılarından başqa yazı yoxdur.

    Server son writer-i bilirsə (keş) — writer eyni olmalıdır. Base revision cari deyilsə OCC-nin
    «eyni writer» qaydası (``own_stale_write_allowed``) tətbiq olunur; writer qeydi yoxdursa köhnə
    revision başqa yazını əzə bilər — rədd (sübut saxlanır).
    """
    writer, _seq = request_writer(request)
    state = current_writer_state(attempt)
    if state and state.get("writer") and state.get("writer") != writer:
        return False
    base_raw = (request.POST.get("autosave_revision") or "").strip()
    if not base_raw:
        return True  # OCC kimi: base göndərməyən (köhnə) forma
    try:
        base_revision = int(base_raw)
    except (TypeError, ValueError):
        return True
    if base_revision == attempt.autosave_revision:
        return True
    return own_stale_write_allowed(request, attempt, base_revision)


def _response(request, attempt, *, return_to, code=None):
    redirect_url = build_exam_result_url(attempt, return_to=return_to)
    message = refusal_message(code) if code else synced_message()
    if not _is_ajax(request):
        (messages.warning if code else messages.success)(request, message)
        return redirect(redirect_url)
    payload = {"success": True, "finished": True}
    if code:
        payload.update({"already_finished": True, "offline_synced": False, "offline_refused": code})
    else:
        payload["offline_synced"] = True
    payload.update({"message": message, "redirect_url": redirect_url})
    return JsonResponse(payload)


def refuse(request, attempt, code, *, return_to):
    record_refusal(request, attempt, code)
    return _response(request, attempt, return_to=return_to, code=code)


def _apply_to_finished_attempt(request, attempt, *, return_to):
    exam = attempt.exam
    with_options = exam_has_choice_questions(exam.exam_type)
    answers = list(_attempt_answers_queryset(attempt, with_options=with_options, with_files=False, for_write=True))
    if not answers:
        return refuse(request, attempt, REFUSED_NOT_ELIGIBLE, return_to=return_to)
    for answer in answers:
        if answer.question.exam_id == exam.pk:
            answer.question.exam = exam
    before = {
        "correct_count": attempt.correct_count,
        "wrong_count": attempt.wrong_count,
        "autosave_revision": attempt.autosave_revision,
    }
    # Deadline yoxlanmır (cəhd artıq vaxta görə bağlıdır); sual taymeri (``question_timer_expired``) qüvvədədir.
    early_response, created_missing = write_posted_answers(
        request,
        attempt,
        [a.question for a in answers],
        _answers_by_question_id(answers, with_options=with_options),
        action="finish",
        is_ajax=_is_ajax(request),
        return_to=return_to,
        changed_question_ids=None,
        lenient=True,
    )
    if early_response is not None:  # pragma: no cover — lenient rejimdə döngü dayanmır
        return early_response
    attempt.recalculate_score(answers=None if created_missing else answers, save=True)
    bump_autosave_revision(attempt)
    remember_autosave_write(request, attempt, "finish")
    refinalize_after_late_sync(request, attempt, before=before)
    remember_finish_replay(request, attempt)
    return _response(request, attempt, return_to=return_to)


def finished_attempt_offline_flush(request, attempt, *, return_to):
    """Bitmiş cəhdə oflayn təhvil (sətir kilidi altında) → tətbiq və ya sübutla imtina."""
    if _is_replay(request, attempt):
        return _response(request, attempt, return_to=return_to)
    code = refusal_code(request, attempt, now=timezone.now())
    # Rəy 2026-12-05: sonradan istisna siyahısına salınan tələbə (açıq cəhddə olduğu kimi) yaza bilməz.
    if code is None and getattr(attempt, USER_EXCLUDED_ANNOTATION, False) and not getattr(attempt, "is_trial", False):
        code = REFUSED_NOT_ELIGIBLE
    if code is None and not same_writer_allowed(request, attempt):
        code = REFUSED_WRITER_MISMATCH
    if code is not None:
        return refuse(request, attempt, code, return_to=return_to)
    return _apply_to_finished_attempt(request, attempt, return_to=return_to)


def open_attempt_conflict_after_deadline(request, attempt, *, return_to):
    """Deadline keçmiş açıq cəhdə başqa tabla konfliktli oflayn təhvil: cəhd bağlanır, təhvil sübutla rədd."""
    attempt.mark_finished(status="expired")
    return refuse(request, attempt, REFUSED_WRITER_MISMATCH, return_to=return_to)


__all__ = [
    "finished_attempt_offline_flush",
    "open_attempt_conflict_after_deadline",
    "refuse",
    "remember_finish_replay",
    "same_writer_allowed",
]
