#!/usr/bin/env python3
"""EMSArena i18n — 2026-12-09: «Yekun bal vərəqi»ndə 25 %-dən sonrakı yekunun öz «Qiymət» sütunu. ``django``
kataloquna beş dildə əlavə edir; AZ msgstr = msgid. İdempotent.
İstifadə:  python scripts/i18n_add_final_sheet_layout_2026_12_09.py
"""

import os
import subprocess

import polib

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ("az", "en", "ru", "tr", "de")

#: (kontekst, msgid) → (en, ru, tr, de)
STRINGS = {
    ("registrar.final_sheet", "Təkrar imtahandan sonra qiymət"): (
        "Grade after retake",
        "Оценка после пересдачи",
        "Tekrar sınav sonrası not",
        "Note nach Wiederholungsprüfung",
    ),
}


def main():
    """Yalnız yeni qeydləri faylın SONUNA yazır — mövcud kataloq yenidən formatlanmır (kiçik diff)."""
    for lang in LOCALES:
        path = os.path.join(BASE, "locale", lang, "LC_MESSAGES", "django.po")
        existing = {(e.msgctxt, e.msgid) for e in polib.pofile(path)}
        chunks = []
        for (ctx, msgid), (en, ru, tr, de) in STRINGS.items():
            if (ctx, msgid) in existing:
                continue
            msgstr = {"az": msgid, "en": en, "ru": ru, "tr": tr, "de": de}[lang]
            chunks.append(polib.POEntry(msgctxt=ctx, msgid=msgid, msgstr=msgstr).__unicode__(wrapwidth=0))
        if chunks:
            with open(path, "a", encoding="utf-8") as handle:
                handle.write("\n" + "\n".join(chunks))
        subprocess.check_call(["msgfmt", "-o", path[:-3] + ".mo", path])
        print(f"django/{lang}: +{len(chunks)}")


if __name__ == "__main__":
    main()
