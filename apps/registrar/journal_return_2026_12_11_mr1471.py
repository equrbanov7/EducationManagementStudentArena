"""MR-001471 (2026-12-11): 136 Si-2 tələbəsi 136 Sİ ing jurnalından öz qrupunun jurnalına qaytarılır.

Müəllim (hər iki jurnalın sahibi): tələbə 136 Si-2-də oxuyur, səhvən 136 Sİ ing jurnalındadır — oradan çıxarılıb
136 Si-2 jurnalına daxil edilsin, ing jurnalındakı q/b-lər ona sayılmasın. Tələbənin reyestr qrupu artıq 136 Si-2-dir,
amma 11.11-də qeydiyyatı Si-2 jurnalından ing jurnalına «köçürmə» zənciri ilə keçib (Si-2 sətri ``dropped`` +
``superseded_by``). Veb yolu yoxdur: «Tələbəni bərpa et» köçürülmüş sətri qaytarmır, «Alt qrupdan əlavə» öz qrupunu
təklif etmir.

Qayda (sabit id-lər, bir tələbə):

* hədəf (Si-2 jurnalı) — ``dropped`` + ``superseded_by = mənbə`` olmalıdır → ``enrolled``, ``superseded_by`` boş
  (köhnə xanaları / balları yerində qalır);
* mənbə (ing jurnalı) — ``enrolled`` olmalıdır → ``dropped``; hədəfə BAĞLANMIR, yəni ing jurnalındakı q/b-lər
  «əvvəlki jurnal» kimi Si-2-yə gəlmir (xanalar SİLİNMİR);
* hər iki sətrin ``absence_hours`` sayğacı yenidən hesablanır; vəziyyət gözləniləndən fərqlidirsə heç nə yazılmır.

``undo`` — yalnız həmin ``batch``-ı geri qaytarır (vəziyyət sonradan dəyişibsə ``undo_skip_changed``).
"""

from __future__ import annotations

import secrets
from collections import Counter

from django.apps import apps as django_apps
from django.utils import timezone

from core.audit import log_action
from core.constants import AuditAction

STUDENT_ID = 11042
SOURCE_ENROLLMENT = "b2aa840e-60bf-42e0-8766-5a5bd25f135b"  # 136 Sİ ing jurnalı (aktiv, səhv)
TARGET_ENROLLMENT = "e124bdc0-96d1-4afe-9e19-5cf6b1f0f36d"  # 136 Si-2 jurnalı (köçürülmüş)
SOURCE_NAME = "136 Sİ ing"
TARGET_NAME = "136 Si-2"
RESOURCE = "registrar.journal_return_20261211_mr1471"
REASON = "MR-001471: tələbə 136 Sİ ing jurnalından öz qrupunun (136 Si-2) jurnalına qaytarıldı (müəllimin müraciəti)"
UNDO_REASON = "MR-001471: jurnala qaytarmanın geri alınması"
BATCH_PREFIX = "jret"


def _enrollment_model():
    return django_apps.get_model("registrar", "Enrollment")


def new_batch() -> str:
    return f"{BATCH_PREFIX}-{timezone.localtime():%Y%m%d-%H%M%S}-{secrets.token_hex(2)}"


def _name(enrollment) -> str:
    group = enrollment.offering.group
    return " ".join(str(group.name).split()) if group is not None else ""


def _locked(organization):
    Enrollment = _enrollment_model()
    rows = {
        str(row.pk): row
        for row in Enrollment.objects.select_for_update(of=("self",))
        .select_related("offering__group")
        .filter(organization=organization, pk__in=[SOURCE_ENROLLMENT, TARGET_ENROLLMENT])
    }
    return rows.get(SOURCE_ENROLLMENT), rows.get(TARGET_ENROLLMENT)


def _pair_ok(source, target) -> bool:
    return (
        source is not None
        and target is not None
        and source.student_id == STUDENT_ID
        and target.student_id == STUDENT_ID
        and _name(source) == SOURCE_NAME
        and _name(target) == TARGET_NAME
        and source.offering.subject_id == target.offering.subject_id
        and source.offering.period_id == target.offering.period_id
    )


def run(*, organization, actor, counts: Counter, batch: str = "") -> str:
    from .gradebook_marks import recompute_absence_hours_many

    Enrollment = _enrollment_model()
    batch = batch or new_batch()
    source, target = _locked(organization)
    if not _pair_ok(source, target):
        counts["pair_mismatch"] += 1
        return batch
    if target.status == Enrollment.Status.ENROLLED and source.status == Enrollment.Status.DROPPED:
        counts["already_returned"] += 1
        return batch
    if (
        source.status != Enrollment.Status.ENROLLED
        or target.status != Enrollment.Status.DROPPED
        or str(target.superseded_by_id) != SOURCE_ENROLLMENT
    ):
        counts["state_changed_skipped"] += 1
        return batch
    now = timezone.now()
    Enrollment.objects.filter(pk=target.pk).update(
        status=Enrollment.Status.ENROLLED, superseded_by=None, updated_at=now
    )
    Enrollment.objects.filter(pk=source.pk).update(status=Enrollment.Status.DROPPED, updated_at=now)
    recompute_absence_hours_many(list(Enrollment.objects.filter(pk__in=[source.pk, target.pk])))
    counts["returned"] += 1
    log_action(
        AuditAction.UPDATE,
        user=actor,
        organization=organization,
        reason=REASON,
        resource_type=RESOURCE,
        resource_id=TARGET_ENROLLMENT,
        resource_repr="Tələbə öz qrupunun jurnalına qaytarıldı",
        old_values={"source": SOURCE_ENROLLMENT, "target": TARGET_ENROLLMENT},
        new_values={"batch": batch, "returned": 1},
    )
    return batch


def undo(*, organization, actor, counts: Counter, batch: str) -> None:
    from .gradebook_marks import recompute_absence_hours_many

    AuditLog = django_apps.get_model("audit", "AuditLog")
    Enrollment = _enrollment_model()
    if not AuditLog.objects.filter(organization=organization, resource_type=RESOURCE, new_values__batch=batch).exists():
        counts["undo_batch_unknown"] += 1
        return
    source, target = _locked(organization)
    if (
        not _pair_ok(source, target)
        or source.status != Enrollment.Status.DROPPED
        or source.superseded_by_id is not None
        or target.status != Enrollment.Status.ENROLLED
    ):
        counts["undo_skip_changed"] += 1
        return
    now = timezone.now()
    Enrollment.objects.filter(pk=source.pk).update(status=Enrollment.Status.ENROLLED, updated_at=now)
    Enrollment.objects.filter(pk=target.pk).update(
        status=Enrollment.Status.DROPPED, superseded_by_id=source.pk, updated_at=now
    )
    recompute_absence_hours_many(list(Enrollment.objects.filter(pk__in=[source.pk, target.pk])))
    counts["undo_reverted"] += 1
    log_action(
        AuditAction.UPDATE,
        user=actor,
        organization=organization,
        reason=UNDO_REASON,
        resource_type=f"{RESOURCE}.undo",
        resource_id=TARGET_ENROLLMENT,
        resource_repr="Jurnala qaytarma geri alındı",
        old_values={"batch": batch},
    )


__all__ = ["SOURCE_ENROLLMENT", "STUDENT_ID", "TARGET_ENROLLMENT", "new_batch", "run", "undo"]
