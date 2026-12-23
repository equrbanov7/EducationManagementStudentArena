#!/usr/bin/env python3
"""Dərs modalında dolmuş növün izahı — tərcümələr (2026-12-23). Təkrar işə salmaq təhlükəsizdir.

Hədd mesajlarının və modal göstəricisinin qalan mətnləri (``registrar.lesson_hours_cap``) kataloqda artıq var.
"""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")
ENTRIES = {
    "registrar.lesson_hours_cap": {
        "Saatı dolmuş dərs tipi bağlıdır. Passiv dərs yazmaq üçün əvvəlcə «SAAT» xanasında «Passiv» seçin.": (
            "A lesson type whose hours are used up is closed. To record a passive lesson, first choose "
            "“Passive” in the “HOUR” field.",
            "Тип занятия, часы которого исчерпаны, закрыт. Чтобы записать пассивное занятие, сначала выберите "
            "«Пассивный» в поле «ЧАС».",
            "Saati dolan ders türü kapalıdır. Pasif ders yazmak için önce «SAAT» alanında «Pasif» seçin.",
            "Eine Unterrichtsart, deren Stunden ausgeschöpft sind, ist gesperrt. Um eine passive Stunde "
            "einzutragen, wählen Sie zuerst „Passivstunde“ im Feld „STUNDE“.",
        ),
    },
}


def main():
    for index, lang in enumerate(LANGS):
        path = BASE / "locale" / lang / "LC_MESSAGES" / "django.po"
        known = {(entry.msgctxt, entry.msgid) for entry in polib.pofile(str(path))}
        with path.open("a", encoding="utf-8") as handle:
            for ctx, entries in ENTRIES.items():
                for msgid, values in entries.items():
                    if (ctx, msgid) in known:
                        continue
                    text = msgid if lang == "az" else values[index - 1]
                    quoted = [json.dumps(item, ensure_ascii=False) for item in (ctx, msgid, text)]
                    handle.write("\nmsgctxt {}\nmsgid {}\nmsgstr {}\n".format(*quoted))


if __name__ == "__main__":
    main()
