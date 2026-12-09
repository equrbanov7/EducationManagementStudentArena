"""
Pending-review collector for the teacher review section.
"""

from django.contrib.auth import get_user_model
from django.db.models import Q
from django.urls import reverse
from django.utils import timezone

from apps.assignments.models import Submission
from apps.courses.models import Course
from apps.courses.public import display_exam_title
from apps.exams.models import Exam, ExamAttempt
from apps.exams.public import resolve_exam_attempt_name_visibility, resolve_exam_attempt_review_window_seconds
from apps.labs.models import LabSubmission
from apps.projects.models import ProjectSubmission
from apps.task_submission_core.public import resolve_identity_window as resolve_submission_identity_window
from apps.task_submission_core.public import resolve_recheck_window as resolve_submission_recheck_window
from core.search_text import tolerant_q

from .._helpers import (
    REVIEW_EDIT_WINDOW,
    _append_query_params,
    _pending_review_type_label,
    _tenant_scoped_courses,
    _tenant_scoped_exams,
)
from .._helpers.task_kind_visibility import hidden_task_filters, visible_task_filter
from .formatters import (
    _attach_registry_groups,
    _build_student_group_map_and_available,
    _normalize_pending_review_status,
    _normalize_pending_review_type,
    _normalize_submission_date_order,
    _resolve_teacher_review_action,
    _resolve_teacher_review_action_code,
    _standard_item_type_meta,
    _user_display_name,
)
from .review_scope import review_exams_q

User = get_user_model()


def _collect_pending_review_items(
    request, search=None, filter_type=None, filter_status=None, submitted_order=None, filter_group=None
):
    search_query = (search if search is not None else request.GET.get("search", "")).strip()
    # 2026-10-13 (rol auditi B12): söndürülmüş «Sərbəst iş» / «Kurs işi» tabı seçilə bilməz, sətirləri yığılmır.
    hidden_types = hidden_task_filters("pending-review")
    normalized_type = visible_task_filter(
        "pending-review",
        _normalize_pending_review_type(filter_type if filter_type is not None else request.GET.get("type", "all")),
    )
    normalized_status = _normalize_pending_review_status(
        filter_status if filter_status is not None else request.GET.get("status", "all")
    )
    selected_group = (filter_group if filter_group is not None else request.GET.get("pr_group", "")).strip()
    normalized_submitted_order = _normalize_submission_date_order(
        submitted_order if submitted_order is not None else request.GET.get("submitted_order", "oldest"),
        default="oldest",
    )

    # Qrup seçimi sətirlər yığılandan SONRA yoxlanılır — qrup reyestrdən gəlir (``_attach_registry_groups``).
    student_group_map, legacy_groups = _build_student_group_map_and_available(request.user)

    profile_return_url = _append_query_params(
        reverse("accounts:profile"),
        section="pending-review",
        search=search_query,
        type=normalized_type,
        status=normalized_status,
        pr_group=selected_group,
        submitted_order=normalized_submitted_order,
        pr_page=(request.GET.get("pr_page") or request.GET.get("page") or "").strip(),
    )

    teacher_courses = _tenant_scoped_courses(request, Course.objects.filter(owner=request.user))
    # Sahib 2026-10-26: imtahan mərkəzi org-un bütün midterm/final-ını görür (``review_scope``).
    teacher_exams = _tenant_scoped_exams(request, Exam.objects.filter(review_exams_q(request.user)))
    current_time = timezone.now()
    review_cutoff = current_time - REVIEW_EDIT_WINDOW

    items = []

    if normalized_type in {"all", "exams"}:
        attempts = (
            ExamAttempt.objects.filter(
                exam__in=teacher_exams,
                status__in=["submitted", "expired"],
            )
            .filter(Q(checked_by_teacher=False) | Q(checked_by_teacher=True, teacher_checked_at__gte=review_cutoff))
            .exclude(exam__exam_type="test")
            .select_related("exam", "user", "exam__author", "exam__course")
            # Ad-görünürlüyü qərarı ``attempt.exam.organization``-u oxuyur: əvvəl hər
            # gözləyən cəhd üçün ayrıca təşkilat SELECT-i idi (32 cəhd → +32 sorğu).
            # Prefetch — distinct təşkilatlar üçün TƏK sorğu (geniş sətir JOIN-siz).
            .prefetch_related("exam__organization")
        )
        search_q = tolerant_q(search_query, ("exam__title", "exam__course__title"))
        if search_q is not None:
            attempts = attempts.filter(search_q)
        for attempt in attempts:
            course = attempt.exam.course
            can_view_student_identity, identity_window_seconds_left = resolve_exam_attempt_name_visibility(
                attempt,
                current_time=current_time,
            )
            review_window_seconds_left = resolve_exam_attempt_review_window_seconds(
                attempt,
                current_time=current_time,
            )
            is_recheck = bool(attempt.checked_by_teacher and review_window_seconds_left > 0)
            student_display = (
                attempt.user.get_full_name() or attempt.user.username if can_view_student_identity else "Anonim tələbə"
            )
            submitted_at = attempt.finished_at or attempt.started_at
            items.append(
                {
                    "type": "exam",
                    "icon": _standard_item_type_meta("exam")[1],
                    "student": attempt.user,
                    "student_display": student_display,
                    "creator_display": _user_display_name(attempt.exam.author),
                    "title": display_exam_title(attempt.exam),
                    "course_title": course.title if course else "-",
                    "group_name": student_group_map.get(attempt.user_id, ""),
                    "status": attempt.status,
                    "submitted_at": submitted_at,
                    "reviewed_at": attempt.teacher_checked_at,
                    # True when the attempt was terminated by exam supervision
                    # (proctoring) — shown as a red flag in the review list.
                    "supervision_removed": attempt.supervision_status == "removed",
                    "supervision_violation_count": attempt.supervision_violation_count,
                    "type_label": _pending_review_type_label("exam", exam_type=attempt.exam.exam_type),
                    "is_recheck": is_recheck,
                    "review_window_seconds_left": review_window_seconds_left,
                    "can_view_student_identity": can_view_student_identity,
                    "countdown_mode": (
                        "recheck"
                        if is_recheck
                        else ("identity" if (not can_view_student_identity and identity_window_seconds_left) else "")
                    ),
                    "action_url": _append_query_params(
                        reverse(
                            "exams:teacher_check_attempt",
                            kwargs={"slug": attempt.exam.slug, "attempt_id": attempt.id},
                        ),
                        from_section="pending-review",
                        return_to=profile_return_url,
                    ),
                    "action_label": _resolve_teacher_review_action(
                        is_graded=bool(attempt.checked_by_teacher),
                        in_recheck_window=is_recheck,
                    ),
                    "action_code": _resolve_teacher_review_action_code(
                        is_graded=bool(attempt.checked_by_teacher),
                        in_recheck_window=is_recheck,
                    ),
                }
            )

    if normalized_type in {"all", "assignments"} and "assignments" not in hidden_types:
        submissions = (
            Submission.objects.filter(
                assignment__course__in=teacher_courses,
            )
            .filter(Q(status="submitted") | Q(status="graded", graded_at__gte=review_cutoff))
            .select_related("assignment", "user", "assignment__course", "assignment__course__organization")
        )
        search_q = tolerant_q(search_query, ("assignment__title", "assignment__course__title"))
        if search_q is not None:
            submissions = submissions.filter(search_q)
        for submission in submissions:
            course = submission.assignment.course
            is_recheck, review_window_seconds_left = resolve_submission_recheck_window(
                submission,
                current_time=current_time,
            )
            is_identity_hidden, identity_window_seconds_left = resolve_submission_identity_window(
                submission,
                current_time=current_time,
            )
            items.append(
                {
                    "type": "assignment",
                    "icon": _standard_item_type_meta("assignments")[1],
                    "student": submission.user,
                    "student_display": (
                        "Anonim tələbə"
                        if is_identity_hidden
                        else (submission.user.get_full_name() or submission.user.username)
                    ),
                    "title": submission.assignment.title,
                    "course_title": course.title,
                    "group_name": student_group_map.get(submission.user_id, ""),
                    "status": submission.status,
                    "submitted_at": submission.submitted_at,
                    "reviewed_at": submission.graded_at,
                    "type_label": _pending_review_type_label("assignment"),
                    "is_recheck": is_recheck,
                    "review_window_seconds_left": review_window_seconds_left,
                    "can_view_student_identity": not is_identity_hidden,
                    "countdown_mode": (
                        "recheck" if is_recheck else ("identity" if identity_window_seconds_left > 0 else "")
                    ),
                    "action_url": _append_query_params(
                        reverse(
                            "accounts:pending_review_detail",
                            kwargs={"item_type": "assignment", "item_id": submission.id},
                        ),
                        return_to=profile_return_url,
                    ),
                    "action_label": _resolve_teacher_review_action(
                        is_graded=submission.status == "graded",
                        in_recheck_window=is_recheck,
                    ),
                    "action_code": _resolve_teacher_review_action_code(
                        is_graded=submission.status == "graded",
                        in_recheck_window=is_recheck,
                    ),
                }
            )

    if normalized_type in {"all", "projects"} and "projects" not in hidden_types:
        project_submissions = (
            ProjectSubmission.objects.filter(
                project__course__in=teacher_courses,
            )
            .filter(Q(status="pending") | Q(status="graded", graded_at__gte=review_cutoff))
            .select_related("project", "project__course", "project__course__organization", "student")
        )
        search_q = tolerant_q(search_query, ("project__title", "project__course__title"))
        if search_q is not None:
            project_submissions = project_submissions.filter(search_q)
        for submission in project_submissions:
            course = submission.project.course
            is_recheck, review_window_seconds_left = resolve_submission_recheck_window(
                submission,
                current_time=current_time,
            )
            is_identity_hidden, identity_window_seconds_left = resolve_submission_identity_window(
                submission,
                current_time=current_time,
            )
            items.append(
                {
                    "type": "project",
                    "icon": _standard_item_type_meta("projects")[1],
                    "student": submission.student,
                    "student_display": (
                        "Anonim tələbə"
                        if is_identity_hidden
                        else (submission.student.get_full_name() or submission.student.username)
                    ),
                    "title": submission.project.title,
                    "course_title": course.title,
                    "group_name": student_group_map.get(submission.student_id, ""),
                    "status": submission.status,
                    "submitted_at": submission.submitted_at,
                    "reviewed_at": submission.graded_at,
                    "type_label": _pending_review_type_label("project"),
                    "is_recheck": is_recheck,
                    "review_window_seconds_left": review_window_seconds_left,
                    "can_view_student_identity": not is_identity_hidden,
                    "countdown_mode": (
                        "recheck" if is_recheck else ("identity" if identity_window_seconds_left > 0 else "")
                    ),
                    "action_url": _append_query_params(
                        reverse(
                            "accounts:pending_review_detail",
                            kwargs={"item_type": "project", "item_id": submission.id},
                        ),
                        return_to=profile_return_url,
                    ),
                    "action_label": _resolve_teacher_review_action(
                        is_graded=submission.status == "graded",
                        in_recheck_window=is_recheck,
                    ),
                    "action_code": _resolve_teacher_review_action_code(
                        is_graded=submission.status == "graded",
                        in_recheck_window=is_recheck,
                    ),
                }
            )

    if normalized_type in {"all", "labs"}:
        lab_submissions = (
            LabSubmission.objects.filter(
                assignment__lab__course__in=teacher_courses,
            )
            .filter(Q(status__in=["submitted", "late"]) | Q(status="graded", graded_at__gte=review_cutoff))
            .select_related(
                "assignment",
                "assignment__lab",
                "assignment__lab__course",
                "assignment__lab__course__organization",
                "assignment__student",
            )
        )
        search_q = tolerant_q(search_query, ("assignment__lab__title", "assignment__lab__course__title"))
        if search_q is not None:
            lab_submissions = lab_submissions.filter(search_q)
        for submission in lab_submissions:
            student = submission.assignment.student
            course = submission.assignment.lab.course
            is_recheck, review_window_seconds_left = resolve_submission_recheck_window(
                submission,
                current_time=current_time,
            )
            is_identity_hidden, identity_window_seconds_left = resolve_submission_identity_window(
                submission,
                current_time=current_time,
            )
            items.append(
                {
                    "type": "lab",
                    "icon": _standard_item_type_meta("lab")[1],
                    "student": student,
                    "student_display": (
                        "Anonim tələbə" if is_identity_hidden else (student.get_full_name() or student.username)
                    ),
                    "title": submission.assignment.lab.title,
                    "course_title": course.title,
                    "group_name": student_group_map.get(student.id, ""),
                    "status": submission.status,
                    "submitted_at": submission.submitted_at,
                    "reviewed_at": submission.graded_at,
                    "type_label": _pending_review_type_label("lab"),
                    "is_recheck": is_recheck,
                    "review_window_seconds_left": review_window_seconds_left,
                    "can_view_student_identity": not is_identity_hidden,
                    "countdown_mode": (
                        "recheck" if is_recheck else ("identity" if identity_window_seconds_left > 0 else "")
                    ),
                    "action_url": _append_query_params(
                        reverse(
                            "accounts:pending_review_detail",
                            kwargs={"item_type": "lab", "item_id": submission.id},
                        ),
                        return_to=profile_return_url,
                    ),
                    "action_label": _resolve_teacher_review_action(
                        is_graded=submission.status == "graded",
                        in_recheck_window=is_recheck,
                    ),
                    "action_code": _resolve_teacher_review_action_code(
                        is_graded=submission.status == "graded",
                        in_recheck_window=is_recheck,
                    ),
                }
            )

    if normalized_status != "all":
        items = [item for item in items if item["status"] == normalized_status]

    available_groups = _attach_registry_groups(items, legacy_groups)
    if selected_group and selected_group not in available_groups:
        selected_group = ""
    if selected_group:
        items = [item for item in items if item.get("group_name") == selected_group]

    items.sort(
        key=lambda item: (
            item["submitted_at"] is None,
            item["submitted_at"] or timezone.now(),
        ),
        reverse=normalized_submitted_order == "newest",
    )
    return (
        items,
        search_query,
        normalized_type,
        normalized_status,
        normalized_submitted_order,
        selected_group,
        available_groups,
    )
