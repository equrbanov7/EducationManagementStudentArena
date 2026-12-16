#!/usr/bin/env python3
"""«İntensiv kurs»un redaktə dialoqu (sahib 2026-12-16) — yeni msgid-lər.

Mövcud tərcümələrə toxunmur; yeni sətirlər faylın SONUNA əlavə olunur; təkrar işlətmək təhlükəsizdir.
"""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")
CTX = "accounts.workload_intensive"


def quote(text):
    return json.dumps(text, ensure_ascii=False)


ENTRIES = {
    "İntensiv kursun saatını dəyiş": (
        "Change intensive course hours",
        "Изменить часы интенсива",
        "Yoğun kurs saatini değiştir",
        "Stunden des Intensivkurses ändern",
    ),
    "Saat jurnalda artıq keçilmiş saatdan az ola bilməz. Müəllim, tələbələr və yazılmış dərslər dəyişmir.": (
        "The hours cannot be lower than those already held in the journal. The teacher, students and recorded lessons do not change.",
        "Часы не могут быть меньше уже проведённых в журнале. Преподаватель, студенты и записанные занятия не меняются.",
        "Saat, yoklama defterinde işlenmiş saatten az olamaz. Öğretmen, öğrenciler ve kayıtlı dersler değişmez.",
        "Die Stunden dürfen die im Journal bereits gehaltenen nicht unterschreiten. Lehrkraft, Studierende und erfasste Stunden bleiben unverändert.",
    ),
    "Kredit": ("Credits", "Кредиты", "Kredi", "Credits"),
    "Dəyişikliyin səbəbi (ən azı 10 simvol)": (
        "Reason for the change (at least 10 characters)",
        "Причина изменения (не менее 10 символов)",
        "Değişikliğin nedeni (en az 10 karakter)",
        "Grund der Änderung (mindestens 10 Zeichen)",
    ),
    "Dəyişikliyin səbəbini yazın (ən azı 10 simvol).": (
        "Enter the reason for the change (at least 10 characters).",
        "Укажите причину изменения (не менее 10 символов).",
        "Değişikliğin nedenini yazın (en az 10 karakter).",
        "Geben Sie den Grund der Änderung an (mindestens 10 Zeichen).",
    ),
    "İntensiv kursun saatı yeniləndi.": (
        "Intensive course hours updated.",
        "Часы интенсива обновлены.",
        "Yoğun kurs saati güncellendi.",
        "Die Stunden des Intensivkurses wurden aktualisiert.",
    ),
    "Yadda saxla": ("Save", "Сохранить", "Kaydet", "Speichern"),
}


def main():
    for index, lang in enumerate(LANGS):
        path = BASE / "locale" / lang / "LC_MESSAGES" / "django.po"
        known = {(entry.msgctxt, entry.msgid) for entry in polib.pofile(str(path))}
        blocks = []
        for msgid, translations in ENTRIES.items():
            if (CTX, msgid) in known:
                continue
            msgstr = msgid if lang == "az" else translations[index - 1]
            blocks.append(f"\nmsgctxt {quote(CTX)}\nmsgid {quote(msgid)}\nmsgstr {quote(msgstr)}\n")
        if blocks:
            with path.open("a", encoding="utf-8") as handle:
                handle.write("".join(blocks))
        polib.pofile(str(path)).save_as_mofile(str(path.with_suffix(".mo")))
        print(lang, len(blocks))


if __name__ == "__main__":
    main()
