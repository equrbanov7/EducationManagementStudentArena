#!/usr/bin/env python3
"""Laboratoriya v10 (2026-12-25): «Zaman xəritəsi» açarı; yalnız yeni msgid-lər."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

# kontekst -> {msgid: (en, ru, tr, de)}
CONTEXTS = {
    "labs.science_room": {
        "Server başqa şəkillə məşğuldur. Bir az sonra yenidən göndərin.": (
            "The server is busy with another picture. Send it again in a moment.",
            "Сервер занят другим изображением. Отправьте ещё раз чуть позже.",
            "Sunucu başka bir görselle meşgul. Biraz sonra yeniden gönderin.",
            "Der Server ist mit einem anderen Bild beschäftigt. Senden Sie es gleich noch einmal.",
        ),
    },
    "core.runtime_settings": {
        "Tarix otağında «Zaman xəritəsi»": (
            "«Time map» in the History room",
            "«Карта времени» в кабинете истории",
            "Tarih odasında «Zaman haritası»",
            "«Zeitkarte» im Geschichtsraum",
        ),
        "Dövlətlərin sərhədinin illər üzrə dəyişməsi. Tarixləri və sərhədləri Tarix kafedrası yoxlayıb təsdiq edəndən sonra yandırın; söndürülü ikən otaqda heç kimə görünmür.": (
            "How state borders changed over the years. Switch it on after the History department has checked and approved the dates and borders; while it is off, nobody sees it in the room.",
            "Как менялись границы государств по годам. Включайте после того, как кафедра истории проверит и утвердит даты и границы; пока выключено, в кабинете её никто не видит.",
            "Devlet sınırlarının yıllara göre değişimi. Tarihleri ve sınırları Tarih bölümü kontrol edip onayladıktan sonra açın; kapalıyken odada kimseye görünmez.",
            "Wie sich Staatsgrenzen im Lauf der Jahre änderten. Erst einschalten, wenn der Fachbereich Geschichte Daten und Grenzen geprüft und freigegeben hat; ausgeschaltet sieht sie im Raum niemand.",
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
