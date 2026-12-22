"""Cədvəl redaktoru dialoqu — «Korpus → Otaq» seçiciləri üçün otaq kataloqu (sahib 2026-10-17).

«Korpusa uyğun otaqları düz seç»: otaq adları korpuslar arasında TƏKRARLANIR (məs. «203» həm 1-ci,
həm 2-ci korpusda), ona görə dialoqda əvvəl korpus seçilir, otaq siyahısı yalnız həmin korpusun
otaqlarıdır. Korpus ayrıca model deyil — ``ExamRoom.building`` mətnidir. 2026-12-23-dən dərsin özündə də
saxlanır: POST-a otağın adı (``room``) və seçilmiş sətrin korpusu (``room_building``) gedir; seçicinin
``value``-su isə korpusla birlikdə təkrarsızdır (``schedule_room_status.room_value``).

Otaq etiketləri ``schedule_room_status.load_rooms`` ilə EYNİDİR (ad, yoxdursa kod) — beləcə planlayıcının
otaq təklifinə klik dialoqdakı seçimə dəqiq düşür.
"""

from __future__ import annotations

from . import campus
from .schedule_buildings import building_label
from .schedule_room_status import load_rooms, natural_key, room_text, room_value


def dialog_rooms(organization, group=None) -> dict:
    """``{"rooms": [{value, label, building, building_label, capacity, text}], "buildings": [...], "default_building": str}``.

    ``default_building`` — qrupun ixtisas/kafedra korpusu (``campus.default_building_for_group``), reyestrin
    yazılışı ilə; xəritə yoxdursa və ya korpus reyestrdə yoxdursa ``""`` (dialoq «bütün korpuslar» açılır).
    Eyni korpusda eyni adlı iki sətir bir dəfə göstərilir (dəyər onsuz da eynidir)."""
    seen = set()
    rooms = []
    for row in load_rooms(organization):
        key = (row["label"].lower(), row["building"])
        if key in seen:
            continue
        seen.add(key)
        rooms.append(
            {
                "value": room_value(row["label"], row["building"]),
                "label": row["label"],
                "building": row["building"],
                "building_label": building_label(row["building"]),
                "capacity": row["capacity"],
                "text": room_text(row["label"], row["capacity"]),
            }
        )
    rooms.sort(key=lambda room: (natural_key(room["building"]), natural_key(room["label"])))
    buildings = sorted({room["building"] for room in rooms if room["building"]}, key=natural_key)
    home = campus.default_building_for_group(organization, group) if group is not None else ""
    return {"rooms": rooms, "buildings": buildings, "default_building": campus.match_building(buildings, home)}


__all__ = ["dialog_rooms", "room_text"]
