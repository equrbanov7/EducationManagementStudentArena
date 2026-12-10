"""MR-001401: «Müəssisənin iqtisadiyyatı» (536 MRK / 536 Bİ1 / 536 Bİ2) sillabusları 45 saata (sahib 2026-12-10).

Sahibin qərarı (öz sözü): «30 muhazire 15 smeinar».  Dərs yükü sətri və jurnallar artıq 30 + 15-dir; üç jurnalın
təsdiqlənmiş sillabusunda isə həftəlik cədvəl 15 × (2 mühazirə + 2 seminar) = 60 saat idi.

Düzəliş — :mod:`seminar_week_rows_2026_11_24` presedenti ilə (status / təsdiq toxunulmur): yalnız bu üç açılışın
dosyelərinin arxivdən başqa versiyalarında həftəlik cədvəl ``fit_rows_to_hours`` ilə 30 + 15-ə gətirilir (cəmi
plana bərabər növə toxunulmur; mövzu / nəticə qalır) və versiyanın plan saatı 30 + 15 yazılır.  Hər yazının
auditində ``batch`` + köhnə həftə + köhnə plan saatı var; ``undo`` onları qaytarır.
"""

from __future__ import annotations

import secrets
from collections import Counter

from django.apps import apps as django_apps
from django.db import transaction
from django.utils import timezone

from core.audit import log_action
from core.constants import AuditAction

RESOURCE = "registrar.syllabus_hours_mr1401_20261210"
REASON = "MR-001401, sahib 2026-12-10: «Müəssisənin iqtisadiyyatı» sillabusu 45 saat (30 mühazirə + 15 seminar)"
UNDO_REASON = "MR-001401: sillabus saat düzəlişi geri qaytarıldı"
WEEK = "week"
PLAN = {"lecture": 30, "seminar": 15}
#: 536 MRK, 536 Bi 1, 536 Bİ2 — Asəf Qəribovun üç jurnalı (dərs yükü sətri 7208d941).
OFFERINGS = (
    "195f0bf3-64cf-4af2-a933-a48e3d2d7c59",
    "3f4f9d58-25f4-40ca-b585-e1a8c79cb33c",
    "95666bd3-9583-424a-bd6a-7eef0dd772c8",
)


def _model(app: str, name: str):
    return django_apps.get_model(app, name)


def new_batch() -> str:
    return f"syl1401-{timezone.localtime():%Y%m%d-%H%M%S}-{secrets.token_hex(2)}"


def _sums(rows) -> dict:
    return {kind: sum(int(row.get(kind) or 0) for row in rows) for kind in ("lecture", "seminar", "lab")}


def _process(version, *, organization, actor, counts: Counter, batch: str, plan: dict) -> None:
    from apps.syllabus import public as syl

    SyllabusSection = _model("syllabus", "SyllabusSection")
    SyllabusVersion = _model("syllabus", "SyllabusVersion")
    section = SyllabusSection.objects.select_for_update().filter(version=version, section_id=WEEK).first()
    if section is None:
        counts["no_week_section"] += 1
        return
    rows = syl.week_plan_rows(section.data or {})
    fitted, changed = syl.fit_rows_to_hours(rows, plan)
    old_hours = dict(version.plan_hours or {})
    if not changed and old_hours == plan:
        counts[f"already_{version.status}"] += 1
        return
    counts[f"fix_{version.status}"] += 1
    old_data = dict(section.data or {})
    if changed:
        section.data = {**old_data, "rows": fitted}
        section.revision += 1
        section.save(update_fields=["data", "revision", "updated_at"])
    SyllabusVersion.objects.filter(pk=version.pk).update(plan_hours=dict(plan))
    version.plan_hours = dict(plan)
    syl.services.recompute_completion(version)
    log_action(
        AuditAction.UPDATE,
        user=actor,
        organization=organization,
        reason=REASON,
        resource_type=RESOURCE,
        resource_id=str(version.pk),
        resource_repr="Sillabusun həftəlik cədvəli və plan saatı",
        old_values={"week": old_data, "plan_hours": old_hours},
        new_values={"batch": batch, "syllabus": str(version.syllabus_id), "plan_hours": plan, "week": _sums(fitted)},
    )


def run(*, organization, actor, counts: Counter, batch: str = "", offerings=None, plan=None) -> str:
    """→ ``batch``.  Dry-run-ı çağıran tranzaksiyanı geri qaytarmaqla edir."""
    batch = batch or new_batch()
    offerings = tuple(offerings or OFFERINGS)
    plan = dict(plan or PLAN)
    Syllabus = _model("syllabus", "Syllabus")
    SyllabusVersion = _model("syllabus", "SyllabusVersion")
    syllabi = list(Syllabus.objects.filter(organization=organization, offering_id__in=list(offerings)))
    counts["offerings"] = len(offerings)
    counts["syllabi"] = len(syllabi)
    counts["offerings_without_syllabus"] = len(set(offerings) - {str(item.offering_id) for item in syllabi})
    for syllabus in syllabi:
        pks = list(
            SyllabusVersion.objects.filter(syllabus=syllabus).exclude(status="archived").values_list("pk", flat=True)
        )
        for pk in pks:
            with transaction.atomic():
                version = SyllabusVersion.objects.select_for_update(of=("self",)).filter(pk=pk).first()
                if version is not None:
                    _process(version, organization=organization, actor=actor, counts=counts, batch=batch, plan=plan)
    return batch


def undo(*, organization, actor, counts: Counter, batch: str) -> None:
    from apps.syllabus import public as syl

    AuditLog = _model("audit", "AuditLog")
    SyllabusSection = _model("syllabus", "SyllabusSection")
    SyllabusVersion = _model("syllabus", "SyllabusVersion")
    for entry in AuditLog.objects.filter(organization=organization, resource_type=RESOURCE, new_values__batch=batch):
        with transaction.atomic():
            version = SyllabusVersion.objects.select_for_update(of=("self",)).filter(pk=entry.resource_id).first()
            if version is None:
                counts["undo_missing"] += 1
                continue
            old = entry.old_values or {}
            SyllabusSection.objects.filter(version=version, section_id=WEEK).update(data=old.get("week") or {})
            SyllabusVersion.objects.filter(pk=version.pk).update(plan_hours=old.get("plan_hours") or {})
            version.refresh_from_db()
            syl.services.recompute_completion(version)
            counts["undone"] += 1
            log_action(
                AuditAction.UPDATE,
                user=actor,
                organization=organization,
                reason=UNDO_REASON,
                resource_type=f"{RESOURCE}.undo",
                resource_id=entry.resource_id,
                resource_repr="MR-001401 sillabus saat düzəlişinin geri qaytarılması",
                old_values={"batch": batch},
                new_values={"undone_batch": batch},
            )


__all__ = ["OFFERINGS", "PLAN", "RESOURCE", "new_batch", "run", "undo"]
