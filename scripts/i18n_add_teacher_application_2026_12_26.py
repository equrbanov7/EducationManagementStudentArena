#!/usr/bin/env python3
"""«Müəllimə müraciət» mətnləri (2026-12-26).

Yalnız yeni msgid-ləri əlavə edir, mövcud tərcümələrə toxunmur.
"""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

#: {kontekst: {msgid (AZ): (en, ru, tr, de)}}
RAW = {
    "applications.content": {
        "Müəllimi seçin": (
            "Choose the teacher",
            "Выберите преподавателя",
            "Öğretim elemanını seçin",
            "Lehrkraft auswählen",
        ),
        "Ünvanlanan müəllim": (
            "Addressed teacher",
            "Преподаватель-адресат",
            "Başvurunun yöneltildiği öğretim elemanı",
            "Adressierte Lehrkraft",
        ),
        "Müəllim siyahısı açılmadı — növü yenidən seçin.": (
            "The teacher list did not load — choose the type again.",
            "Список преподавателей не загрузился — выберите тип ещё раз.",
            "Öğretim elemanı listesi açılmadı — türü yeniden seçin.",
            "Die Liste der Lehrkräfte wurde nicht geladen — wählen Sie die Art erneut aus.",
        ),
    },
    "applications.transition": {
        "Müəllimə müraciəti yalnız əməkdaşlar yaza bilər.": (
            "Only staff members can write to a teacher.",
            "Писать преподавателю могут только сотрудники.",
            "Öğretim elemanına yalnızca personel başvuru yazabilir.",
            "Nur Mitarbeitende können einer Lehrkraft schreiben.",
        ),
    },
}

ENTRIES = {
    context: {msgid: dict(zip(LANGS, (msgid, *texts))) for msgid, texts in messages.items()}
    for context, messages in RAW.items()
}


def quote(text):
    return json.dumps(text, ensure_ascii=False)


def fill():
    counts = {}
    for lang in LANGS:
        path = BASE / "locale" / lang / "LC_MESSAGES" / "django.po"
        existing = {(e.msgctxt or "", e.msgid) for e in polib.pofile(path) if not e.obsolete}
        blocks = []
        for context, messages in ENTRIES.items():
            for msgid, translations in messages.items():
                if (context, msgid) in existing:
                    continue
                lines = ["msgctxt " + quote(context), "msgid " + quote(msgid), "msgstr " + quote(translations[lang])]
                blocks.append("\n".join(lines) + "\n")
        if blocks:
            with path.open("a", encoding="utf-8") as handle:
                handle.write("\n" + "\n".join(blocks))
        counts[lang] = len(blocks)
    print(json.dumps(counts, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    fill()
