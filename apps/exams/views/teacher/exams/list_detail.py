"""teacher exams paketi — list_detail."""

import logging

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.core.exceptions import ObjectDoesNotExist, PermissionDenied
from django.db.models import Count, Q
from django.http import JsonResponse
from django.shortcuts import redirect, render
from django.template.loader import render_to_string
from django.urls import reverse
from django.utils.translation import pgettext, pgettext_lazy
from django.views.decorators.http import require_GET

from apps.exams.constants import get_live_active_states, get_live_session_model
from apps.exams.forms import ExamForm
from apps.exams.services import exam_journal_coverage as _journal_coverage
from apps.exams.services import exam_journal_link as _journal_link
from apps.exams.services import exam_subject_change as _exam_subject_change
from apps.exams.services import exam_unit_coverage as _exam_unit_coverage
from apps.exams.services.access_policy import _ensure_teacher, can_manage_exam_questions, is_exam_center_member
from apps.exams.views.shared.breadcrumbs import exam_breadcrumbs
from apps.exams.views.shared.tenant import get_active_organization, get_teacher_exam_or_404
from core.permissions import is_superadmin_user
from core.tenancy import get_request_organization, request_has_active_organization_context

from . import retake_students as _retake
from . import subject_change_guard as _subject_guard
from . import unit_assignment as _units
from . import unit_coverage as _unit_coverage
from ._shared import (
    _bind_selected_organization,
    _ensure_exam_permission,
    _get_editable_exam_or_404,
    _get_exam_detail_question_page,
    _get_requested_course_for_exam,
    _organization_selection_queryset,
    _organization_selection_redirect,
    _resolve_profile_navigation,
    _resolve_required_organization,
    _resolve_selected_superadmin_organization,
    _restore_superadmin_profile_organization,
    _selected_access_entities,
    _teacher_profile_my_exams_url,
)

logger = logging.getLogger(__name__)


@login_required
def teacher_exam_list(request):
    """
    Legacy /exams/ entry point.
    Teacher exam list now lives inside the profile "my-exams" section.
    QA-1 P2 (2026-10-17): YALNIZ tələbə (starosta daxil) öz imtahan siyahısına (``assigned-exams``) gedir —
    profil tamamlama qapısı yalnız tələbə siyahısını buraxır. Qalan hamı (aktiv təşkilatı seçilməmiş müəllim də)
    əvvəlki kimi «İmtahanlarım»a (``my-exams``).
    """
    user = request.user
    is_pure_student = (getattr(user, "is_student", False) or getattr(user, "is_lead_student", False)) and not getattr(
        user, "is_teacher_or_above", False
    )
    if is_pure_student:
        return redirect(f"{reverse('accounts:profile')}?section=assigned-exams")
    return redirect(_teacher_profile_my_exams_url())


@login_required
def createAndEditExamView(request, slug=None):
    """
    Birləşdirilmiş view: Create və Edit
    slug=None -> Yeni imtahan
    slug=<value> -> Mövcud imtahanı redaktə
    """
    is_editing = slug is not None
    is_modal_request = request.GET.get("modal") == "1" or request.POST.get("modal") == "1"
    allow_organization_selection = False

    if not is_editing and is_superadmin_user(request.user) and get_request_organization(request) is None:
        _restore_superadmin_profile_organization(request)
        organization = get_active_organization(request)
        if organization is None or not request_has_active_organization_context(request):
            organization = None
            allow_organization_selection = True
    else:
        organization = _resolve_required_organization(request)
        if organization is None:
            return _organization_selection_redirect(request)

    _ensure_teacher(request.user)

    required_permission = "exam.edit" if slug else "exam.create"
    permission_verified = False
    if organization is not None:
        _ensure_exam_permission(request, required_permission)
        permission_verified = True

    # Əgər slug varsa -> Edit mode
    if slug:
        exam = _get_editable_exam_or_404(request, slug)
    else:
        exam = None

    if not is_modal_request:
        return redirect(_teacher_profile_my_exams_url())

    linked_course = None if is_editing else _get_requested_course_for_exam(request)

    # Load existing supervision config for edit mode
    supervision_config = None
    if is_editing and exam:
        try:
            supervision_config = exam.supervision_config
        except ObjectDoesNotExist:
            # No supervision config row exists yet for this exam — keep the
            # None default. Narrowed from a bare ``except Exception`` so real
            # errors (e.g. DB failures) are no longer silently swallowed.
            supervision_config = None

    selected_organization = _resolve_selected_superadmin_organization(request) if allow_organization_selection else None
    form_organization = organization or selected_organization
    form_kwargs = {
        "user": request.user,
        "organization": form_organization,
    }
    if allow_organization_selection:
        form_kwargs["allow_organization_selection"] = True
        form_kwargs["organization_queryset"] = _organization_selection_queryset()
        form_kwargs["initial_organization"] = selected_organization

    allowed_units = []
    allowed_units_error = None
    if request.method == "POST":
        previous_is_active = exam.is_active if is_editing else False
        # 2026-10-24: forma `is_valid()` instansı dəyişir — jurnal bağlantısının KÖHNƏ halı əvvəlcədən.
        previous_subject_id = exam.subject_id if is_editing else None
        previous_link_ids = _journal_link.linked_offering_ids(exam) if is_editing else []
        # 2026-10-25: nəticəli midtermin fənn / jurnal dəyişikliyi təsdiq + səbəb tələb edir (KÖHNƏ hal).
        subject_snapshot = _exam_subject_change.take_snapshot(exam) if is_editing else None
        previous_recipient_ids = set()
        if is_editing and exam is not None:
            from apps.notifications.public import get_exam_assigned_user_ids

            previous_recipient_ids = get_exam_assigned_user_ids(exam)

        if is_editing:
            # Edit mode
            form = ExamForm(request.POST, instance=exam, **form_kwargs)
        else:
            # Create mode
            form = ExamForm(request.POST, **form_kwargs)

        if form.is_valid():
            if organization is None and allow_organization_selection:
                organization = form.cleaned_data.get("organization")
                if organization is not None:
                    _bind_selected_organization(request, organization)
                    form_organization = organization

            if organization is None:
                raise PermissionDenied(
                    pgettext("exams.view.exams.permission", "missing_required_permission").format(
                        permission="organization"
                    )
                )

            if not permission_verified:
                _ensure_exam_permission(request, required_permission)
                permission_verified = True

            # 2026-09-14 (W4 `w4wizard`, R2): reyestr qrupları (OrgUnit GROUP) forma
            # sahəsi deyil — burada tenant/əhatə ilə yoxlanılır; yanlış id → 400.
            allowed_units, allowed_units_error = _units.resolve_requested_units(
                request, organization, request.POST, permission=required_permission
            )
            if form.is_retake:  # 25%: alıcı yalnız fəndən kəsilənlər siyahısındandır, qrup təyinatı yoxdur
                allowed_units, allowed_units_error, linked_course = [], None, None

        subject_decision, subject_reason, subject_blocked = None, "", False
        # 2026-10-27: YENİ əlavə olunan qrupun tələbələri fənnin jurnalında deyilsə — məcburi əlavə + səbəb.
        previous_unit_ids = subject_snapshot.unit_ids if subject_snapshot is not None else ()
        unit_check = None
        if form.is_valid() and not allowed_units_error:
            subject_decision, subject_reason, subject_blocked = _subject_guard.check(
                request, organization, subject_snapshot, form, allowed_units, permission=required_permission
            )
            unit_check = _unit_coverage.check(request, organization, form.instance, previous_unit_ids, allowed_units)
        units_blocked = unit_check is not None and unit_check.is_blocked

        if form.is_valid() and not allowed_units_error and not subject_blocked and not units_blocked:
            if not is_editing and linked_course is None and not form.is_retake:
                linked_course = _get_requested_course_for_exam(request)

            exam_instance = form.save(commit=False)

            # Yeni imtahanda author-u set et
            if not is_editing:
                exam_instance.author = request.user
                if linked_course is not None:
                    exam_instance.course = linked_course
            exam_instance.organization = organization

            exam_instance.save()
            form.save_m2m()  # ManyToMany field-ləri saxla
            _retake.apply(request, exam_instance, form)
            _units.apply_allowed_units(
                request, organization, exam_instance, allowed_units, permission=required_permission
            )
            change_log = None
            if subject_decision is not None:  # təsdiqlənmiş dəyişiklik — kim / nə vaxt / köhnə→yeni / səbəb
                change_log = _exam_subject_change.record_decision(
                    exam_instance, subject_decision, reason=subject_reason, user=request.user, request=request
                )
            _unit_coverage.record(exam_instance, unit_check, user=request.user, request=request)
            # Fənn + qruplar (+ müəllim) → hər qrupun jurnal açılışı; fənn dəyişibsə bitmiş cəhdlər yeni jurnala.
            _journal_link.after_exam_saved(
                exam_instance,
                previous_subject_id=previous_subject_id,
                previous_link_ids=previous_link_ids,
                by_user=request.user,
                change_log_id=getattr(change_log, "pk", None),
            )

            # Save supervision config from POST data
            from apps.exams.services.supervision import save_supervision_config_from_form

            save_supervision_config_from_form(exam_instance, request.POST)

            # Final/midterm imtahanlarında hər tələbəyə fərdi PIN təmin et
            # (kabinetdə dərhal görünür, imtahan kodunu əvəz edir).
            from apps.exams.services.student_pins import provision_exam_student_pins

            provision_exam_student_pins(exam_instance)

            # Məhsul qərarı (2026-07-13): imtahan yaradılıb/redaktə olunanda
            # dərc qapısı (aktiv sual + dil-parity + silinməmiş) keçirsə,
            # AVTOMATİK aktiv statusa keçir — müəllimə ayrıca "dərc et" addımı
            # lazım deyil. Qapı keçmirsə (məs. hələ sual yoxdur) səssizcə
            # deaktiv qalır (boş imtahan tələbəyə çıxarıla bilməz).
            publish_notice = ""
            if not exam_instance.is_active and not exam_instance.is_deleted:
                from django.db import transaction as _txn

                from apps.exams.services.lifecycle import publish_exam

                with _txn.atomic():
                    published, _publish_err = publish_exam(exam_instance, by_user=request.user, request=request)
                if published:
                    exam_instance.is_active = True
                elif _publish_err:
                    # İmtahan aktivləşmədi (məs. sual yoxdur) — səbəbi modala ötür ki,
                    # müəllim "aktiv olması üçün sual əlavə et" qeydini görsün.
                    publish_notice = str(_publish_err)
            elif is_editing and "exam_type" in form.changed_data:
                # Dərcdə olan imtahan «Test + Yazılı»ya çevrilib, amma bir növdən sual çatmır — aktiv qala bilməz.
                from apps.exams.services.mixed_split import deactivate_if_short

                publish_notice = deactivate_if_short(exam_instance, by_user=request.user, request=request)

            from apps.notifications.public import get_exam_assigned_user_ids, notify_task_assignment

            current_recipient_ids = get_exam_assigned_user_ids(exam_instance)
            should_notify_all = not previous_is_active and exam_instance.is_active
            new_recipient_ids = (
                current_recipient_ids if should_notify_all else (current_recipient_ids - previous_recipient_ids)
            )
            if new_recipient_ids and exam_instance.is_active:
                notify_task_assignment(
                    task=exam_instance,
                    user_ids=new_recipient_ids,
                    task_kind="exam",
                )

            from apps.audit.public import log_action
            from core.constants import AuditAction

            log_action(
                action=AuditAction.UPDATE if is_editing else AuditAction.CREATE,
                user=request.user,
                organization=organization,
                obj=exam_instance,
                new_values={"title": exam_instance.title, "is_active": str(exam_instance.is_active)},
                reason="exam_updated" if is_editing else "exam_created",
                request=request,
            )

            # Invalidate cached exam metadata so subsequent reads are fresh.
            try:
                from core.cache import invalidate_exam_metadata_cache

                invalidate_exam_metadata_cache(exam_instance.pk)
            except Exception:
                # Best-effort: a stale metadata entry self-heals on its next
                # TTL, so a cache failure must not break the save flow — but it
                # must be visible for diagnostics instead of being swallowed.
                logger.warning(
                    "Exam metadata cache invalidation failed for exam %s",
                    getattr(exam_instance, "pk", None),
                    exc_info=True,
                )

            from apps.exams.services.difficulty import schedule_ai_question_difficulty_warmup

            schedule_ai_question_difficulty_warmup(exam_instance)

            messages.success(
                request,
                (
                    pgettext_lazy("exams.view.exams.message", "exam_updated")
                    if is_editing
                    else pgettext_lazy("exams.view.exams.message", "exam_created")
                ),
            )
            # Sahib 2026-10-26: nəticə jurnala düşməyəcəksə (jurnalsız / iki jurnallı tələbə) — bloklamayan xəbərdarlıq.
            for warning in _journal_coverage.exam_coverage_warnings(exam_instance):
                messages.warning(request, warning)
            _subject_guard.notify_move(request, exam_instance, subject_decision)
            return JsonResponse({"success": True, "slug": exam_instance.slug, "notice": publish_notice})
        selected_groups, selected_users, selected_excluded_users = _selected_access_entities(form)
        # R1: xətanın OLDUĞU addım/sahə — sehrbaz həmin addıma keçib sahəni fokuslayır.
        error_step, error_field = _units.first_error_target(form, allowed_units_error=allowed_units_error)
        if subject_blocked:
            error_step, error_field = _subject_guard.ERROR_STEP, _subject_guard.ERROR_FIELD
        elif units_blocked:
            error_step, error_field = _unit_coverage.ERROR_STEP, _unit_coverage.ERROR_FIELD
        html = render_to_string(
            "exams/teacher/partials/_create_exam_modal_form.html",
            {
                "form": form,
                "is_editing": is_editing,
                "exam": exam,
                "linked_course": linked_course,
                "selected_allowed_groups": selected_groups,
                "legacy_groups_available": _units.legacy_groups_available(form, selected_groups),
                "selected_allowed_users": selected_users,
                "selected_excluded_users": selected_excluded_users,
                "selected_allowed_units": _units.selected_units_for_form(
                    request, form_organization, form, exam, permission=required_permission
                ),
                "allowed_units_error": allowed_units_error or "",
                "wizard_error_step": error_step,
                "wizard_error_field": error_field,
                "supervision_config": supervision_config,
                **_unit_coverage.form_context(previous_unit_ids, unit_check, request.POST),
            },
            request=request,
        )
        payload = {"success": False, "html": html, "step": error_step, "field": error_field}
        if subject_blocked:  # 409: dəyişiklik yalnız açıq təsdiq + səbəb ilə (API birbaşa çağırılsa da)
            payload["subject_change_required"] = form.subject_change_info()
        if units_blocked:  # 400: əhatəsiz yeni qrup yalnız məcburi əlavə + səbəb ilə
            payload["unit_coverage_required"] = [row.as_json() for row in unit_check.blocked]
        return JsonResponse(payload, status=409 if subject_blocked else 400)
    else:
        # GET request
        if is_editing:
            form = ExamForm(instance=exam, **form_kwargs)
        else:
            form = ExamForm(**form_kwargs)
    selected_groups, selected_users, selected_excluded_users = _selected_access_entities(form)
    selected_units = _units.selected_units_for_form(
        request, form_organization, form, exam, permission=required_permission
    )

    return render(
        request,
        "exams/teacher/partials/_create_exam_modal_form.html",
        {
            "form": form,
            "exam": exam,
            "is_editing": is_editing,
            "linked_course": linked_course,
            "selected_allowed_groups": selected_groups,
            "legacy_groups_available": _units.legacy_groups_available(form, selected_groups),
            "selected_allowed_users": selected_users,
            "selected_excluded_users": selected_excluded_users,
            "selected_allowed_units": selected_units,
            "supervision_config": supervision_config,
            **_unit_coverage.form_context([unit.pk for unit in selected_units] if is_editing else ()),
        },
    )


@login_required
def teacher_exam_detail(request, slug):
    """
    Müəllim üçün konkret imtahanın detal səhifəsi:
    - məlumat
    - suallar
    - 'Sual əlavə et' düyməsi
    (sonra bura statistikalar, attempts və s. də əlavə ediləcək).
    """
    organization = _resolve_required_organization(request)
    if organization is None:
        return _organization_selection_redirect(request)
    _ensure_teacher(request.user)
    exam = get_teacher_exam_or_404(request, slug=slug)
    question_page = _get_exam_detail_question_page(exam)
    profile_return_url, _, nav_query = _resolve_profile_navigation(request, default_section="my-exams")
    exam_back_label = pgettext("exams.template.teacher_exam_detail", "action_back")
    active_live_session = (
        get_live_session_model()
        .objects.filter(exam=exam, host_user=request.user, state__in=get_live_active_states())
        .order_by("-created_at", "-id")
        .first()
    )
    active_live_continue_url = ""
    active_live_new_url = ""
    if active_live_session:
        active_live_continue_url = (
            f"{reverse('liveExam:host_presentation', kwargs={'pin': active_live_session.pin})}?controls=1"
        )
        active_live_new_url = f"{reverse('liveExam:create_session_slug', kwargs={'slug': exam.slug})}?force_new=1"

    # «Sual əlavə et» / «Redaktə» ayrıca səhifə deyil: `?question_modal=create|edit`
    # ilə gələndə modal avtomatik açılır (crud.add/edit_exam_question yönləndirir).
    auto_modal_mode = (request.GET.get("question_modal") or "").strip()
    auto_modal_url = ""
    if auto_modal_mode == "create":
        auto_modal_url = reverse("exams:add_exam_question", kwargs={"slug": exam.slug})
    elif auto_modal_mode == "edit" and (request.GET.get("question") or "").isdigit():
        question_id = int(request.GET.get("question"))
        if exam.questions.filter(pk=question_id).exists():
            auto_modal_url = reverse("exams:edit_exam_question", kwargs={"slug": exam.slug, "question_id": question_id})
    if auto_modal_url and nav_query:
        auto_modal_url = f"{auto_modal_url}?{nav_query}"
    # 2026-11-11: iki ayrı COUNT (cəmi / aktiv) əvəzinə tək şərti aqreqat.
    question_counts = exam.questions.aggregate(total=Count("id"), active=Count("id", filter=Q(is_active=True)))
    history_rows = _exam_subject_change.audit_rows(
        exam,
        (
            _exam_subject_change.AUDIT_RESOURCE,
            _exam_subject_change.AUDIT_RESOURCE_RESYNC,
            _exam_unit_coverage.AUDIT_RESOURCE,
        ),
    )

    return render(
        request,
        "exams/teacher/teacher_exam_detail.html",
        {
            "exam": exam,
            "exam_crumbs": exam_breadcrumbs(request, exam, navigation_query=nav_query),
            "question_modal_autoopen_url": auto_modal_url,
            "question_modal_autoopen_mode": auto_modal_mode if auto_modal_url else "",
            "questions": question_page["questions"],
            "questions_has_more": question_page["has_more"],
            "questions_next_offset": question_page["next_offset"],
            "questions_page_size": question_page["page_size"],
            "questions_total_count": question_counts["total"] or 0,
            # Publish qapısı aktiv sual tələb edir — "aktivləşdirmək üçün sual əlavə et"
            # qeydini göstərmək üçün.
            "active_questions_count": question_counts["active"] or 0,
            "profile_return_url": profile_return_url,
            "exam_navigation_query": nav_query,
            "exam_back_label": exam_back_label,
            "active_live_session": active_live_session,
            "active_live_continue_url": active_live_continue_url,
            "active_live_new_url": active_live_new_url,
            "can_manage_exam_questions": can_manage_exam_questions(request.user, exam),
            # Sahib 2026-10-26: yaradan imtahan mərkəzinə HƏR imtahanda, digərlərinə başqasınınkında görünür.
            "show_exam_creator": exam.author_id != request.user.id or is_exam_center_member(request.user, organization),
            # R2 (W4 `w4wizard`): təyin olunmuş reyestr qrupları — tək sorğu, ad siyahısı.
            "assigned_unit_names": list(exam.allowed_units.order_by("name").values_list("name", flat=True)),
            # 2026-10-25: təsdiqlənmiş fənn dəyişiklikləri (kim, nə vaxt, köhnə → yeni, səbəb, köçən nəticələr).
            "subject_change_history": _exam_subject_change.history(exam, rows=history_rows),
            # 2026-10-27: fənnin jurnalında olmayan qrupun məcburi əlavəsi (kim, nə vaxt, qrup, səbəb).
            "unit_forced_history": _exam_unit_coverage.history(exam, rows=history_rows),
            # Sahib 2026-10-27: «Tapşırıq təyin olunmuşlar» kartı — imtahanı verə bilənlərin sayı (PIN çoxluğu ilə eyni).
            "assignee_count": _assignee_count(exam),
        },
    )


def _assignee_count(exam) -> int:
    from apps.exams.services.exam_assignees import assignee_count

    return assignee_count(exam)


@login_required
@require_GET
def teacher_exam_detail_questions_page(request, slug):
    organization = _resolve_required_organization(request)
    if organization is None:
        return _organization_selection_redirect(request)
    _ensure_teacher(request.user)
    exam = get_teacher_exam_or_404(request, slug=slug)
    question_page = _get_exam_detail_question_page(
        exam,
        offset=request.GET.get("offset"),
        limit=request.GET.get("limit"),
    )
    _, _, nav_query = _resolve_profile_navigation(request, default_section="my-exams")
    html = render_to_string(
        "exams/teacher/partials/_exam_detail_question_items.html",
        {
            "exam": exam,
            "questions": question_page["questions"],
            "exam_navigation_query": nav_query,
            "can_manage_exam_questions": can_manage_exam_questions(request.user, exam),
        },
        request=request,
    )
    return JsonResponse(
        {
            "html": html,
            "has_more": question_page["has_more"],
            "next_offset": question_page["next_offset"],
        }
    )
