"""Otaq bu vaxtda boşdur, yoxsa tutulub — və kim tutub (sahib 2026-12-23).

«Bir otaq eyni vaxtda başqa qrupa / müəllimə seçilə bilməsin; tutulubsa kim üçün tutulduğunu yazsın, hansı otaqların
boş olduğunu tövsiyə etsin, korpusa görə seçmək olsun.»

Otaq = ad + KORPUS (:class:`~apps.registrar.schedule_buildings.BuildingIndex`): «203» 1-ci korpusda tutulubsa 2-ci
korpusun «203»-ü boşdur; korpusu bilinməyən köhnə sətir isə həmin adda olan bütün otaqları tutur (ehtiyat tərəfi —
``schedule_conflicts.detect`` ilə eyni qayda, ona görə boş göstərilən otaq saxlamada toqquşma vermir).

Reyestr ``exams.ExamRoom``-dur, REVERSE accessor ilə oxunur (registrar → exams idxalı yoxdur).
"""

from __future__ import annotations

import re

from django.db.models import Count
from django.utils.translation import pgettext

from apps.registrar import campus, schedule_conflicts
from apps.registrar.foreign_parallel import foreign_ids
from apps.registrar.models import AcademicStatus, Enrollment, ScheduleSlot, SlotKind, StudentAcademicRecord
from apps.registrar.schedule_buildings import building_label
from apps.registrar.schedule_room_text import Holder, merge_holders, taken_short

#: Otaq siyahısında göstərilən sətir sayı və «Bu vaxtda boş otaqlar» düymələrinin sayı.
ROOM_LIMIT = 12
FREE_LIMIT = 8

_DIGITS = re.compile(r"(\d+)")


def _norm(text) -> str:
    """Otaq mətni — ``schedule_conflicts.detect`` ilə EYNİ normallaşdırma."""
    return (text or "").strip().lower()


def natural_key(text) -> tuple:
    """«2» < «10» < «101» — otaq nömrələri insan sırası ilə."""
    return tuple(int(part) if part.isdigit() else part for part in _DIGITS.split(str(text or "").lower()))


def room_text(label, capacity) -> str:
    """Seçicidə görünən mətn: «33 · 40 nəfər»; tutum məlum deyilsə yalnız ad."""
    if not capacity:
        return label
    return pgettext("registrar.schedule_rooms", "%(room)s · %(count)s nəfər") % {"room": label, "count": capacity}


def room_value(label, building) -> str:
    """Seçicinin TƏKRARSIZ dəyəri — eyni adlı otaqlar korpusla fərqlənir (server bu mətni oxumur)."""
    return f"{label}|{building}"


def load_rooms(organization) -> list[dict]:
    """Təşkilatın aktiv otaqları (``exams.ExamRoom`` — REVERSE accessor, registrar → exams idxalı yox)."""
    rows = organization.exam_rooms.filter(is_active=True).order_by("building", "name", "code")
    out = []
    for room in rows.values("pk", "name", "code", "building", "capacity", "computer_count", "notes"):
        label = (room["name"] or "").strip() or (room["code"] or "").strip()
        if not label:
            continue
        kind_text = campus.normalize_unit_name(f"{room['notes'] or ''} {room['name'] or ''}")
        out.append(
            {
                "id": str(room["pk"]),
                "label": label[:64],
                "building": (room["building"] or "").strip(),
                "capacity": int(room["capacity"] or 0),
                "is_lab": bool(room["computer_count"]) or "laborator" in kind_text,
                "keys": {key for key in (_norm(room["name"]), _norm(room["code"])) if key},
            }
        )
    return out


def group_sizes(organization, group_ids, offering_ids=()) -> dict:
    """Qrup → aktiv tələbə sayı: akademik qeydlər (``enrolled``) və ya açılışın aktiv qeydiyyatları.

    İkisindən BÖYÜYÜ götürülür: alt qrupa bölünmüş qrupun tələbələri alt qrupda otura bilər və
    jurnala qonaq qeydiyyatla düşür (``subgroup_rollup``) — o halda qeyd sayı 0, qeydiyyat sayı
    real olur. İki aqreqat sorğu, nəticə ``{str(group_id): n}``."""
    ids = [gid for gid in group_ids if gid]
    sizes = {str(gid): 0 for gid in ids}
    if not ids:
        return sizes
    records = (
        StudentAcademicRecord.objects.filter(
            organization=organization, group_id__in=ids, status=AcademicStatus.ENROLLED
        )
        .values("group_id")
        .annotate(n=Count("id"))
    )
    for row in records:
        sizes[str(row["group_id"])] = max(sizes.get(str(row["group_id"]), 0), row["n"])
    offering_ids = [oid for oid in offering_ids if oid]
    if offering_ids:
        enrolled = (
            Enrollment.objects.filter(
                organization=organization, offering_id__in=offering_ids, status=Enrollment.Status.ENROLLED
            )
            .values("offering__group_id")
            .annotate(n=Count("id"))
        )
        for row in enrolled:
            key = str(row["offering__group_id"])
            sizes[key] = max(sizes.get(key, 0), row["n"])
    return sizes


def overlaps(slot, weekday, start, end, week_type) -> bool:
    return (
        slot.weekday == weekday
        and schedule_conflicts.time_ranges_overlap(start, end, slot.start_time, slot.end_time)
        and schedule_conflicts.week_types_overlap(week_type, slot.week_type)
    )


class BusyRooms:
    """Bir vaxtda tutulan otaqlar: ad → korpus açarı (``""`` — bilinmir) → tutan slotların pk-ləri."""

    def __init__(self, rows, buildings):
        self._buildings = buildings
        self._rooms: dict = {}
        for row in rows:
            key = buildings.building_key(buildings.of_slot(row))
            self._rooms.setdefault(_norm(row.room), {}).setdefault(key, []).append(row.pk)

    def _holders(self, name, building_key) -> list:
        return [
            pk
            for held, pks in self._rooms.get(name, {}).items()
            if not held or not building_key or held == building_key
            for pk in pks
        ]

    def holders(self, room) -> list:
        """Reyestr otağını (``load_rooms`` sətri) tutan slotların pk-ləri; boş siyahı — otaq boşdur."""
        key = self._buildings.building_key(room["building"])
        return [pk for name in sorted(room["keys"]) for pk in self._holders(name, key)] if self._rooms else []

    def holds(self, room, building="") -> bool:
        """Otaq MƏTNİ (+ korpus) bu vaxtda tutulubmu."""
        if _norm(room) not in self._rooms:
            return False
        return bool(self._holders(_norm(room), self._buildings.building_key(self._buildings.resolve(room, building))))


def busy_rooms(rows, weekday, start, end, week_type, *, buildings, skip_ids=()) -> BusyRooms:
    """Bu vaxtda tutulan otaqlar — ``skip_ids`` (axın yoldaşları) otağı BİZİMLƏ bölüşür, məşğul sayılmır."""
    skip = {str(pk) for pk in skip_ids}
    return BusyRooms(
        [
            row
            for row in rows
            if _norm(row.room) and str(row.pk) not in skip and overlaps(row, weekday, start, end, week_type)
        ],
        buildings,
    )


def slot_holders(slot_ids) -> dict:
    """``{pk: (qrup id, Holder)}`` — otağı tutan dərslərin qrup / müəllim / fənn adları (BİR yüngül sorğu)."""
    ids = list(slot_ids)
    if not ids:
        return {}
    fields = (
        "pk",
        "offering__group_id",
        "offering__group__name",
        "offering__subject__name",
        "instructor_id",
        "instructor__first_name",
        "instructor__last_name",
        "instructor__username",
        "offering__instructor__first_name",
        "offering__instructor__last_name",
        "offering__instructor__username",
    )
    out = {}
    for pk, group_id, group, subject, own_id, *names in ScheduleSlot.objects.filter(pk__in=ids).values_list(*fields):
        first, last, username = names[:3] if own_id else names[3:]
        teacher = f"{first or ''} {last or ''}".strip() or (username or "")
        out[pk] = (group_id, Holder(group=group or "", teacher=teacher, subject=subject or ""))
    return out


def foreign_slots(organization, group_id, holders) -> set:
    """Əcnəbi qrupların dərsləri əcnəbi qrup üçün otağı TUTMUR (``foreign_parallel`` — ``detect`` ilə eyni)."""
    ids = foreign_ids(organization) if group_id else frozenset()
    if str(group_id) not in ids:
        return set()
    return {pk for pk, (other, _holder) in holders.items() if str(other) in ids and str(other) != str(group_id)}


def room_fits(room, size):
    """``True`` — sığır, ``False`` — kiçikdir, ``None`` — tutum və ya qrup sayı məlum deyil."""
    if not room["capacity"] or not size:
        return None
    return room["capacity"] >= size


def _option(room) -> dict:
    """Otağın seçici açarları — dialoqun ``dialog_rooms`` sətirləri ilə eyni ``value`` / ``text``."""
    return {
        "value": room_value(room["label"], room["building"]),
        "label": room["label"],
        "building": room["building"],
        "building_label": building_label(room["building"]),
        "capacity": room["capacity"],
        "text": room_text(room["label"], room["capacity"]),
    }


def _free_options(rows, building) -> tuple:
    """«Bu vaxtda boş otaqlar» → ``(sətirlər, başqa korpusdandır)``: seçilmiş korpus → bütün korpuslar → kiçik otaqlar."""
    home = campus.normalize_unit_name(building)
    own = [row for row in rows if not home or campus.normalize_unit_name(row["building"]) == home]
    for candidates, elsewhere in (
        ([row for row in own if row["fits"] is not False], False),
        ([row for row in rows if row["fits"] is not False], True),
        (own, False),
        (rows, True),
    ):
        if candidates:
            return candidates[:FREE_LIMIT], elsewhere
    return [], False


def rank_rooms(
    rooms,
    *,
    busy,
    size,
    building="",
    kind=SlotKind.LECTURE,
    current="",
    current_building="",
    only_building="",
    shared=None,
    limit=ROOM_LIMIT,
) -> dict:
    """Boş otaqları sırala: kiçik otaq sonda → qrupun korpusu → dərs növü (lab) → tutum məlum → ən kiçik uyğun.

    Sıralama açarı (kiçik = yaxşı): ``(kiçikdir, başqa korpus, növ uyğunsuz, tutum naməlum, tutum, ad)``.
    Laboratoriya dərsinə laboratoriya əvvəl; mühazirə/məşğələyə isə adi otaq əvvəl (laboratoriyalar
    laboratoriya dərsləri üçün qalsın).

    ``building`` sıralama üçündür (seçilmiş korpus, yoxdursa qrupunku); ``only_building`` — istifadəçinin AÇIQ
    seçdiyi korpus: ``free`` (qısa siyahı) yalnız ondandır, orada boş otaq yoxdursa ``free_elsewhere``.
    ``shared`` — ``callable(label, building)``: axın yoldaşının otağı; varsa ``free``-də yalnız o qalır (axın bir
    otaqda oturur, başqa otaq saxlamada müəllim toqquşması verərdi)."""
    home = campus.normalize_unit_name(building)
    want_lab = kind == SlotKind.LAB
    candidates = []
    for room in rooms:
        if busy.holders(room):
            continue
        fits = room_fits(room, size)
        same = bool(home) and campus.normalize_unit_name(room["building"]) == home
        key = (
            fits is False,
            bool(home) and not same,
            room["is_lab"] != want_lab,
            fits is None,
            room["capacity"] if fits else -room["capacity"],
            room["label"].lower(),
        )
        candidates.append((key, room, fits, same))
    candidates.sort(key=lambda item: item[0])
    # Reyestrdə eyni korpusda eyni adlı iki sətir ola bilər — dialoqun siyahısı kimi bir dəfə göstərilir.
    unique: dict = {}
    for item in candidates:
        unique.setdefault(room_value(item[1]["label"], item[1]["building"]), item)
    candidates = list(unique.values())
    current_norm, current_home = _norm(current), campus.normalize_unit_name(current_building)
    rows = [
        {
            "id": room["id"],
            **_option(room),
            "fits": fits,
            "same_campus": same,
            "is_lab": room["is_lab"],
            "is_current": bool(current_norm)
            and current_norm in room["keys"]
            and (not current_home or campus.normalize_unit_name(room["building"]) == current_home),
        }
        for _key, room, fits, same in candidates
    ]
    stream = [row for row in rows if shared(row["label"], row["building"])] if shared else []
    free, elsewhere = (stream, False) if stream else _free_options(rows, only_building)
    return {
        "rows": rows[: max(1, int(limit or ROOM_LIMIT))],
        "free": free,
        "free_elsewhere": elsewhere,
        "free_total": len(rows),
        "fitting": sum(1 for row in rows if row["fits"] is not False),
        "small": sum(1 for row in rows if row["fits"] is False),
        "capacity_known": any(room["capacity"] for room in rooms),
        "registry_empty": not rooms,
    }


def taken_rooms(rooms, *, busy, holders) -> list[dict]:
    """Tutulmuş reyestr otaqları — kim tutub (seçicidə «tutulub: 233 IT, A. Məmmədov», seçilmir)."""
    out, seen = [], set()
    for room in rooms:
        pks = busy.holders(room)
        value = room_value(room["label"], room["building"])
        if not pks or value in seen:
            continue
        seen.add(value)
        rows = merge_holders(holders[pk][1] for pk in dict.fromkeys(pks) if pk in holders)
        out.append({**_option(room), "holders": rows, "taken_text": taken_short(rows)})
    out.sort(key=lambda row: (natural_key(row["building"]), natural_key(row["label"])))
    return out


__all__ = [
    "FREE_LIMIT",
    "ROOM_LIMIT",
    "BusyRooms",
    "busy_rooms",
    "foreign_slots",
    "group_sizes",
    "load_rooms",
    "natural_key",
    "overlaps",
    "rank_rooms",
    "room_fits",
    "room_text",
    "room_value",
    "slot_holders",
    "taken_rooms",
]
