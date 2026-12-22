"""Cədvəl slotunun KORPUSU (sahib 2026-12-23: «korpusa görə də seçmək olsun», cədvəl faylında korpus rəngi).

``ScheduleSlot.room`` yalnız otaq adıdır, ad isə korpuslar arasında təkrarlanır («203» həm 1-ci, həm 2-ci korpusda).
Yeni sətirlər korpusu özündə saxlayır (``room_building``); köhnə sətirdə boşdur və otaq reyestrindən müəyyən edilir:
otaq adı YALNIZ bir korpusdadırsa o, bir neçəsindədirsə və ya reyestrdə yoxdursa ``""`` — təxmin edilmir.
"""

from __future__ import annotations

from collections import defaultdict

from .campus import normalize_unit_name


def _key(value) -> str:
    return (value or "").strip().lower()


class BuildingIndex:
    """Bir sorğu ilə yüklənən otaq reyestri; çoxlu slot üçün təkrar sorğu yoxdur."""

    def __init__(self, organization):
        self._by_room = defaultdict(set)
        for name, code, building in organization.exam_rooms.filter(is_active=True).values_list(
            "name", "code", "building"
        ):
            building = (building or "").strip()
            for label in {_key(name), _key(code)} - {""}:
                if building:
                    self._by_room[label].add(building)
        self.buildings = sorted({item for found in self._by_room.values() for item in found})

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

    def of_slot(self, slot) -> str:
        return self.resolve(slot.room, getattr(slot, "room_building", ""))

    def same_room(self, room_a, building_a, room_b, building_b) -> bool:
        """Eyni otaqdırmı. Korpuslardan biri məlum deyilsə ehtiyatla EYNİ sayılır (toqquşma gizlənməsin)."""
        if not _key(room_a) or _key(room_a) != _key(room_b):
            return False
        first, second = self.resolve(room_a, building_a), self.resolve(room_b, building_b)
        return not first or not second or normalize_unit_name(first) == normalize_unit_name(second)


__all__ = ["BuildingIndex"]
