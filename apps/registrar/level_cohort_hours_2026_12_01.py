"""MR-001010 (2026-12-01): Mətanət Məmmədovanın P-11 · pre-intermediate səviyyə jurnalının planı 210 → 105 saat.

MR-001809 (2026-12-16): eyni yük sətrinin (236 KE + 236 KE ing, iki müəllim × 105) o biri yarısı — Nicat Səlimovun
P-6 · pre-intermediate jurnalı — da 210 göstərirdi; eyni qaydalarla siyahıya əlavə olundu (P-11 artıq 105-dir və
``already`` sayılır).

Müəllimin digər səviyyə jurnalları (İ-5, E-38) 105 saat göstərir, P-11 isə 210. Səhv saat səviyyə qrupunun
(``LanguageLevelCohort``) seminar saatında və jurnalın (``CourseOffering.lesson_hours``) ümumi saatındadır; onu
dəyişən interfeys yoxdur. Sillabus / başlıq planı (``plan_hours_for_offering``) səviyyə qrupunun saatından oxunur —
ayrıca yazılmır.

Yalnız sabit jurnal + onun sabit səviyyə qrupu cütləri: hər ikisi tapılmalı, qrup MƏHZ bu jurnalın səviyyə qrupu
olmalı (eyni qrup/semestr, ``language_level_cohort`` işarəli qrup), mühazirə/lab saatı 0, seminar və jurnal saatı
DƏQİQ 210 olmalıdır, jurnalın seminar dərslərinin cəmi isə yeni saatı (105) keçməməlidir — əks halda heç nə
yazılmır. Köhnə dəyərlər auditdə saxlanılır; ``undo`` onları qaytarır (yalnız dəyərlər hələ də 105-dirsə).

0111 trigger-ləri qrup saatını dəyişilməz saxlayır; yazı yalnız 0129-un tranzaksiya-lokal keçidi
(``app.language_cohort_hours_fix``) ilə və əvvəl jurnal, sonra qrup ardıcıllığı ilə keçir (qrupun uyğunluq yoxlaması
sonda jurnal = qrup cəmi olduğunu yenə təsdiqləyir).
"""

from __future__ import annotations

import secrets
from collections import Counter

from django.apps import apps as django_apps
from django.db import connection, transaction
from django.db.models import Sum
from django.utils import timezone

from core.audit import log_action
from core.constants import AuditAction

RESOURCE = "registrar.level_cohort_hours_20261201"
UNDO_RESOURCE = f"{RESOURCE}.undo"
REASON = "MR-001010 / MR-001809: səviyyə jurnalının planı 210 → 105 saat (digər səviyyə jurnalları kimi)"
UNDO_REASON = "MR-001010: səviyyə jurnalı saatının geri qaytarılması"

#: (jurnal, səviyyə qrupu, gözlənilən köhnə saat, yeni saat) — prod-dan oxunub (yalnız oxu).
FIXES = (
    ("fdaea564-6aed-41ff-acef-d959d97aebc8", "6d65ba9b-052d-4fec-8135-92035232b6ba", 210, 105),  # P-11, MR-001010
    ("0401fcaf-0a16-42ef-b0e4-fbf01e31d614", "11207190-81cf-4a40-a476-95560e91adc9", 210, 105),  # P-6, MR-001809
)


def _model(app: str, name: str):
    return django_apps.get_model(app, name)


def new_batch() -> str:
    return f"lvlhrs-{timezone.localtime():%Y%m%d-%H%M%S}-{secrets.token_hex(2)}"


def _locked(organization, offering_id, cohort_id):
    CourseOffering = _model("registrar", "CourseOffering")
    LanguageLevelCohort = _model("registrar", "LanguageLevelCohort")
    offering = (
        CourseOffering.objects.select_for_update(of=("self",)).filter(organization=organization, pk=offering_id).first()
    )
    cohort = (
        LanguageLevelCohort.objects.select_for_update(of=("self",))
        .select_related("group")
        .filter(organization=organization, pk=cohort_id)
        .first()
    )
    return offering, cohort


def _set_hours(offering, cohort, hours) -> None:
    """Jurnal + qrup saatı bir yerdə (0129 keçidi yalnız bu tranzaksiyada, yazıdan dərhal sonra sönür)."""
    with connection.cursor() as cursor:
        cursor.execute("SELECT set_config('app.language_cohort_hours_fix', 'on', true)")
    try:
        offering.lesson_hours = hours
        offering.save(update_fields=["lesson_hours", "updated_at"])
        cohort.seminar_hours = hours
        cohort.save(update_fields=["seminar_hours", "updated_at"])
    finally:
        with connection.cursor() as cursor:
            cursor.execute("SELECT set_config('app.language_cohort_hours_fix', '', true)")


def _seminar_lesson_hours(offering) -> int:
    Lesson = _model("registrar", "Lesson")
    total = Lesson.objects.filter(offering=offering, kind="seminar").aggregate(total=Sum("hours"))["total"]
    return int(total or 0)


def _is_level_pair(offering, cohort) -> bool:
    """Qrup MƏHZ bu jurnalın səviyyə qrupudur (yanlış növ / başqa jurnal — rədd)."""
    settings = getattr(cohort.group, "settings", None) or {}
    return (
        cohort.offering_id == offering.pk
        and cohort.group_id == offering.group_id
        and cohort.period_id == offering.period_id
        and bool(settings.get("language_level_cohort"))
    )


def run(*, organization, actor, counts: Counter, batch: str, fixes=None, reason: str = "") -> str:
    batch = batch or new_batch()
    fixes = FIXES if fixes is None else fixes
    with transaction.atomic():
        for offering_id, cohort_id, old_hours, new_hours in fixes:
            offering, cohort = _locked(organization, offering_id, cohort_id)
            if offering is None or cohort is None:
                counts["skip_not_found"] += 1
                continue
            if not _is_level_pair(offering, cohort):
                counts["skip_wrong_kind"] += 1
                continue
            if cohort.lecture_hours or cohort.lab_hours:
                counts["skip_unexpected"] += 1
                continue
            if cohort.seminar_hours == new_hours and offering.lesson_hours == new_hours:
                counts["already"] += 1
                continue
            if cohort.seminar_hours != old_hours or offering.lesson_hours != old_hours:
                counts["skip_unexpected"] += 1
                continue
            if _seminar_lesson_hours(offering) > new_hours:
                counts["skip_lessons_over"] += 1
                continue
            _set_hours(offering, cohort, new_hours)
            counts["cohort_fixed"] += 1
            counts["offering_fixed"] += 1
            log_action(
                AuditAction.UPDATE,
                user=actor,
                organization=organization,
                reason=reason or REASON,
                resource_type=RESOURCE,
                resource_id=str(offering.pk),
                resource_repr="Səviyyə jurnalının saatı",
                old_values={"cohort_id": str(cohort.pk), "seminar_hours": old_hours, "lesson_hours": old_hours},
                new_values={"batch": batch, "seminar_hours": new_hours, "lesson_hours": new_hours},
            )
    return batch


def undo(*, organization, actor, counts: Counter, batch: str) -> None:
    AuditLog = _model("audit", "AuditLog")
    with transaction.atomic():
        for entry in AuditLog.objects.filter(
            organization=organization, resource_type=RESOURCE, new_values__batch=batch
        ):
            old, new = entry.old_values or {}, entry.new_values or {}
            offering, cohort = _locked(organization, entry.resource_id, old.get("cohort_id"))
            if offering is None or cohort is None:
                counts["undo_missing"] += 1
                continue
            if cohort.seminar_hours != new.get("seminar_hours") or offering.lesson_hours != new.get("lesson_hours"):
                counts["undo_changed_kept"] += 1
                continue
            _set_hours(offering, cohort, old["lesson_hours"])
            counts["undone"] += 1
            log_action(
                AuditAction.UPDATE,
                user=actor,
                organization=organization,
                reason=UNDO_REASON,
                resource_type=UNDO_RESOURCE,
                resource_id=entry.resource_id,
                resource_repr="Səviyyə jurnalı saatının geri qaytarılması",
                old_values={"batch": batch},
                new_values={"undone_batch": batch},
            )


__all__ = ["FIXES", "RESOURCE", "new_batch", "run", "undo"]
