"""İrina Abbaszadə «Müasir İKT» sillabusları (2026-12-06, ``fix_ikt_syllabi_20261206``).

2026-12-05-də payızın 5 jurnalı QKU-2006 → QKU-575-ə keçdi (``fix_ikt_subject_20261205``). Jurnal dosyesini
yalnız ÖZ fənni ilə axtarır (:func:`apps.syllabus.services.offerings.syllabus_for_offering`), dosyelər isə hələ
QKU-2006-dadır — jurnal «Sillabus yarat» göstərir. Bu modul həmin jurnallara bağlı / paylaşılan / İrinanın
açılışsız QKU-2006 dosyelərini QKU-575-ə çəkir (məzmun, versiya, müəllif toxunulmur) və gözləyən
(submitted / review) cari versiyanı sistem adından təsdiqləyir (:func:`workflow.auto_approve`).

İmtina hallarında (kod: :class:`Refused`) heç nə yazılmır:

* başqa fənnə keçmiş jurnala paylaşılıb;
* yenidən istifadə zəncirində yad dosye var;
* QKU-575-də eyni yer (fənn + dövr / müəllif) artıq tutulub.

Stdout-a yalnız saylar çıxır, açarlarda rəqəm yoxdur. ``undo`` yalnız fənni qaytarır, təsdiq qalır (auditdə görünür).
"""

from __future__ import annotations

import secrets
from collections import Counter
from typing import NamedTuple

from django.db.models import Q
from django.utils import timezone

from core.audit import log_action
from core.constants import AuditAction

from ..constants import SyllabusStatus
from ..models import Syllabus, SyllabusShare
from . import sharing, workflow
from .offerings import approved_version_for, syllabus_for_offering

RESOURCE = "syllabus.ikt_syllabi_20261206"
UNDO_RESOURCE = f"{RESOURCE}.undo"
REASON = "İrina Abbaszadə «Müasir İKT»: sillabuslar jurnalların rəsmi fənninə (QKU-575)"
PENDING = (SyllabusStatus.SUBMITTED.value, SyllabusStatus.REVIEW.value)


class Pin(NamedTuple):
    old_subject: str
    new_subject: str
    author: int
    journals: tuple  # İrinanın payız jurnalları (hamısı artıq QKU-575-də)
    extra_groups: tuple  # eyni dövrdə İrinanın QKU-575 jurnalı olan digər qruplar (adla)


PIN = Pin(
    old_subject="2e8efa62-703e-4819-a9b1-c3504612b5b4",
    new_subject="a36c765c-b1dc-46bd-ae55-9364edd30bb5",
    author=7864,
    journals=(
        "d01458df-b7f2-4277-aee1-549e5809ae4e",  # 036 P
        "7ca7b959-6bb7-4b4a-8e77-1410367f18b2",  # 3/336F1
        "45bbc4f6-0aa1-48ee-99eb-9fc425e8a3e6",  # 3/336F2
        "78a9f4eb-afa0-48ff-bae4-e7204b3ed31b",  # 336 F1
        "1d6986bb-4e05-4ecd-b4c9-e4114ed567e5",  # 336F2
    ),
    extra_groups=("036 P ing",),
)


#: 3/336F2-nin öz dosyesi heç vaxt olmayıb; eyni yük sətrindəki (az patok) 3/336F1-in təsdiqlənmiş dosyesi ona.
#: Ümumi ``carry_approved_syllabi_20261108`` iki az namizədi (036 P, 3/336F1) görüb «ambiguous» sayır.
SHARE = ("7ca7b959-6bb7-4b4a-8e77-1410367f18b2", "45bbc4f6-0aa1-48ee-99eb-9fc425e8a3e6")


class Refused(Exception):
    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def new_batch() -> str:
    return f"iktsyl-{timezone.localtime():%Y%m%d-%H%M%S}-{secrets.token_hex(2)}"


def _journals(organization, pin: Pin) -> list:
    from django.apps import apps

    Offering = apps.get_model("registrar", "CourseOffering")
    found = list(Offering.objects.filter(organization=organization, pk__in=pin.journals))
    if len(found) != len(pin.journals):
        raise Refused("journal_missing")
    periods = {offering.period_id for offering in found}
    found += list(
        Offering.objects.filter(
            organization=organization,
            subject_id=pin.new_subject,
            instructor_id=pin.author,
            period_id__in=periods,
            group__name__in=pin.extra_groups,
            is_active=True,
        )
    )
    return found


def _targets(organization, pin: Pin, journal_ids) -> list:
    """QKU-2006 dosyeləri: jurnala bağlı, jurnala paylaşılan, İrinanın açılışsız dosyesi + yenidən istifadə zənciri."""
    shared = SyllabusShare.objects.filter(organization=organization, offering_id__in=journal_ids).values("syllabus_id")
    base = Syllabus.objects.filter(organization=organization, subject_id=pin.old_subject, is_active=True)
    picked = {
        row.pk: row
        for row in base.filter(
            Q(offering_id__in=journal_ids) | Q(pk__in=shared) | Q(author_id=pin.author, offering__isnull=True)
        )
    }
    # Yenidən istifadə (``reused_from``) FK-sı (id, org, subject) — zəncir birlikdə köçür, yad dosye varsa rədd.
    queue = list(picked.values())
    while queue:
        row = queue.pop()
        linked = list(Syllabus.objects.filter(organization=organization, subject_id=pin.old_subject, reused_from=row))
        if row.reused_from_id:
            linked += list(Syllabus.objects.filter(pk=row.reused_from_id, subject_id=pin.old_subject))
        for other in linked:
            if other.pk in picked:
                continue
            mine = other.author_id == pin.author or str(other.offering_id or "") in {str(pk) for pk in journal_ids}
            if not mine:
                raise Refused("reuse_chain_foreign")
            picked[other.pk] = other
            queue.append(other)
    return list(picked.values())


def _check(organization, pin: Pin, rows, journal_ids, counts: Counter) -> None:
    ids = [row.pk for row in rows]
    foreign_shares = (
        SyllabusShare.objects.filter(organization=organization, syllabus_id__in=ids)
        .exclude(offering_id__in=journal_ids)
        .exclude(offering__subject_id=pin.new_subject)
        .count()
    )
    if foreign_shares:
        counts["shares_foreign_subject"] += foreign_shares
        raise Refused("shared_to_other_subject")
    for row in rows:
        if row.offering_id is None and row.period_id is not None:
            taken = Syllabus.objects.filter(
                organization=organization, subject_id=pin.new_subject, period_id=row.period_id, offering__isnull=True
            )
        elif row.offering_id is None:
            taken = Syllabus.objects.filter(
                organization=organization,
                subject_id=pin.new_subject,
                author_id=row.author_id,
                offering__isnull=True,
                period__isnull=True,
            )
        else:
            continue
        if taken.exists():
            counts["slot_taken"] += 1
            raise Refused("slot_taken")


def _status_counts(rows, counts: Counter, prefix: str) -> None:
    for row in rows:
        version = row.current_version
        counts[f"{prefix}_{version.status if version else 'none'}"] += 1
        counts[f"{prefix}_approved_present"] += int(approved_version_for(row, metadata_only=True) is not None)
        counts[f"{prefix}_bound" if row.offering_id else f"{prefix}_unbound"] += 1


def _journal_counts(organization, journals, counts: Counter) -> None:
    for offering in journals:
        found = syllabus_for_offering(
            organization=organization,
            offering_id=offering.pk,
            subject_id=offering.subject_id,
            period_id=offering.period_id,
            instructor_id=offering.instructor_id,
        )
        counts["journals_with_syllabus"] += int(found is not None)
        counts["journals_with_approved"] += int(approved_version_for(found, metadata_only=True) is not None)


def run(*, organization, actor, counts: Counter, pin: Pin | None = None) -> str:
    pin = pin or PIN
    batch = new_batch()
    journals = _journals(organization, pin)
    counts["journals"] += len(journals)
    if any(str(offering.subject_id) != pin.new_subject for offering in journals):
        raise Refused("journal_not_on_new_subject")
    journal_ids = [offering.pk for offering in journals]
    rows = _targets(organization, pin, journal_ids)
    if not rows:
        raise Refused("nothing_to_move")
    _status_counts(rows, counts, "before")
    _check(organization, pin, rows, journal_ids, counts)
    ids = [row.pk for row in rows]
    counts["syllabi_moved"] += Syllabus.objects.filter(pk__in=ids, subject_id=pin.old_subject).update(
        subject_id=pin.new_subject, updated_at=timezone.now()
    )
    approved = []
    for row in Syllabus.objects.filter(pk__in=ids).select_related("current_version"):
        version = row.current_version
        if version is not None and version.status in PENDING and approved_version_for(row) is None:
            workflow.auto_approve(version=version, notify=False)
            approved.append(str(version.pk))
            counts["versions_approved"] += 1
    _journal_counts(organization, journals, counts)
    log_action(
        AuditAction.UPDATE,
        user=actor,
        organization=organization,
        resource_type=RESOURCE,
        resource_id=batch,
        resource_repr="İrina Abbaszadə · Müasir İKT sillabusları → QKU-575",
        new_values={
            "batch": batch,
            "syllabi": [str(pk) for pk in ids],
            "approved_versions": approved,
            "old_subject": pin.old_subject,
            "new_subject": pin.new_subject,
        },
        reason=REASON,
    )
    return batch


def share_sibling(*, organization, actor, counts: Counter, pair: tuple = SHARE) -> str:
    """Mənbə jurnalın təsdiqlənmiş dosyesini boş qardaş jurnala paylaşır (``sharing.link_carry`` qaydaları 1–3)."""
    from django.apps import apps

    Offering = apps.get_model("registrar", "CourseOffering")
    source_offering = Offering.objects.filter(organization=organization, pk=pair[0]).first()
    target = Offering.objects.filter(organization=organization, pk=pair[1]).first()
    if source_offering is None or target is None:
        raise Refused("share_journal_missing")
    source = Syllabus.objects.filter(organization=organization, offering_id=source_offering.pk, is_active=True).first()
    if source is None or approved_version_for(source, metadata_only=True) is None:
        raise Refused("share_source_not_approved")
    code, row = sharing.link_carry(syllabus=source, offering=target, user=actor)
    counts[f"share_{code}"] += 1
    if row is None:
        raise Refused(f"share_{code}")
    batch = new_batch()
    found = syllabus_for_offering(
        organization=organization,
        offering_id=target.pk,
        subject_id=target.subject_id,
        period_id=target.period_id,
        instructor_id=target.instructor_id,
    )
    counts["target_has_approved"] += int(approved_version_for(found, metadata_only=True) is not None)
    log_action(
        AuditAction.UPDATE,
        user=actor,
        organization=organization,
        resource_type=RESOURCE,
        resource_id=batch,
        resource_repr="İrina Abbaszadə · Müasir İKT sillabusu 3/336F2-yə paylaşıldı",
        new_values={"batch": batch, "shares": [str(row.pk)]},
        reason=REASON,
    )
    return batch


def undo(*, organization, actor, counts: Counter, batch: str) -> None:
    from django.apps import apps

    AuditLog = apps.get_model("audit", "AuditLog")
    receipt = (
        AuditLog.objects.filter(organization=organization, resource_type=RESOURCE, resource_id=batch)
        .order_by("-created_at")
        .first()
    )
    if receipt is None:
        raise Refused("batch_unknown")
    if AuditLog.objects.filter(organization=organization, resource_type=UNDO_RESOURCE, resource_id=batch).exists():
        raise Refused("batch_already_undone")
    data = dict(receipt.new_values or {})
    for share_id in data.get("shares") or []:
        counts["shares_removed"] += int(sharing.unlink_carry(share_id=share_id, organization=organization, user=actor))
    counts["syllabi_restored"] += Syllabus.objects.filter(
        pk__in=data.get("syllabi") or [], subject_id=data.get("new_subject")
    ).update(subject_id=data.get("old_subject"), updated_at=timezone.now())
    counts["approvals_kept"] += len(data.get("approved_versions") or [])
    log_action(
        AuditAction.UPDATE,
        user=actor,
        organization=organization,
        resource_type=UNDO_RESOURCE,
        resource_id=batch,
        resource_repr="İrina Abbaszadə · Müasir İKT sillabusları geri",
        new_values={"batch": batch},
        reason="İrina «Müasir İKT» sillabus düzəlişinin geri qaytarılması",
    )


__all__ = ["PIN", "SHARE", "Pin", "Refused", "run", "share_sibling", "undo"]
