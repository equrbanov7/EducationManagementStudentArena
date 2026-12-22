"""«Bu otaq filan qrup və müəllim üçün tutulub» — otağı tutan dərslərin mətni (sahib 2026-12-23).

TƏK mənbə: saxlama / köçürmə xəbərdarlığı (``schedule_conflicts``), «Uyğun vaxtlar» xanası və otaq siyahısındakı
tutulmuş otaqlar (``schedule_room_status``) eyni sətirləri göstərir. Axın (patok) bir dərsdir: eyni müəllim + eyni
fənn olan qruplar bir yerdə yazılır.
"""

from __future__ import annotations

from collections import namedtuple

from django.utils.translation import pgettext

from .models import WeekType
from .schedule_buildings import room_label
from .schedule_joint import effective_instructor

_CTX = "registrar.schedule_conflicts"

#: Otağı tutan bir dərs (mətn üçün): qrupun adı, müəllimin adı, fənnin adı.
Holder = namedtuple("Holder", "group teacher subject")


def weekday_label(weekday) -> str:
    from . import schedule

    return next((str(label) for number, label in schedule.WEEKDAYS if number == weekday), str(weekday))


def week_type_label(week_type) -> str:
    if week_type == WeekType.ODD:
        return pgettext(_CTX, "üst həftə")
    if week_type == WeekType.EVEN:
        return pgettext(_CTX, "alt həftə")
    return pgettext(_CTX, "hər həftə")


def person_name(user) -> str:
    if user is None:
        return ""
    full = (getattr(user, "get_full_name", lambda: "")() or "").strip()
    return full or str(getattr(user, "username", "") or "")


def holder_of(slot) -> Holder:
    subject = slot.offering.subject
    return Holder(
        group=getattr(slot.offering.group, "name", "") or "",
        teacher=person_name(effective_instructor(slot)),
        subject=getattr(subject, "name", "") or getattr(subject, "code", "") or "",
    )


def merge_holders(holders) -> list[dict]:
    """Eyni müəllim + eyni fənn = bir dərs (axın): ``[{groups: [...], teacher, subject}]``."""
    merged: dict = {}
    for holder in holders:
        groups = merged.setdefault((holder.teacher, holder.subject), [])
        if holder.group and holder.group not in groups:
            groups.append(holder.group)
    return [
        {"groups": sorted(groups), "teacher": teacher, "subject": subject}
        for (teacher, subject), groups in merged.items()
    ]


def _holder_text(row) -> str:
    if not row["groups"]:
        who = pgettext(_CTX, "təyin edilməmiş qrup")
    elif len(row["groups"]) == 1:
        who = pgettext(_CTX, "%(group)s qrupu") % {"group": row["groups"][0]}
    else:
        who = pgettext(_CTX, "%(groups)s qrupları") % {"groups": ", ".join(row["groups"])}
    teacher = (
        pgettext(_CTX, "müəllim %(teacher)s") % {"teacher": row["teacher"]}
        if row["teacher"]
        else pgettext(_CTX, "müəllim təyin edilməyib")
    )
    return f"{who}, {teacher}" + (f" — {row['subject']}" if row["subject"] else "")


def taken_message(slot, rows, *, building="") -> str:
    """«203 (Korpus 1) bu saatda tutulub (Çərşənbə, 10:10–11:40): 233 IT qrupu, müəllim A. Məmmədov — Riyaziyyat.»

    ``slot`` — ilk toqquşan dərs (gün, saat, həftə növü ondandır), ``rows`` — :func:`merge_holders` nəticəsi."""
    when = f"{weekday_label(slot.weekday)}, {slot.start_time:%H:%M}–{slot.end_time:%H:%M}"
    if slot.week_type in (WeekType.ODD, WeekType.EVEN):
        when = f"{when}, {week_type_label(slot.week_type)}"
    return pgettext(_CTX, "%(room)s bu saatda tutulub (%(when)s): %(holders)s.") % {
        "room": room_label(slot.room, building),
        "when": when,
        "holders": "; ".join(_holder_text(row) for row in rows),
    }


def taken_short(rows) -> str:
    """Siyahı üçün qısa mətn: «tutulub: 233 IT, A. Məmmədov»."""
    parts = (", ".join([*row["groups"], *([row["teacher"]] if row["teacher"] else [])]) for row in rows)
    return pgettext(_CTX, "tutulub: %(holders)s") % {"holders": "; ".join(part for part in parts if part)}


__all__ = [
    "Holder",
    "holder_of",
    "merge_holders",
    "person_name",
    "taken_message",
    "taken_short",
    "week_type_label",
    "weekday_label",
]
