#!/usr/bin/env python3
"""Kurs yaratma (sahib 2026-12-02): «Fənnə aid deyil — ümumi kurs» seçimi — yalnız yeni msgid-lər.

Mövcud tərcümələrə toxunmur; təkrar işlətmək təhlükəsizdir.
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
        "courses.create_page": {
            "Fənnə aid deyil — ümumi kurs": t(
                "Not tied to a subject — general course",
                "Не относится к предмету — общий курс",
                "Bir derse bağlı değil — genel kurs",
                "Keinem Fach zugeordnet — allgemeiner Kurs",
            ),
            "Fənnə aid olmayan ümumi kurs yalnız «Bütün universitet» görünürlüyü ilə yaradıla bilər.": t(
                "A general course not tied to a subject can only be created with «Whole university» visibility.",
                "Общий курс, не относящийся к предмету, можно создать только с видимостью «Весь университет».",
                "Bir derse bağlı olmayan genel kurs yalnızca «Tüm üniversite» görünürlüğü ile oluşturulabilir.",
                "Ein allgemeiner Kurs ohne Fach kann nur mit der Sichtbarkeit «Gesamte Universität» erstellt werden.",
            ),
            "Heç bir fənnə aid olmayan ümumi kurs üçün siyahının sonundakı «Fənnə aid deyil» seçimini və «Bütün universitet» görünürlüyünü seçin.": t(
                "For a general course not tied to any subject, choose «Not tied to a subject» at the end of the list and «Whole university» visibility.",
                "Для общего курса, не относящегося ни к одному предмету, выберите «Не относится к предмету» в конце списка и видимость «Весь университет».",
                "Hiçbir derse bağlı olmayan genel kurs için listenin sonundaki «Bir derse bağlı değil» seçeneğini ve «Tüm üniversite» görünürlüğünü seçin.",
                "Für einen allgemeinen Kurs ohne Fach wählen Sie am Ende der Liste «Keinem Fach zugeordnet» und die Sichtbarkeit «Gesamte Universität».",
            ),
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
