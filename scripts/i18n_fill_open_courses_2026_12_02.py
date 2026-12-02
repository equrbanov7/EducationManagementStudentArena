#!/usr/bin/env python3
"""«Hamıya açıq kurslar» bloku (sahib 2026-12-02) — «Kurslarım» / «Təyin olunmuş kurslar» — yalnız yeni msgid-lər.
Mövcud tərcümələrə toxunmur; yeni sətirlər faylın SONUNA əlavə olunur; təkrar işlətmək təhlükəsizdir.
"""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")


def t(en, ru, tr, de):
    return dict(zip(LANGS[1:], (en, ru, tr, de)))


def quote(text):
    return json.dumps(text, ensure_ascii=False)


ENTRIES = {
    "django": {
        "courses.catalog": {
            "Kataloqda hamısı": t("All in the catalogue", "Все в каталоге", "Katalogda tümü", "Alle im Katalog"),
            "Müəllimlərin bütün universitet üçün açdığı kurslar — hər kəs baxa bilər.": t(
                "Courses teachers have opened to the whole university — anyone can view them.",
                "Курсы, открытые преподавателями для всего университета, — их может просматривать каждый.",
                "Öğretim üyelerinin tüm üniversiteye açtığı dersler — herkes görüntüleyebilir.",
                "Kurse, die Lehrende für die ganze Universität geöffnet haben — alle können sie ansehen.",
            ),
            "Kursa bax": t("View course", "Открыть курс", "Derse bak", "Kurs ansehen"),
        },
    },
}


def fill():
    counts = {}
    for domain, contexts in ENTRIES.items():
        for lang in LANGS:
            path = BASE / "locale" / lang / "LC_MESSAGES" / f"{domain}.po"
            existing = {(e.msgctxt or "", e.msgid) for e in polib.pofile(path) if not e.obsolete}
            blocks = []
            for context, messages in contexts.items():
                for msgid, translations in messages.items():
                    if (context, msgid) in existing:
                        continue
                    value = msgid if lang == "az" else translations[lang]
                    lines = []
                    if "%(" in msgid:
                        lines.append("#, javascript-format" if domain == "djangojs" else "#, python-format")
                    if context:
                        lines.append("msgctxt " + quote(context))
                    lines += ["msgid " + quote(msgid), "msgstr " + quote(value)]
                    blocks.append("\n".join(lines) + "\n")
            if blocks:
                with path.open("a", encoding="utf-8") as handle:
                    handle.write("\n" + "\n".join(blocks))
            counts[f"{domain}/{lang}"] = len(blocks)
    print(json.dumps(counts, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    fill()
