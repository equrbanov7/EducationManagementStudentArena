"""Appeals — tələbə səthi: yaratma + siyahı (F4 rol-skeleti, 2026-07-02)."""

from urllib.parse import urlencode

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.core.exceptions import ValidationError
from django.http import Http404
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils.translation import pgettext

from apps.exams.models import ExamAttempt
from apps.exams.public import (
    HallComputerDenied,
    append_query_params,
    attempt_in_center,
    current_return_to,
    delivered_question_render,
    ensure_center_hall_computer,
    ensure_student_exam_tenant_context,
    exam_answers_release_locked,
    hall_computer_blocked_response,
    hall_session_for_attempt,
    tenant_scoped_exams,
)
from core import form_drafts
from core.code_text import render_code_text
from core.runtime_settings_appeals import appeal_onsite_minutes

from ...constants import (
    APPEAL_MAX_COMMENT_LENGTH,
    APPEAL_MIN_COMMENT_LENGTH,
    APPEAL_STATUS_CHOICES,
    APPEAL_STATUS_UNDER_REVIEW,
    APPEAL_STATUS_VALUES,
    APPEAL_TYPE_CHOICES,
)
from ...models import AppealItem
from ...selectors import filter_student_appeals, paginate_student_appeals, student_appeals_queryset
from ...services import (
    appeal_block_reason,
    appeal_deadline,
    appeal_item_result_visible_to_student,
    appeal_window_days,
    can_create_appeal,
    create_appeal,
    is_within_appeal_window,
    remaining_window_seconds,
)
from ...services.onsite import (
    MODE_LATER,
    MODE_ONSITE,
    appeal_onsite_eligible,
    onsite_deadline,
    remember_onsite_form,
    stem_only_render,
    student_answer_details_visible,
)
from ..shared._helpers import _marked_question_map

APPEAL_STATUS_LABELS = dict(APPEAL_STATUS_CHOICES)


# Profil "kabinet" bölmələri — tələbə imtahan nəticəsinə/apellyasiyaya bu
# bölmələrdən keçəndə canlı imtahan-mərkəzi mühiti deyil, profil rejimi olmalıdır.
# my-appeals də daxildir (əvvəl yalnız my-results tanınırdı — final imtahanda
# "Nəticəyə qayıt" tələbəni PIN giriş ekranına atırdı).
_PROFILE_CABINET_SECTIONS = ("my-results", "my-appeals")


def _profile_cabinet_section(request):
    """İstək profil kabinetindən (my-results / my-appeals) gəlirsə həmin bölməni,
    əks halda boş sətir qaytarır."""
    source_section = (request.GET.get("from_section") or request.POST.get("from_section") or "").strip()
    if source_section in _PROFILE_CABINET_SECTIONS:
        return source_section
    return_to = current_return_to(request) or ""
    for section in _PROFILE_CABINET_SECTIONS:
        if f"section={section}" in return_to:
            return section
    return ""


def _is_profile_results_request(request):
    return bool(_profile_cabinet_section(request))


def _result_url(exam, attempt, request=None):
    url = reverse("exams:exam_result", kwargs={"slug": exam.slug, "attempt_id": attempt.id})
    if request is not None:
        section = _profile_cabinet_section(request)
        if section:
            url = append_query_params(
                url,
                from_section=section,
                return_to=current_return_to(request) or f"{reverse('accounts:profile')}?section={section}",
            )
    return url


def _is_center_attempt(attempt):
    """Mərkəz (zal) cəhdi — final; açar yandırılıbsa zal girişli midterm (2026-10-20, ``attempt_in_center``)."""
    return attempt_in_center(attempt)


def _is_hall_appeal(request, attempt):
    """Zal rejimi (çərçivə, göndərişdən sonra uğur ekranı + çıxış): HƏMİN cəhdin aktiv zal sessiyası (2026-10-21)
    və ya — əvvəlki kimi — kabinetdən gəlməyən mərkəz cəhdi."""
    if hall_session_for_attempt(request, attempt):
        return True
    return _is_center_attempt(attempt) and not _is_profile_results_request(request)


def _parse_items_from_post(request, delivered_question_ids):
    """
    POST-dan apellyasiya item-lərini çıxarır.

    Hər təqdim olunmuş sual üçün `appeal_q_<id>` checkbox seçilibsə,
    `appeal_type_<id>` və `comment_<id>` toplanır.
    """
    items = []
    for question_id in delivered_question_ids:
        if not request.POST.get(f"appeal_q_{question_id}"):
            continue
        items.append(
            {
                "question_id": question_id,
                "appeal_type": (request.POST.get(f"appeal_type_{question_id}") or "").strip(),
                "comment": (request.POST.get(f"comment_{question_id}") or "").strip(),
            }
        )
    return items


def _attempt_appeals_for_student(attempt):
    """Bu attempt üzrə tələbənin apellyasiyaları (nəticə/status baxışı üçün)."""
    from ...models import Appeal

    appeals = list(
        Appeal.objects.filter(attempt=attempt, student=attempt.user).prefetch_related("items").order_by("-created_at")
    )
    for appeal in appeals:
        has_hidden_decision = any(not appeal_item_result_visible_to_student(item) for item in appeal.items.all())
        appeal.student_display_status = APPEAL_STATUS_UNDER_REVIEW if has_hidden_decision else appeal.status
        appeal.student_display_status_label = APPEAL_STATUS_LABELS.get(
            appeal.student_display_status,
            appeal.get_status_display(),
        )
    return appeals


def _render_appeal_window_closed(request, exam, attempt, *, window_closed, block_reason="", hall_fullscreen=False):
    """Pəncərə bağlı (və ya icazə yox) — read-only appeal səhifəsi.

    ``block_reason`` (Audit 2026-09-28 EXA-02/EXA-07) banner mətnini seçir:
    yoxlanmamış yazılı iş və apellyasiya verilməyən kateqoriya «müddət bitib»
    kimi göstərilmir."""
    context = {
        "exam": exam,
        "attempt": attempt,
        "appeal_window_closed": True,
        "appeal_block_reason": block_reason or "",
        "appeal_window_days": appeal_window_days(),
        "appeal_deadline": appeal_deadline(attempt),
        "window_expired": window_closed,
        "attempt_appeals": _attempt_appeals_for_student(attempt),
        "result_url": _result_url(exam, attempt, request),
        "is_final_exam": _is_hall_appeal(request, attempt),
        "hall_fullscreen": hall_fullscreen,
        # Read-only rejim üçün form dəyişənləri boş/deaktiv.
        "answers": [],
    }
    return render(request, "appeals/student/appeal_create.html", context)


@login_required
def appeal_create(request, attempt_id):
    ensure_student_exam_tenant_context(request)
    attempt = get_object_or_404(
        ExamAttempt.objects.select_related("exam", "exam__organization"),
        id=attempt_id,
        user=request.user,
    )
    exam = attempt.exam
    if not tenant_scoped_exams(request).filter(id=exam.id).exists():
        raise Http404
    # 2026-10-21: zal sessiyasındakı apellyasiya da yalnız qeydli zal kompüterindən (sərt zal rejimi).
    # 2026-10-21 (sahib): «Apellyasiya zamanı da full screen açılsın» — yalnız HƏMİN cəhdin aktiv zal sessiyasında
    # (``hall_fullscreen`` → şablonda tam ekran qapısı); kabinetdən / evdən açılan apellyasiyada tam ekran YOXDUR.
    in_hall_session = hall_session_for_attempt(request, attempt)
    if in_hall_session:
        try:
            ensure_center_hall_computer(request, attempt)
        except HallComputerDenied:
            return hall_computer_blocked_response(request)

    block_reason = appeal_block_reason(request, attempt)
    if block_reason is not None:
        # UX: pəncərə (3 gün) bağlanıbsa çılpaq error/redirect əvəzinə oxu-rejimli
        # "müddət bitib" səhifəsi göstərilir — tələbə əvvəlki nəticəyə və öz
        # apellyasiyalarının nəticəsinə baxa bilir, yenidən vermək istəsə isə
        # 3-gün qaydası aydın UX formatında görünür.
        window_closed = not is_within_appeal_window(attempt)
        return _render_appeal_window_closed(
            request,
            exam,
            attempt,
            window_closed=window_closed,
            block_reason=block_reason,
            hall_fullscreen=in_hall_session,
        )

    delivered_answers = list(
        attempt.answers.select_related("question")
        .prefetch_related("question__options", "selected_options")
        .order_by("id")
    )
    delivered_question_ids = {answer.question_id for answer in delivered_answers}
    appealed_question_ids = set(
        AppealItem.objects.filter(appeal__attempt=attempt, question_id__in=delivered_question_ids).values_list(
            "question_id", flat=True
        )
    )

    is_profile_results_request = _is_profile_results_request(request)
    # 2026-10-20 (sahib): rejim HƏR sorğuda serverdə qərarlaşdırılır — «imtahan sonunda» (variantlar +
    # düzgün cavab) yoxsa «sonradan» (yalnız suallar). Göndərişdə başlığa yazılır (``filed_onsite``).
    onsite = appeal_onsite_eligible(
        request, attempt, is_profile_results=is_profile_results_request, for_submit=request.method == "POST"
    )

    if request.method == "POST":
        items = _parse_items_from_post(request, delivered_question_ids)
        hall_appeal = _is_hall_appeal(request, attempt)
        try:
            appeal = create_appeal(
                attempt=attempt, student=request.user, items=items, filed_onsite=onsite, request=request
            )
        except ValidationError as exc:
            messages.error(request, exc.messages[0])
        else:
            form_drafts.mark_saved(request)
            if hall_appeal:
                # Zal (final/midterm): uğur ekranı → «Bitir» → növün giriş səhifəsi; tələbə zal sessiyasından
                # ÇIXARILIR (marker + logout) — kabinetə heç vaxt düşmür (sahib 2026-10-21, ``hall_done``).
                from .hall_done import finish_hall_appeal

                return finish_hall_appeal(request, exam=exam, appeal=appeal)
            messages.success(
                request,
                pgettext("appeals.view.message", "Apellyasiyanız qeydə alındı."),
            )
            # Tələbə apellyasiyalarını dashboard bölməsində izləyir.
            return redirect(reverse("accounts:profile") + "?section=my-appeals")

    show_answer_details = student_answer_details_visible(request, attempt, onsite=onsite)
    if show_answer_details and request.method != "POST":
        remember_onsite_form(request, attempt)

    for answer in delivered_answers:
        answer.has_selection = show_answer_details and bool(list(answer.selected_options.all()))
        # EXAM-P0-03: apellyasiya sübutu da çatdırılma anındakı dondurulmuş sual
        # görünüşündən render olunur (müəllif sonradan redaktə etsə də sabit
        # qalır); dondurulmuş seçim yoxdursa canlı seçimə düşülür.
        frozen_selection = getattr(answer, "selected_option_ids_snapshot", None)
        if frozen_selection is not None:
            selected_ids = {int(option_id) for option_id in frozen_selection}
        else:
            selected_ids = {opt.id for opt in answer.selected_options.all()}
        delivered = delivered_question_render(answer, selected_ids)
        # «Sonradan» rejimi: variantlar / açar / ideal cavab şablona HEÇ ÖTÜRÜLMÜR (yalnız sual gövdəsi).
        answer.delivered = delivered if show_answer_details else stem_only_render(delivered)
        # Sual gövdəsi tam (kod blokları ilə) — hər iki rejimdə; escape ``render_code_text``-in içindədir.
        answer.stem_html = render_code_text(answer.delivered.text)

    marked_map = _marked_question_map(attempt)
    has_marked = any(marked_map.get(answer.question_id) for answer in delivered_answers)

    answers_release_locked = exam_answers_release_locked(exam)
    results_hidden = bool(getattr(exam, "results_hidden_from_students", False))

    context = {
        "exam": exam,
        "attempt": attempt,
        "answers": delivered_answers,
        "appeal_type_choices": APPEAL_TYPE_CHOICES,
        "min_comment_length": APPEAL_MIN_COMMENT_LENGTH,
        "max_comment_length": APPEAL_MAX_COMMENT_LENGTH,
        "remaining_seconds": remaining_window_seconds(attempt),
        # 2026-10-13 (gecə): «Apellyasiya son tarixi: …» — tələbə evdən müraciət edəndə də aydın görsün.
        "appeal_deadline": appeal_deadline(attempt),
        "appeal_window_days": appeal_window_days(),
        "result_url": _result_url(exam, attempt, request),
        "marked_question_by_qid": marked_map,
        "appealed_question_by_qid": {question_id: True for question_id in appealed_question_ids},
        "has_marked": has_marked,
        # EXAM-P0-05 / EX28-03 / təhlükəsizlik auditi 2026-10-07 → 2026-10-20: cavab detalları (variantlar,
        # tələbənin seçimi, düzgün/ideal cavab) YALNIZ «imtahan sonunda» rejimində göstərilir — qərar
        # ``services/onsite.py``-dədir (``from_section``/``return_to`` tələbənin əlindədir, sərhəd deyil).
        "hide_answer_details": not show_answer_details,
        "appeal_mode": MODE_ONSITE if onsite else MODE_LATER,
        "appeal_onsite_until": onsite_deadline(attempt) if onsite else None,
        # Müəllim nəticəni gizlədibsə sual üzrə düz/səhv verdikti də göstərilmir.
        "hide_answer_verdicts": results_hidden,
        "answers_release_locked": answers_release_locked,
        "is_final_exam": _is_hall_appeal(request, attempt),
        "hall_fullscreen": in_hall_session,
        # 2026-10-21: düzgün/səhv cavab yalnız zal kompüterində — qeyddə N (``exam.appeal_onsite_minutes``).
        "appeal_onsite_minutes": appeal_onsite_minutes(),
    }
    return render(request, "appeals/student/appeal_create.html", context)


def _appeal_eligible_attempts(request):
    """ "Yeni apellyasiya" modal-ı üçün uyğun cəhdlər.

    Tələbənin 3-günlük pəncərəsi hələ açıq olan bitmiş final/midterm cəhdləri —
    hər biri üçün müraciət səhifəsinə keçid. Adi test/quiz cəhdləri apellyasiya
    axışına daxil deyil (yalnız final/midterm).
    """
    from apps.exams.public import ATTEMPT_FINISHED_STATUSES

    attempts = (
        ExamAttempt.objects.filter(
            user=request.user,
            status__in=ATTEMPT_FINISHED_STATUSES,
            exam__exam_type_extended__in=("final", "midterm"),
        )
        .select_related("exam")
        .order_by("-finished_at")
    )
    eligible = []
    for attempt in attempts:
        if not can_create_appeal(request, attempt):
            continue
        attempt.appeal_deadline = appeal_deadline(attempt)
        attempt.appeal_remaining_seconds = remaining_window_seconds(attempt)
        attempt.appeal_create_url = append_query_params(
            reverse("appeals:appeal_create", kwargs={"attempt_id": attempt.id}),
            from_section="my-appeals",
        )
        eligible.append(attempt)
    return eligible


def build_my_appeals_context(request, *, list_action, section=""):
    """
    Ortaq apellyasiya siyahısı konteksti (DRY) — həm standalone ``my_appeals``,
    həm də profil dashboard bölməsi (``accounts...main``) eyni məntiqi paylaşır.
    """
    status_filter = (request.GET.get("status") or "").strip()
    exam_slug = (request.GET.get("exam") or "").strip()
    search_query = (request.GET.get("q") or "").strip()

    queryset = filter_student_appeals(
        student_appeals_queryset(request.user),
        status=status_filter,
        exam_slug=exam_slug,
        search=search_query,
    )
    page_obj = paginate_student_appeals(queryset, request.GET.get("page", 1))
    for appeal in page_obj.object_list:
        has_hidden_decision = any(not appeal_item_result_visible_to_student(item) for item in appeal.items.all())
        appeal.student_display_status = APPEAL_STATUS_UNDER_REVIEW if has_hidden_decision else appeal.status
        appeal.student_display_status_label = APPEAL_STATUS_LABELS.get(
            appeal.student_display_status,
            appeal.get_status_display(),
        )

    eligible_attempts = _appeal_eligible_attempts(request)
    normalized_status = status_filter if status_filter in APPEAL_STATUS_VALUES else ""
    # Vahid səhifələmə (`partials/_pagination.html`): `page` xaric bütün sorğu.
    pagination_params = {"section": section} if section else {}
    pagination_params.update(q=search_query, status=normalized_status)
    return {
        "appeal_page_obj": page_obj,
        "appeal_pagination_query": urlencode(pagination_params),
        "appeal_list": page_obj.object_list,
        "appeal_status_choices": APPEAL_STATUS_CHOICES,
        "appeal_status_filter": normalized_status,
        "appeal_search_query": search_query,
        "appeal_list_action": list_action,
        "appeal_section": section,
        "appeal_eligible_attempts": eligible_attempts,
        "appeal_window_days": appeal_window_days(),
    }


@login_required
def my_appeals(request):
    # Apellyasiyalar ayrıca səhifə deyil — dashboard bölməsində açılır.
    # Birbaşa URL ilə gələnləri (köhnə link/bookmark) dashboard-a yönləndiririk;
    # filtr parametrləri (status/q) qorunur.
    query = request.GET.urlencode()
    target = reverse("accounts:profile") + "?section=my-appeals"
    if query:
        target += "&" + query
    return redirect(target)
