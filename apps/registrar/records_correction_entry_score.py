"""«Akademik qeydlər» → «Düzəlt» → GİRİŞ balı (sahib 2026-12-25).

Köçürülmüş semestrdə giriş balı = arxiv (GENERIC) komponenti + kollokviumlar + sərbəst iş işarələri
(``gradebook_components.entry_score_for``). Yeni giriş balı arxiv komponentinin balını dəyişməklə yazılır: kollokvium
ballarına toxunulmur, hesablayan bütün yollar (kabinet, transkript, analitika) yeni balı eyni düsturla görür.

Cari semestrdə giriş balı jurnaldakı davamiyyət, dərs və midterm ballarından çıxır — orada düzəliş jurnaldadır, ona görə
xana yalnız donmuş (köçürülmüş) və dəqiq BİR arxiv komponenti olan açılışda açıqdır.
"""

from __future__ import annotations

from decimal import Decimal

from django.core.exceptions import ValidationError
from django.utils.translation import pgettext

from core.rls import journal_unlock

from . import exam_eligibility, finals, grade_audit, gradebook, gradebook_components, selfwork_points
from .models import AssessmentComponent, ComponentKind, ComponentScore

_CTX = "registrar.records_correction"
_ZERO = Decimal("0")


def archive_component(offering):
    """Giriş balının düzəldiyi arxiv komponenti və ya ``None`` (bal jurnaldan yığılır)."""
    if not exam_eligibility.is_frozen(offering):
        return None
    found = list(AssessmentComponent.objects.filter(offering=offering, kind=ComponentKind.GENERIC)[:2])
    return found[0] if len(found) == 1 and found[0].rubric_id is None else None


def is_open(enrollment) -> bool:
    return (
        archive_component(enrollment.offering) is not None
        and gradebook_components.entry_parts_for(enrollment, _cap(enrollment)) is None
    )


def _cap(enrollment) -> int:
    return gradebook.ensure_assessment_scheme(offering=enrollment.offering).entry_score_max


def current(enrollment) -> Decimal:
    return gradebook.entry_score_for(enrollment, _cap(enrollment))


def _other_points(enrollment) -> Decimal:
    """Arxiv komponentindən kənar hissələr — kollokviumlar + sərbəst iş işarələri (kanonik düsturla eyni)."""
    parts = AssessmentComponent.objects.filter(offering=enrollment.offering)
    interim = {c.pk: Decimal(c.max_score) for c in parts if c.kind == ComponentKind.KOLLOKVIUM}
    scores = ComponentScore.objects.filter(enrollment=enrollment, component_id__in=list(interim))
    total = sum((min(row.score or _ZERO, interim[row.component_id]) for row in scores), _ZERO)
    selfwork = [Decimal(c.max_score) for c in parts if c.kind == ComponentKind.SELF_WORK]
    if selfwork:
        points = Decimal(selfwork_points.selfwork_total_for(enrollment))
        total += sum((min(points, ceiling) for ceiling in selfwork), _ZERO)
    return total


def write(enrollment, *, score, reason, actor, request) -> dict:
    """Çağıranın tranzaksiyasında yazır; audit sətri yazılmasa heç nə qalmır (R08)."""
    component = archive_component(enrollment.offering)
    if component is None or not is_open(enrollment):
        raise ValidationError(closed_message())
    cap = _cap(enrollment)
    if not score.isascii() or not score.isdigit() or int(score) > cap:
        raise ValidationError(pgettext(_CTX, "Giriş balı 0 ilə %(max)s arasında tam ədəd olmalıdır.") % {"max": cap})
    value, old = Decimal(int(score)), current(enrollment)
    if value == old:
        return {"written": 0, "errors": []}
    others = _other_points(enrollment)
    share = value - others
    if share < 0:
        raise ValidationError(
            pgettext(_CTX, "Kollokvium balları birlikdə %(points)s-dir — giriş balı ondan az ola bilməz.")
            % {"points": format(others.normalize(), "f")}
        )
    if share > component.max_score:
        raise ValidationError(pgettext(_CTX, "Giriş balı 0 ilə %(max)s arasında tam ədəd olmalıdır.") % {"max": cap})
    with journal_unlock():
        row = ComponentScore.objects.select_for_update().filter(component=component, enrollment=enrollment).first()
        if row is None:
            row = ComponentScore(organization_id=enrollment.organization_id, component=component, enrollment=enrollment)
        row.score, row.entered_by = share, actor
        row.save()
    if current(enrollment) != value:
        raise ValidationError(pgettext(_CTX, "Giriş balı yazılmadı — səhifəni yeniləyib yenidən yoxlayın."))
    grade_audit.log_grade_changes(
        offering=enrollment.offering,
        by_user=actor,
        kind="component",
        changes=[
            {
                "student": grade_audit.student_label(enrollment),
                "item": f"Giriş balı (düzəliş: {reason})",
                "old": grade_audit.score_repr(old),
                "new": grade_audit.score_repr(value),
            }
        ],
        request=request,
        fail_closed=True,
    )
    finals.evaluate_resit(enrollment=enrollment, by_user=actor)
    return {"written": 1, "errors": []}


def closed_message() -> str:
    return pgettext(_CTX, "Bu fənnin giriş balı jurnaldakı ballardan yığılır — düzəlişi jurnalda edin.")


__all__ = ["archive_component", "closed_message", "current", "is_open", "write"]
