#!/usr/bin/env python3
"""EMSArena i18n — 2026-12-20: toplu dərs yükü faylında yazılmayan sətirlərin səbəbləri və həqiqi sayı.

``django`` kataloquna (``accounts.workload_load``) beş dildə əlavə edir; AZ msgstr = msgid. İdempotent, yalnız
faylın SONUNA yazır (paralel dəyişikliklərlə toqquşmasın).
İstifadə:  python scripts/i18n_add_load_bulk_chairs_2026_12_20.py
"""

import os
import subprocess

import polib

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ("az", "en", "ru", "tr", "de")
CONTEXT = "accounts.workload_load"

#: msgid → (en, ru, tr, de)
STRINGS = {
    "Bu kafedraya icazəniz yoxdur": (
        "You do not have permission for this department",
        "У вас нет доступа к этой кафедре",
        "Bu bölüm için yetkiniz yok",
        "Sie haben keine Berechtigung für diesen Lehrstuhl",
    ),
    "Bu ada bir neçə kafedra uyğundur — tam adını yazın": (
        "Several departments match this name — write the full name",
        "Этому названию соответствуют несколько кафедр — укажите полное название",
        "Bu ada birden fazla bölüm uyuyor — tam adını yazın",
        "Mehrere Lehrstühle passen zu diesem Namen — geben Sie den vollständigen Namen an",
    ),
    "Daha %(count)s sətir göstərilmir.": (
        "%(count)s more rows are not shown.",
        "Ещё строк не показано: %(count)s.",
        "%(count)s satır daha gösterilmiyor.",
        "%(count)s weitere Zeilen werden nicht angezeigt.",
    ),
}


def _quote(text: str) -> str:
    return '"' + text.replace("\\", "\\\\").replace('"', '\\"') + '"'


def main():
    for lang in LOCALES:
        path = os.path.join(BASE, "locale", lang, "LC_MESSAGES", "django.po")
        existing = {(e.msgctxt, e.msgid) for e in polib.pofile(path)}
        chunks = []
        for msgid, (en, ru, tr, de) in STRINGS.items():
            if (CONTEXT, msgid) in existing:
                continue
            msgstr = {"az": msgid, "en": en, "ru": ru, "tr": tr, "de": de}[lang]
            flag = "#, python-format\n" if "%(" in msgid else ""
            chunks.append(f"\n{flag}msgctxt {_quote(CONTEXT)}\nmsgid {_quote(msgid)}\nmsgstr {_quote(msgstr)}\n")
        if chunks:
            with open(path, "a", encoding="utf-8") as handle:
                handle.write("".join(chunks))
        subprocess.check_call(["msgfmt", "-o", path[:-3] + ".mo", path])
        print(f"django/{lang}: +{len(chunks)}")


if __name__ == "__main__":
    main()
