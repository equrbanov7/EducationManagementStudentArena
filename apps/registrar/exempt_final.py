"""«Fəndən azad» tələbənin YEKUN balı — OXU qatı (sahib 2026-12-08).

Sahib: «fəndən azad olubsa bir səbəbi var, orada qeyd də olsun … onların yekun balı ordan yazılacaq, yəni orada
toplam 100 baldan yazılacaq; bu da final imtahanında olur, elə yazılır».

SAXLAMA — yeni cədvəl yoxdur. Bal append-only ``ExamScoreEntry`` jurnalına ``assessment="exempt"`` ilə yazılır
(:data:`~apps.registrar.models.exam_score_entry.EXEMPT_ASSESSMENT`): kim (``entered_by``), nə vaxt (``created_at``),
köhnə → yeni, opsional sənəd (``evidence``) və ``core.audit`` sətri eyni zəmanətlə qalır. ``FinalGrade``-ə YAZILMIR:
orada ``exam_score`` 50-lik imtahan balıdır və yekun = giriş + imtahan hesablanır; azad tələbədə giriş balı yoxdur,
yekun birbaşa 100 üzərindəndir. Final oxuyan köhnə yollar (siyahı, toplu yazı, apellyasiya, «Yekun nəticələr»
apellyasiya izi) ``assessment="final"`` süzür — bu sətirlər onların riyaziyyatına düşmür.

QÜVVƏDƏ OLAN azad yekun = qeydiyyat ``dropped`` + geri qaytarılmamış «Fəndən azad» qərarı (``subject_exempt``) +
çıxarılma səbəbi «Səhv əlavə olunub» / «Başqa qrupa keçid» DEYİL (real azadolma deyil) + qərar xarici nəticənin
tanınması DEYİL (onun balı ``ExternalCreditRecognition``-dadır) + ən son ``exempt`` sətrinin ``new_score``-u.
«Bərpa et» ilə tələbə jurnala qayıdanda bal avtomatik qüvvədən düşür (sətir tarixçədə qalır).

Oxuyanlar: «İmtahan balının daxil edilməsi» (final) ən aşağı bölməsi, jurnalın «Yekun qiymət» tabı, «Yekun bal
vərəqi», «Yekun nəticələr» semestr dəsti və transkript (tələbə yalnız öz transkriptində, buraxılış gecikməsi ilə).
"""

from __future__ import annotations

from decimal import Decimal

from django.utils.translation import pgettext

from . import grading_scale, journal_removal
from .models import AssessmentScheme, Enrollment, ExamScoreEntry, HygieneCategory, JournalHygieneDecision
from .models.exam_score_entry import EXEMPT_ASSESSMENT
from .subject_exempt import MISPLACEMENT_REASONS, RECOGNITION_REASON_CODE

_CTX = "registrar.exempt_final"

EXEMPT = EXEMPT_ASSESSMENT
#: Yekun balın tavanı — giriş/çıxış bölgüsü yoxdur (sahib: «toplam 100 baldan»).
SCORE_MAX = 100
#: Defolt keçid həddi (``AssessmentScheme.pass_threshold``) — sxemi olmayan açılış üçün.
_DEFAULT_PASS = int(AssessmentScheme._meta.get_field("pass_threshold").default)


def status_label() -> str:
    return pgettext(_CTX, "Fəndən azad — yekun bal")


# ── Qərarlar ─────────────────────────────────────────────────────────────────


def decisions(organization_id, *, include_recognition=False, **filters):
    """Qüvvədə olan REAL «Fəndən azad» qərarları (``filters`` — əlavə ``filter()`` açarları)."""
    queryset = JournalHygieneDecision.objects.filter(
        organization_id=organization_id,
        category=HygieneCategory.SUBJECT_EXEMPT,
        reverted_at__isnull=True,
        enrollment__status=Enrollment.Status.DROPPED,
        **filters,
    ).exclude(removal_reasons__reason__in=MISPLACEMENT_REASONS)
    if not include_recognition:
        queryset = queryset.exclude(reason_code=RECOGNITION_REASON_CODE)
    return queryset


def eligible_enrollment_ids(offering) -> set:
    """Bu açılışda azad yekunu yazıla bilən qeydiyyatlar (tanınma ilə azad edilənlər xaric) — BİR sorğu."""
    return set(
        decisions(offering.organization_id, enrollment__offering_id=offering.pk).values_list("enrollment_id", flat=True)
    )


# ── Ballar ───────────────────────────────────────────────────────────────────


def latest_entries(enrollment_ids) -> dict:
    """``{enrollment_id: ExamScoreEntry}`` — hər qeydiyyatın ƏN SON ``exempt`` sətri (BİR sorğu, DISTINCT ON)."""
    ids = [pk for pk in enrollment_ids if pk]
    if not ids:
        return {}
    rows = (
        ExamScoreEntry.objects.filter(enrollment_id__in=ids, assessment=EXEMPT)
        .order_by("enrollment_id", "-created_at")
        .distinct("enrollment_id")
    )
    return {row.enrollment_id: row for row in rows}


def scores_for(enrollment_ids) -> dict:
    """``{enrollment_id: Decimal}`` — son yazılmış azad yekunu (qərar yoxlanmır; çağıran süzür)."""
    return {
        key: entry.new_score for key, entry in latest_entries(enrollment_ids).items() if entry.new_score is not None
    }


def period_scores(organization, period) -> dict:
    """«Yekun nəticələr» dəsti: ``{enrollment_id: Decimal}`` — dövrün QÜVVƏDƏ olan azad yekunları (2 sorğu)."""
    ids = list(decisions(organization.pk, enrollment__offering__period=period).values_list("enrollment_id", flat=True))
    return scores_for(ids)


def exempt_subject_pairs(organization, period) -> set:
    """``{(student_id, subject_id)}`` — dövrdə fəndən azad edilmiş cütlər (tanınma daxil; BİR sorğu).

    «Yekun nəticələr» bu cütün BAŞQA (məs. əkiz / ləğv olunmuş) jurnaldakı nəticəsiz sətrini göstərmir."""
    return set(
        decisions(organization.pk, include_recognition=True, enrollment__offering__period=period).values_list(
            "enrollment__student_id", "enrollment__offering__subject_id"
        )
    )


def pass_thresholds(offering_ids) -> dict:
    """``{offering_id: keçid həddi}`` — sxemi olmayan açılış defolt (51) alır. BİR sorğu."""
    ids = [pk for pk in offering_ids if pk]
    if not ids:
        return {}
    return dict(AssessmentScheme.objects.filter(offering_id__in=ids).values_list("offering_id", "pass_threshold"))


def result_for(score, *, organization=None, pass_threshold=None) -> dict:
    """``finals.compute_final_result`` ilə EYNİ açarlar — giriş/çıxış YOXDUR (``None``), yekun = azad yekunu."""
    total = Decimal(int(score))
    threshold = int(pass_threshold if pass_threshold is not None else _DEFAULT_PASS)
    passed = total >= threshold
    letter, gpa = grading_scale.result_letter(total, failed=not passed, organization=organization)
    return {
        "entry_score": None,
        "entry_parts": None,
        "exam_score": None,
        "effective_exam": None,
        "total": total,
        "letter": letter,
        "gpa": gpa,
        "barred": False,
        "graded": True,
        "exam_ok": True,
        "passed": passed,
        "failed": not passed,
        "resit": None,
        "resit_done": False,
        "pass_threshold": threshold,
        "min_final_exam_score": 0,
        "exam_score_max": SCORE_MAX,
        "is_published": True,
        "eligibility": {},
        "status_code": "subject_exempt",
        "status_label": status_label(),
        "status_notice": "",
        "exempt_final": True,
    }


# ── «İmtahan balının daxil edilməsi» bölməsi və jurnal ──────────────────────


def _reason_text(decision, removal) -> str:
    """Səbəb: modalın «Çıxarılma səbəbi» (+ qeyd), yoxdursa qərarın öz mətni."""
    if removal is not None:
        label = journal_removal.reason_label(removal.reason)
        return f"{label} · {removal.note}" if removal.note else label
    return decision.reason or ""


def _name(student) -> str:
    return (student.get_full_name() or "").strip() or student.username


def offering_rows(offering, *, include_recognition=True) -> list:
    """Açılışın azad tələbələri (ad sırası ilə): səbəb, son yekun, hərf, son yazı (kim / nə vaxt). ≤ 4 sorğu.

    ``recognized`` sətrinin balı xarici nəticənin tanınmasındandır — burada yazılmır (yalnız göstərilir)."""
    items = list(
        decisions(offering.organization_id, include_recognition=include_recognition, enrollment__offering=offering)
        .select_related("enrollment__student")
        .order_by("enrollment__student__last_name", "enrollment__student__first_name", "-created_at")
    )
    seen, unique = set(), []
    for item in items:
        if item.enrollment_id not in seen:
            seen.add(item.enrollment_id)
            unique.append(item)
    removals = journal_removal.latest_by_decision([item.pk for item in unique])
    recognized = _recognized_scores([item.pk for item in unique if item.reason_code == RECOGNITION_REASON_CODE])
    latest = latest_entries([item.enrollment_id for item in unique])
    threshold = pass_thresholds([offering.pk]).get(offering.pk, _DEFAULT_PASS)
    rows = []
    for item in unique:
        is_recognized = item.reason_code == RECOGNITION_REASON_CODE
        entry = None if is_recognized else latest.get(item.enrollment_id)
        score = recognized.get(item.pk) if is_recognized else (entry.new_score if entry is not None else None)
        passed = score is not None and score >= threshold
        letter = (
            grading_scale.result_letter(score, failed=not passed, organization=offering.organization)[0]
            if score is not None
            else ""
        )
        rows.append(
            {
                "enrollment": item.enrollment,
                "enrollment_id": str(item.enrollment_id),
                "student": item.enrollment.student,
                "name": _name(item.enrollment.student),
                "reason": _reason_text(item, removals.get(item.pk)),
                "decided_at": item.created_at,
                "recognized": is_recognized,
                "score": score,
                "score_display": str(int(score)) if score is not None else "",
                "letter": letter,
                "passed": passed,
                "entered_by": entry.entered_by_name if entry is not None else "",
                "entered_at": entry.created_at if entry is not None else None,
                "evidence_url": _file_url(entry.evidence) if entry is not None else "",
            }
        )
    return rows


def journal_rows(offering) -> list:
    """Jurnalın «Yekun qiymət» tabı + «Yekun bal vərəqi»: tanınmasız azad tələbələr (tanınanlar grid-dədir)."""
    if offering is None:
        return []
    return offering_rows(offering, include_recognition=False)


def _recognized_scores(decision_ids) -> dict:
    if not decision_ids:
        return {}
    from .models import ExternalCreditRecognition

    return dict(
        ExternalCreditRecognition.objects.filter(exempt_decision_id__in=decision_ids, revoked_at__isnull=True)
        .order_by("created_at")
        .values_list("exempt_decision_id", "recognized_score")
    )


def _file_url(field) -> str:
    if not field:
        return ""
    try:
        return field.url
    except ValueError:
        return ""


# ── Transkript ───────────────────────────────────────────────────────────────


def student_items(organization, student_id, *, student_view=False) -> list:
    """Tələbənin qüvvədə olan azad yekunları — transkript üçün (≤ 3 sorğu; tələbə görünüşündə + buraxılış).

    Hər element: ``{"enrollment", "subject", "period", "score", "pass_threshold"}``. Tələbə görünüşündə ilk
    yazıdan ``exam.score_release_hours`` keçməyibsə bal hələ göstərilmir (kağız imtahan qaydası ilə eyni)."""
    if organization is None or not student_id:
        return []
    enrollments = {
        item.enrollment_id: item.enrollment
        for item in decisions(organization.pk, enrollment__student_id=student_id).select_related(
            "enrollment__offering__subject", "enrollment__offering__period"
        )
    }
    scores = scores_for(list(enrollments))
    if student_view and scores:
        from .exam_score_release import is_pending, pending_releases

        pending = pending_releases(list(scores))
        scores = {key: value for key, value in scores.items() if not is_pending(pending, key, EXEMPT)}
    thresholds = pass_thresholds([enrollments[key].offering_id for key in scores])
    return [
        {
            "enrollment": enrollments[key],
            "subject": enrollments[key].offering.subject,
            "period": enrollments[key].offering.period,
            "score": score,
            "pass_threshold": thresholds.get(enrollments[key].offering_id, _DEFAULT_PASS),
        }
        for key, score in scores.items()
    ]


def transcript_row(item, organization=None, *, credit=0) -> dict:
    """Transkript sətri (``transcript._build_row`` / tanınma sətri forması) — giriş/çıxış balı yoxdur."""
    result = result_for(item["score"], organization=organization, pass_threshold=item["pass_threshold"])
    credit = int(credit or 0)
    return {
        "enrollment": None,
        "enrollment_id": None,
        "offering": None,
        "subject": item["subject"],
        "period": item["period"],
        "credit": credit,
        "result": result,
        "in_gpa": True,
        "quality_points": Decimal(str(result["gpa"])) * credit,
        "legacy": None,
        "legacy_grade_facts": [],
        "legacy_grade_review_required": False,
        "retake": None,
        "recognition": None,
        "exempt_final": {"label": status_label(), "score": int(item["score"]), "letter": result["letter"]},
    }


__all__ = [
    "EXEMPT",
    "SCORE_MAX",
    "decisions",
    "eligible_enrollment_ids",
    "exempt_subject_pairs",
    "journal_rows",
    "latest_entries",
    "offering_rows",
    "pass_thresholds",
    "period_scores",
    "result_for",
    "scores_for",
    "status_label",
    "student_items",
    "transcript_row",
]
