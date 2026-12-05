"""MR-001175 (2026-12-05): Bilal Əlizadənin (8143) 2024/2025 və 2025/2026 tədris illərinin sillabusları siyahıdan çıxır.

Fəlsəfə kafedrasının laborantı: «sillabuslar hissəsində 2024/2025, 2025/2026 illərinin sillabusları qalıb — siyahıdan
çıxarın». Laborantın (geniş əhatə) «Sillabuslar» siyahısı il süzgəcsiz bütün illəri göstərir; müəllim süzgəci
``author`` VƏ YA ``offering.instructor`` ilədir (``accounts.views.syllabus.list_attribution.teacher_filter``).

Dosye SİLİNMİR — yalnız ``is_active=False`` (``syllabus.services.queries.list_syllabi`` passiv dosyeni göstərmir);
versiyalar, bölmələr, təsdiq tarixçəsi qalır. Seçim id ilə deyil, DATA ilədir: təşkilat + müəllim (müəllif və ya
açılışın müəllimi) + dövrün tədris ili (``AcademicPeriod.format_year`` — «2024-2025» kimi yazılış da tutulur).

Köhnə jurnalları QIRMAMAQ üçün (sillabusun yeganə «oxucusu» aktiv jurnaldır: passiv dosye jurnalın sillabus
axtarışından düşür və ``require_approved_syllabus`` siyasətində jurnal KİLİDLƏNİR) dosye aşağıdakı hallarda QALIR və
yalnız sayılır:

* hər hansı AKTİV açılış (eyni fənn) onu müəllim axtarışında (``syllabus_for_offering_obj``) və ya tələbə axtarışında
  (``student_syllabus_map``) seçir → ``kept_active_journal``;
* AKTİV açılışa paylaşılıb (``SyllabusShare``) → ``kept_shared_journal``;
* başqa aktiv dosye onu bağlı mənbə kimi işlədir (``reused_from``) → ``kept_reuse_source``.

Passiv açılışa bağlı və aktiv jurnala paylaşılmayan dosye siyahıda onsuz da görünmür (``_hidden_journal_q``) —
toxunulmur (``skipped_hidden_journal``). Hər qaçışın ``batch`` id-si var; ``undo`` yalnız həmin qaçışın söndürdüyünü
geri açır.
"""

from __future__ import annotations

import secrets
from collections import Counter

from django.apps import apps as django_apps
from django.contrib.auth import get_user_model
from django.db.models import Q
from django.utils import timezone

from core.audit import log_action
from core.constants import AuditAction

RETIRED = "registrar.old_syllabi_retire_2026_12_05.retired"
REASON = "MR-001175: müəllimin 2024/2025 və 2025/2026 tədris illərinin sillabusları siyahıdan çıxarıldı (passiv)"
UNDO_REASON = "MR-001175: siyahıdan çıxarılmış köhnə illərin sillabusları geri açıldı"

TEACHER_ID = 8143  # Bilal Əlizadə (Fəlsəfə kafedrası)
YEARS = ("2024/2025", "2025/2026")


def _model(app: str, name: str):
    return django_apps.get_model(app, name)


def new_batch() -> str:
    return f"sylold-{timezone.localtime():%Y%m%d-%H%M%S}-{secrets.token_hex(2)}"


def _resolved_by_active_journals(organization, subject_id) -> set:
    """Fənnin AKTİV açılışlarının (müəllim + tələbə axtarışı) hazırda seçdiyi dosyelərin id-ləri."""
    from apps.syllabus import public as syllabus_public

    offerings = list(
        _model("registrar", "CourseOffering")
        .objects.filter(organization=organization, subject_id=subject_id, is_active=True)
        .select_related("organization")
    )
    chosen = set(syllabus_public.student_syllabus_map(organization, offerings).values())
    for offering in offerings:
        syllabus = syllabus_public.syllabus_for_offering_obj(offering)
        if syllabus is not None:
            chosen.add(syllabus.pk)
    return chosen


def _keep_reason(organization, syllabus, resolved: dict) -> str:
    Syllabus, Share = _model("syllabus", "Syllabus"), _model("syllabus", "SyllabusShare")
    if syllabus.offering_id and not syllabus.offering.is_active:
        if not Share.objects.filter(syllabus=syllabus, offering__is_active=True).exists():
            return "skipped_hidden_journal"
    if syllabus.subject_id not in resolved:
        resolved[syllabus.subject_id] = _resolved_by_active_journals(organization, syllabus.subject_id)
    if syllabus.pk in resolved[syllabus.subject_id]:
        return "kept_active_journal"
    if Share.objects.filter(syllabus=syllabus, offering__is_active=True).exists():
        return "kept_shared_journal"
    if Syllabus.objects.filter(organization=organization, reused_from=syllabus, is_active=True).exists():
        return "kept_reuse_source"
    return ""


def run(*, organization, actor, counts: Counter, batch: str, teacher_id=None, years=None) -> str:
    batch = batch or new_batch()
    teacher_id = teacher_id or TEACHER_ID
    wanted = set(years or YEARS)
    if not get_user_model().objects.filter(pk=teacher_id).exists():
        counts["teacher_missing"] += 1
        return batch
    AcademicPeriod, Syllabus = _model("organizations", "AcademicPeriod"), _model("syllabus", "Syllabus")
    candidates = (
        Syllabus.objects.select_for_update(of=("self",))
        .filter(organization=organization, period__isnull=False)
        .filter(Q(author_id=teacher_id) | Q(offering__instructor_id=teacher_id))
        .select_related("period", "offering", "approved_version")
        .order_by("pk")
    )
    resolved: dict = {}
    for syllabus in candidates:
        if AcademicPeriod.format_year(syllabus.period.academic_year) not in wanted:
            continue
        counts["matched"] += 1
        if not syllabus.is_active:
            counts["already_retired"] += 1
            continue
        keep = _keep_reason(organization, syllabus, resolved)
        if keep:
            counts[keep] += 1
            continue
        Syllabus.objects.filter(pk=syllabus.pk).update(is_active=False, updated_at=timezone.now())
        approved = syllabus.approved_version is not None and syllabus.approved_version.status == "approved"
        counts["syllabi_retired"] += 1
        counts["retired_approved" if approved else "retired_unapproved"] += 1
        log_action(
            AuditAction.UPDATE,
            user=actor,
            organization=organization,
            obj=syllabus,
            old_values={"is_active": True},
            new_values={
                "is_active": False,
                "batch": batch,
                "academic_year": AcademicPeriod.format_year(syllabus.period.academic_year),
                "teacher": teacher_id,
            },
            reason=REASON,
            resource_type=RETIRED,
            resource_id=str(syllabus.pk),
        )
    if not counts["syllabi_retired"]:
        counts["nothing_to_retire"] += 1
    return batch


def undo(*, organization, actor, counts: Counter, batch: str) -> None:
    Syllabus, AuditLog = _model("syllabus", "Syllabus"), _model("audit", "AuditLog")
    rows = AuditLog.objects.filter(organization=organization, resource_type=RETIRED, new_values__batch=batch)
    for entry in rows.order_by("created_at"):
        counts["undo_rows"] += 1
        syllabus = (
            Syllabus.objects.select_for_update(of=("self",))
            .filter(organization=organization, pk=entry.resource_id)
            .first()
        )
        if syllabus is None:
            counts["undo_syllabus_missing"] += 1
            continue
        if syllabus.is_active:
            counts["undo_already"] += 1
            continue
        Syllabus.objects.filter(pk=syllabus.pk).update(is_active=True, updated_at=timezone.now())
        log_action(
            AuditAction.UPDATE,
            user=actor,
            organization=organization,
            obj=syllabus,
            old_values={"is_active": False, "batch": batch},
            new_values={"is_active": True, "undo_of": str(entry.pk)},
            reason=UNDO_REASON,
            resource_type=f"{RETIRED}.undo",
            resource_id=str(syllabus.pk),
        )
        counts["undo_syllabi_reactivated"] += 1
    if not counts["undo_rows"]:
        counts["undo_batch_unknown"] += 1


__all__ = ["RETIRED", "TEACHER_ID", "YEARS", "new_batch", "run", "undo"]
