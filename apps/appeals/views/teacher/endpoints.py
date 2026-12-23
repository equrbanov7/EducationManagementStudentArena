"""Appeals — müəllim/reviewer səthi: idarəetmə + qərar (F4, 2026-07-02)."""

from urllib.parse import urlencode

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.core.exceptions import ObjectDoesNotExist, PermissionDenied, ValidationError
from django.core.paginator import Paginator
from django.db import transaction
from django.db.models import Count
from django.http import JsonResponse
from django.shortcuts import redirect, render
from django.urls import reverse
from django.utils import timezone
from django.utils.dateparse import parse_date
from django.utils.translation import pgettext

from apps.exams.public import is_exam_center_user
from core import form_drafts
from core.helpers import REVIEW_EDIT_LOCK_WINDOW
from core.permissions import is_superadmin_user, request_has_permission
from core.search_text import tolerant_q
from core.tenancy import get_request_organization

from ...constants import (
    APPEAL_ITEM_STATUS_ACCEPTED,
    APPEAL_ITEM_STATUS_REJECTED,
    APPEAL_STATUS_CHOICES,
    APPEAL_STATUS_PENDING,
    APPEAL_STATUS_VALUES,
    APPEAL_TYPE_CHOICES,
    APPEAL_TYPE_VALUES,
    PERM_APPEAL_DECIDE,
    PERM_APPEAL_RESPOND,
)
from ...models import Appeal
from ...services import (
    accept_appeal_item,
    can_decide_appeal,
    can_respond_appeal,
    can_review_appeal,
    delivered_question_points,
    effective_test_score,
    reject_appeal_item,
    revert_item_adjustment,
)
from ..shared._helpers import _marked_question_map
from ._list_filters import apply_semester_filters
from ._review_context import KEY_CORRECTION_MIN_REASON, appeal_timeline, attach_item_comparison
from ._review_decision import (
    attach_list_teachers,
    decision_timeline_events,
    notify_after_commit,
    parse_decision_extras,
    record_decision,
    review_teacher_context,
)


def _format_seconds(seconds):
    seconds = max(0, int(seconds or 0))
    return f"{seconds // 60:02d}:{seconds % 60:02d}"


def _format_decimal(value):
    text = f"{value:.2f}"
    return text.rstrip("0").rstrip(".")


def _can_open_appeal_management(request):
    return is_exam_center_user(getattr(request, "user", None))


def count_pending_manage_appeals(request):
    """Reviewer sidebar badge üçün tenant-scoped gözləyən apellyasiya sayı."""
    if not _can_open_appeal_management(request):
        return 0

    user = request.user
    organization = get_request_organization(request)
    appeals = Appeal.objects.filter(status=APPEAL_STATUS_PENDING)

    if organization is not None:
        appeals = appeals.filter(organization=organization)
    elif not is_superadmin_user(user):
        return 0

    return appeals.count()


def _appeal_edit_seconds_left(appeal, now):
    seconds_left = []
    for item in appeal.items.all():
        if item.status not in {APPEAL_ITEM_STATUS_ACCEPTED, APPEAL_ITEM_STATUS_REJECTED}:
            continue
        if not item.resolved_at:
            continue
        seconds = int((item.resolved_at + REVIEW_EDIT_LOCK_WINDOW - now).total_seconds())
        if seconds > 0:
            seconds_left.append(seconds)
    return max(seconds_left, default=0)


def _current_review_score(appeal, is_test):
    if is_test:
        score_info = effective_test_score(appeal.attempt)
        return score_info["effective_score"], score_info["max_score"], score_info

    from apps.exams.public import calculate_attempt_score

    return calculate_attempt_score(appeal.attempt), None, None


def build_manage_appeals_context(request, *, list_action, section=""):
    """
    Müəllim/reviewer apellyasiya siyahısı konteksti (DRY) — həm standalone
    ``manage_appeals``, həm profil dashboard bölməsi eyni məntiqi paylaşır.

    Açar adları ``appeal_``-prefiksli saxlanılır ki, profil dashboard
    kontekstindəki digər dəyişənlərlə (total_count, search_query, page_obj…)
    toqquşmasın. Tenant/sahiblik scope-u burada qorunur; ÇAĞIRAN tərəf access
    yoxlamasını (``_can_open_appeal_management``) ayrıca etməlidir.
    """
    user = request.user
    organization = get_request_organization(request)
    # 2026-10-13 (rol auditi B1): qərar bayrağı rol adı ilə yox, açarla (işçi/RİM yalnız görür).
    can_decide = is_exam_center_user(user) and (
        is_superadmin_user(user)
        or (
            request_has_permission(request, PERM_APPEAL_RESPOND) and request_has_permission(request, PERM_APPEAL_DECIDE)
        )
    )

    appeals = Appeal.objects.select_related("exam", "attempt", "student", "reviewed_by").prefetch_related(
        "items", "items__decided_by_teacher"
    )

    if organization is not None:
        appeals = appeals.filter(organization=organization)
    elif not is_superadmin_user(user):
        appeals = appeals.none()

    # Scope: imtahan mərkəzi/superadmin → təşkilatın bütün apellyasiyaları.

    # ── Filtrlər (status istisna — status sayğacları üçün) ──
    exam_slug = (request.GET.get("exam") or "").strip()
    if exam_slug:
        appeals = appeals.filter(exam__slug=exam_slug)

    type_filter = (request.GET.get("type") or "").strip()
    if type_filter in APPEAL_TYPE_VALUES:
        appeals = appeals.filter(items__appeal_type=type_filter).distinct()

    search_query = (request.GET.get("q") or "").strip()
    search_q = tolerant_q(
        search_query,
        ("exam__title", "student__username", "student__email", "student__first_name", "student__last_name"),
    )
    if search_q is not None:
        appeals = appeals.filter(search_q)

    date_from = parse_date((request.GET.get("date_from") or "").strip())
    if date_from:
        appeals = appeals.filter(created_at__date__gte=date_from)
    date_to = parse_date((request.GET.get("date_to") or "").strip())
    if date_to:
        appeals = appeals.filter(created_at__date__lte=date_to)

    appeals, semester_filters = apply_semester_filters(request, appeals, organization)

    # Status sayğacları — status filtrindən ƏVVƏL (stat plitələri = sürətli filtr).
    status_counts = {row["status"]: row["c"] for row in appeals.values("status").annotate(c=Count("id", distinct=True))}
    total_count = sum(status_counts.values())

    # Filtr dropdown-u üçün apellyasiyası olan imtahanlar (status filtrindən asılı deyil).
    exam_options = list(appeals.values_list("exam__slug", "exam__title").distinct().order_by("exam__title")[:200])

    # ── Status filtri (siyahı üçün) ──
    status_filter = (request.GET.get("status") or "").strip()
    if status_filter in APPEAL_STATUS_VALUES:
        appeals = appeals.filter(status=status_filter)

    appeals = appeals.order_by("-created_at")

    paginator = Paginator(appeals, 20)
    page_obj = paginator.get_page(request.GET.get("page", 1))
    now = timezone.now()
    for appeal in page_obj.object_list:
        appeal.edit_seconds_left = _appeal_edit_seconds_left(appeal, now)
        appeal.edit_time_label = _format_seconds(appeal.edit_seconds_left)
    # 2026-10-21 (sahib): «Fənni tədris edən» + «Qərarı verən müəllim» sütunları.
    attach_list_teachers(page_obj.object_list)

    normalized_status = status_filter if status_filter in APPEAL_STATUS_VALUES else ""
    # Vahid səhifələmə (`partials/_pagination.html`): `page` xaric bütün sorğu (süzgəclər qorunur).
    pagination_params = {"section": section} if section else {}
    pagination_params.update(
        q=search_query,
        status=normalized_status,
        exam=exam_slug,
        type=type_filter,
        date_from=request.GET.get("date_from", ""),
        date_to=request.GET.get("date_to", ""),
        **semester_filters["params"],
    )
    return {
        "appeal_page_obj": page_obj,
        "appeal_pagination_query": urlencode(pagination_params),
        "appeal_list": page_obj.object_list,
        "appeal_status_choices": APPEAL_STATUS_CHOICES,
        "appeal_type_choices": APPEAL_TYPE_CHOICES,
        "appeal_exam_options": exam_options,
        "appeal_status_filter": normalized_status,
        "appeal_exam_slug": exam_slug,
        "appeal_type_filter": type_filter,
        "appeal_search_query": search_query,
        "appeal_date_from": request.GET.get("date_from", ""),
        "appeal_date_to": request.GET.get("date_to", ""),
        "appeal_can_decide": can_decide,
        "appeal_status_counts": status_counts,
        "appeal_total_count": total_count,
        "appeal_semester": semester_filters,
        "appeal_list_action": list_action,
        "appeal_section": section,
    }


@login_required
def manage_appeals(request):
    """Müəllim/reviewer apellyasiya siyahısı — yalnız dashboard bölməsi.

    Standalone səhifə yoxdur: birbaşa URL (köhnə link/bookmark) sidebar-lı
    profil bölməsinə yönləndirilir; filtr parametrləri qorunur. Fragment
    rejimi dashboard-un AJAX siyahı yeniləməsi üçün qalır.
    """
    if not _can_open_appeal_management(request):
        raise PermissionDenied

    is_fragment = request.GET.get("fragment") == "1" or request.headers.get("x-requested-with") == "XMLHttpRequest"
    if not is_fragment:
        query = request.GET.urlencode()
        target = reverse("accounts:profile") + "?section=manage-appeals"
        if query:
            target += "&" + query
        return redirect(target)

    context = build_manage_appeals_context(request, list_action=reverse("accounts:profile"), section="manage-appeals")
    return render(request, "appeals/partials/_manage_appeals_body.html", context)


def _unchanged(item, decision, response_text):
    target = APPEAL_ITEM_STATUS_ACCEPTED if decision == "accept" else APPEAL_ITEM_STATUS_REJECTED
    return item.status == target and (item.reviewer_response or "").strip() == response_text


def _apply_review_decisions(request, appeal, decisions, *, teacher=None):
    """Bütün qərarları TƏK tranzaksiyada tətbiq et (Audit 2026-09-28 EXA-05).

    5 dəqiqəlik redaktə pəncərəsində yenidən qərar: əvvəlki bal düzəlişinin geri
    alınması (``revert_item_adjustment``) və yeni qərar eyni tranzaksiyadadır və
    geri alma da REVIEWER adına (ledger ``grader``, audit ``user``) yazılır — əvvəl
    ``reviewer``/``request`` ötürülmürdü (ledger-də ``grader_id=None``), yarımçıq
    xəta isə balı geri alınmış, yeni qərarsız vəziyyətdə qoyurdu.

    Kilid sırası servislə eynidir: əvvəl ``Appeal`` (bax ``decisions._lock_appeal``),
    sonra item-lər."""
    with transaction.atomic():
        Appeal.objects.select_for_update(of=("self",)).filter(pk=appeal.pk).first()
        for item, decision, response_text, was_decided in decisions:
            # Window içində yenidən redaktə → əvvəlki bal düzəlişini təmizlə ki,
            # yeni qərar təmiz tətbiq olunsun (bal ikiqat sayılmasın).
            if was_decided:
                revert_item_adjustment(item, reviewer=request.user, request=request)
            if decision == "accept":
                # Qəbul → sabit +1 bal (bax scoring.accept_appeal_item).
                accept_appeal_item(
                    item,
                    reviewer=request.user,
                    response_text=response_text,
                    request=request,
                    decided_by_teacher=teacher,
                )
            else:
                reject_appeal_item(
                    item,
                    reviewer=request.user,
                    response_text=response_text,
                    request=request,
                    decided_by_teacher=teacher,
                )
        note = (request.POST.get("reviewer_note") or "").strip()
        if note:
            appeal.reviewer_note = note
            appeal.save(update_fields=["reviewer_note", "updated_at"])


def _save_review(request, appeal, decisions, *, is_test, score_before):
    """Qərarlar + qərar yazısı TƏK tranzaksiyada; bildiriş təsdiqdən sonra bir dəfə (``decision_event``)."""
    from ...services.notify import decision_event

    teacher, document = parse_decision_extras(request, appeal)
    with transaction.atomic(), decision_event():
        _apply_review_decisions(request, appeal, decisions, teacher=teacher)
        score_after, _, _ = _current_review_score(appeal, is_test)
        record = record_decision(
            request,
            appeal,
            teacher=teacher,
            document=document,
            decisions=decisions,
            score_before=score_before,
            score_after=score_after,
        )
        notify_after_commit(appeal, record)


@login_required
def review_appeal(request, appeal_id):
    """Müəllim/reviewer apellyasiya detalı + qərar (per-sual accept/reject)."""
    # Silinmiş müraciətə işarə edən köhnə bildiriş keçidi boş 404 yox, izahlı
    # mesajla idarəetmə siyahısına qayıtsın (bax shared/detail.py-dakı eyni davranış).
    appeal = (
        Appeal.objects.select_related("exam", "attempt", "student", "reviewed_by")
        .prefetch_related("items__question", "items__score_adjustment")
        .filter(id=appeal_id)
        .first()
    )
    if appeal is None:
        from apps.appeals.views.shared.detail import _missing_appeal_redirect

        return _missing_appeal_redirect(request, section="manage-appeals")
    if not can_review_appeal(request, appeal):
        # Yalnız təşkilatın imtahan mərkəzi istifadəçisi (və superadmin) apellyasiyanı
        # açıb qərar verə bilir; başqaları üçün fraqment sorğusuna generik "Loading
        # failed" əvəzinə mənalı 403 mesajı qaytarırıq.
        if request.GET.get("fragment") == "1" or request.headers.get("x-requested-with") == "XMLHttpRequest":
            return JsonResponse(
                {
                    "ok": False,
                    "error": str(
                        pgettext(
                            "appeals.view.message",
                            "Bu apellyasiyaya baxmaq icazəniz yoxdur.",
                        )
                    ),
                },
                status=403,
            )
        raise PermissionDenied

    items = list(
        appeal.items.select_related(
            "question",
            "answer",
            "score_adjustment",
            "resolved_by",
            "score_adjustment__applied_by",
            "decided_by_teacher",
        )
        .prefetch_related("question__options", "answer__selected_options")
        .all()
    )

    is_test = appeal.exam.exam_type == "test"

    # 2026-10-13 (rol auditi B1): mərkəz işçisi / RİM əməkdaşı apellyasiyanı AÇIR (yalnız-oxu), amma
    # cavab + qəbul/rədd (bal dəyişir) yalnız ``appeal.respond`` + ``appeal.decide`` açarı ilə.
    review_can_decide = can_respond_appeal(request, appeal) and can_decide_appeal(request, appeal)

    # Dashboard daxili AJAX (manage-appeals bölməsi) → fraqment/JSON rejimi.
    is_fragment = request.GET.get("fragment") == "1" or request.headers.get("x-requested-with") == "XMLHttpRequest"
    # Standalone qərar səhifəsi yoxdur — qərar yalnız dashboard modalında
    # verilir; birbaşa URL sidebar-lı siyahı bölməsinə yönləndirilir.
    dashboard_url = reverse("accounts:profile") + "?section=manage-appeals"
    if not is_fragment and request.method != "POST":
        # 2026-10-21: bildiriş keçidi qərar modalını birbaşa açır (appeals_sections.js → ``open_appeal``).
        return redirect(f"{dashboard_url}&open_appeal={appeal.id}")

    final_item_statuses = {APPEAL_ITEM_STATUS_ACCEPTED, APPEAL_ITEM_STATUS_REJECTED}
    now = timezone.now()

    def _edit_locked(item):
        # Qərar verildikdən sonra yalnız REVIEW_EDIT_LOCK_WINDOW (5 dəq) ərzində
        # dəyişmək olar; sonra item DAİMİ kilidlənir (yazılı imtahan məntiqi ilə eyni).
        return bool(item.resolved_at and now >= item.resolved_at + REVIEW_EDIT_LOCK_WINDOW)

    if request.method == "POST":
        if not review_can_decide:
            denied = pgettext("appeals.view.message", "Apellyasiya qərarı vermək icazəniz yoxdur.")
            if is_fragment:
                return JsonResponse({"ok": False, "error": str(denied)}, status=403)
            raise PermissionDenied(denied)
        score_before, _, _ = _current_review_score(appeal, is_test)
        # Validasiya: (1) kilidli olmayan HƏR sual üçün qərar verilməlidir —
        # apellyasiya açıldıqdan sonra yarımçıq qərar saxlanıla bilməz; (2) qərar
        # verilən hər item üçün izah/cavab mətni məcburidir. Qərarsızlıq prioritetdir
        # (JS gate ilə eyni), ona görə hər iki halı sayıb sonra qərar veririk.
        decisions = []
        error_message = ""
        undecided_count = 0
        missing_response = False
        for item in items:
            if _edit_locked(item):
                continue  # 5 dəq keçib — kilidli, dəyişdirilə bilməz
            decision = (request.POST.get(f"decision_{item.id}") or "").strip()
            response_text = (request.POST.get(f"response_{item.id}") or "").strip()
            if decision not in ("accept", "reject"):
                undecided_count += 1
                continue
            if not response_text:
                missing_response = True
                continue
            was_decided = item.status in final_item_statuses
            if was_decided and _unchanged(item, decision, response_text):
                # QA 2026-12-19 (F/B3): dəyişməyən qərarın təkrar saxlanması yenidən qərar DEYİL — əvvəl hər
                # «Yadda saxla» bütün sualları geri alıb təzədən qərarlaşdırırdı: 5 dəqiqəlik pəncərə sonsuz uzanır,
                # ledger-ə artıq sətirlər yazılır, qərar yazısında bal «11→12» kimi görünürdü.
                continue
            decisions.append((item, decision, response_text, was_decided))

        if undecided_count > 0:
            error_message = pgettext(
                "appeals.view.message",
                "Bütün suallara qərar verməlisiniz — bəzi suallar qərarsız qalıb.",
            )
        elif missing_response:
            error_message = pgettext("appeals.view.message", "Hər qərar üçün izah/cavab mətni yazmalısınız.")

        if not error_message:
            # 2026-10-21 (sahib): qərarı verən müəllim (məcburi) + əsaslandırıcı sənəd (tənzimləməyə görə).
            try:
                if decisions:
                    _save_review(request, appeal, decisions, is_test=is_test, score_before=score_before)
            except ValidationError as exc:
                error_message = exc.messages[0] if exc.messages else str(exc)

        if not error_message:
            score_after, _, _ = _current_review_score(appeal, is_test)
            score_delta = score_after - score_before

            success_text = pgettext("appeals.view.message", "Qərarlar yadda saxlanıldı.")
            if is_fragment:
                toast_text = str(success_text)
                if score_delta > 0:
                    toast_text = pgettext(
                        "appeals.view.message",
                        "+{points} bal əlavə olundu. Tələbə nəticəni 5 dəqiqədən sonra görəcək; bu 5 dəqiqə ərzində qərarı dəyişə bilərsiniz.",
                    ).format(points=_format_decimal(score_delta))
                elif decisions:
                    toast_text = pgettext(
                        "appeals.view.message",
                        "Qərarlar yadda saxlanıldı. Tələbə nəticəni 5 dəqiqədən sonra görəcək; bu 5 dəqiqə ərzində qərarı dəyişə bilərsiniz.",
                    )
                return JsonResponse(
                    {
                        "ok": True,
                        "message": str(success_text),
                        "toast": str(toast_text),
                        "score_delta": _format_decimal(score_delta),
                    }
                )
            messages.success(request, success_text)
            form_drafts.mark_saved(request)
            return redirect(dashboard_url)

        # Validasiya səhvi
        if is_fragment:
            # F-10 (2026-09-13): validasiya xətası 400 (əvvəl açıq `status=200`);
            # `appeals_sections.js` cavabı statusdan asılı olmayaraq `r.json()` oxuyur.
            return JsonResponse({"ok": False, "error": str(error_message)}, status=400)
        messages.error(request, error_message)
        return redirect(dashboard_url)

    # ── Bal konteksti (əvvəlki → yeni bal göstərmək üçün) ──
    review_current_score, review_max_score, score_info = _current_review_score(appeal, is_test)

    # ── Hər item üçün şablon məlumatı: kilid/window, cari qərar, seçilmiş variant ──
    for item in items:
        item.is_decided = item.status in final_item_statuses
        item.is_locked = _edit_locked(item)
        # Audit 2026-09-28 EXA-08: tavan ÇATDIRILAN snapshot-dan (servis clamp-i ilə eyni).
        item.max_points = delivered_question_points(item.answer, item.question)
        item.current_decision = (
            "accept"
            if item.status == APPEAL_ITEM_STATUS_ACCEPTED
            else "reject" if item.status == APPEAL_ITEM_STATUS_REJECTED else ""
        )
        if item.is_decided and not item.is_locked and item.resolved_at:
            secs = max(0, int((item.resolved_at + REVIEW_EDIT_LOCK_WINDOW - now).total_seconds()))
            item.edit_minutes_left = max(1, (secs + 59) // 60)
            item.edit_seconds_left = secs
        else:
            item.edit_minutes_left = 0
            item.edit_seconds_left = 0
        # Qəbul olunmuş item üçün verilmiş bal (input default-u).
        # DİQQƏT: delta_points FƏRQDİR (verilən bal − əvvəlki töhfə), input isə
        # "bu suala verilən bal"ı gözləyir — birbaşa delta göstərmək yanlış idi.
        try:
            adjustment = item.score_adjustment
        except ObjectDoesNotExist:
            adjustment = None
        item.existing_delta = adjustment.delta_points if adjustment and not adjustment.reverted else 0
        item.existing_delta_value = _format_decimal(item.existing_delta)
        if item.current_decision == "accept" and adjustment and not adjustment.reverted:
            if is_test:
                base_contribution = item.max_points if adjustment.previous_is_correct else 0
                item.awarded_value = (adjustment.delta_points or 0) + base_contribution
            elif item.answer_id and item.answer and item.answer.teacher_score is not None:
                # Yazılı/praktiki: cari verilmiş bal birbaşa cavabda saxlanılır.
                item.awarded_value = item.answer.teacher_score
            else:
                item.awarded_value = item.max_points
        else:
            item.awarded_value = item.max_points

    # 2026-10-13 (gecə): tələbə cavabı ↔ açar müqayisəsi ÇATDIRILMA snapshot-undan (canlı sual yox),
    # açar düzəlişi məlumatı + apellyasiya tarixçəsi — toplu sorğularla (bax _review_context).
    attach_item_comparison(items, is_test=is_test, can_decide=review_can_decide)

    # Redaktə oluna bilən (kilidlənməmiş) item qalmayıbsa → qərar formu artıq
    # final-dır: "yadda saxla" düyməsi və ümumi qeyd sahəsi gizlədilir.
    review_has_editable = review_can_decide and any(not item.is_locked for item in items)

    timeline = sorted(appeal_timeline(appeal, items) + decision_timeline_events(request, appeal), key=lambda e: e["at"])
    context = {
        **review_teacher_context(request, appeal, items),
        "appeal": appeal,
        "items": items,
        "is_test": is_test,
        "score_info": score_info,
        "review_current_score": review_current_score,
        "review_max_score": review_max_score,
        "review_has_editable": review_has_editable,
        "review_can_decide": review_can_decide,
        "marked_question_by_qid": _marked_question_map(appeal.attempt),
        "review_timeline": timeline,
        "key_min_reason": KEY_CORRECTION_MIN_REASON,
    }
    return render(request, "appeals/partials/_review_appeal_body.html", context)
