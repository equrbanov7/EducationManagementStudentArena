#!/usr/bin/env python3
"""Qiyabi tələbədə fəallıq üçün 1 qiymət (sahib 2026-12-03): yalnız yeni msgid-ləri əlavə edir, mövcudlara toxunmur."""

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
        "syllabus.assessment": {
            "Qiyabi tələbələrdə 1 qiymət kifayətdir.": t(
                "For part-time students 1 grade is enough.",
                "Для студентов заочной формы достаточно 1 оценки.",
                "Uzaktan (yarı zamanlı) öğrenciler için 1 not yeterlidir.",
                "Für Teilzeitstudierende genügt 1 Note.",
            ),
        },
        "__RUNTIME__": {
            "Qiyabi tələbələrdə fəallıq üçün 1 qiymət kifayətdir": t(
                "For part-time students 1 grade is enough for the activity score",
                "Для студентов заочной формы для балла активности достаточно 1 оценки",
                "Yarı zamanlı öğrenciler için etkinlik puanında 1 not yeterlidir",
                "Für Teilzeitstudierende genügt 1 Note für die Aktivitätspunktzahl",
            ),
            "Yandırılanda «ən azı 2 qiymət» qaydası qiyabi tələbələrə tətbiq olunmur: bütün fənlərdə 1 qiymət "
            "kifayətdir (1 qiymət 10 → 10). Əyani tələbələr üçün qayda dəyişmir. Qiyabi — tələbənin akademik "
            "qeydində və ya qrupunda təhsil forması «Qiyabi» olan tələbədir.": t(
                "When on, the «at least 2 grades» rule does not apply to part-time students: 1 grade is enough in "
                "every subject (1 grade of 10 → 10). The rule does not change for full-time students. Part-time — a "
                "student whose academic record or group has the education form «Part-time».",
                "Если включено, правило «минимум 2 оценки» не применяется к студентам заочной формы: по всем "
                "предметам достаточно 1 оценки (1 оценка 10 → 10). Для студентов очной формы правило не меняется. "
                "Заочный — студент, у которого в академической записи или в группе указана форма обучения «Заочная».",
                "Açıkken «en az 2 not» kuralı yarı zamanlı öğrencilere uygulanmaz: tüm derslerde 1 not yeterlidir "
                "(1 not 10 → 10). Tam zamanlı öğrenciler için kural değişmez. Yarı zamanlı — akademik kaydında veya "
                "grubunda öğrenim şekli «Yarı zamanlı» olan öğrencidir.",
                "Wenn aktiviert, gilt die Regel «mindestens 2 Noten» nicht für Teilzeitstudierende: In allen Fächern "
                "genügt 1 Note (1 Note 10 → 10). Für Vollzeitstudierende ändert sich die Regel nicht. Teilzeit — "
                "Studierende, deren Studienakte oder Gruppe die Studienform «Teilzeit» hat.",
            ),
        },
    },
}


def fill():
    from_runtime = None
    counts = {}
    for domain, contexts in ENTRIES.items():
        for lang in LANGS:
            path = BASE / "locale" / lang / "LC_MESSAGES" / f"{domain}.po"
            existing = {(e.msgctxt or "", e.msgid) for e in polib.pofile(path) if not e.obsolete}
            blocks = []
            for context, messages in contexts.items():
                if context == "__RUNTIME__":
                    context = from_runtime = from_runtime or runtime_context()
                for msgid, translations in messages.items():
                    if (context, msgid) in existing:
                        continue
                    value = msgid if lang == "az" else translations[lang]
                    lines = []
                    if "%(" in msgid:
                        lines.append("#, python-format")
                    if context:
                        lines.append("msgctxt " + quote(context))
                    lines += ["msgid " + quote(msgid), "msgstr " + quote(value)]
                    blocks.append("\n".join(lines) + "\n")
            if blocks:
                with path.open("a", encoding="utf-8") as handle:
                    handle.write("\n" + "\n".join(blocks))
            counts[f"{domain}/{lang}"] = len(blocks)
    print(json.dumps(counts, ensure_ascii=False, sort_keys=True))


def runtime_context():
    """``core.runtime_settings._CTX`` — mətndən oxunur (Django qurmadan)."""
    import re

    source = (BASE / "core" / "runtime_settings.py").read_text(encoding="utf-8")
    return re.search(r'^_CTX\s*=\s*"([^"]+)"', source, re.M).group(1)


if __name__ == "__main__":
    fill()
