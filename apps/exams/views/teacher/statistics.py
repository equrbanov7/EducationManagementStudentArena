"""
exams/views/teacher/statistics.py
─────────────────────────────────
Teacher-facing advanced statistics page for non-live exam results.
Provides charts, summary cards, group comparisons, filtering, and
AI-powered analytics — matching the visual quality of the Live Exam
session detail page.
"""

from __future__ import annotations

from collections import Counter
from urllib.parse import urlencode

from django.contrib.auth.decorators import login_required
from django.db.models import Count, Q, Sum
from django.http import JsonResponse
from django.shortcuts import render
from django.urls import reverse
from django.utils.translation import pgettext

from apps.exams.domain.question_kinds import exam_has_written_questions
from apps.exams.models import ExamAnswer, ExamAttempt, ExamQuestion, StudentGroup
from apps.exams.services.access_policy import _ensure_teacher
from apps.exams.services.ai_summary import generate_exam_statistics_summary
from apps.exams.services.mixed_grading import delivered_max_by_attempt
from apps.exams.services.review_visibility import resolve_exam_attempt_name_visibility
from apps.exams.views.shared.breadcrumbs import exam_breadcrumbs
from apps.exams.views.shared.tenant import get_teacher_exam_or_404
from apps.exams.views.teacher.results._helpers import _build_anonymous_name, _parse_filter_date
from core.helpers import _safe_same_origin_redirect_path
from core.search_text import tolerant_q


def _parse_int(raw, default=None):
    try:
        return int(raw)
    except (TypeError, ValueError):
        return default


def _build_score_distribution(scores, bucket_limit=6):
    """Build score-distribution labels/counts for chart-friendly rendering."""
    normalized = sorted(max(0, int(s or 0)) for s in scores)
    if not normalized:
        return [], []

    counts = Counter(normalized)
    if len(counts) <= bucket_limit:
        items = sorted(counts.items())
        return [str(s) for s, _ in items], [c for _, c in items]

    mx = normalized[-1]
    bucket_size = max(1, -(-(mx + 1) // bucket_limit))
    labels, vals = [], []
    start = 0
    while start <= mx:
        end = min(mx, start + bucket_size - 1)
        labels.append(f"{start}" if start == end else f"{start}-{end}")
        vals.append(sum(start <= s <= end for s in normalized))
        start = end + 1
    return labels, vals


def _resolve_navigation(request, exam, *, default_section="my-exams"):
    valid = {
        "my-exams",
        "assigned-exams",
        "profile-info",
        "my-courses",
        "assigned-courses",
        "courses",
        "pending-review",
        "review-results",
    }
    section = (request.GET.get("from_section") or "").strip()
    if section not in valid:
        section = default_section

    fallback = f"{reverse('accounts:profile')}?section={section}"
    return_to = _safe_same_origin_redirect_path(request, request.GET.get("return_to")) or fallback
    nav_query = urlencode({"from_section": section, "return_to": return_to})

    exam_detail_url = f"{reverse('exams:teacher_exam_detail', kwargs={'slug': exam.slug})}?{nav_query}"
    results_url = f"{reverse('exams:teacher_exam_results', kwargs={'slug': exam.slug})}?{nav_query}"
    return exam_detail_url, results_url, nav_query


@login_required
def teacher_exam_statistics(request, slug):
    """Advanced statistics page for a standard (non-live) exam."""
    _ensure_teacher(request.user)
    exam = get_teacher_exam_or_404(request, slug=slug)
    exam_detail_url, results_url, nav_query = _resolve_navigation(request, exam)

    # ── Gather base queryset ──────────────────────────────────────────
    # Sınaq (trial) cəhdləri statistikaya sayılmır.
    attempts = ExamAttempt.objects.filter(exam=exam).exclude(is_trial=True).select_related("user")

    # ── Filters ───────────────────────────────────────────────────────
    group_id = _parse_int(request.GET.get("group"))
    student_q = (request.GET.get("student") or "").strip()
    # 2026-10-17 (Paket B): tarix sahəsi gg.aa.iiii mətnidir (sahib qaydası 2026-10-10);
    # köhnə ISO linkləri də oxunur. Oxunmayan dəyər səssizcə nəzərə alınmır.
    date_from, date_from_value = _parse_filter_date(request.GET.get("date_from"))
    date_to, date_to_value = _parse_filter_date(request.GET.get("date_to"))
    status_filter = (request.GET.get("status") or "").strip()
    score_min = _parse_int(request.GET.get("score_min"))
    score_max = _parse_int(request.GET.get("score_max"))
    pass_fail = (request.GET.get("pass_fail") or "").strip()
    block_id = _parse_int(request.GET.get("block"))

    # Groups accessible by this teacher in the tenant
    org = getattr(request, "organization", None)
    teacher_groups = StudentGroup.objects.none()
    if org:
        teacher_groups = StudentGroup.objects.filter(organization=org).only("id", "name").order_by("name")

    selected_group = None
    if group_id:
        selected_group = teacher_groups.filter(id=group_id).first()
        if selected_group:
            attempts = attempts.filter(user__in=selected_group.students.all())

    student_filter = tolerant_q(student_q, ("user__username", "user__first_name", "user__last_name"))
    if student_filter is not None:
        attempts = attempts.filter(student_filter)

    if date_from_value:
        attempts = attempts.filter(started_at__date__gte=date_from_value)
    if date_to_value:
        attempts = attempts.filter(started_at__date__lte=date_to_value)

    allowed_statuses = {"draft", "in_progress", "submitted", "expired"}
    if status_filter in allowed_statuses:
        attempts = attempts.filter(status=status_filter)

    pass_threshold = 50  # percent — configurable per exam via settings JSON
    custom_threshold = (exam.settings or {}).get("pass_threshold")
    if isinstance(custom_threshold, (int, float)) and 0 < custom_threshold <= 100:
        pass_threshold = custom_threshold

    if exam.exam_type == "test":
        if score_min is not None:
            attempts = attempts.filter(correct_count__gte=score_min)
        if score_max is not None:
            attempts = attempts.filter(correct_count__lte=score_max)
    else:
        if score_min is not None:
            attempts = attempts.filter(teacher_score__gte=score_min)
        if score_max is not None:
            attempts = attempts.filter(teacher_score__lte=score_max)

    # ── Compute statistics ────────────────────────────────────────────
    attempts_list = list(attempts.order_by("-started_at"))
    total_attempts = len(attempts_list)
    is_written = exam_has_written_questions(exam.exam_type)

    # For written exams: max possible score = sum of question points.
    # DB-side Sum — bütün sual obyektlərini Python-a yükləyib toplamaqdansa
    # (all_questions order_by ilə 210-da onsuz da yenidən sorğulanır).
    all_questions = ExamQuestion.objects.filter(exam=exam)
    max_possible_score = (all_questions.aggregate(total=Sum("points"))["total"] or 0) if is_written else 0

    # Təsadüfi seçimdə hər tələbəyə bankın bir hissəsi düşür — faiz ONA düşən sualların maksimumundandır.
    delivered_max = delivered_max_by_attempt([a.id for a in attempts_list]) if is_written else {}
    if delivered_max:
        max_possible_score = max(delivered_max.values())

    def _attempt_score(a):
        """Return a normalised percentage score for the attempt."""
        if not is_written:
            total_q = a.correct_count + a.wrong_count
            return round(a.correct_count * 100 / total_q, 1) if total_q else 0
        # Written: normalise teacher_score to percentage
        raw = a.teacher_score or 0
        own_max = delivered_max.get(a.id) or max_possible_score
        return round(raw * 100 / own_max, 1) if own_max else 0

    def _attempt_raw_score(a):
        """Return the raw (absolute) score for display."""
        if not is_written:
            return a.correct_count
        return a.teacher_score or 0

    scores = [_attempt_score(a) for a in attempts_list]

    avg_score = round(sum(scores) / len(scores), 1) if scores else 0
    max_score_val = max(scores) if scores else 0
    min_score_val = min(scores) if scores else 0
    pass_count = sum(1 for s in scores if s >= pass_threshold)
    fail_count = total_attempts - pass_count
    pass_rate = round(pass_count * 100 / total_attempts, 1) if total_attempts else 0

    # Raw score stats for written exams (for display)
    if is_written:
        raw_scores = [_attempt_raw_score(a) for a in attempts_list]
        avg_raw_score = round(sum(raw_scores) / len(raw_scores), 1) if raw_scores else 0
        max_raw_score = max(raw_scores) if raw_scores else 0
        min_raw_score = min(raw_scores) if raw_scores else 0
        checked_count = sum(1 for a in attempts_list if a.checked_by_teacher)
        unchecked_count = total_attempts - checked_count
    else:
        avg_raw_score = max_raw_score = min_raw_score = 0
        checked_count = unchecked_count = 0

    # Pass/fail filter (applied after computing chart data)
    if pass_fail == "pass":
        attempts_list = [a for a in attempts_list if _attempt_score(a) >= pass_threshold]
    elif pass_fail == "fail":
        attempts_list = [a for a in attempts_list if _attempt_score(a) < pass_threshold]

    # Duration stats
    durations = [a.duration_seconds for a in attempts_list if a.duration_seconds]
    avg_duration = round(sum(durations) / len(durations)) if durations else 0

    submitted_count = sum(1 for a in attempts_list if a.status == "submitted")
    expired_count = sum(1 for a in attempts_list if a.status == "expired")
    in_progress_count = sum(1 for a in attempts_list if a.status == "in_progress")

    # Score distribution
    dist_labels, dist_counts = _build_score_distribution(scores)

    # ── Question statistics ───────────────────────────────────────────
    questions = all_questions.order_by("order")
    if block_id:
        questions = questions.filter(block_id=block_id)

    question_stats = []
    attempt_ids = [a.id for a in attempts_list] if attempts_list else []
    questions_list = list(questions)

    # Per-question answer statistikası — əvvəl hər sual üçün 2 ayrı sorğu idi
    # (N+1: 50 sual = ~100 sorğu). İndi question_id üzrə qruplaşmış TƏK aqreqat.
    # attempt_id filtri orijinaldakı kimi yalnız filtrlənmiş attempt-lər olduqda
    # tətbiq olunur (boşdursa bütün answer-lər — köhnə davranış qorunur).
    _base_ans = ExamAnswer.objects.filter(attempt__exam=exam, question_id__in=[q.id for q in questions_list])
    if attempt_ids:
        _base_ans = _base_ans.filter(attempt_id__in=attempt_ids)

    if is_written:
        _agg = _base_ans.values("question_id").annotate(
            total=Count("id"),
            graded_count=Count("id", filter=Q(teacher_score__isnull=False)),
            score_sum=Sum("teacher_score"),
        )
    else:
        _agg = _base_ans.values("question_id").annotate(
            total=Count("id"),
            correct=Count("id", filter=Q(is_correct=True)),
        )
    _agg_by_q = {row["question_id"]: row for row in _agg}

    for q in questions_list:
        row = _agg_by_q.get(q.id) or {}
        total_a = row.get("total", 0)

        if is_written:
            # Written: compute average teacher_score per question
            graded_count = row.get("graded_count", 0)
            score_sum = row.get("score_sum") or 0
            avg_q_score = round(score_sum / graded_count, 1) if graded_count else 0
            score_pct = round(avg_q_score * 100 / q.points, 1) if q.points else 0
            question_stats.append(
                {
                    "question": q,
                    "total_answers": total_a,
                    "graded_count": graded_count,
                    "avg_score": avg_q_score,
                    "max_points": q.points,
                    "accuracy_percent": score_pct,
                    # Keep these for chart compatibility (unused in written template)
                    "correct_answers": 0,
                    "incorrect_answers": 0,
                }
            )
        else:
            correct_a = row.get("correct", 0)
            incorrect_a = total_a - correct_a
            accuracy = round(correct_a * 100 / total_a, 1) if total_a else 0
            question_stats.append(
                {
                    "question": q,
                    "total_answers": total_a,
                    "correct_answers": correct_a,
                    "incorrect_answers": incorrect_a,
                    "accuracy_percent": accuracy,
                }
            )

    # ── Group comparison ──────────────────────────────────────────────
    compare_group_ids = request.GET.getlist("compare_groups")
    compare_groups_data = []
    compare_ids = [gid for gid in (_parse_int(raw) for raw in compare_group_ids) if gid]
    if compare_ids:
        # Seçilmiş qruplar TƏK sorğu ilə (əvvəl hər qrup üçün ayrıca `.filter(id=…).first()`).
        groups_by_id = {grp.id: grp for grp in teacher_groups.filter(id__in=compare_ids)}
        for gid_int in compare_ids:
            grp = groups_by_id.get(gid_int)
            if not grp:
                continue
            grp_attempts = ExamAttempt.objects.filter(
                exam=exam,
                user__in=grp.students.all(),
                status__in=["submitted", "expired"],
            ).only("id", "correct_count", "wrong_count", "teacher_score")
            if date_from_value:
                grp_attempts = grp_attempts.filter(started_at__date__gte=date_from_value)
            if date_to_value:
                grp_attempts = grp_attempts.filter(started_at__date__lte=date_to_value)

            grp_list = list(grp_attempts)
            if is_written:
                delivered_max.update(delivered_max_by_attempt([a.id for a in grp_list if a.id not in delivered_max]))
            grp_scores = [_attempt_score(a) for a in grp_list]

            grp_avg = round(sum(grp_scores) / len(grp_scores), 1) if grp_scores else 0
            grp_pass = sum(1 for s in grp_scores if s >= pass_threshold)
            grp_pass_rate = round(grp_pass * 100 / len(grp_scores), 1) if grp_scores else 0

            compare_groups_data.append(
                {
                    "id": grp.id,
                    "name": grp.name,
                    "count": len(grp_list),
                    "avg_score": grp_avg,
                    "pass_rate": grp_pass_rate,
                    "max_score": max(grp_scores) if grp_scores else 0,
                    "min_score": min(grp_scores) if grp_scores else 0,
                }
            )

    # ── Question blocks for filter ────────────────────────────────────
    blocks = list(exam.question_blocks.order_by("order"))

    # ── Chart data ────────────────────────────────────────────────────
    # Student scores chart
    student_labels = []
    student_scores_chart = []
    for a in attempts_list[:30]:
        # Nəticələr səhifəsi ilə eyni qayda: yoxlama bitənə qədər ad qrafikdə də gizlidir (QA 2026-12-20).
        a.exam = exam  # sətir başına imtahan SELECT-i olmasın
        if resolve_exam_attempt_name_visibility(a)[0]:
            name = a.user.get_full_name() or a.user.username
        else:
            name = _build_anonymous_name(attempt_id=a.id, user_id=a.user_id, exam_id=exam.id)
        student_labels.append(name[:25])
        # For written exams show raw score; for tests show percentage
        student_scores_chart.append(_attempt_raw_score(a) if is_written else _attempt_score(a))

    q_labels = [
        (q["question"].text[:40] + "..." if len(q["question"].text) > 40 else q["question"].text)
        for q in question_stats
    ]
    q_accuracy = [q["accuracy_percent"] for q in question_stats]
    q_correct = [q["correct_answers"] for q in question_stats]
    q_incorrect = [q["incorrect_answers"] for q in question_stats]

    chart_data = {
        "student_labels": student_labels,
        "student_scores": student_scores_chart,
        "question_labels": q_labels,
        "question_accuracy": q_accuracy,
        "question_correct": q_correct,
        "question_incorrect": q_incorrect,
        "score_distribution_labels": dist_labels,
        "score_distribution_counts": dist_counts,
        "group_labels": [g["name"] for g in compare_groups_data],
        "group_avg_scores": [g["avg_score"] for g in compare_groups_data],
        "group_pass_rates": [g["pass_rate"] for g in compare_groups_data],
        "group_counts": [g["count"] for g in compare_groups_data],
    }

    # ── AI Summary (AJAX) ─────────────────────────────────────────────
    if request.GET.get("ai_summary") == "1":
        if is_written:
            q_stats_ai = [
                {
                    "text": qs["question"].text[:80],
                    "avg_score": qs.get("avg_score", 0),
                    "max_points": qs.get("max_points", 0),
                    "score_percent": qs["accuracy_percent"],
                    "graded": qs.get("graded_count", 0),
                    "total": qs["total_answers"],
                }
                for qs in question_stats[:20]
            ]
        else:
            q_stats_ai = [
                {
                    "text": qs["question"].text[:80],
                    "accuracy": qs["accuracy_percent"],
                    "total": qs["total_answers"],
                    "correct": qs["correct_answers"],
                }
                for qs in question_stats[:20]
            ]

        ai_stats = {
            "total_attempts": total_attempts,
            "exam_type": exam.exam_type,
            "avg_score_percent": avg_score,
            "max_score_percent": max_score_val,
            "min_score_percent": min_score_val,
            "pass_rate": pass_rate,
            "pass_count": pass_count,
            "fail_count": fail_count,
            "avg_duration_seconds": avg_duration,
            "submitted_count": submitted_count,
            "expired_count": expired_count,
            "question_stats": q_stats_ai,
            "group_comparison": compare_groups_data,
        }
        if is_written:
            ai_stats["max_possible_score"] = max_possible_score
            ai_stats["avg_raw_score"] = avg_raw_score
            ai_stats["checked_count"] = checked_count
            ai_stats["unchecked_count"] = unchecked_count
        result = generate_exam_statistics_summary(
            exam_title=exam.title,
            exam_type=exam.get_exam_type_display(),
            stats=ai_stats,
            user_id=request.user.pk,
        )
        return JsonResponse(result)

    # ── Context ───────────────────────────────────────────────────────
    filter_query = urlencode(
        {
            k: v
            for k, v in {
                "group": group_id or "",
                "student": student_q,
                "date_from": date_from,
                "date_to": date_to,
                "status": status_filter,
                "score_min": score_min if score_min is not None else "",
                "score_max": score_max if score_max is not None else "",
                "pass_fail": pass_fail,
                "block": block_id or "",
            }.items()
            if v not in ("", None)
        },
        doseq=True,
    )
    if compare_group_ids:
        for gid in compare_group_ids:
            filter_query += f"&compare_groups={gid}"

    return render(
        request,
        "exams/teacher/teacher_exam_statistics.html",
        {
            "exam": exam,
            "exam_crumbs": exam_breadcrumbs(
                request,
                exam,
                navigation_query=nav_query,
                middle=[
                    {"label": pgettext("exams.template.teacher_exam_results", "page_title_suffix"), "url": results_url}
                ],
                current=pgettext("exams.template.exam_statistics", "page_title"),
            ),
            "is_written": is_written,
            "exam_detail_url": exam_detail_url,
            "results_url": results_url,
            "nav_query": nav_query,
            # Summary cards
            "total_attempts": total_attempts,
            "avg_score": avg_score,
            "max_score": max_score_val,
            "min_score": min_score_val,
            "pass_rate": pass_rate,
            "pass_count": pass_count,
            "fail_count": fail_count,
            "pass_threshold": pass_threshold,
            "avg_duration": avg_duration,
            "submitted_count": submitted_count,
            "expired_count": expired_count,
            "in_progress_count": in_progress_count,
            # Written-specific
            "max_possible_score": max_possible_score,
            "avg_raw_score": avg_raw_score,
            "max_raw_score": max_raw_score,
            "min_raw_score": min_raw_score,
            "checked_count": checked_count,
            "unchecked_count": unchecked_count,
            # Charts
            "chart_data": chart_data,
            # Question stats
            "question_stats": question_stats,
            # Groups
            "teacher_groups": teacher_groups,
            "compare_groups_data": compare_groups_data,
            # Blocks
            "blocks": blocks,
            # Current filters
            "f_group": group_id or "",
            "f_student": student_q,
            "f_date_from": date_from,
            "f_date_to": date_to,
            "f_status": status_filter,
            "f_score_min": score_min if score_min is not None else "",
            "f_score_max": score_max if score_max is not None else "",
            "f_pass_fail": pass_fail,
            "f_block": block_id or "",
            "f_compare_groups": compare_group_ids,
            "filter_query": filter_query,
        },
    )
