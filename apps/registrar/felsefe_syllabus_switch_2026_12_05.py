"""MR-001175 davamı (2026-12-05): Bilal Əlizadənin «Fəlsəfə» (Psixologiya) jurnalları 2026/2027 sillabusuna keçir.

Sahib: «qrupları yeni fəlsəfə sillabusuna keçir». 2025/2026 «Fəlsəfə» dosyesi (``OLD_ID``) öz jurnalında və 8 qrupun
(2031, 206/5 QX, 206/5OT, 434 R, 505/4G, 505/4MB, 535 T, 934 BM) jurnalında PAYLAŞIM (``SyllabusShare``) kimi
işləyir; laborant onu siyahıdan çıxarmağı istəyib. Yeni dosye — eyni müəllim + eyni fənn, 2026/2027 (``NEW_ID``).

Hamısı və ya heç biri (paylaşım qaydaları ``apps.syllabus.services.sharing``):

* hər hədəf jurnal (köhnə dosyenin öz AKTİV açılışı + ona paylaşılan AKTİV açılışlar) yeni dosyenin SEMESTRİNDƏ
  olmalıdır (``effective_shares``: paylaşılan dosyenin dövrü = jurnalın dövrü), müəllimi yeni dosyenin sahibi
  olmalıdır, plan saatı yeni dosyenin saatından fərqli olmamalıdır (qayda 3a);
* bir hədəf belə uyğun gəlmirsə HEÇ NƏ yazılmır — səbəb sayılır (``skipped_*``) və ``blocked=1``;
* uyğundursa: köhnə dosye passiv olur (silinmir), paylaşım sətirləri yeni dosyeyə çəkilir, köhnə dosyenin öz
  jurnalına yeni dosye paylaşılır; sonra HƏR jurnalın müəllim və tələbə axtarışı yeni dosyeni seçməlidir, yoxsa
  bütün tranzaksiya geri qaytarılır (``verify_failed``).

Dry-run həm də diaqnoz verir: hədəflərin tədris ili (``target_old_year`` / ``target_new_year`` / ``target_other_year``),
cari semestrdə olub-olmadığı, 2026-09-01-dən sonra dərsi olan jurnal sayı (``target_lessons_this_autumn``). Hər qaçışın ``batch`` id-si var; ``undo`` yalnız həmin qaçışı geri qaytarır.
"""

from __future__ import annotations

import datetime
import secrets
from collections import Counter

from django.apps import apps as django_apps
from django.utils import timezone

from core.audit import log_action
from core.constants import AuditAction

RESOURCE = "registrar.felsefe_syllabus_switch_2026_12_05"
REASON = "MR-001175: Fəlsəfə jurnalları 2026/2027 sillabusuna keçirildi, 2025/2026 sillabusu siyahıdan çıxdı"
UNDO_REASON = "MR-001175: Fəlsəfə sillabus keçidinin geri qaytarılması"

TEACHER_ID = 8143  # Bilal Əlizadə (Fəlsəfə kafedrası)
OLD_ID = "145694cc-b827-4c24-a2cd-ffd9d454d5bd"  # Fəlsəfə · Psixologiya · 2025/2026 Payız
NEW_ID = "211ffd2c-7e01-4ef9-8ee0-a18f5791361b"  # Fəlsəfə · Psixologiya · 2026/2027 Payız
OLD_YEAR, NEW_YEAR = "2025/2026", "2026/2027"
LESSONS_SINCE = datetime.date(2026, 9, 1)
_HOUR_KINDS = ("lecture", "seminar", "lab")


class VerifyFailed(RuntimeError):
    """Yazıdan sonra jurnal yeni dosyeni seçmir — çağıran tranzaksiyası geri qaytarılır."""


def _model(app: str, name: str):
    return django_apps.get_model(app, name)


def new_batch() -> str:
    return f"sylsw-{timezone.localtime():%Y%m%d-%H%M%S}-{secrets.token_hex(2)}"


def _year(period) -> str:
    return _model("organizations", "AcademicPeriod").format_year(period.academic_year) if period else ""


def _hours(value) -> dict:
    hours = {}
    for kind in _HOUR_KINDS:
        try:
            number = int((value or {}).get(kind) or 0)
        except (AttributeError, TypeError, ValueError):
            number = 0
        if number > 0:
            hours[kind] = number
    return hours


def _syllabus_hours(syllabus) -> dict:
    """Yeni dosyenin saatı — kafedranın düzəlişi → qüvvədə olan versiya → öz jurnalının plan saatı."""
    from .plan_hours import plan_hours_for_offering

    override = _hours(syllabus.plan_hours_override if isinstance(syllabus.plan_hours_override, dict) else {})
    if override:
        return override
    version = syllabus.approved_version if syllabus.approved_version_id else None
    from_version = _hours(getattr(version, "plan_hours", None)) if version is not None else {}
    return from_version or _hours(plan_hours_for_offering(syllabus.offering))


def _owners(syllabus) -> set:
    return {syllabus.author_id, syllabus.offering.instructor_id if syllabus.offering_id else None} - {None}


def _load(organization, pk):
    return (
        _model("syllabus", "Syllabus")
        .objects.select_for_update(of=("self",))
        .select_related("period", "offering", "offering__period", "approved_version", "subject")
        .filter(organization=organization, pk=pk)
        .first()
    )


def _guard(old, new, teacher_id) -> str:
    if old is None or new is None:
        return "guard_missing"
    if old.subject_id != new.subject_id:
        return "guard_subject_differs"
    if teacher_id not in _owners(old) or teacher_id not in _owners(new):
        return "guard_other_teacher"
    if _year(old.period) != OLD_YEAR or _year(new.period) != NEW_YEAR:
        return "guard_years"
    if not new.is_active or new.reused_from_id or not new.offering_id or not new.period_id:
        return "guard_new_not_root"
    if new.offering.period_id != new.period_id or not new.offering.is_active:
        return "guard_new_offering"
    version = new.approved_version if new.approved_version_id else None
    if version is None or version.status != "approved":
        return "guard_new_not_approved"
    return ""


def _targets(organization, old) -> list:
    """``(açılış, paylaşım sətri | None)`` — köhnə dosyeni işlədən jurnallar (öz + paylaşılanlar)."""
    Offering, Share = _model("registrar", "CourseOffering"), _model("syllabus", "SyllabusShare")
    rows = []
    if old.offering_id:
        rows.append((Offering.objects.select_related("period", "organization").get(pk=old.offering_id), None))
    shares = (
        Share.objects.select_for_update(of=("self",))
        .select_related("offering", "offering__period", "offering__organization")
        .filter(organization=organization, syllabus=old)
        .order_by("created_at")
    )
    rows.extend((share.offering, share) for share in shares)
    return rows


def _diagnose(offering, new, counts) -> None:
    year = _year(offering.period)
    counts[
        "target_old_year" if year == OLD_YEAR else "target_new_year" if year == NEW_YEAR else "target_other_year"
    ] += 1
    if offering.period is not None and offering.period.is_current:
        counts["target_period_current"] += 1
    if offering.period_id == new.period_id:
        counts["target_same_period_as_new"] += 1
    if _model("registrar", "Lesson").objects.filter(offering=offering, date__gte=LESSONS_SINCE).exists():
        counts["target_lessons_this_autumn"] += 1
    if offering.period_id != new.period_id:
        twin = _model("registrar", "CourseOffering").objects.filter(
            organization_id=offering.organization_id,
            subject_id=offering.subject_id,
            group_id=offering.group_id,
            period_id=new.period_id,
        )
        if twin.exists():
            counts["target_twin_in_new_period"] += 1
            if twin.filter(is_active=True).exists():
                counts["target_active_twin_in_new_period"] += 1


def _blocker(offering, new, new_hours) -> str:
    from .plan_hours import plan_hours_for_offering

    if offering.period_id != new.period_id:
        return "skipped_period_mismatch"
    if offering.instructor_id not in _owners(new):
        return "skipped_other_teacher"
    if offering.pk == new.offering_id:
        return "skipped_is_new_own"
    target = _hours(plan_hours_for_offering(offering))
    if target and new_hours and target != new_hours:
        return "skipped_hours_differ"
    return ""


def _log(*, actor, organization, obj_id, kind, old, new, batch):
    log_action(
        AuditAction.UPDATE,
        user=actor,
        organization=organization,
        reason=REASON,
        resource_type=RESOURCE,
        resource_id=str(obj_id),
        resource_repr=f"Fəlsəfə sillabus keçidi — {kind}",
        old_values=old,
        new_values={**new, "batch": batch, "kind": kind},
    )


def _verify(organization, offerings, new_pk) -> None:
    from apps.syllabus.public import student_syllabus_map, syllabus_for_offering

    students = student_syllabus_map(organization, offerings)
    for offering in offerings:
        teacher_view = syllabus_for_offering(
            organization=organization,
            offering_id=offering.pk,
            subject_id=offering.subject_id,
            period_id=offering.period_id,
            instructor_id=offering.instructor_id,
        )
        if teacher_view is None or teacher_view.pk != new_pk or students.get(offering.pk) != new_pk:
            raise VerifyFailed("verify_failed")


def run(*, organization, actor, counts: Counter, batch: str, teacher_id=None, old_id=None, new_id=None) -> str:
    """Yazı olubsa qaçışın ``batch`` id-si, yoxsa ``""`` (dry-run/apply eyni sayları verir)."""
    batch = batch or new_batch()
    teacher_id = teacher_id or TEACHER_ID
    Syllabus, Share = _model("syllabus", "Syllabus"), _model("syllabus", "SyllabusShare")
    old, new = _load(organization, old_id or OLD_ID), _load(organization, new_id or NEW_ID)
    guard = _guard(old, new, teacher_id)
    if guard:
        counts[guard] += 1
        return ""
    if not old.is_active:
        counts["already_switched"] += 1
        return ""
    new_hours = _syllabus_hours(new)
    plan, blockers = [], Counter()
    for offering, share in _targets(organization, old):
        if not offering.is_active:
            counts["target_inactive"] += 1
            continue
        counts["targets"] += 1
        _diagnose(offering, new, counts)
        reason = _blocker(offering, new, new_hours)
        if reason:
            blockers[reason] += 1
            continue
        plan.append((offering, share))
    if blockers:
        counts.update(blockers)
        counts["blocked"] += 1
        return ""
    if not plan:
        counts["nothing_to_switch"] += 1
        return ""

    Syllabus.objects.filter(pk=old.pk).update(is_active=False, updated_at=timezone.now())
    _log(
        actor=actor,
        organization=organization,
        obj_id=old.pk,
        kind="retire",
        old={"is_active": True},
        new={"is_active": False},
        batch=batch,
    )
    counts["old_retired"] += 1
    for offering, share in plan:
        if share is not None:
            Share.objects.filter(pk=share.pk).update(syllabus_id=new.pk, updated_at=timezone.now())
            _log(
                actor=actor,
                organization=organization,
                obj_id=share.pk,
                kind="share_moved",
                old={"syllabus": str(old.pk), "offering": str(offering.pk)},
                new={"syllabus": str(new.pk), "offering": str(offering.pk)},
                batch=batch,
            )
            counts["shares_moved"] += 1
            continue
        row = Share.objects.create(
            organization=organization, syllabus=new, offering=offering, source="teacher", created_by=actor
        )
        _log(
            actor=actor,
            organization=organization,
            obj_id=row.pk,
            kind="share_created",
            old={},
            new={"syllabus": str(new.pk), "offering": str(offering.pk)},
            batch=batch,
        )
        counts["own_journal_linked"] += 1
    _verify(organization, [offering for offering, _share in plan], new.pk)
    counts["journals_verified"] += len(plan)
    return batch


def undo(*, organization, actor, counts: Counter, batch: str) -> None:
    Syllabus, Share = _model("syllabus", "Syllabus"), _model("syllabus", "SyllabusShare")
    entries = _model("audit", "AuditLog").objects.filter(
        organization=organization, resource_type=RESOURCE, new_values__batch=batch
    )
    for entry in entries.order_by("-created_at"):
        counts["undo_rows"] += 1
        kind = (entry.new_values or {}).get("kind")
        if kind == "share_created":
            counts["undo_share_deleted"] += Share.objects.filter(
                organization=organization, pk=entry.resource_id
            ).delete()[0]
        elif kind == "share_moved":
            counts["undo_share_restored"] += Share.objects.filter(
                organization=organization, pk=entry.resource_id
            ).update(syllabus_id=entry.old_values["syllabus"], updated_at=timezone.now())
        elif kind == "retire":
            counts["undo_old_reactivated"] += Syllabus.objects.filter(
                organization=organization, pk=entry.resource_id
            ).update(is_active=True, updated_at=timezone.now())
        log_action(
            AuditAction.UPDATE,
            user=actor,
            organization=organization,
            reason=UNDO_REASON,
            resource_type=f"{RESOURCE}.undo",
            resource_id=entry.resource_id,
            resource_repr="Fəlsəfə sillabus keçidinin geri qaytarılması",
            old_values={"batch": batch, "kind": kind},
            new_values={"undo_of": str(entry.pk)},
        )
    if not counts["undo_rows"]:
        counts["undo_batch_unknown"] += 1


__all__ = ["NEW_ID", "OLD_ID", "RESOURCE", "TEACHER_ID", "VerifyFailed", "new_batch", "run", "undo"]
