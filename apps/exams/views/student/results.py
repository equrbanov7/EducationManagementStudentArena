import json
from decimal import Decimal, InvalidOperation
from urllib.parse import parse_qs, urlencode, urlparse

from django.contrib import messages
from django.contrib.auth import logout
from django.contrib.auth.decorators import login_required
from django.core.paginator import Paginator
from django.db.models import Sum
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils.translation import gettext, pgettext
from django.views.decorators.cache import never_cache

from apps.exams import score_adjustments
from apps.exams.constants import ATTEMPT_FINISHED_STATUSES
from apps.exams.models import CodingSubmission, ExamAttempt
from apps.exams.services.center_exams import attempt_in_center, entry_url_for_exam, hall_review_open
from apps.exams.services.question_snapshot import delivered_question_render
from apps.exams.services.result_answers import prefetch_result_options
from apps.exams.services.result_calculation import attach_test_result_summaries, calculate_test_attempt_result
from apps.exams.services.result_release import (
    FINAL_CENTER_REVIEW_SECONDS,
    attempt_answer_key_hidden,
    exam_answers_release_locked,
    final_center_review_seconds_left,
    secure_answer_key_hidden,
)
from apps.exams.services.supervision import attach_attempt_interventions, get_attempt_intervention
from apps.exams.views.shared.tenant import tenant_scoped_exams
from core.search_text import tolerant_q

from ._helpers import (
    annotate_attempt_result_visibility,
    append_query_params,
    build_exam_history_url,
    build_exam_result_url,
    current_return_to,
    ensure_student_exam_tenant_context,
    safe_same_origin_redirect_path,
    student_exams_home_url,
)

FINAL_RESULT_REVIEW_SECONDS = FINAL_CENTER_REVIEW_SECONDS

#: Təhvildən dərhal sonrakı nəticə ekranını GÖRMÜŞ cəhdlər (bu sessiyada) — «imtahan sonunda» apellyasiya
#: rejiminin «eyni sessiya» sübutu (2026-10-20, oxuyan: ``apps.appeals.services.onsite`` fasad ilə).
POST_FINISH_RESULT_SESSION_KEY = "exams_post_finish_results"
#: Yalnız bu qədər təzə bitmiş cəhd qeyd olunur («imtahan sonunda» müddətinin tavanı ilə eyni — 120 dəq).
POST_FINISH_RESULT_MAX_AGE_SECONDS = 120 * 60
_POST_FINISH_RESULT_MAX_ENTRIES = 10


def _remember_post_finish_result(request, attempt):
    """Təhvildən sonrakı nəticə ekranı bu sessiyada göstərildi — cəhd id-si sessiyaya yazılır (best-effort)."""
    finished_at = getattr(attempt, "finished_at", None)
    if not finished_at or getattr(attempt, "is_trial", False):
        return
    from django.utils import timezone

    if (timezone.now() - finished_at).total_seconds() > POST_FINISH_RESULT_MAX_AGE_SECONDS:
        return
    try:
        seen = [int(value) for value in (request.session.get(POST_FINISH_RESULT_SESSION_KEY) or [])]
    except (TypeError, ValueError, AttributeError):
        seen = []
    if attempt.id in seen:
        return
    try:
        request.session[POST_FINISH_RESULT_SESSION_KEY] = (seen + [attempt.id])[-_POST_FINISH_RESULT_MAX_ENTRIES:]
    except Exception:  # noqa: BLE001 — sessiya yazılmasa nəticə səhifəsi sınmasın
        return


def post_finish_result_seen(request, attempt_id) -> bool:
    """Bu sessiya ``attempt_id``-nin təhvildən sonrakı nəticə ekranını görübmü (fasad: ``apps.exams.public``)."""
    session = getattr(request, "session", None)
    if session is None:
        return False
    try:
        return int(attempt_id) in {int(value) for value in (session.get(POST_FINISH_RESULT_SESSION_KEY) or [])}
    except (TypeError, ValueError):
        return False


def _appeal_onsite_hint_minutes(attempt):
    """Apellyasiya panelindəki «düzgün/səhv cavab yalnız zal kompüterində, N dəqiqə» qeydi üçün N (söndürülübsə 0).

    2026-10-21 (sahib): qeyd HƏR yerdə (zalda da, kabinetdə də) göstərilir — tələbə kənarda niyə yalnız
    sualları gördüyünü bilsin."""
    if getattr(attempt, "is_trial", False) or not getattr(attempt, "finished_at", None):
        return 0
    from core.runtime_settings_appeals import appeal_onsite_minutes

    return max(0, appeal_onsite_minutes())


# Profil kabinet bölmələri — həm "Nəticələrim", həm də "Apellyasiyalarım"-dan
# nəticəyə baxış profil rejimidir (canlı final imtahan-mərkəzi deyil). my-appeals
# tanınmadığından final nəticəsi kabinetdən açılanda is_final_center_result True
# olub logout + PIN giriş ekranına yönləndirirdi.
_PROFILE_CABINET_SECTIONS = ("my-results", "my-appeals")


def _is_profile_results_request(request, return_to):
    source_section = (request.GET.get("from_section") or request.POST.get("from_section") or "").strip()
    if source_section in _PROFILE_CABINET_SECTIONS:
        return True
    return_to = return_to or ""
    return any(f"section={section}" in return_to for section in _PROFILE_CABINET_SECTIONS)


def _hall_computer_denied(request, attempt):
    from apps.exams.services.center_exams import ensure_center_hall_computer
    from apps.exams.services.exam_center_gate import HallComputerDenied

    try:
        ensure_center_hall_computer(request, attempt)
    except HallComputerDenied:
        from ._final_device import hall_computer_blocked_response

        return hall_computer_blocked_response(request)
    return None


def _final_result_timeout_url(request):
    separator = "&" if request.GET.urlencode() else "?"
    return f"{request.get_full_path()}{separator}final_timeout=1"


def _format_score_delta(value):
    try:
        decimal_value = Decimal(str(value if value is not None else "0"))
    except (InvalidOperation, TypeError, ValueError):
        decimal_value = Decimal("0")
    if decimal_value == decimal_value.to_integral_value():
        return str(int(decimal_value))
    return format(decimal_value.normalize(), "f")


def _default_exam_back_url(exam, user=None):
    if exam.course_id:
        return reverse("courses:course_dashboard", kwargs={"course_id": exam.course_id})
    # Sahib 2026-10-10: «Mövcud imtahanlar» bağlıdırsa kabinetin imtahan bölməsi.
    return student_exams_home_url(user)


def _coding_submission_file_items(submission):
    code_files = list(submission.code_files.all())
    if code_files:
        return [
            {
                "name": code_file.name,
                "content": code_file.content or "",
            }
            for code_file in code_files
        ]
    return [
        {
            "name": item.get("name") or "file.txt",
            "content": item.get("content") or "",
        }
        for item in (submission.files or [])
        if isinstance(item, dict)
    ]


def _resolve_result_navigation(request, exam, return_to):
    history_view_path = reverse("exams:student_exam_history")
    default_back_url = _default_exam_back_url(exam, request.user)

    if not return_to:
        return default_back_url, build_exam_history_url(exam, return_to=default_back_url)

    if history_view_path in return_to:
        nested_return_to = parse_qs(urlparse(return_to).query).get("return_to", [""])[0]
        safe_nested_return_to = safe_same_origin_redirect_path(request, nested_return_to)
        return safe_nested_return_to or default_back_url, return_to

    return return_to, build_exam_history_url(exam, return_to=return_to)


@login_required
@never_cache
def exam_result(request, slug, attempt_id):
    """
    Student üçün konkret attempt-in nəticə səhifəsi.
    Yalnız həmin attempt üçün seçilmiş suallar göstərilir.
    """
    ensure_student_exam_tenant_context(request)
    exam = get_object_or_404(tenant_scoped_exams(request), slug=slug)
    attempt = get_object_or_404(ExamAttempt, id=attempt_id, exam=exam, user=request.user)
    attempt.exam = exam
    attempt.user = request.user
    # Audit 2026-09-13 EX-01 (P0): status yoxlanmadığından tələbə imtahan
    # GEDƏRKƏN ikinci tabda nəticə URL-ini açıb düzgün variantları görür,
    # sonra `take_exam`-a qayıdıb cavabları düzəldirdi. Vaxtı bitmiş cəhd
    # burada da bağlanır; hələ açıq cəhd nəticə görmür — imtahana qaytarılır.
    attempt.expire_if_time_limit_reached()
    if not attempt.is_finished:
        return redirect("exams:take_exam", slug=exam.slug, attempt_id=attempt.id)
    # Sahib 2026-12-05: nəticə görüldü — bu cəhdə sonradan gələn gecikmiş oflayn təhvil qəbul olunmur.
    from apps.exams.services.offline_late_flush import mark_result_seen

    mark_result_seen(attempt)
    return_to = current_return_to(request)
    back_url, history_url = _resolve_result_navigation(request, exam, return_to)
    is_profile_results = _is_profile_results_request(request, return_to)
    # Müəllimin "Sınaq keç" cəhdi final-mərkəz axınının bir hissəsi DEYİL: geri
    # sayan zolaq onu /exams/final/ PIN səhifəsinə atırdı. Sınaqda yalnız
    # məlumat xarakterli qeyd göstərilir. 2026-10-20: zal girişindən yaranmış midterm
    # cəhdi də (mərkəz açarı yandırılıbsa) eyni 5 dəqiqəlik baxışa tabedir — ``attempt_in_center``.
    is_trial_result = bool(getattr(attempt, "is_trial", False))
    is_final_center_result = not is_profile_results and attempt_in_center(attempt)
    answers_release_locked = exam_answers_release_locked(exam)
    # Audit 2026-09-28 EX28-03: cəhd haqqı qalıbsa açar gizli (verdikt/bal görünür).
    answer_key_hidden = attempt_answer_key_hidden(attempt, user=request.user)
    # Təhlükəsizlik auditi 2026-10-05 / 2026-10-07: final/midterm açarı serverdə, kateqoriyaya
    # görə gizlədilir — test variantları VƏ yazılı imtahanın «ideal cavab» nümunəsi (əvvəl yazılı
    # midterm-in ideal cavabı təhvildən dərhal sonra göstərilirdi).
    # 2026-10-21 (sahib): «düzgün/səhv cavabı ancaq zalda, imtahan verdiyi kompüterdə görə bilər» — mərkəz nəticəsində
    # açar yalnız HƏMİN cəhdin aktiv zal sessiyası + bağlı cihazda açılır (``center_exams.hall_review_open``);
    # kənarda (başqa cihaz / sessiya bitib / kabinet) yalnız bal cəmi və sualların mətni qalır.
    hall_review = is_final_center_result and hall_review_open(request, attempt)
    secure_key_hidden = secure_answer_key_hidden(
        attempt, is_profile_results=is_profile_results or (is_final_center_result and not hall_review)
    )
    is_test_exam = getattr(exam, "exam_type", "") == "test"
    hide_test_answer_correctness = is_test_exam and (secure_key_hidden or answers_release_locked)
    ideal_answer_hidden = secure_key_hidden or answer_key_hidden or answers_release_locked
    final_result_remaining_seconds = None
    final_result_timeout_url = ""

    if is_final_center_result:
        # 2026-10-21: sərt zal rejimi — mərkəz nəticəsi (kabinet rejimi deyil) yalnız qeydli zal kompüterindən.
        denied = _hall_computer_denied(request, attempt)
        if denied is not None:
            return denied
        final_result_remaining_seconds = final_center_review_seconds_left(attempt)
        final_result_timeout_url = _final_result_timeout_url(request)
        if request.GET.get("final_timeout") == "1" or final_result_remaining_seconds <= 0:
            logout(request)
            return redirect(entry_url_for_exam(exam))
        back_url = entry_url_for_exam(exam)
        history_url = ""

    attempt = annotate_attempt_result_visibility([attempt])[0]
    exam_intervention = get_attempt_intervention(attempt)
    if not attempt.can_view_result:
        message = (
            pgettext(
                "exams.view.student.result.message",
                "Bu imtahanın nəticəsi müəllim tərəfindən tələbələrdən gizlədilib.",
            )
            if getattr(attempt, "result_hidden_by_teacher", False)
            else pgettext(
                "exams.view.student.result.message",
                "Result is not available yet. It will appear after the teacher review window closes.",
            )
        )
        messages.info(
            request,
            message,
        )
        return redirect(return_to or f"{reverse('accounts:profile')}?section=my-results")

    history = ExamAttempt.objects.filter(user=request.user, exam=exam, status__in=ATTEMPT_FINISHED_STATUSES).exclude(
        pk=attempt.pk
    )
    previous_attempts = []
    if is_final_center_result:
        # The hall screen has no history table.
        previous_count = history.count()
    else:
        previous_attempts = list(history.order_by("-started_at"))
        for previous in previous_attempts:
            previous.exam = exam
        previous_attempts = annotate_attempt_result_visibility(previous_attempts)
        attach_test_result_summaries(previous_attempts, bonus_map_fn=score_adjustments.student_visible_bonus_map)
        for previous in previous_attempts:
            previous.result_url = build_exam_result_url(previous, return_to=request.get_full_path())
        previous_count = len(previous_attempts)

    # YALNIZ bu attempt-ə düşən suallar:
    answers_qs = attempt.answers.select_related("question").order_by("id")
    if exam.exam_type not in {"test", "coding"}:
        answers_qs = answers_qs.prefetch_related("files")
    answers = list(answers_qs)
    prefetch_result_options(answers, for_display=True)

    # Template-də istifadə üçün:
    questions = [a.question for a in answers]
    answers_by_qid = {a.question_id: a for a in answers}
    # EXAM-P0-03: hər cavab üçün dondurulmuş (yoxdursa canlı) seçilmiş variant
    # id-ləri — verdikt, effektiv bal və çatdırılma-render-i eyni mənbədən gəlsin.
    selected_ids_by_qid = {}
    for answer in answers:
        frozen_selection = getattr(answer, "selected_option_ids_snapshot", None)
        if frozen_selection is not None:
            selected_ids_by_qid[answer.question_id] = {int(option_id) for option_id in frozen_selection}
        else:
            selected_ids_by_qid[answer.question_id] = {opt.id for opt in answer.selected_options.all()}
    # EXAM-P0-03: nəticə səhifəsi çatdırılma anındakı sual görünüşündən render
    # olunur (müəllif sonradan mətn/variant redaktə etsə də keçmiş cəhd sabit
    # qalır); snapshot yoxdursa canlı suala düşülür (geriyə-uyğun).
    delivered_by_qid = {
        answer.question_id: delivered_question_render(answer, selected_ids_by_qid.get(answer.question_id, set()))
        for answer in answers
    }
    # Hər sual üzrə verdikt (düz/səhv/cavabsız) — cavab detalları gizli olan
    # kabinet rejimində də tələbə öz cavabının nəticəsini görsün. Qayda
    # calculate_test_attempt_result ilə eynidir (prefetch olunmuş cavablar üzərində).
    answer_verdict_by_qid = {}
    # EXAM-P0-05: pəncərə açıq olduqca verdikt də (düz/səhv) sızıntıdır —
    # tələbə öz seçiminin düzgünlüyünü bilib paylaşa bilər.
    # 2026-10-21: final/midterm-də açar gizlidirsə (zaldan kənar) sual üzrə düz/səhv verdikti də göstərilmir.
    if exam.exam_type == "test" and not answers_release_locked and not secure_key_hidden:
        for answer in answers:
            # EXAM-P0-03: verdikt də dondurulmuş seçimdən hesablanır ki,
            # bal ilə eyni mənbədən gəlsin.
            selected_ids = selected_ids_by_qid.get(answer.question_id, set())
            if not selected_ids:
                answer_verdict_by_qid[answer.question_id] = "unanswered"
                continue
            # EXAM-INTEGRITY-001: snapshot varsa düzgünlük ondan götürülür ki,
            # nəticə səhifəsindəki verdikt qiymətlə eyni (dondurulmuş) mənbədən
            # gəlsin; snapshot yoxdursa canlı suala düşürük.
            snapshot = getattr(answer, "question_snapshot", None)
            snapshot_options = snapshot.get("options") if isinstance(snapshot, dict) else None
            if snapshot_options:
                correct_ids = {opt["id"] for opt in snapshot_options if opt.get("is_correct")}
            else:
                correct_ids = {opt.id for opt in answer.question.options.all() if opt.is_correct}
            answer_verdict_by_qid[answer.question_id] = (
                "correct" if (correct_ids and selected_ids == correct_ids) else "wrong"
            )
    marked_question_ids = {
        int(question_id)
        for question_id in (getattr(attempt, "marked_question_ids", None) or [])
        if str(question_id).isdigit()
    }
    test_result = calculate_test_attempt_result(attempt, answers=answers) if exam.exam_type == "test" else None
    coding_submissions_by_qid = {}
    if exam.exam_type == "coding":
        for submission in (
            CodingSubmission.objects.filter(
                attempt=attempt,
                student=request.user,
                is_final=True,
            )
            .select_related("question", "question__question")
            .prefetch_related("code_files")
            .order_by("question__question__order", "-submitted_at")
        ):
            submission.file_items = _coding_submission_file_items(submission)
            coding_submissions_by_qid.setdefault(submission.question.question_id, submission)

    if not is_profile_results:
        _remember_post_finish_result(request, attempt)
    can_appeal = score_adjustments.can_create(request, attempt)
    # 2026-10-20: «imtahan sonunda» apellyasiyada düzgün cavablar da görünür — panel izahı üçün.
    appeal_onsite_minutes_hint = _appeal_onsite_hint_minutes(attempt) if can_appeal else 0
    # EXAMQA R6 (2026-10-02): apellyasiya olunmayan növdə (quiz/sınaq) panel «pəncərə bağlıdır» yazmasın.
    appeal_applicable = score_adjustments.is_applicable(attempt)
    appeal_create_url = reverse("appeals:appeal_create", kwargs={"attempt_id": attempt.id})
    if is_profile_results:
        appeal_create_url = append_query_params(
            appeal_create_url,
            from_section="my-results",
            return_to=return_to or f"{reverse('accounts:profile')}?section=my-results",
        )
    appeal_remaining_seconds = score_adjustments.remaining_window_seconds(attempt)
    # 2026-10-13 (gecə): «Apellyasiya son tarixi: …» — pəncərə açıq olanda nəticə panelində göstərilir.
    appeal_deadline = score_adjustments.deadline(attempt) if can_appeal else None
    # Qəbul olunmuş apellyasiya bonusları tələbəyə yalnız 5 dəqiqəlik redaktə
    # pəncərəsi bağlanandan sonra görünür.
    _appeal_state = score_adjustments.student_visible_score_state(attempt)
    appeal_bonus_points = _appeal_state["bonus_points"]
    appeal_bonus_by_qid = {
        question_id: _format_score_delta(delta)
        for question_id, delta in (_appeal_state.get("bonus_by_question_id") or {}).items()
        if delta and delta > 0
    }
    # Hansı sualların balı apellyasiya ilə düzəlib (nəticədə işarələmək üçün).
    appeal_corrected_qids = {
        question_id: True
        for question_id in _appeal_state["credited_question_ids"]
        if question_id in appeal_bonus_by_qid
    }
    # Hər sual üzrə tələbəyə görünən apellyasiya statusu (pending/accepted/rejected)
    # — sual kartında "cavab gözlənilir / qəbul edildi / rədd edildi" çipi üçün.
    appeal_status_by_qid = score_adjustments.student_visible_status_by_qid(attempt)
    appeal_pending_count = sum(1 for status in appeal_status_by_qid.values() if status == "pending")
    # Baş bal göstəricisi də EFFEKTİV balı göstərsin — bonus yalnız aşağıdakı
    # qeyddə yox, əsas faiz/bal blokunda da əks olunmalıdır.
    effective_score_info = None
    if test_result is not None:
        base = test_result
        test_result = score_adjustments.apply_bonus(base, appeal_bonus_points)
        effective_score_info = {
            "base": base,
            "bonus_points": appeal_bonus_points,
            "effective_score": test_result.score,
            "max_score": test_result.max_score,
            "effective_percentage": test_result.percentage,
        }

    # Paket A (2026-10-18): yazılı/praktiki nəticənin «bal / maks» halqası üçün tavan — çatdırılan
    # sualların snapshot balından (müəllim baxışı və jurnal sinxronu ilə eyni qayda); sorğu YOX,
    # cavablar artıq yüklənib. Bal özü dəyişmir (``attempt.teacher_score``).
    written_max_score = None
    written_score_pct = None
    if exam.exam_type != "test" and answers:
        from apps.exams.services.manual_grading import answer_max_points

        written_max_score = sum(answer_max_points(answer) for answer in answers) or None
        if written_max_score and attempt.checked_by_teacher and attempt.teacher_score is not None:
            written_score_pct = round(float(attempt.teacher_score) * 100.0 / float(written_max_score), 1)

    # Elektron jurnal nəticəsi: giriş + imtahan balı → ümumi bal + hərf (A–F).
    # İmtahan bir jurnal fənninə bağlıdırsa göstərilir (best-effort, sındırmır).
    journal_result = None
    subject_id = getattr(exam, "subject_id", None)
    if subject_id and exam.organization_id and (exam.exam_type == "test" or attempt.checked_by_teacher):
        try:
            from apps.registrar.public import exam_result_summary

            links = list(exam.journal_offerings.values_list("pk", flat=True))  # körpü ilə EYNİ jurnal (2026-10-26)
            summary = exam_result_summary(
                student=attempt.user, subject_id=subject_id, organization=exam.organization, offering_ids=links
            )
            journal_result = summary if summary.get("linked") else None
        except Exception:
            journal_result = None
    return render(
        request,
        "exams/student/exam_result.html",
        {
            "exam": exam,
            "attempt": attempt,
            "journal_result": journal_result,
            # Sahib 2026-10-27: hərf qiymət (A–F) yalnız Final imtahanının nəticəsində — midtermdə semestr hələ bitməyib.
            "show_journal_letter": getattr(exam, "exam_type_extended", None) == "final",
            "written_max_score": written_max_score,
            "written_score_pct": written_score_pct,
            "written_ring_sub": f"/ {written_max_score}" if written_max_score else "",
            "exam_intervention": exam_intervention,
            "questions": questions,
            "answers_by_qid": answers_by_qid,
            "delivered_by_qid": delivered_by_qid,
            "answer_has_selection_by_qid": {qid: bool(ids) for qid, ids in selected_ids_by_qid.items()},
            "answer_verdict_by_qid": answer_verdict_by_qid,
            "marked_question_by_qid": {question_id: True for question_id in marked_question_ids},
            "marked_question_count": len(marked_question_ids),
            "marked_question_ids_json": json.dumps(sorted(marked_question_ids)),
            "test_result": test_result,
            "coding_submissions_by_qid": coding_submissions_by_qid,
            "history_url": history_url,
            "back_url": back_url,
            "is_final_exam_result": is_final_center_result,
            # Zal çərçivəsində «Zaldan çıx» yoxdur — aşağıdakı çıxış zolağı onsuz da var.
            "hall_frame_exit": not is_final_center_result,
            "is_trial_result": is_trial_result,
            "hide_test_answer_correctness": hide_test_answer_correctness,
            "answers_release_locked": answers_release_locked,
            "answer_key_hidden": answer_key_hidden,
            "ideal_answer_hidden": ideal_answer_hidden,
            "final_result_remaining_seconds": final_result_remaining_seconds,
            "final_result_timeout_url": final_result_timeout_url,
            "previous_attempts": previous_attempts,
            "previous_attempts_count": previous_count + 1,
            "can_appeal": can_appeal,
            "appeal_applicable": appeal_applicable,
            "appeal_create_url": appeal_create_url,
            "appeal_remaining_seconds": appeal_remaining_seconds,
            "appeal_deadline": appeal_deadline,
            "appeal_onsite_minutes_hint": appeal_onsite_minutes_hint,
            # "Apellyasiyalarım" keçidi yalnız profildən (my-results) baxılan
            # nəticədə görünür — imtahan yenicə bitəndə (midterm/final) yox.
            "my_appeals_url": (reverse("accounts:profile") + "?section=my-appeals") if is_profile_results else "",
            # Yuxarıdakı "Profilə qayıt" düyməsi də yalnız profildən gələndə
            # görünür və HƏMİŞƏ profil "Nəticələrim" bölməsinə aparır
            # (return_to filtr/səhifə parametrlərini saxlayırsa, o üstün tutulur).
            "is_profile_results": is_profile_results,
            "result_profile_back_url": (
                return_to
                if (return_to and "section=my-results" in return_to)
                else reverse("accounts:profile") + "?section=my-results"
            ),
            "effective_score_info": effective_score_info,
            "appeal_bonus_points": appeal_bonus_points,
            "appeal_bonus_points_display": _format_score_delta(appeal_bonus_points),
            "appeal_bonus_by_qid": appeal_bonus_by_qid,
            "appeal_corrected_qids": appeal_corrected_qids,
            "appeal_status_by_qid": appeal_status_by_qid,
            "appeal_pending_count": appeal_pending_count,
        },
    )


@login_required
@never_cache
def student_exam_history(request):
    ensure_student_exam_tenant_context(request)
    active_tenant_exams = tenant_scoped_exams(request)
    return_to = current_return_to(request)
    exam_slug = (request.GET.get("exam") or "").strip()
    search_query = (request.GET.get("q") or "").strip()
    exam = None

    # EXAMQA 2026-10-01: cavab/variant prefetch-i silindi — şablon onları oxumur;
    # bal ``attach_test_result_summaries``-in öz toplu sorğusundan gəlir. Əvvəl hər
    # səhifədə 12 cəhdin BÜTÜN cavab+variantları boşuna yüklənirdi.
    attempts = (
        ExamAttempt.objects.filter(
            user=request.user,
            exam__in=active_tenant_exams,
            status__in=ATTEMPT_FINISHED_STATUSES,
        )
        .select_related("exam")
        .order_by("-started_at")
    )

    if exam_slug:
        exam = get_object_or_404(active_tenant_exams, slug=exam_slug)
        attempts = attempts.filter(exam=exam)

    title_q = tolerant_q(search_query, ("exam__title",))
    if title_q is not None:
        attempts = attempts.filter(title_q)

    total_attempt_count = attempts.count()

    # Pagination
    paginator = Paginator(attempts, 12)
    page_number = request.GET.get("page", 1)
    page_obj = paginator.get_page(page_number)

    visible_attempts = annotate_attempt_result_visibility(list(page_obj.object_list))
    attach_attempt_interventions(visible_attempts)
    attach_test_result_summaries(visible_attempts, bonus_map_fn=score_adjustments.student_visible_bonus_map)
    current_path = request.get_full_path()
    for attempt in visible_attempts:
        attempt.result_url = build_exam_result_url(attempt, return_to=current_path)

    # Build extra_query for pagination links (preserve filters)
    pagination_params = {}
    if exam_slug:
        pagination_params["exam"] = exam_slug
    if search_query:
        pagination_params["q"] = search_query
    if return_to:
        pagination_params["return_to"] = return_to
    extra_query = urlencode(pagination_params)

    back_url = return_to
    if not back_url:
        if exam and exam.course_id:
            back_url = reverse("courses:course_dashboard", kwargs={"course_id": exam.course_id})
        else:
            back_url = student_exams_home_url(request.user)

    history_max_score = None
    if exam:
        if exam.exam_type == "test":
            history_max_score = 100
        else:
            has_custom_points = exam.default_question_points > 1 or exam.questions.filter(points__gt=1).exists()
            if has_custom_points:
                history_max_score = exam.questions.aggregate(total=Sum("points")).get("total") or 0

    # Paket A (2026-10-18): `_content_header` breadcrumb-u (əvvəl şablonda Bootstrap breadcrumb idi).
    if exam and exam.course_id:
        history_crumbs = [
            {
                "label": exam.course.title,
                "url": reverse("courses:course_dashboard", kwargs={"course_id": exam.course_id}),
            },
            {"label": exam.title, "url": ""},
        ]
    else:
        history_crumbs = [{"label": gettext("İmtahanlar"), "url": ""}]

    context = {
        "attempts": visible_attempts,
        "history_crumbs": history_crumbs,
        "exam": exam,
        "back_url": back_url,
        "can_start_exam": bool(exam and exam.can_user_start(request.user, code=None)[0]),
        "history_title": exam.title if exam else "",
        "history_attempt_count": total_attempt_count,
        "history_attempts_left": exam.attempts_left_for(request.user) if exam else None,
        "history_max_score": history_max_score,
        "page_obj": page_obj,
        "search_query": search_query,
        "extra_query": extra_query,
    }
    return render(request, "exams/student/student_exam_history.html", context)
