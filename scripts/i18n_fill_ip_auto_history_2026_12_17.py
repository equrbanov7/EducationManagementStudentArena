#!/usr/bin/env python3
"""«IP blokları» → avtomatik blokların tarixçəsi (sahib 2026-12-17) — yeni msgid-lər; təkrar işlətmək təhlükəsizdir."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")
CTX = "monitoring.ipblocks"

ENTRIES = {
    "Hazırda aktiv avtomatik blok yoxdur — bitmiş bloklar aşağıdakı tarixçədədir.": (
        "No automatic block is active right now — expired blocks are in the history below.",
        "Сейчас нет активных автоматических блокировок — завершённые показаны в истории ниже.",
        "Şu anda aktif otomatik engel yok — süresi dolanlar aşağıdaki geçmiştedir.",
        "Derzeit ist keine automatische Sperre aktiv — abgelaufene Sperren stehen im Verlauf unten.",
    ),
    "Avtomatik blokların tarixçəsi (son 30 gün)": (
        "Automatic block history (last 30 days)",
        "История автоматических блокировок (последние 30 дней)",
        "Otomatik engel geçmişi (son 30 gün)",
        "Verlauf der automatischen Sperren (letzte 30 Tage)",
    ),
    "Artıq aktiv deyil": ("No longer active", "Больше не активна", "Artık aktif değil", "Nicht mehr aktiv"),
}


def main():
    for index, lang in enumerate(LANGS):
        path = BASE / "locale" / lang / "LC_MESSAGES" / "django.po"
        known = {(entry.msgctxt, entry.msgid) for entry in polib.pofile(str(path))}
        with path.open("a", encoding="utf-8") as handle:
            for msgid, values in ENTRIES.items():
                if (CTX, msgid) in known:
                    continue
                text = msgid if lang == "az" else values[index - 1]
                quoted = [json.dumps(item, ensure_ascii=False) for item in (CTX, msgid, text)]
                handle.write("\nmsgctxt {}\nmsgid {}\nmsgstr {}\n".format(*quoted))


if __name__ == "__main__":
    main()
