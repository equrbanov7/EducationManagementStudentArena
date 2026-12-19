"""Silinən dərs yükü sətrinin TƏK BAŞINA açdığı BOŞ jurnalı söndürmək (QA 2026-12-19).

Sətir yaddaşı (plan kafedraya çatıbsa) ``(fənn, dövr, qrup)`` açılışını dərhal açır və qrupu yazır; sətir
silinəndə isə açılış aktiv qalırdı — tələbələrin fənn siyahısında müəllimsiz, yüksüz «fantom» fənn görünürdü.

Yalnız tamamilə BOŞ jurnal söndürülür (``semester_actions._cancel_offering`` ilə eyni yol: ``is_active=False``
+ boş qeydiyyatlar nəticələrdən çıxır, sətir silinmir). Toxunulmur: başqa (ləğv olunmamış) yük sətri eyni
açılışı əhatə edirsə; dərsi və ya hər hansı qiymət/qayıb datası varsa; semestr kilidlidirsə; intensivdirsə.
"""

from __future__ import annotations

from django.apps import apps as django_apps
from django.db.models import Exists, OuterRef

from core.audit import log_action
from core.constants import AuditAction

from . import journal_hygiene as hygiene
from . import journal_hygiene_guard
from .models import CourseOffering, Lesson


def _covered_keys(organization_id, keys) -> set:
    TeachingTaskRow = django_apps.get_model("workload", "TeachingTaskRow")
    rows = (
        TeachingTaskRow.objects.filter(
            organization_id=organization_id,
            subject_id__in={key[0] for key in keys},
            period_id__in={key[1] for key in keys},
        )
        .exclude(task__status="cancelled")
        .prefetch_related("groups")
    )
    return {(row.subject_id, row.period_id, group.pk) for row in rows for group in row.groups.all()}


def retire_empty_offerings(*, organization_id, keys, reason, actor=None, request=None) -> list:
    """``keys`` = ``[(subject_id, period_id, group_id)]`` → söndürülən açılışların id-ləri."""
    keys = {key for key in keys if all(key)}
    if not keys:
        return []
    covered = _covered_keys(organization_id, keys)
    candidates = (
        CourseOffering.objects.filter(
            organization_id=organization_id,
            is_active=True,
            period__locked_at__isnull=True,
            subject_id__in={key[0] for key in keys},
            period_id__in={key[1] for key in keys},
            group_id__in={key[2] for key in keys},
        )
        .exclude(course_format="intensive")
        .annotate(
            has_lessons=Exists(Lesson.objects.filter(offering_id=OuterRef("pk"))),
            has_data=Exists(CourseOffering.objects.filter(pk=OuterRef("pk")).filter(hygiene.offering_data_q("pk"))),
        )
        .select_related("organization")
    )
    retired = []
    for offering in candidates:
        key = (offering.subject_id, offering.period_id, offering.group_id)
        if key not in keys or key in covered or offering.has_lessons or offering.has_data:
            continue
        offering.is_active = False
        offering.save(update_fields=["is_active", "updated_at"])
        log_action(
            action=AuditAction.UPDATE,
            user=actor,
            organization=offering.organization,
            obj=offering,
            request=request,
            reason=f"workload: load row deleted — empty journal cancelled ({reason})",
            old_values={"is_active": True},
            new_values={"is_active": False},
        )
        journal_hygiene_guard.drop_cancelled_offering(offering, reason=reason, actor=actor, request=request)
        retired.append(str(offering.pk))
    return retired


__all__ = ["retire_empty_offerings"]
