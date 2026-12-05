"""Bölünmüş jurnalda (``JournalShare``) tələbəni bir müəllimin payından digərinin payına KÖÇÜRMƏ — təkrar istifadə nüvəsi.

Hər konkret müraciət yalnız sabitlər faylı yazır (açılış id-si + ``(qeydiyyat prefiksi, haradan, haraya)`` siyahısı,
məs. :mod:`.share_students_move_2026_12_05`); DB işi əmrin ``relocate_twin_enrollment.run_plan`` gövdəsindədir.

Qaydalar (hər şey kilid altında yoxlanır; bir şərt pozulsa HEÇ NƏ yazılmır — ``blocked``):

* açılış təşkilatda var, aktivdir (verilibsə fənn adında ``subject_mark`` var);
* hər iki müəllimin bu açılışda AKTİV payı var və onlar fərqli müəllimlərdir;
* hər iki payın dərs növləri (``kinds``) eynidir — köçürmə tələbənin hansı dərslərdə kimdə olduğunu dəyişməməlidir;
* MƏNBƏ pay sətir-məhduddur (boş siyahı = «bütün tələbələr» — oradan bir tələbəni çıxarmaq mənasızdır);
* mənbə köçürmədən sonra BOŞ qalmamalıdır (boş = «hamısı» olardı və müəllim birdən bütün jurnalı görərdi);
* qeydiyyat (id prefiksi ilə, açılışın ``enrolled`` sətirləri arasında) DƏQİQ bir sətrə uyğun gəlir;
* tələbə mənbədən çıxır; HƏDƏF sətir-məhduddursa ora əlavə olunur (hədəf boşdursa = «hamısı», əlavə lazım deyil) —
  tələbə heç vaxt paysız qalmır;
* artıq köçürülmüş (mənbədə yox, hədəfdə var) sətir sayılır, toxunulmur (idempotent); nə mənbədə, nə hədəfdə olmayan
  sətir gözlənilməz vəziyyətdir — blok. Jurnal xanalarına / qeydiyyata toxunulmur.

``undo`` — yalnız həmin ``batch``-ın köçürdüyü sətirləri əvvəlki yerinə qaytarır (mənbəyə əlavə; hədəfə bu əmr
əlavə etmişdisə oradan çıxarır).
"""

from __future__ import annotations

import secrets
from collections import Counter

from django.apps import apps as django_apps
from django.utils import timezone

from core.audit import log_action
from core.constants import AuditAction

BATCH_PREFIX = "shmove"


def _model(name: str, app: str = "registrar"):
    return django_apps.get_model(app, name)


def new_batch() -> str:
    return f"{BATCH_PREFIX}-{timezone.localtime():%Y%m%d-%H%M%S}-{secrets.token_hex(2)}"


def _match(roster, prefix):
    matches = [pk for pk in roster if str(pk).startswith(str(prefix).lower())]
    return matches[0] if len(matches) == 1 else None


def _offering(organization, offering_id, subject_mark: str, counts: Counter):
    offering = (
        _model("CourseOffering")
        .objects.select_for_update(of=("self",))
        .filter(organization=organization, pk=offering_id)
        .select_related("subject")
        .first()
    )
    if offering is None:
        counts["offering_missing"] += 1
        return None
    if not offering.is_active or (subject_mark and subject_mark not in str(offering.subject.name).casefold()):
        counts["offering_invalid"] += 1
        return None
    return offering


def _plan(organization, offering, moves, counts: Counter):
    """``[(mənbə_pay, hədəf_pay, qeydiyyat_id, hədəfə_əlavə)]`` və ya ``None`` (blok)."""
    JournalShare = _model("JournalShare")
    Enrollment = _model("Enrollment")
    shares = {
        share.teacher_id: share
        for share in JournalShare.objects.select_for_update().filter(
            organization=organization, offering=offering, is_active=True
        )
    }
    members = {teacher_id: set(share.enrollments.values_list("pk", flat=True)) for teacher_id, share in shares.items()}
    roster = set(
        Enrollment.objects.filter(offering=offering, status=Enrollment.Status.ENROLLED).values_list("pk", flat=True)
    )
    plan = []
    for prefix, source_teacher, target_teacher in moves:
        source, target = shares.get(source_teacher), shares.get(target_teacher)
        if source is None or target is None:
            counts["share_missing"] += 1
            return None
        if source_teacher == target_teacher:
            counts["move_invalid"] += 1
            return None
        if sorted(source.kinds or []) != sorted(target.kinds or []):
            counts["kinds_mismatch"] += 1
            return None
        if not members[source_teacher]:
            counts["source_all_students"] += 1
            return None
        enrollment_id = _match(roster, prefix)
        if enrollment_id is None:
            counts["enrollment_not_found"] += 1
            return None
        target_all = not members[target_teacher]
        in_target = target_all or enrollment_id in members[target_teacher]
        if enrollment_id not in members[source_teacher]:
            if in_target:
                counts["already_moved"] += 1
                continue
            counts["not_in_source"] += 1
            return None
        members[source_teacher].discard(enrollment_id)
        if not members[source_teacher]:
            counts["source_would_empty"] += 1
            return None
        add = not in_target
        if add:
            members[target_teacher].add(enrollment_id)
        plan.append((source, target, enrollment_id, add))
    return plan


def run(
    *,
    organization,
    actor,
    counts: Counter,
    batch: str,
    offering_id,
    moves,
    resource: str,
    reason: str,
    subject_mark: str = "",
) -> str:
    batch = batch or new_batch()
    offering = _offering(organization, offering_id, subject_mark, counts)
    if offering is None:
        return batch
    plan = _plan(organization, offering, moves, counts)
    if plan is None:
        counts["blocked"] += 1
        return batch
    if not plan:
        counts["nothing_to_move"] += 1
        return batch
    for source, target, enrollment_id, add in plan:
        source.enrollments.remove(enrollment_id)
        counts["students_moved"] += 1
        if add:
            target.enrollments.add(enrollment_id)
            counts["target_rows_added"] += 1
        else:
            counts["target_already_listed"] += 1
        log_action(
            AuditAction.UPDATE,
            user=actor,
            organization=organization,
            reason=reason,
            resource_type=resource,
            resource_id=str(source.pk),
            resource_repr="Tələbə bölünmüş jurnalda bir müəllimin payından digərinə köçürüldü",
            old_values={"enrollment": str(enrollment_id), "source": str(source.pk), "target": str(target.pk)},
            new_values={"batch": batch, "offering": str(offering.pk), "added_to_target": add},
        )
    return batch


def undo(*, organization, actor, counts: Counter, batch: str, resource: str, reason: str) -> None:
    AuditLog = _model("AuditLog", "audit")
    JournalShare = _model("JournalShare")
    rows = AuditLog.objects.filter(organization=organization, resource_type=resource, new_values__batch=batch)
    for row in rows.order_by("-created_at"):
        counts["undo_rows"] += 1
        old, new = row.old_values or {}, row.new_values or {}
        enrollment_id = old.get("enrollment")
        source = JournalShare.objects.select_for_update().filter(pk=old.get("source")).first()
        target = JournalShare.objects.select_for_update().filter(pk=old.get("target")).first()
        if source is None or target is None or not enrollment_id:
            counts["undo_share_missing"] += 1
            continue
        source.enrollments.add(enrollment_id)
        counts["undo_students_restored"] += 1
        removed = False
        if new.get("added_to_target"):
            remaining = target.enrollments.exclude(pk=enrollment_id)
            if remaining.exists():
                target.enrollments.remove(enrollment_id)
                removed = True
                counts["undo_target_rows_removed"] += 1
            else:
                # Hədəf boş qalsa «bütün tələbələr» olardı — sətir qalır (tələbə iki payda, heç kim itmir).
                counts["undo_target_kept_nonempty"] += 1
        log_action(
            AuditAction.UPDATE,
            user=actor,
            organization=organization,
            reason=reason,
            resource_type=f"{resource}.undo",
            resource_id=str(source.pk),
            resource_repr="Köçürülmüş tələbə əvvəlki müəllimin payına qaytarıldı",
            old_values={"batch": batch, "enrollment": str(enrollment_id)},
            new_values={"source": str(source.pk), "target": str(target.pk), "removed_from_target": removed},
        )
    if not counts["undo_rows"]:
        counts["undo_batch_unknown"] += 1


__all__ = ["BATCH_PREFIX", "new_batch", "run", "undo"]
