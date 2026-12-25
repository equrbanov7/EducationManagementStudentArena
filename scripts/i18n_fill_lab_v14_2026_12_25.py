#!/usr/bin/env python3
"""Laboratoriya v14 (2026-12-25): Dizayn otağında «Fırça emalatxanası» kartının mətnləri; yalnız yeni msgid-lər."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

# kontekst -> {msgid: (en, ru, tr, de)}
CONTEXTS = {
    "labs.science_room": {
        "Fırça emalatxanası": ("Brush workshop", "Мастерская кисти", "Fırça atölyesi", "Pinselwerkstatt"),
        "Fırçanı boyaya batırıb çəkin: iz təzyiqdən və sürətdən dəyişir, boya qurtarır, sarı ilə göy qabda yaşıl verir. Altı vərəq, sonra sərbəst rəsm.": (
            "Dip the brush and paint: the stroke changes with pressure and speed, the paint runs out, yellow and blue mix to green in the dish. Six sheets, then free painting.",
            "Обмакните кисть и рисуйте: след меняется от нажима и скорости, краска заканчивается, жёлтая с синей дают в чашке зелёную. Шесть листов, затем свободный рисунок.",
            "Fırçayı boyaya batırıp çizin: iz basınca ve hıza göre değişir, boya biter, sarı ile mavi kapta yeşil verir. Altı sayfa, ardından serbest resim.",
            "Pinsel eintauchen und malen: Der Strich ändert sich mit Druck und Tempo, die Farbe geht aus, Gelb und Blau ergeben im Napf Grün. Sechs Blätter, danach freies Malen.",
        ),
    },
}


def quote(text):
    return json.dumps(text, ensure_ascii=False)


def fill():
    counts = {}
    for i, lang in enumerate(LANGS):
        path = BASE / "locale" / lang / "LC_MESSAGES" / "django.po"
        existing = {(e.msgctxt or "", e.msgid) for e in polib.pofile(str(path)) if not e.obsolete}
        blocks = []
        for ctx, table in CONTEXTS.items():
            for msgid, tr in table.items():
                if (ctx, msgid) in existing:
                    continue
                value = msgid if lang == "az" else tr[i - 1]
                blocks.append(f"msgctxt {quote(ctx)}\nmsgid {quote(msgid)}\nmsgstr {quote(value)}\n")
        if blocks:
            with path.open("a", encoding="utf-8") as handle:
                handle.write("\n" + "\n".join(blocks))
        counts[lang] = len(blocks)
    print(json.dumps(counts, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    fill()
