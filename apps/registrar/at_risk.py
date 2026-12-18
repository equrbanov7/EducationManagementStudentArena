"""«Risk altında olan tələbələr» — kim, hansı fəndən, niyə (sahib 2026-12-08).

Sahib: «Risk altında olan tələbə xəbərdarlığı — edək bunu». İki səbəb:

* **Q/b** — tələbənin fəndə üzrsüz q/b sayı limitə ``at_risk.qb_remaining`` (defolt 1) və ya daha az qalıb
  (``near``) və ya limiti artıq keçib (``over``);
* **Midterm** — midterm balı yazılıb və maksimumun ``at_risk.midterm_percent`` (defolt 40%) faizindən azdır.

YENİ HƏDD DÜSTURU YOXDUR — hamısı jurnalın öz qaydalarından gəlir:

* məxrəc — :func:`exam_eligibility.lesson_hours_for` (``lesson_hours_map`` ilə toplu);
* tələbənin ÖZ həddi (proqramın faizi) — :func:`absence_limit.limit_percent_for_record` (``contexts_for_students``
  ilə toplu, qridin :func:`absence_limit.row_limits`-i ilə eyni qeyd seçimi);
* «limit N q/b» — :func:`language_level_grading.journal_limit_qb` (səviyyə dil fənnində sabit 10 q/b SAYI);
* q/b sayı və «limiti keçib» qərarı — :func:`exam_eligibility.resolve` (saat ÷ 2, ``attendance.qb_display``) və
  səviyyə fənnində :func:`language_level_grading.absence_metrics` (q/b xanalarının sayı, 11-ci q/b qaydası).

Kim sayılır: yalnız CARİ semestrin aktiv jurnallarında ``enrolled`` yazılışlar — çıxarılmış, fəndən azad edilmiş
(``dropped``), dondurulmuş (``suspended``) yazılışlar, idmançı-tələbə istisnası olanlar və köçürülmüş (donmuş)
jurnallar düşür.

Sorğu sayı tələbə sayından ASILI DEYİL (``test_at_risk_2026_12_08``): dövr, yazılışlar, saat cəmi, donma, akademik
qeydlər, istisnalar, səviyyə q/b sayları və midterm balları — hər biri bir (bir neçə) sabit sorğu.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from decimal import Decimal

from . import absence_limit, exam_eligibility
from . import language_level_grading as levels
from .models import ComponentKind, ComponentScore, Enrollment
from .student_academic_context import contexts_for_students

#: q/b üçün səviyyələr — tələbə hər səviyyə üçün fənn başına BİR bildiriş alır.
LEVEL_NEAR = "near"
LEVEL_OVER = "over"
#: Səbəb kodları (süzgəc və cədvəl üçün).
REASON_QB = "qb"
REASON_MIDTERM = "midterm"
#: 1 q/b = 2 saatlıq dərs (``gradebook.DEFAULT_LESSON_HOURS`` / ``final_sheet._QB_HOURS``).
_QB_HOURS = 2


@dataclass(frozen=True)
class Thresholds:
    qb_remaining: int
    midterm_percent: int


def thresholds() -> Thresholds:
    """«Sistem tənzimləmələri» → «Risk altında olan tələbələr» (``core.runtime_settings_at_risk``)."""
    from core import runtime_settings_at_risk as settings_at_risk

    return Thresholds(settings_at_risk.qb_remaining(), settings_at_risk.midterm_percent())


@dataclass
class AtRiskRow:
    enrollment_id: object
    student_id: int
    student_name: str
    username: str
    offering_id: object
    subject_id: object
    subject_name: str
    group_id: object
    group_name: str
    group_path: str
    qb_count: Decimal
    limit_qb: Decimal
    qb_level: str = ""
    midterm_score: Decimal | None = None
    midterm_max: int | None = None
    midterm_low: bool = False
    #: Kağız midterm nəticəsi tələbəyə hələ açılmayıb (``exam_score_release``) — tələbəyə bildiriş gecikir.
    midterm_hidden_for_student: bool = False
    reasons: list = field(default_factory=list)

    @property
    def qb_left(self):
        left = Decimal(self.limit_qb) - Decimal(self.qb_count)
        return left if left > 0 else Decimal(0)

    def qb_text(self) -> str:
        return f"{_num(self.qb_count)}/{_num(self.limit_qb)}"

    def midterm_text(self) -> str:
        if self.midterm_score is None:
            return ""
        return f"{_num(self.midterm_score)}/{self.midterm_max}"


def _num(value) -> str:
    value = Decimal(value or 0)
    if value == value.to_integral_value():
        return str(int(value))
    return format(value.normalize(), "f").replace(".", ",")


def _name(user) -> str:
    full = " ".join(part for part in (user.last_name, user.first_name) if part).strip()
    return full or user.username


def current_period_ids(organization) -> list:
    from django.apps import apps as django_apps

    period = django_apps.get_model("organizations", "AcademicPeriod")
    return list(period.objects.filter(organization=organization, is_current=True).values_list("pk", flat=True))


def _enrollments(organization, period_ids) -> list:
    return list(
        Enrollment.objects.filter(
            organization=organization,
            status=Enrollment.Status.ENROLLED,
            offering__organization=organization,
            offering__period_id__in=period_ids,
            offering__is_active=True,
        )
        .select_related("student", "offering", "offering__subject", "offering__period", "offering__group")
        .order_by("pk")
    )


def _midterms(enrollment_ids) -> dict:
    """``enrollment_id → (bal, maksimum)`` — açılışın «Midterm» xanası (``interim_components``), BİR sorğu."""
    from .interim_assessment import MIDTERM_COMPONENT_NAME

    if not enrollment_ids:
        return {}
    rows = ComponentScore.objects.filter(
        enrollment_id__in=enrollment_ids,
        component__kind=ComponentKind.KOLLOKVIUM,
        component__name=MIDTERM_COMPONENT_NAME,
    ).values_list("enrollment_id", "score", "component__max_score")
    return {enrollment_id: (Decimal(score), int(max_score or 0)) for enrollment_id, score, max_score in rows}


def _qb_state(enrollment, *, hours_map, contexts, count_metrics, frozen_ids):
    """``(q/b sayı, limit q/b, səviyyə)`` — jurnal qridi / «Yekun» tabı ilə EYNİ qayda."""
    offering = enrollment.offering
    count_policy = levels.uses_qb_count_limit(offering)
    total_hours = exam_eligibility.lesson_hours_for(offering, hours_map=hours_map)
    context = contexts.get(enrollment.student_id)
    percent = absence_limit.limit_percent_for_record(context.first_record if context else None)
    allowed = Decimal(total_hours) * Decimal(percent) / Decimal(100)
    limit_qb = levels.journal_limit_qb(count_policy, allowed, _QB_HOURS)
    if count_policy:
        count = Decimal(count_metrics.get(enrollment.pk, {}).get("count", 0))
        over = count > levels.ABSENCE_LIMIT
    else:
        eligibility = exam_eligibility.resolve(
            absence_hours=enrollment.absence_hours,
            lesson_hours=total_hours,
            allowed_hours=allowed,
            limit_percent=percent,
            frozen=offering.pk in frozen_ids,
        )
        count = Decimal(eligibility["absence_count"])
        over = bool(eligibility["over_limit"])
    return count, limit_qb, over


def collect(organization, *, limits: Thresholds | None = None, period_ids=None) -> list:
    """Təşkilatın cari semestrində risk altında olan (yazılış, fənn) sətirləri — sorğu sayı sabitdir."""
    limits = limits or thresholds()
    period_ids = current_period_ids(organization) if period_ids is None else list(period_ids)
    if organization is None or not period_ids:
        return []
    enrollments = _enrollments(organization, period_ids)
    if not enrollments:
        return []
    offering_ids = sorted({e.offering_id for e in enrollments}, key=str)
    student_ids = sorted({e.student_id for e in enrollments})
    frozen_ids = exam_eligibility.frozen_offering_ids(offering_ids)
    enrollments = [e for e in enrollments if e.offering_id not in frozen_ids]
    exempt_ids = exam_eligibility.exempt_student_ids(organization, student_ids)
    enrollments = [e for e in enrollments if e.student_id not in exempt_ids]
    hours_map = exam_eligibility.lesson_hours_map(offering_ids)
    contexts = contexts_for_students(organization_id=organization.pk, student_ids=student_ids)
    counted = [e for e in enrollments if levels.uses_qb_count_limit(e.offering)]
    count_metrics = levels.absence_metrics(counted) if counted else {}
    midterms = _midterms([e.pk for e in enrollments]) if limits.midterm_percent > 0 else {}

    rows = []
    for enrollment in enrollments:
        count, limit_qb, over = _qb_state(
            enrollment, hours_map=hours_map, contexts=contexts, count_metrics=count_metrics, frozen_ids=frozen_ids
        )
        level = ""
        if limit_qb > 0:
            if over:
                level = LEVEL_OVER
            elif Decimal(limit_qb) - count <= limits.qb_remaining:
                level = LEVEL_NEAR
        midterm = midterms.get(enrollment.pk)
        midterm_low = bool(
            midterm is not None and midterm[1] > 0 and midterm[0] * 100 < Decimal(midterm[1] * limits.midterm_percent)
        )
        if not level and not midterm_low:
            continue
        context = contexts.get(enrollment.student_id)
        group = (context.home_group if context else None) or enrollment.offering.group
        row = AtRiskRow(
            enrollment_id=enrollment.pk,
            student_id=enrollment.student_id,
            student_name=_name(enrollment.student),
            username=enrollment.student.username,
            offering_id=enrollment.offering_id,
            subject_id=enrollment.offering.subject_id,
            subject_name=enrollment.offering.subject.name,
            group_id=getattr(group, "pk", None),
            group_name=getattr(group, "name", "") or "",
            group_path=getattr(group, "path", "") or "",
            qb_count=count,
            limit_qb=limit_qb,
            qb_level=level,
            midterm_score=midterm[0] if midterm else None,
            midterm_max=midterm[1] if midterm else None,
            midterm_low=midterm_low,
        )
        row.reasons = [code for code, on in ((REASON_QB, bool(level)), (REASON_MIDTERM, midterm_low)) if on]
        rows.append(row)
    _mark_unreleased_midterms(rows)
    rows.sort(key=lambda r: (r.group_name, r.student_name, r.subject_name))
    return rows


def _mark_unreleased_midterms(rows) -> None:
    """Kağız midterm nəticəsi tələbəyə hələ açılmayıbsa (``exam_score_release``) — tələbəyə xəbər sonraya qalır."""
    from .exam_score_release import pending_releases
    from .models import ExamAssessment

    low = [row.enrollment_id for row in rows if row.midterm_low]
    pending = pending_releases(low) if low else {}
    for row in rows:
        if row.midterm_low and ExamAssessment.MIDTERM in pending.get(row.enrollment_id, {}):
            row.midterm_hidden_for_student = True


# ── Əhatə (tyutor / dekanlıq) ────────────────────────────────────────────────


def path_in_scope(path: str, group_id, unit_ids, unit_paths) -> bool:
    """Qrup (``pk`` + ``path``) əhatədədirmi — ``UnitScope.unit_subtree_q`` ilə eyni qayda, SORĞUSUZ."""
    if group_id is not None and str(group_id) in {str(pk) for pk in unit_ids}:
        return True
    return bool(path) and any(path.startswith(f"{root}/") for root in unit_paths if root)


def rows_in_scope(rows, scope) -> list:
    """``UnitScope`` (``get_permission_scope``) üzrə süzgəc: təşkilat → hamısı, bölmə → alt-ağac, yoxdursa → heç nə."""
    if scope.is_org_wide:
        return [row for row in rows if not scope.excludes_unit(row.group_id)]
    if not scope.is_unit_scoped:
        return []
    return [
        row
        for row in rows
        if not scope.excludes_unit(row.group_id)
        and path_in_scope(row.group_path, row.group_id, scope.unit_ids, scope.unit_paths)
    ]


__all__ = [
    "LEVEL_NEAR",
    "LEVEL_OVER",
    "REASON_MIDTERM",
    "REASON_QB",
    "AtRiskRow",
    "Thresholds",
    "collect",
    "current_period_ids",
    "path_in_scope",
    "rows_in_scope",
    "thresholds",
]
