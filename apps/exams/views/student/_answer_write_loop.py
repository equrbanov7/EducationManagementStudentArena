"""Tələbə POST-unun cavab yazı döngüsü — ``attempts._handle_take_exam_post``-dan çıxarılıb.

Sahib 2026-12-05 («internet kəsiləndə yazdıqları itməsin»): eyni döngü iki yerdən işləyir —
adi autosave/save_draft/finish (``_handle_take_exam_post``) və vaxta görə bağlanmış cəhdə oflayn
təhvilin tətbiqi (``_offline_late_flush.py``). Kod dublikat olmasın deyə buraya köçürüldü; adi yolda
davranış dəyişməyib.

``lenient=True`` (yalnız ``offline_flush``): vaxt bitəndən sonra tələbə xətanı düzəldə bilmir — ona görə
sual taymeri serverlə sinxron olmayan (strict) sualın yazısı və ya rədd edilən fayl yüklənişi bütün təhvili
dayandırmır: həmin sual ötürülür / mətni fayl-sız saxlanılır, qalan cavablar yazılır.
"""

from django.conf import settings
from django.contrib import messages
from django.core.exceptions import ValidationError
from django.db.models import Prefetch
from django.http import JsonResponse
from django.shortcuts import redirect
from django.urls import reverse

from apps.exams.domain.question_kinds import is_choice_question
from apps.exams.models import ExamAnswer, ExamQuestionOption
from apps.exams.services.option_tokens import option_token
from apps.exams.services.question_timer import question_timer_expired
from apps.exams.services.timer_dropped_writes import record_dropped_write

from ._answer_writes import TestAnswerWriteBatch, _save_test_answer_if_changed, _save_written_answer_if_changed
from ._helpers import append_return_to, finish_skips_absent_question, selected_option_ids_from_request
from ._timer_write_guard import reject_unstarted_timed_write


def _attempt_answers_queryset(attempt, *, question_ids=None, with_options=True, with_files=True, for_write=False):
    """
    Return the answers (with question + optional options/files prefetch) for `attempt`.

    P2.E — when `question_ids` is provided (autosave fast-path) the queryset is
    narrowed to only the changed questions so we don't load the full answer set
    for every autosave request.

    Perf 2026-10-06: variantlar/seçimlər yalnız test imtahanında oxunur
    (`with_options`), cavab faylları isə yalnız yazılı imtahan səhifəsində
    göstərilir (`with_files`) — POST yolu faylları heç oxumur (əvəzləmə
    `answer.files.all().delete()` öz sorğusudur).
    """
    prefetch = []
    if with_options and for_write:
        prefetch.extend(
            (
                Prefetch(
                    "question__options", queryset=ExamQuestionOption.objects.only("id", "question_id", "is_correct")
                ),
                Prefetch("selected_options", queryset=ExamQuestionOption.objects.only("id")),
            )
        )
    elif with_options:
        prefetch += ["question__options", "selected_options"]
    if with_files:
        prefetch.append("files")
    if for_write:
        # Timers only need the exam's default duration. Bind the already locked exam below.
        qs = attempt.answers.select_related("question")
    else:
        qs = attempt.answers.select_related("question", "question__exam", "question__block")
    if prefetch:
        qs = qs.prefetch_related(*prefetch)
    qs = qs.order_by("id")
    if question_ids is not None:
        qs = qs.filter(question_id__in=list(question_ids))
    return qs


def _answers_by_question_id(answers, *, with_options):
    """`{question_id: {"answer", "selected_option_ids"}}` — seçimlər yalnız prefetch olunubsa."""
    return {
        a.question_id: {
            "answer": a,
            "selected_option_ids": {option.id for option in a.selected_options.all()} if with_options else set(),
        }
        for a in answers
    }


def _written_error_response(request, attempt, exc, *, is_ajax, return_to):
    if is_ajax:
        return JsonResponse({"success": False, "error": exc.messages[0]}, status=400)
    messages.error(request, exc.messages[0])
    return redirect(
        append_return_to(
            reverse("exams:take_exam", kwargs={"slug": attempt.exam.slug, "attempt_id": attempt.id}),
            return_to,
        )
    )


def _note_timer_dropped_write(request, attempt, question, answer_data, exam, skipped):
    """Taymeri bitmiş suala gələn yazı serverdəkindən fərqlidirsə — audit + ``skipped`` (yerində əlavə)."""
    answer = answer_data.get("answer")
    if answer is None:
        return
    is_choice = is_choice_question(question, exam.exam_type)
    if is_choice:
        posted_ids = selected_option_ids_from_request(request, question)
        kept_ids = set(answer_data.get("selected_option_ids", set()))
        if posted_ids is None or posted_ids == kept_ids:
            return  # tanınmayan token və ya eyni dəyərin təkrarı — atılmış dəyişiklik deyil
        posted, kept = sorted(posted_ids), sorted(kept_ids)
        saved = ",".join(sorted(option_token(attempt.id, option_id) for option_id in kept_ids))
    else:
        posted = (request.POST.get(f"q_{question.id}") or "").strip()
        kept = saved = (answer.text_answer or "").strip()
        if posted == kept:
            return
    record_dropped_write(request, attempt, question, posted=posted, kept=kept)
    if skipped is not None:
        skipped.append({"id": question.id, "saved": saved})


def write_posted_answers(
    request,
    attempt,
    questions,
    answers_by_qid,
    *,
    action,
    is_ajax,
    return_to,
    changed_question_ids,
    lenient=False,
    skipped=None,
):
    """POST-dakı cavabları kilid altında yaz → ``(early_response, created_missing_answer)``.

    ``early_response`` — adi yolda döngünü dayandıran cavab (strict taymer 409, fayl validasiyası 400);
    ``None`` → bütün yazılar ``flush`` edilib. ``created_missing_answer`` — müdafiə qolunda yeni cavab
    yarandı (çağıran bal hesabında yüklənmiş dəsti yox, DB-ni oxumalıdır).

    ``skipped`` (siyahı, ixtiyari) — sual taymeri bitdiyi üçün ATILAN, serverdəkindən fərqli yazılar buraya
    ``{"id": sual_id, "saved": serverdəki dəyər}`` kimi əlavə olunur (bax ``services/timer_dropped_writes``).
    """
    exam = attempt.exam
    created_missing = False
    form_has_presence_markers = any(key.startswith("q_present_") for key in request.POST)

    # Perf auditi 2026-09-13 F-05: test cavablarının yazıları döngüdə
    # deyil, sonda TOPLU gedir (bax `TestAnswerWriteBatch`) — sorğu sayı
    # sual sayından asılı olmur. Erkən `return`-lardan əvvəl də `flush()`
    # çağırılır ki, əvvəlki sualların yazısı (köhnə davranış) itməsin.
    write_batch = TestAnswerWriteBatch()

    for q in questions:
        if changed_question_ids is not None and q.id not in changed_question_ids:
            continue
        if changed_question_ids is None and finish_skips_absent_question(
            request, q.id, form_has_presence_markers=form_has_presence_markers
        ):
            continue
        timer_guard = reject_unstarted_timed_write(
            request, attempt, q, exam_type=exam.exam_type, action=action, is_ajax=is_ajax
        )
        if timer_guard is not None:
            if lenient:
                continue  # oflayn təhvil: sinxron olmayan strict sual ötürülür, qalanlar yazılır
            write_batch.flush()
            return timer_guard, created_missing
        # Server deadline keçmiş sualın yazısı saxlanmır — amma səssiz də atılmır (sahib 2026-12-18):
        # fərqli dəyər audit olunur və ``skipped``-ə düşür (brauzer sualı saxlanmış dəyərə qaytarır).
        if question_timer_expired(attempt, q):
            _note_timer_dropped_write(request, attempt, q, answers_by_qid.get(q.id) or {}, exam, skipped)
            continue

        answer_data = answers_by_qid.get(q.id) or {}
        ans = answer_data.get("answer")
        if ans is None:
            # Müdafiə qolu: `questions` elə `answers`-dən çıxarılır, yəni
            # praktikada bura düşülmür (F-05 ölçüsündə 0 dəfə).
            ans, _ = ExamAnswer.objects.get_or_create(attempt=attempt, question=q)
            answer_data = {"answer": ans, "selected_option_ids": set()}
            created_missing = True  # yeni cavab `answers`-də yoxdur — bal hesabı təkrar oxusun

        if is_choice_question(q, exam.exam_type):
            _save_test_answer_if_changed(
                ans,
                q,
                selected_option_ids_from_request(request, q),
                answer_data.get("selected_option_ids", set()),
                batch=write_batch,
            )
            continue
        allow_binary_uploads = action != "autosave" or settings.EXAM_AUTOSAVE_BINARY_UPLOADS_ENABLED
        try:
            _save_written_answer_if_changed(request, ans, q, allow_binary_uploads=allow_binary_uploads)
        except ValidationError as exc:
            if lenient and allow_binary_uploads:
                # Oflayn təhvil: rədd edilən fayl mətni itirməsin — mətn fayl-sız saxlanılır.
                _save_written_answer_if_changed(request, ans, q, allow_binary_uploads=False)
                continue
            write_batch.flush()
            return _written_error_response(request, attempt, exc, is_ajax=is_ajax, return_to=return_to), created_missing

    write_batch.flush()
    return None, created_missing


__all__ = ["_answers_by_question_id", "_attempt_answers_queryset", "write_posted_answers"]
