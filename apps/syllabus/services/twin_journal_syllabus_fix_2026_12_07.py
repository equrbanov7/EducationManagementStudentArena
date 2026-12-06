"""233 KE az «Optimallaşdırma üsulları» (QKU-2734) əkiz jurnalı (sahib 2026-12-07, ``fix_twin_journal_syllabus_20261207``).

Günel Məmmədlinin eyni fənn + semestr üçün İKİ aktiv jurnalı var: əsl jurnal «233 KE az» qrupunda (13 tələbə, dərslər)
sillabussuzdur, boş əkiz isə köhnə «233KE» alias qrupundadır (0 tələbə, 0 dərs) və dosye ona bağlıdır — müəllimin əsl
jurnalında «sillabus yoxdur» görünür (jurnal siyahısı hər ikisini «233 KE az» kimi göstərirdi).
Bağlı dosye fallback pilləsinə düşmür (:func:`apps.syllabus.services.offerings.syllabus_for_offering`), paylaşım isə
yalnız jurnalın öz müəllimi ilə mümkündür. Sahib: «Bəli, düzəlt».

Addımlar (bir tranzaksiya): dosyenin ``offering`` bağı boş əkizdən əsl jurnala keçir (məzmun, versiya, müəllif
toxunulmur), boş əkiz ``is_active=False`` olur («Ləğv et» kimi — silmə yoxdur). Gözlənilən vəziyyət dəqiq yoxlanır;
uyğun deyilsə :class:`Refused` (heç nə yazılmır): fərqli fənn/dövr/müəllim (qrup fərqlidir — bilərəkdən), boş əkizdə dərs, tələbə və ya cədvəl
slotu, əsl jurnalın öz dosyesi, boş əkizə bağlı dosye sayı ≠ 1, əkizə paylaşım. ``undo`` hər ikisini qaytarır.
Stdout-a yalnız saylar çıxır (açarlarda rəqəm yoxdur).
"""

from __future__ import annotations

import secrets
from collections import Counter
from typing import NamedTuple

from django.apps import apps
from django.utils import timezone

from core.audit import log_action
from core.constants import AuditAction

from ..models import Syllabus, SyllabusShare

RESOURCE = "syllabus.twin_journal_syllabus_20261207"
UNDO_RESOURCE = f"{RESOURCE}.undo"
REASON = "233 KE az «Optimallaşdırma üsulları»: dosye boş əkiz jurnaldan əsl jurnala, boş əkiz ləğv (sahib 2026-12-07)"


class Pin(NamedTuple):
    empty: str  # boş əkiz (0 tələbə, 0 dərs; dosye buna bağlıdır)
    real: str  # əsl jurnal (tələbələr + dərslər)


PIN = Pin(
    empty="2e4c743b-f5b1-4ca0-bbbe-84cfebf0c580",
    real="d8648176-3f07-4ebb-a4ae-254b00f8a5b4",
)


class Refused(Exception):
    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def new_batch() -> str:
    return f"twinsyl-{timezone.localtime():%Y%m%d-%H%M%S}-{secrets.token_hex(2)}"


def _model(name):
    return apps.get_model("registrar", name)


def _pair(organization, pin: Pin):
    Offering = _model("CourseOffering")
    rows = {str(row.pk): row for row in Offering.objects.filter(organization=organization, pk__in=pin)}
    empty, real = rows.get(pin.empty), rows.get(pin.real)
    if empty is None or real is None:
        raise Refused("journal_missing")
    return empty, real


def _check(organization, empty, real, counts: Counter) -> Syllabus:
    # Qrup bilərəkdən fərqlidir (alias «233KE» ↔ «233 KE az»): unikal açar (fənn, dövr, qrup) ikisini başqa cür buraxmır.
    same = ("subject_id", "period_id", "instructor_id")
    if any(getattr(empty, field) != getattr(real, field) for field in same):
        raise Refused("journals_differ")
    if not empty.is_active:
        raise Refused("empty_already_cancelled")
    if not real.is_active:
        raise Refused("real_not_active")
    Lesson, Enrollment, Slot = _model("Lesson"), _model("Enrollment"), _model("ScheduleSlot")
    counts["empty_lessons"] = Lesson.objects.filter(offering=empty).count()
    counts["empty_students"] = Enrollment.objects.filter(offering=empty).exclude(status="dropped").count()
    counts["empty_slots"] = Slot.objects.filter(offering=empty).count()
    counts["real_lessons"] = Lesson.objects.filter(offering=real).count()
    counts["real_students"] = Enrollment.objects.filter(offering=real).exclude(status="dropped").count()
    if counts["empty_lessons"] or counts["empty_students"] or counts["empty_slots"]:
        raise Refused("empty_has_data")
    if not counts["real_lessons"] or not counts["real_students"]:
        raise Refused("real_is_empty")
    if Syllabus.objects.filter(organization=organization, offering=real).exists():
        raise Refused("real_has_own_syllabus")
    bound = list(Syllabus.objects.filter(organization=organization, offering=empty))
    counts["bound_syllabi"] = len(bound)
    if len(bound) != 1:
        raise Refused("bound_syllabus_count")
    shares = SyllabusShare.objects.filter(organization=organization, offering_id__in=(empty.pk, real.pk)).count()
    counts["shares_on_pair"] = shares
    if shares:
        raise Refused("pair_has_shares")
    syllabus = bound[0]
    if syllabus.subject_id != real.subject_id:
        raise Refused("syllabus_subject_differs")
    return syllabus


def run(*, organization, actor, counts: Counter, pin: Pin | None = None) -> str:
    pin = pin or PIN
    empty, real = _pair(organization, pin)
    syllabus = _check(organization, empty, real, counts)
    batch = new_batch()
    now = timezone.now()
    counts["syllabi_moved"] += Syllabus.objects.filter(pk=syllabus.pk, offering_id=empty.pk).update(
        offering_id=real.pk, updated_at=now
    )
    Offering = _model("CourseOffering")
    counts["journals_cancelled"] += Offering.objects.filter(pk=empty.pk, is_active=True).update(
        is_active=False, updated_at=now
    )
    log_action(
        AuditAction.UPDATE,
        user=actor,
        organization=organization,
        resource_type=RESOURCE,
        resource_id=batch,
        resource_repr="233 KE az · Optimallaşdırma üsulları — dosye əsl jurnala, boş əkiz ləğv",
        old_values={"syllabus_offering": str(empty.pk), "empty_is_active": True},
        new_values={
            "batch": batch,
            "syllabus": str(syllabus.pk),
            "empty": str(empty.pk),
            "real": str(real.pk),
            "empty_group": str(empty.group_id or ""),
            "real_group": str(real.group_id or ""),
        },
        reason=REASON,
    )
    return batch


def undo(*, organization, actor, counts: Counter, batch: str) -> None:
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
    now = timezone.now()
    counts["syllabi_restored"] += Syllabus.objects.filter(
        organization=organization, pk=data.get("syllabus"), offering_id=data.get("real")
    ).update(offering_id=data.get("empty"), updated_at=now)
    counts["journals_restored"] += (
        _model("CourseOffering")
        .objects.filter(organization=organization, pk=data.get("empty"), is_active=False)
        .update(is_active=True, updated_at=now)
    )
    log_action(
        AuditAction.UPDATE,
        user=actor,
        organization=organization,
        resource_type=UNDO_RESOURCE,
        resource_id=batch,
        resource_repr="233 KE az · Optimallaşdırma üsulları — geri",
        new_values={"batch": batch},
        reason="233 KE az əkiz jurnal düzəlişinin geri qaytarılması",
    )


__all__ = ["PIN", "Pin", "Refused", "run", "undo"]
