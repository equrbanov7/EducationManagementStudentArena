"""Slotun TƏK qaydaları: effektiv müəllim, id müqayisəsi, axın (patok) — ``schedule``-dan ayrılıb (ölçü büdcəsi).

İctimai yol dəyişmir: adlar :mod:`apps.registrar.schedule`-dan re-eksport olunur.
"""

from __future__ import annotations


def effective_instructor_id(slot):
    """Slotu FAKTİKİ aparan müəllimin id-si: slotun öz müəllimi, yoxdursa jurnal sahibi."""
    return slot.instructor_id or getattr(slot.offering, "instructor_id", None)


def effective_instructor(slot):
    """:func:`effective_instructor_id`-in obyekt forması (``select_related("instructor")`` ilə sorğusuz)."""
    if slot.instructor_id:
        return slot.instructor
    return getattr(slot.offering, "instructor", None)


def same_id(left, right) -> bool:
    """İki id eynidirmi (``int`` / ``str`` / ``UUID`` fərqi nəzərə alınmır; boş = yox)."""
    return bool(left) and bool(right) and str(left) == str(right)


def is_joint_lecture(*, kind, subject_id, teacher_id, room, slot, subject_name="", building="", buildings=None) -> bool:
    """Axın (patok): eyni (effektiv) müəllim + eyni fənn + EYNİ növ (2026-10-25: məşğələ də) + eyni/boş otaq.

    2026-11-11 (sahib: patokun 2-ci qrupu eyni saata yazılmırdı): «eyni fənn» = eyni id VƏ YA adı eyni dublikat
    (``subject_name`` mətn/callable). TƏK qayda (``find_conflict``, ``detect``); eyni qrup HƏMİŞƏ toqquşmadır.
    2026-12-23: ``buildings`` (``BuildingIndex``) verilibsə «eyni otaq» korpusla ölçülür — 1-ci və 2-ci
    korpusun «203»-ü bir axın deyil; verilməyibsə köhnə davranış (yalnız ad)."""
    from .subject_duplicates import same_subject_name

    room_norm = (room or "").strip().lower()
    slot_room = (slot.room or "").strip().lower()
    return bool(
        kind
        and kind == slot.kind
        and same_id(teacher_id, effective_instructor_id(slot))
        and (
            same_id(subject_id, slot.offering.subject_id)
            or bool(subject_name)
            and same_subject_name(
                subject_name() if callable(subject_name) else subject_name, slot.offering.subject.name
            )
        )
        and (
            not room_norm
            or not slot_room
            or (room_norm == slot_room and (buildings is None or buildings.holds(room, building, slot)))
        )
    )


__all__ = ["effective_instructor", "effective_instructor_id", "is_joint_lecture", "same_id"]
