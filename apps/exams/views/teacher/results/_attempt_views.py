"""results paketi — müəllim nəticə view funksiyaları (qrup)."""

import json
from urllib.parse import urlencode

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.core.paginator import Paginator
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils import timezone
from django.utils.translation import pgettext, pgettext_lazy
from django.views.decorators.http import require_http_methods

from apps.exams.models import ExamAttempt
from apps.exams.services.access_policy import _ensure_can_view_attempt_results, _ensure_teacher
from apps.exams.services.empty_attempt_review import ungraded_answer_count
from apps.exams.services.manual_grading import is_score_locked
from apps.exams.services.midterm_journal_sync import grading_note_state
from apps.exams.services.mixed_grading import is_auto_graded_answer, is_mixed_exam
from apps.exams.services.result_calculation import calculate_test_attempt_result
from apps.exams.services.retention import delete_retention_safe_attempts
from apps.exams.services.review_visibility import attempt_review_window_locked as _attempt_review_window_locked
from apps.exams.services.review_visibility import (
    resolve_exam_attempt_name_visibility as _resolve_attempt_name_visibility,
)
from apps.exams.views.shared.tenant import get_result_viewable_exam_or_404, get_teacher_exam_or_404
from core.permissions import request_has_permission
from core.search_text import tolerant_match

from ._attempt_review_ui import annotate_choices, annotate_questions, build_question_map, build_summary
from ._helpers import (
    _answer_max_points,
    _append_query_params,
    _build_anonymous_name,
    _build_answer_review_item,
    _build_attempt_timing_context,
    _load_review_answers,
    _resolve_profile_navigation,
    _safe_same_origin_redirect_path,
    _sync_coding_answers_from_final_submissions,
    _user_display_name,
)
from ._results_views import _explicit_return_url  # noqa: E402

#: Baxış səhifəsində bir səhifədəki sual sayı (sual xəritəsi də bunu işlədir).
QUESTIONS_PAGE_SIZE = 6
#: Kabinet yoxlama növbələri — «Geri» onların özünə (filtrləri ilə) qayıdır.
REVIEW_QUEUE_SECTIONS = frozenset({"pending-review", "review-results"})


@login_required
@require_http_methods(["POST"])
def delete_exam_attempts(request, slug):
    _ensure_teacher(request.user)
    exam = get_teacher_exam_or_404(request, slug=slug)
    redirect_url = _safe_same_origin_redirect_path(request, request.POST.get("next"))
    if not redirect_url:
        nav_params = {}
        from_section = (request.POST.get("from_section") or "").strip()
        return_to = _safe_same_origin_redirect_path(request, request.POST.get("return_to"))
        if from_section:
            nav_params["from_section"] = from_section
        if return_to:
            nav_params["return_to"] = return_to
        redirect_url = _append_query_params(
            reverse("exams:teacher_exam_results", kwargs={"slug": exam.slug}),
            **nav_params,
        )

    if not request_has_permission(request, "exam.delete"):
        messages.error(request, pgettext_lazy("exams.view.results.message", "delete_permission_required"))
        return redirect(redirect_url)

    raw_ids = request.POST.getlist("attempt_ids")
    single_attempt_id = (request.POST.get("attempt_id") or "").strip()
    if single_attempt_id:
        raw_ids.append(single_attempt_id)

    attempt_ids = sorted({int(raw_id) for raw_id in raw_ids if str(raw_id).isdigit()})
    if not attempt_ids:
        messages.warning(request, pgettext_lazy("exams.view.results.message", "select_attempt_to_delete"))
        return redirect(redirect_url)

    outcome = delete_retention_safe_attempts(
        exam,
        attempt_ids,
        actor=request.user,
        request=request,
    )
    if outcome.selected_count == 0:
        messages.warning(request, pgettext_lazy("exams.view.results.message", "attempt_not_found"))
        return redirect(redirect_url)

    if outcome.deleted_count:
        messages.success(
            request,
            pgettext_lazy("exams.view.results.message", "attempts_deleted").format(count=outcome.deleted_count),
        )
    if outcome.protected_ids:
        messages.warning(
            request,
            pgettext_lazy(
                "exams.view.results.message",
                "{count} akademik cəhd retention qaydasına görə silinmədi; yalnız trial cəhdləri silinə bilər.",
            ).format(count=len(outcome.protected_ids)),
        )
    return redirect(redirect_url)


@login_required
def teacher_view_attempt(request, slug, attempt_id):
    """
    ✅ Müəllim cavabları YALNIZ GÖRMƏK üçün (bal verə bilməz)
    Test və Yazılı hər ikisi üçün işləyir

    İmtahan mərkəzi rolu da (statistika bölməsindəki "Bax") org daxilində
    istənilən imtahanın nəticəsinə read-only baxa bilir.
    """
    _ensure_can_view_attempt_results(request.user)

    # "Zibil qutusu"ndan da yalnız-oxu baxış üçün silinmiş imtahanı tapa bilirik.
    exam = get_result_viewable_exam_or_404(request, slug=slug, include_deleted=True)
    # ``exam.attempts`` — ``attempt.exam`` səhifənin imtahan instansıdır (təkrar SELECT yox).
    attempt = get_object_or_404(exam.attempts, id=attempt_id)
    profile_return_url, navigation_params = _resolve_profile_navigation(request, default_section="my-exams")
    exam_results_url = _append_query_params(
        reverse("exams:teacher_exam_results", kwargs={"slug": exam.slug}), **navigation_params
    )
    # «Geri» = nəticələr səhifəsi (əvvəlki kramb); yalnız kabinet NÖVBƏLƏRİNDƏN («Yoxlanılacaq
    # işlər», «Dəyərləndirilmiş nəticələr») gələn öz bölməsinə — filtrləri ilə — qayıdır
    # (sahib 2026-09-21: ilişən referer-lər ləğv edildi; 2026-10-17: nəticələr növbəsi əlavə).
    from_queue = navigation_params.get("from_section") in REVIEW_QUEUE_SECTIONS
    if not from_queue and not _explicit_return_url(request):
        profile_return_url = exam_results_url
    _sync_coding_answers_from_final_submissions(attempt)

    # Cavabları al
    answers = _load_review_answers(attempt, exam)

    qa_list = [_build_answer_review_item(a) for a in answers]
    # Vəziyyət / nömrə / səhifə — TAM siyahı üzrə (axtarış süzgəcindən əvvəl, sorğusuz).
    annotate_questions(qa_list, is_test=exam.exam_type == "test", page_size=QUESTIONS_PAGE_SIZE)
    all_questions = list(qa_list)
    test_result = calculate_test_attempt_result(attempt, answers=answers) if exam.exam_type == "test" else None

    # Apellyasiya nəticəsində bal düzəlibsə effektiv balı + düzəlmiş sualları göstər.
    effective_score_info = None
    appeal_bonus_points = 0
    appeal_corrected_qids = {}
    if exam.exam_type == "test":
        from apps.exams import score_adjustments

        effective_score_info = score_adjustments.effective_test_score(attempt, answers=answers)
        _appeal_state = score_adjustments.score_state(attempt)
        appeal_bonus_points = _appeal_state["bonus_points"]
        appeal_corrected_qids = {qid: True for qid in _appeal_state["credited_question_ids"]}
    can_view_name, identity_window_seconds = _resolve_attempt_name_visibility(attempt, current_time=timezone.now())
    if attempt.exam.exam_type == "test":
        student_display = attempt.user.get_full_name() or attempt.user.username
    else:
        anonymous_name = _build_anonymous_name(
            attempt_id=attempt.id,
            user_id=attempt.user_id,
            exam_id=attempt.exam_id,
        )
        student_display = attempt.user.get_full_name() or attempt.user.username if can_view_name else anonymous_name

    search_query = (request.GET.get("q") or "").strip()
    if search_query:
        # Az/ing hərfə dözümlü, tokenli (sahib 2026-09-26) — ``tolerant_q``-nun yaddaş əkizi.
        filtered = []
        for item in qa_list:
            question = item["question"]
            answer = item["answer"]
            question_text = question.text or ""
            answer_text = getattr(answer, "text_answer", "") or ""
            options_text = " ".join(opt.text for opt in question.options.all())
            if tolerant_match(search_query, question_text, answer_text, options_text):
                filtered.append(item)
        qa_list = filtered

    questions_page = Paginator(qa_list, QUESTIONS_PAGE_SIZE).get_page(request.GET.get("questions_page"))
    pagination_query = urlencode(
        {
            **navigation_params,
            "q": search_query,
        }
    )
    clear_search_url = _append_query_params(request.path, **navigation_params)

    context = {
        "exam": exam,
        "attempt": attempt,
        "attempt_timing": _build_attempt_timing_context(attempt),
        "qa_list": questions_page.object_list,
        "qa_page": questions_page,
        "qa_search_query": search_query,
        "test_result": test_result,
        "effective_score_info": effective_score_info,
        "appeal_bonus_points": appeal_bonus_points,
        "appeal_corrected_qids": appeal_corrected_qids,
        "qa_pagination_query": pagination_query,
        "qa_clear_search_url": clear_search_url,
        "read_only": True,  # ✅ Yalnız oxumaq rejimi
        "profile_return_url": profile_return_url,
        "source_back_label": pgettext("exams.template.teacher_exam_detail", "action_back"),
        "student_display": student_display,
        "exam_evaluator_display": _user_display_name(exam.author),
        "can_view_student_identity": can_view_name,
        "identity_window_seconds_left": identity_window_seconds,
        "from_review_queue": from_queue,
        "exam_results_url": exam_results_url,
        "review_summary": build_summary(
            all_questions,
            exam=exam,
            attempt=attempt,
            test_result=test_result,
            effective_score_info=effective_score_info,
            appeal_bonus_points=appeal_bonus_points,
        ),
        "question_map": build_question_map(
            all_questions,
            base_path=request.path,
            navigation_params=navigation_params,
            current_page=questions_page.number,
            searching=bool(search_query),
        ),
    }

    return render(request, "exams/teacher/teacher_view_attempt.html", context)


@login_required
def teacher_check_attempt(request, slug, attempt_id):
    """
    Müəllim yazılı/praktiki imtahandakı BİR cəhdi sual-sual yoxlayır.

    ✅ MÜDAFİƏ: 5 dəqiqə keçibsə, yalnız oxumaq üçün yönləndir
    """
    _ensure_teacher(request.user)

    exam = get_teacher_exam_or_404(request, slug=slug)
    attempt = get_object_or_404(exam.attempts, id=attempt_id)
    profile_return_url, navigation_params = _resolve_profile_navigation(request, default_section="my-exams")
    if navigation_params.get("from_section") == "pending-review":
        results_return_url = profile_return_url
    else:
        results_return_url = _append_query_params(
            reverse("exams:teacher_exam_results", kwargs={"slug": exam.slug}),
            **navigation_params,
        )
    view_attempt_url = _append_query_params(
        reverse("exams:teacher_view_attempt", kwargs={"slug": exam.slug, "attempt_id": attempt.id}),
        **navigation_params,
    )

    # Audit 2026-09-28 EX28-02: tələbə hələ yazır (draft / in_progress) — yoxlama
    # yoxdur, yalnız baxış. Əvvəl qismən bal jurnala düşür, sonra 5 dəqiqəlik
    # pəncərə bağlanıb tam cavablar üçün düzəliş mümkün olmurdu; GET də tələbənin
    # açıq cəhdinə sual generasiyası / coding sinxronizasiyası yazırdı.
    if not attempt.is_finished:
        messages.info(request, pgettext_lazy("exams.view.results.message", "attempt_not_finished_view_only"))
        return redirect(view_attempt_url)
    _sync_coding_answers_from_final_submissions(attempt)

    # ✅ 5 dəqiqə keçibsə, yalnız "bax" səhifəsinə yönləndir
    if _attempt_review_window_locked(attempt, current_time=timezone.now()):
        messages.warning(
            request,
            pgettext_lazy("exams.view.results.message", "cannot_edit_after_five_minutes"),
        )
        return redirect(view_attempt_url)

    can_view_name, identity_window_seconds = _resolve_attempt_name_visibility(attempt, current_time=timezone.now())
    if attempt.exam.exam_type == "test":
        student_display = attempt.user.get_full_name() or attempt.user.username
    else:
        anonymous_name = _build_anonymous_name(
            attempt_id=attempt.id,
            user_id=attempt.user_id,
            exam_id=attempt.exam_id,
        )
        student_display = attempt.user.get_full_name() or attempt.user.username if can_view_name else anonymous_name

    if request.method == "POST":
        if not request_has_permission(request, "grade.input"):
            messages.error(
                request,
                pgettext_lazy("exams.view.results.message", "grading_permission_required"),
            )
            return redirect(view_attempt_url)

        # ✅ DOUBLE-CHECK: POST zamanı da yoxla
        if _attempt_review_window_locked(attempt, current_time=timezone.now()):
            messages.error(
                request,
                pgettext_lazy("exams.view.results.message", "cannot_edit_after_five_minutes"),
            )
            return redirect(view_attempt_url)

        from apps.exams.services.manual_grading import (
            ManualGradingAttemptNotFinished,
            ManualGradingWindowClosed,
            apply_manual_grading,
        )
        from apps.exams.services.supervision.interventions import get_attempt_intervention
        from apps.exams.services.supervision.zero_result import is_zeroed, notify_zero_result
        from apps.notifications.public import notify_student_about_feedback

        if request.POST.get("finish_review") == "1":
            return _finish_review_post(request, attempt, view_attempt_url, results_return_url)

        try:
            attempt, grading_changed = apply_manual_grading(
                attempt_id=attempt.id,
                grader=request.user,
                payload=request.POST,
            )
        except ManualGradingAttemptNotFinished:
            messages.error(request, pgettext_lazy("exams.view.results.message", "attempt_not_finished_cannot_grade"))
            return redirect(view_attempt_url)
        except ManualGradingWindowClosed:
            messages.error(
                request,
                pgettext_lazy("exams.view.results.message", "cannot_edit_after_five_minutes"),
            )
            return redirect(view_attempt_url)

        remaining = ungraded_answer_count(attempt) if is_mixed_exam(exam) else 0
        if remaining:
            # «Test + Yazılı»: ballar yazıldı, amma yoxlama açıqdır — tələbəyə bildiriş getmir, müəllim səhifədə qalır.
            messages.warning(
                request,
                pgettext(
                    "exams.teacher.grading",
                    "Ballar yadda saxlanıldı, amma yoxlama hələ bitməyib. Bal gözləyən cavab sayı: {count}.",
                ).format(count=remaining),
            )
            return redirect(request.get_full_path())

        if is_zeroed(attempt):
            # Çıxarılan tələbəyə «yoxlanıldı» yox, «0 bal + səbəb» gedir (sahib 2026-12-24).
            intervention = get_attempt_intervention(attempt)
            annulled = intervention["action"] == "annulled"
            notify_zero_result(attempt, intervention["reason"], annulled=annulled, once=True)
            messages.info(
                request, pgettext("exams.zero_result", "Tələbə imtahandan çıxarılıb — rəsmi nəticəsi 0 bal qalır.")
            )
        elif grading_changed:
            notify_student_about_feedback(
                task=exam,
                student=attempt.user,
                task_kind="exam",
                extra_metadata={"attempt_id": attempt.id},
            )

        messages.success(request, pgettext_lazy("exams.view.results.message", "attempt_checked_success"))
        return redirect(results_return_url)

    # YALNIZ bu attempt-ə düşən suallar — yalnız GET-də (POST həmişə yönləndirir).
    qa_list = [_build_answer_review_item(a) for a in _load_review_answers(attempt, exam)]
    for item in qa_list:
        if item["is_choice"]:
            annotate_choices(item)
        item["score_locked"] = is_score_locked(item["answer"], attempt)
    context = {
        "exam": exam,
        "attempt": attempt,
        "attempt_timing": _build_attempt_timing_context(attempt),
        "qa_list": qa_list,
        "profile_return_url": profile_return_url,
        "results_return_url": results_return_url,
        "student_display": student_display,
        "exam_creator_display": _user_display_name(exam.author),
        "can_view_student_identity": can_view_name,
        "identity_window_seconds_left": identity_window_seconds,
        # 2026-10-24 (sahib): yazılı / kodlaşdırma midtermi — «saxlanan bal jurnala avtomatik yazılır» qeydi.
        "midterm_journal_note": grading_note_state(exam),
        # Sahib 2026-12-05: yoxlanılacaq cavabı qalmayan cəhd ölü nöqtədə qalmasın — «Yoxlamanı bitir».
        **_finish_review_context(attempt, qa_list),
    }
    return render(request, "exams/teacher/teacher_check_attempt.html", context)


def _finish_review_context(attempt, qa_list):
    from apps.exams.domain.attempt_deadline import offline_sync_window, write_window_end
    from apps.exams.services.empty_attempt_review import offline_answers_may_arrive

    now = timezone.now()
    pending = [item for item in qa_list if item.get("has_answer_content") and item["answer"].teacher_score is None]
    can_finish = not attempt.checked_by_teacher and not pending
    offline_wait_until = None
    if can_finish and offline_answers_may_arrive(attempt, now=now):
        offline_wait_until = write_window_end(attempt) + offline_sync_window()
    return {"can_finish_review": can_finish, "finish_review_wait_until": offline_wait_until}


def _finish_review_post(request, attempt, view_attempt_url, results_return_url):
    """«Yoxlamanı bitir» — yoxlanılacaq cavabı qalmayan cəhdi bağlayır (boş cavab 0 sayılır)."""
    from apps.exams.services.empty_attempt_review import (
        REASON_ALREADY_CHECKED,
        REASON_OFFLINE_WINDOW_OPEN,
        FinishReviewNotAllowed,
        finish_review,
    )
    from apps.exams.services.manual_grading import ManualGradingAttemptNotFinished, ManualGradingWindowClosed

    try:
        finish_review(attempt_id=attempt.id, grader=request.user)
    except (ManualGradingAttemptNotFinished, ManualGradingWindowClosed):
        messages.error(request, pgettext_lazy("exams.view.results.message", "cannot_edit_after_five_minutes"))
        return redirect(view_attempt_url)
    except FinishReviewNotAllowed as exc:
        if exc.code == REASON_ALREADY_CHECKED:
            messages.info(request, pgettext("exams.teacher.grading", "Bu cəhdin yoxlaması artıq bitib."))
            return redirect(results_return_url)
        if exc.code == REASON_OFFLINE_WINDOW_OPEN:
            message = pgettext(
                "exams.teacher.grading",
                "Tələbənin internetsiz yazdığı cavablar hələ gələ bilər — yoxlamanı bir az sonra bitirin.",
            )
        else:
            message = pgettext(
                "exams.teacher.grading", "Cavabı olan bütün suallara bal qoyun, sonra yoxlamanı bitirin."
            )
        messages.warning(request, message)
        return redirect(request.get_full_path())
    messages.success(request, pgettext("exams.teacher.grading", "Yoxlama bitdi — cəhd yoxlanılmış kimi qeyd olundu."))
    return redirect(results_return_url)


@login_required
@require_http_methods(["POST"])
def ai_grade_answer(request, slug, attempt_id):
    """AJAX endpoint — AI grades a single written answer."""
    from django.http import JsonResponse

    from apps.exams.services.ai_grading import grade_written_answer

    _ensure_teacher(request.user)
    exam = get_teacher_exam_or_404(request, slug=slug)
    attempt = get_object_or_404(ExamAttempt, id=attempt_id, exam=exam)

    try:
        data = json.loads(request.body)
    except (json.JSONDecodeError, ValueError):
        return JsonResponse({"ok": False, "error": "Invalid JSON"}, status=400)

    question_id = data.get("question_id")
    if not question_id:
        return JsonResponse({"ok": False, "error": "question_id required"}, status=400)

    answer = (
        attempt.answers.select_related("question").prefetch_related("files").filter(question_id=question_id).first()
    )
    if not answer:
        return JsonResponse({"ok": False, "error": "Answer not found"}, status=404)

    if is_auto_graded_answer(answer, exam.exam_type):
        # «Test + Yazılı»: variantlı sualın balını yalnız açar verir.
        message = pgettext("exams.teacher.grading", "Test sualı avtomatik yoxlanılır.")
        return JsonResponse({"ok": False, "error": message}, status=400)

    q = answer.question
    # EXAM-P0-04: AI qiymətləndirmə üçün də maksimum bal client-dən yox,
    # snapshot/sualdan gəlir.
    max_points = _answer_max_points(answer)

    result = grade_written_answer(
        question_text=q.text,
        student_answer=answer.text_answer or "",
        max_points=int(max_points),
        correct_answer=getattr(q, "correct_answer", "") or "",
        language_code=request.LANGUAGE_CODE,
        user_id=request.user.pk,
        answer_files=answer.files.all(),
        paint_image=getattr(answer, "paint_image", None),
    )
    return JsonResponse(result)
