#!/usr/bin/env python3
"""EMSArena i18n — MR-001976 (2026-12-18): bağlanmış müraciətə cavab cəhdi (`applications.transition`).

RİM cavab yazarkən müraciəti başqası bağlamışdı, mesaj yanlış olaraq «sizin şöbənizdə deyil» idi.
msgid AZ cümlədir → az msgstr = msgid. `makemessages` İŞLƏDİLMİR; skript yalnız çatışmayan blokları əlavə edir.
Sonra: `python manage.py compilemessages -i .claude -i venv`.

İstifadə:  python scripts/i18n_fill_application_closed_2026_12_18.py
"""

import os

import polib

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ["az", "en", "ru", "tr", "de"]

CTX = "applications.transition"

ENTRIES = {
    CTX: {
        "Bu müraciət artıq bağlanıb — başqası cavab verib. Səhifəni yeniləyin.": {
            "en": "This application has already been closed — someone else has answered it. Please refresh the page.",
            "ru": "Это обращение уже закрыто — на него ответил другой сотрудник. Обновите страницу.",
            "tr": "Bu başvuru zaten kapatıldı — başka biri yanıtladı. Lütfen sayfayı yenileyin.",
            "de": "Dieser Antrag ist bereits geschlossen — jemand anderes hat ihn beantwortet. Bitte laden Sie die Seite neu.",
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
