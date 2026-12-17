#!/usr/bin/env python3
"""EMSArena i18n — MR-001747 (2026-12-17): planda olmayan dərs növü (`registrar.lesson_hours_cap`).

Yükü «mühazirə + laboratoriya» olan fənndə «Seminar» dərsi yaradılmır; müəllimə izah və modal göstəricisi.
msgid AZ cümlədir → az msgstr = msgid. `makemessages` İŞLƏDİLMİR; skript yalnız çatışmayan blokları əlavə edir.
Sonra: `python manage.py compilemessages -i .claude -i venv`.

İstifadə:  python scripts/i18n_fill_R_20261217.py
"""

import os

import polib

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ["az", "en", "ru", "tr", "de"]

CTX = "registrar.lesson_hours_cap"

ENTRIES = {
    CTX: {
        "Bu fənn üzrə «%(label)s» dərsi nəzərdə tutulmayıb — fənnin dərs yükündə yalnız %(kinds)s dərsləri var.": {
            "en": "No “%(label)s” classes are planned for this subject — its teaching load has only %(kinds)s classes.",
            "ru": "Занятия «%(label)s» по этому предмету не предусмотрены — в учебной нагрузке есть только занятия %(kinds)s.",
            "tr": "Bu ders için «%(label)s» dersi planlanmamış — ders yükünde yalnızca %(kinds)s dersleri var.",
            "de": "Für dieses Fach sind keine „%(label)s“-Stunden vorgesehen — die Lehrbelastung enthält nur %(kinds)s.",
        },
        "Ona görə dərsin növünü «%(label)s» etmək olmaz.": {
            "en": "So the class type cannot be changed to “%(label)s”.",
            "ru": "Поэтому нельзя изменить тип занятия на «%(label)s».",
            "tr": "Bu nedenle dersin türü «%(label)s» yapılamaz.",
            "de": "Daher kann der Stundentyp nicht auf „%(label)s“ geändert werden.",
        },
        "Dərsin növünü düzgün seçin.": {
            "en": "Please choose the correct class type.",
            "ru": "Выберите правильный тип занятия.",
            "tr": "Lütfen doğru ders türünü seçin.",
            "de": "Bitte wählen Sie den richtigen Stundentyp.",
        },
        "%(label)s: bu fənn üzrə nəzərdə tutulmayıb — bu növdə yeni dərs əlavə olunmur.": {
            "en": "%(label)s: not planned for this subject — no new classes of this type can be added.",
            "ru": "%(label)s: не предусмотрено по этому предмету — новые занятия этого типа не добавляются.",
            "tr": "%(label)s: bu ders için planlanmamış — bu türde yeni ders eklenmez.",
            "de": "%(label)s: für dieses Fach nicht vorgesehen — keine neuen Stunden dieses Typs.",
        },
    },
}


def po_path(lang):
    return os.path.join(BASE, "locale", lang, "LC_MESSAGES", "django.po")


def esc(value):
    return value.replace("\\", "\\\\").replace('"', '\\"')


def fill(lang):
    path = po_path(lang)
    existing = {(entry.msgctxt or "", entry.msgid) for entry in polib.pofile(path) if not entry.obsolete}
    with open(path, encoding="utf-8") as handle:
        text = handle.read()

    blocks, added = [], 0
    for ctx, messages in ENTRIES.items():
        for msgid, translations in messages.items():
            if (ctx, msgid) in existing:
                continue
            if lang == "az":
                msgstr = translations.get("az", msgid)
            else:
                msgstr = translations.get(lang) or translations.get("az", msgid)
            blocks.append(f'msgctxt "{esc(ctx)}"\nmsgid "{esc(msgid)}"\nmsgstr "{esc(msgstr)}"\n')
            added += 1

    if blocks:
        text = text.rstrip("\n") + "\n\n" + "\n".join(blocks)
        with open(path, "w", encoding="utf-8") as handle:
            handle.write(text)
    print(f"{lang}: +{added} entry")


if __name__ == "__main__":
    for locale in LOCALES:
        fill(locale)
