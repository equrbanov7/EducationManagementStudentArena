"""MR-000987 (2026-12-01): Gültəkin Mursalıyevanın 209/5 HP dosyesinin fənn bağı (``fix_syllabus_subject_20261201``).

Jurnal (cde93699, «Məhkəmə psixoloqları üçün hüquqi biliklərin əsası», QKU-2787) «Bu fənn üzrə sillabus
yazılmayıb» göstərir. Jurnalın ÖZ dosyesi (b5bc28a0, 23.10 legacy delta ilə köçürülüb, müəllif Gültəkin) köhnə
sistemin fənn id-si (2673) ilə SƏHV fənnə — QKU-2673 «Bioekologiyanın müasir problemləri» — bağlanıb; məzmunu isə
düzgün kursdur. Dosyenin fənni jurnalın fənnindən fərqli olduğu üçün jurnal onu görmür və
``recover_legacy_syllabi_20261107`` hədəfi ``rcde93699`` ``dossier_scope`` ilə keçilir.

Yalnız ``subject`` jurnalın fənninə çəkilir (``legacy_import`` delta ``collisions`` addımı kimi). Kafedra fənnə yox,
qrupa / müəllifə bağlıdır — toxunulmur; versiya məzmunu, təsdiq və müəllif də toxunulmur. Gözlənilən vəziyyət
uyğun gəlməsə :class:`Refused` (kod) — heç nə yazılmır. Köhnə fənn auditdə saxlanılır, ``undo`` onu qaytarır.
"""

from __future__ import annotations

import secrets
from collections import Counter
from typing import NamedTuple

from django.apps import apps as django_apps
from django.db import transaction
from django.utils import timezone

from core.audit import log_action
from core.constants import AuditAction

RESOURCE = "registrar.syllabus_subject_20261201"
UNDO_RESOURCE = f"{RESOURCE}.undo"
REASON = "MR-000987: sillabus jurnalın fənninə bağlandı (köhnə sistemin fənn id-si səhv fənnə düşmüşdü)"
UNDO_REASON = "MR-000987: sillabusun fənn bağının geri qaytarılması"


class Pin(NamedTuple):
    dossier: str
    offering: str
    wrong_code: str
    target_subject: str
    author: int


#: Sabit hədəf: dosye, onun jurnalı, dosyenin hazırkı SƏHV fənn kodu, jurnalın fənni (QKU-2787), müəllif.
FIX = Pin(
    dossier="b5bc28a0-5e88-4e43-a014-6699a69c7405",
    offering="cde93699-da10-4015-b18e-758370d79a3d",
    wrong_code="QKU-2673",
    target_subject="0660a18e-4228-4891-b1aa-f9c4cd68daa0",
    author=9510,
)


class Refused(Exception):
    """Canlı vəziyyət pinə uyğun deyil — əmr ``syllabus_subject_refused_<code>`` ilə dayanır, yazı yoxdur."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def _model(app: str, name: str):
    return django_apps.get_model(app, name)


def new_batch() -> str:
    return f"sysubj-{timezone.localtime():%Y%m%d-%H%M%S}-{secrets.token_hex(2)}"


def is_linked(organization, syllabus) -> bool:
    """Dosye başqa jurnala paylaşılıb / bağlıdır / versiyası başqa dosyeyə köçürülüb (fənn tək dəyişə bilməz)."""
    Syllabus = _model("syllabus", "Syllabus")
    return (
        syllabus.reused_from_id is not None
        or Syllabus.objects.filter(organization=organization, reused_from=syllabus).exists()
        or _model("syllabus", "SyllabusShare").objects.filter(organization=organization, syllabus=syllabus).exists()
        or _model("syllabus", "SyllabusVersion")
        .objects.filter(organization=organization, source_version__syllabus=syllabus)
        .exclude(syllabus=syllabus)
        .exists()
    )


def _checked(organization, pin: Pin):
    """→ ``(dosye, hədəf fənn)``; pin pozulubsa :class:`Refused`."""
    dossier = (
        _model("syllabus", "Syllabus")
        .objects.select_for_update(of=("self",))
        .select_related("subject")
        .filter(organization=organization, pk=pin.dossier)
        .first()
    )
    if dossier is None:
        raise Refused("dossier_missing")
    offering = _model("registrar", "CourseOffering").objects.filter(organization=organization, pk=pin.offering).first()
    if offering is None:
        raise Refused("offering_missing")
    target = _model("registrar", "Subject").objects.filter(organization=organization, pk=pin.target_subject).first()
    if target is None:
        raise Refused("target_subject_missing")
    checks = (
        (offering.subject_id == target.pk, "offering_subject_changed"),
        (dossier.is_active, "dossier_inactive"),
        (str(dossier.offering_id or "") == pin.offering, "dossier_not_bound"),
        (dossier.author_id == pin.author, "dossier_author"),
    )
    for ok, code in checks:
        if not ok:
            raise Refused(code)
    return dossier, target


def run(*, organization, actor, counts: Counter, batch: str = "", pin: Pin | None = None, reason: str = "") -> str:
    batch = batch or new_batch()
    pin = FIX if pin is None else pin
    Syllabus = _model("syllabus", "Syllabus")
    with transaction.atomic():
        dossier, target = _checked(organization, pin)
        if dossier.subject_id == target.pk:
            counts["already"] += 1
            return batch
        if dossier.subject.code != pin.wrong_code:
            raise Refused("dossier_subject_unexpected")
        if is_linked(organization, dossier):
            raise Refused("dossier_shared")
        old_subject = dossier.subject_id
        Syllabus.objects.filter(pk=dossier.pk).update(subject=target, updated_at=timezone.now())
        counts["subject_fixed"] += 1
        log_action(
            AuditAction.UPDATE,
            user=actor,
            organization=organization,
            reason=reason or REASON,
            resource_type=RESOURCE,
            resource_id=str(dossier.pk),
            resource_repr="Sillabusun fənn bağı",
            old_values={"subject": str(old_subject), "subject_code": pin.wrong_code},
            new_values={"batch": batch, "subject": str(target.pk), "subject_code": target.code},
        )
    return batch


def undo(*, organization, actor, counts: Counter, batch: str) -> None:
    AuditLog = _model("audit", "AuditLog")
    Syllabus = _model("syllabus", "Syllabus")
    with transaction.atomic():
        entries = AuditLog.objects.filter(organization=organization, resource_type=RESOURCE, new_values__batch=batch)
        for entry in entries.order_by("-created_at"):
            row = (
                Syllabus.objects.select_for_update(of=("self",))
                .filter(organization=organization, pk=entry.resource_id)
                .first()
            )
            if row is None:
                counts["undo_missing"] += 1
                continue
            if str(row.subject_id) != (entry.new_values or {}).get("subject"):
                counts["undo_changed"] += 1
                continue
            if is_linked(organization, row):
                counts["undo_shared"] += 1
                continue
            Syllabus.objects.filter(pk=row.pk).update(
                subject_id=(entry.old_values or {})["subject"], updated_at=timezone.now()
            )
            counts["undone"] += 1
            log_action(
                AuditAction.UPDATE,
                user=actor,
                organization=organization,
                reason=UNDO_REASON,
                resource_type=UNDO_RESOURCE,
                resource_id=entry.resource_id,
                resource_repr="Sillabusun fənn bağının geri qaytarılması",
                old_values={"batch": batch},
                new_values={"undone_batch": batch},
            )


__all__ = ["FIX", "Pin", "RESOURCE", "Refused", "is_linked", "new_batch", "run", "undo"]
