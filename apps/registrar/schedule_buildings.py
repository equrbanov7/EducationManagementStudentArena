"""Cədvəl slotunun KORPUSU (sahib 2026-12-23: «korpusa görə də seçmək olsun», cədvəl faylında korpus rəngi).

``ScheduleSlot.room`` yalnız otaq adıdır, ad isə korpuslar arasında təkrarlanır («203» həm 1-ci, həm 2-ci korpusda).
Yeni sətirlər korpusu özündə saxlayır (``room_building``); köhnə sətirdə boşdur və otaq reyestrindən müəyyən edilir:
otaq adı YALNIZ bir korpusdadırsa o, bir neçəsindədirsə və ya reyestrdə yoxdursa ``""`` — təxmin edilmir.
"""

from __future__ import annotations

from collections import defaultdict

from django.utils.functional import cached_property
from django.utils.translation import pgettext

from .campus import match_building, normalize_unit_name


def _key(value) -> str:
    return (value or "").strip().lower()


def building_label(building) -> str:
    """Korpusun görünən adı: reyestrdə yalnız rəqəmdirsə («1») «Korpus 1», əks halda olduğu kimi."""
    building = (building or "").strip()
    if building.isdigit():
        return pgettext("accounts.schedule_manage", "Korpus %(number)s") % {"number": building}
    return building


def room_label(room, building="") -> str:
    """«203 (Korpus 1)»; korpus məlum deyilsə yalnız otaq."""
    room, label = (room or "").strip(), building_label(building)
    return f"{room} ({label})" if room and label else room


class BuildingIndex:
    """Bir sorğu ilə (yalnız lazım olanda) yüklənən otaq reyestri; çoxlu slot üçün təkrar sorğu yoxdur."""

    def __init__(self, organization, *, rooms=None):
        """``rooms`` — artıq yüklənmiş ``load_rooms`` sətirləri (o halda reyestr sorğusu getmir)."""
        self._organization = organization
        self._rooms = rooms
        self._building_keys: dict = {}

    @cached_property
    def _by_room(self) -> dict:
        found = defaultdict(set)
        if self._rooms is not None:
            rows = [(room["keys"], room["building"]) for room in self._rooms]
        else:
            queryset = self._organization.exam_rooms.filter(is_active=True)
            rows = [
                ({_key(name), _key(code)}, building)
                for name, code, building in queryset.values_list("name", "code", "building")
            ]
        for labels, building in rows:
            building = (building or "").strip()
            for label in set(labels) - {""}:
                if building:
                    found[label].add(building)
        return found

    @cached_property
    def buildings(self) -> list:
        return sorted({item for found in self._by_room.values() for item in found})

    def buildings_of(self, room) -> set:
        """Bu adda otağı olan korpuslar."""
        return set(self._by_room.get(_key(room), ()))

    def resolve(self, room, building="") -> str:
        """Otağın korpusu: yazılıbsa özü, yoxsa reyestrdə yeganə korpus, əks halda ``""``."""
        building = (building or "").strip()
        if building:
            return building
        found = self._by_room.get(_key(room), ())
        return next(iter(found)) if len(found) == 1 else ""

    def canonical(self, room, building="", *, slot=None) -> str:
        """YAZI üçün korpus — reyestrin yazılışı ilə; otaq həmin korpusda yoxdursa :meth:`resolve`.

        ``slot`` — redaktə olunan / köçürülən dərs: otağı və korpusu dəyişmirsə yazılmış korpus qalır
        (otaq sonradan reyestrdən çıxarılsa belə)."""
        if not _key(room):
            return ""
        stored = (getattr(slot, "room_building", "") or "").strip()
        if stored and _key(slot.room) == _key(room) and self.building_key(building) == self.building_key(stored):
            return stored
        return match_building(sorted(self.buildings_of(room)), building) or self.resolve(room)

    def of_slot(self, slot) -> str:
        return self.resolve(slot.room, getattr(slot, "room_building", ""))

    def building_key(self, building) -> str:
        """Korpus müqayisəsinin açarı (yaddaşda — yüzlərlə slot üçün təkrar hesablanmır)."""
        building = building or ""
        if building not in self._building_keys:
            self._building_keys[building] = normalize_unit_name(building)
        return self._building_keys[building]

    def same_room(self, room_a, building_a, room_b, building_b) -> bool:
        """Eyni otaqdırmı. Korpuslardan biri məlum deyilsə ehtiyatla EYNİ sayılır (toqquşma gizlənməsin)."""
        if not _key(room_a) or _key(room_a) != _key(room_b):
            return False
        first, second = self.resolve(room_a, building_a), self.resolve(room_b, building_b)
        return not first or not second or self.building_key(first) == self.building_key(second)

    def holds(self, room, building, slot) -> bool:
        """``slot`` bu otağı (``room`` + ``building``) tuturmu."""
        return self.same_room(room, building, slot.room, getattr(slot, "room_building", ""))


__all__ = ["BuildingIndex", "building_label", "room_label"]
