"""«Dəyərləndirilmiş nəticələr» — KAĞIZ imtahan sətirləri (sahib 2026-12-07).

Sahib: «Növ: Yazılı + Mərhələ: Midterm seçəndə heç nə gəlmir, amma imtahan mərkəzi balları daxil edir» — kağız
(yazılı / praktiki) midterm və final imtahanında ``ExamAttempt`` YOXDUR; ballar «İmtahan balının daxil edilməsi»
ekranından köçürmə vərəqi (``ExamScoreSheet``: növ yazılı / praktiki, mərhələ midterm / final) ilə
``ExamScoreEntry`` jurnalına yazılır. Bölmə əvvəl yalnız onlayn cəhdləri oxuyurdu.

Burada hər (qeydiyyat, mərhələ) üçün BİR sətir: vərəqin növü / mərhələsi / imtahan tarixi / yoxlayanı və həmin
cütün SON yazısının balı (düzəliş / apellyasiya / 15 dəqiqə daxilində dəyişiklik daxil). Bal silinibsə sətir yoxdur.

Əhatə: imtahan mərkəzi üzvü (rəhbər / işçi, aktiv təşkilat) — təşkilatın bütün kağız nəticələri; qalanlar —
yalnız müəllimi olduğu açılışların nəticələri. «Bax» mərkəzi «İmtahan balının daxil edilməsi» ekranına (həmin
açılış + mərhələ), müəllimi jurnala aparır. Sətir açarları onlayn imtahan sətirləri ilə eynidir (şablon, KPI, ixrac).
"""

from __future__ import annotations

from django.contrib.auth import get_user_model
from django.db.models import OuterRef, Subquery
from django.urls import reverse
from django.utils.translation import pgettext, pgettext_lazy

from core.search_text import tolerant_q

from .._helpers import _append_query_params
from .formatters import _format_score_display

CTX = "accounts.review_results"
#: 25% təkrar imtahan sətrinin mərhələ nişanı (onlayn cəhd və yazılmış nəticə üçün eyni).
RETAKE_LABEL = pgettext_lazy("exams.model.exam.choice.exam_type_extended", "Təkrar imtahan (25%)")
#: «Növ» seçicisinin imtahan formatı → vərəqin növü (köhnə vərəqlərdə boş = yazılı).
_SHEET_KINDS = {"written": ("written", ""), "coding": ("practical",)}
_SEARCH_FIELDS = (
    "enrollment__student__username",
    "enrollment__student__first_name",
    "enrollment__student__last_name",
    "enrollment__offering__subject__name",
)
#: «Mərhələ» → vərəqin mərhələsi (sınaq kağız vərəqdə olmur).
_ASSESSMENTS = ("midterm", "final")


def wants_paper_rows(exam_kind: str, exam_category: str) -> bool:
    """Test seçilibsə və ya mərhələ «Sınaq»dırsa kağız sətri yoxdur."""
    if exam_kind and exam_kind not in _SHEET_KINDS:
        return False
    return not exam_category or exam_category in _ASSESSMENTS


def _labels():
    return (
        {"practical": pgettext(CTX, "Praktiki")},
        pgettext(CTX, "Yazılı"),
        {"midterm": pgettext(CTX, "Midterm"), "final": pgettext(CTX, "Final")},
    )


def _row_url(center, profile_url, offering_id, assessment, return_url):
    """Mərkəz — «İmtahan balının daxil edilməsi» (həmin açılış + mərhələ), müəllim — jurnal."""
    if center:
        return _append_query_params(
            profile_url, section="exam-score-entry", ese_offering=str(offering_id), ese_assessment=assessment
        )
    return _append_query_params(reverse("registrar:journal_detail", args=[offering_id]), return_to=return_url)


def recorded_resit_items(request, *, search_query, student_group_map, return_url) -> list:
    """Balı yazılmış 25% nəticələri — köhnə sistemdən köçürülən və əl ilə daxil edilən (sahib 2026-12-23).

    Sistemdə verilmiş 25% imtahanı cəhd sətri kimi onsuz da var — təkrarlanmır. Əhatə ``paper_exam_items`` kimidir."""
    from apps.exams.models import ExamAttempt
    from apps.exams.public import is_exam_center_member
    from apps.registrar.public import result_semesters

    organization = getattr(request.user, "active_organization", None)
    if organization is None:
        return []
    center = is_exam_center_member(request.user, organization)
    online = ExamAttempt.objects.filter(
        result_semesters.is_retake_attempt(), exam__organization=organization, status__in=("submitted", "expired")
    ).values_list("user_id", "exam_id")
    rows = result_semesters.recorded_resits(
        organization, instructor_id=None if center else request.user.pk, online_pairs=online
    )
    search_q = tolerant_q(search_query, _SEARCH_FIELDS)
    if search_q is not None:
        rows = rows.filter(search_q)
    catalog = result_semesters.SemesterCatalog(organization)
    User = get_user_model()
    profile_url = reverse("accounts:profile")
    items = []
    for row in rows.order_by().values_list(
        "enrollment__offering_id",
        "enrollment__offering__period_id",
        "enrollment__offering__subject__name",
        "enrollment__student_id",
        "enrollment__student__username",
        "enrollment__student__first_name",
        "enrollment__student__last_name",
        "resit_score",
        "result_at",
    ):
        offering_id, period_id, subject, student_id, username, first, last, score, result_at = row
        items.append(
            {
                "type": "paper",
                "exam_kind": "",
                "exam_kind_label": "",
                "exam_category": "final",
                "exam_category_label": RETAKE_LABEL,
                "student": User(pk=student_id, username=username, first_name=first, last_name=last),
                "student_id": student_id,
                "title": subject or "",
                "course_title": catalog.label(period_id) or "-",
                "subject_title": subject or "",
                "status_display": "",
                "group_name": student_group_map.get(student_id, ""),
                "score_display": _format_score_display(score),
                "evaluator_display": "",
                "submitted_at": result_at,
                "reviewed_at": result_at,
                "period_id": period_id,
                "action_url": _row_url(center, profile_url, offering_id, "final", return_url),
                "action_label": pgettext_lazy("profile.pending_review.action", "review"),
            }
        )
    return items


def paper_exam_items(request, *, exam_kind, exam_category, search_query, student_group_map, return_url) -> list:
    from apps.exams.public import is_exam_center_member
    from apps.registrar.public import exam_score_appeals

    organization = getattr(request.user, "active_organization", None)
    if organization is None or not wants_paper_rows(exam_kind, exam_category):
        return []
    center = is_exam_center_member(request.user, organization)
    entries = exam_score_appeals.score_entries
    sheet_rows = entries(organization).filter(sheet__isnull=False)
    if not center:
        sheet_rows = sheet_rows.filter(enrollment__offering__instructor_id=request.user.pk)
    if exam_kind:
        sheet_rows = sheet_rows.filter(sheet__exam_kind__in=_SHEET_KINDS[exam_kind])
    sheet_rows = sheet_rows.filter(assessment__in=(exam_category,) if exam_category else _ASSESSMENTS)
    search_q = tolerant_q(
        search_query,
        _SEARCH_FIELDS,
    )
    if search_q is not None:
        sheet_rows = sheet_rows.filter(search_q)
    pair = ("enrollment_id", "assessment")
    # Cütün SON yazısı (düzəliş / apellyasiya vərəqsiz də ola bilər) — bir sorğuda alt-sorğu ilə.
    last = (
        entries(organization)
        .filter(enrollment_id=OuterRef("enrollment_id"), assessment=OuterRef("assessment"))
        .order_by("-created_at")
    )
    meta = (
        sheet_rows.order_by(*pair, "-created_at")
        .distinct(*pair)
        .annotate(last_score=Subquery(last.values("new_score")[:1]), last_at=Subquery(last.values("created_at")[:1]))
        .values_list(
            *pair,
            "enrollment__offering_id",
            "enrollment__offering__subject__name",
            "enrollment__student_id",
            "enrollment__student__username",
            "enrollment__student__first_name",
            "enrollment__student__last_name",
            "sheet__exam_kind",
            "sheet__examiner_name",
            "entered_by_name",
            "created_at",
            "last_score",
            "last_at",
            "enrollment__offering__period_id",
        )
    )
    kind_labels, written_label, stage_labels = _labels()
    User = get_user_model()
    profile_url = reverse("accounts:profile")
    items = []
    for row in meta.iterator():
        enrollment_id, assessment, offering_id, subject, student_id, username, first, last = row[:8]
        sheet_kind, examiner, entered_by, first_at, score, reviewed_at, period_id = row[8:]
        if score is None:
            continue
        url = _row_url(center, profile_url, offering_id, assessment, return_url)
        items.append(
            {
                "type": "paper",
                "exam_kind": "coding" if sheet_kind == "practical" else "written",
                "exam_kind_label": kind_labels.get(sheet_kind, written_label),
                "exam_category": assessment,
                "exam_category_label": stage_labels.get(assessment, ""),
                "student": User(pk=student_id, username=username, first_name=first, last_name=last),
                "student_id": student_id,
                "title": subject or "",
                "course_title": "-",
                "subject_title": subject or "",
                "status_display": "",
                "group_name": student_group_map.get(student_id, ""),
                "score_display": _format_score_display(score),
                "evaluator_display": examiner or entered_by or "-",
                "submitted_at": first_at,
                "reviewed_at": reviewed_at,
                "period_id": period_id,
                "action_url": url,
                "action_label": pgettext_lazy("profile.pending_review.action", "review"),
            }
        )
    return items


__all__ = ["RETAKE_LABEL", "paper_exam_items", "recorded_resit_items", "wants_paper_rows"]
