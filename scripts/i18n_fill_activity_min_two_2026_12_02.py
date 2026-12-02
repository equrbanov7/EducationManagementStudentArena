#!/usr/bin/env python3
"""Fəallıq balında minimum 2 qiymət (sahib 2026-12-02): yalnız yeni msgid-ləri əlavə edir, mövcudlara toxunmur."""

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
        "registrar.journal": {
            "Cəmi 1 qiymət — 2-ci qiymət 0 sayılır": t(
                "Only 1 grade — the 2nd grade counts as 0",
                "Всего 1 оценка — 2-я оценка считается как 0",
                "Yalnızca 1 not — 2. not 0 sayılır",
                "Nur 1 Note — die 2. Note zählt als 0",
            ),
            "Ən azı 2 qiymət sayılır: ikinci qiymət yazılmayıbsa 0 hesablanır (10 + 0 → 5).": t(
                "At least 2 grades are counted: if the second grade is missing it counts as 0 (10 + 0 → 5).",
                "Учитываются минимум 2 оценки: если второй оценки нет, она считается как 0 (10 + 0 → 5).",
                "En az 2 not sayılır: ikinci not girilmemişse 0 olarak hesaplanır (10 + 0 → 5).",
                "Es werden mindestens 2 Noten gezählt: fehlt die zweite Note, zählt sie als 0 (10 + 0 → 5).",
            ),
        },
        "syllabus.assessment": {
            "Ən azı 2 qiymət sayılır: tələbənin semestrdə cəmi 1 qiyməti varsa, ikinci qiymət 0 hesablanır "
            "(məsələn, 10 + 0 = 5 bal).": t(
                "At least 2 grades are counted: if a student has only 1 grade in the semester, the second grade "
                "counts as 0 (for example, 10 + 0 = 5 points).",
                "Учитываются минимум 2 оценки: если у студента за семестр только 1 оценка, вторая считается как 0 "
                "(например, 10 + 0 = 5 баллов).",
                "En az 2 not sayılır: öğrencinin dönemde yalnızca 1 notu varsa ikinci not 0 olarak hesaplanır "
                "(örneğin, 10 + 0 = 5 puan).",
                "Es werden mindestens 2 Noten gezählt: Hat ein Studierender im Semester nur 1 Note, zählt die zweite "
                "als 0 (zum Beispiel 10 + 0 = 5 Punkte).",
            ),
        },
        "__RUNTIME__": {
            "Fəallıq balı üçün ən azı 2 qiymət": t(
                "At least 2 grades for the activity score",
                "Минимум 2 оценки для балла активности",
                "Etkinlik puanı için en az 2 not",
                "Mindestens 2 Noten für die Aktivitätspunktzahl",
            ),
            "Yandırılanda fəallıq balının ortası ən azı 2 qiymətə bölünür: tələbənin cəmi 1 seminar (və ya 1 "
            "laboratoriya) qiyməti varsa, ikinci qiymət 0 sayılır (10 + 0 → 5). Fəndə həm seminar, həm "
            "laboratoriya varsa 1 seminar + 1 laboratoriya qiyməti kifayətdir. Söndürüləndə orta yalnız "
            "yazılmış qiymətlərdən çıxarılır. Yalnız 2026/2027 və sonrakı semestrlərə aiddir.": t(
                "When on, the activity average is divided by at least 2 grades: if a student has only 1 seminar (or 1 "
                "lab) grade, the second grade counts as 0 (10 + 0 → 5). If the subject has both seminars and labs, "
                "1 seminar + 1 lab grade is enough. When off, the average uses only the grades entered. Applies only "
                "to 2026/2027 and later semesters.",
                "Если включено, среднее балла активности делится минимум на 2 оценки: если у студента только 1 оценка "
                "за семинар (или 1 за лабораторную), вторая считается как 0 (10 + 0 → 5). Если по предмету есть и "
                "семинары, и лабораторные, достаточно 1 оценки за семинар + 1 за лабораторную. Если выключено, "
                "среднее считается только по выставленным оценкам. Относится только к семестрам 2026/2027 и позже.",
                "Açıkken etkinlik ortalaması en az 2 nota bölünür: öğrencinin yalnızca 1 seminer (veya 1 laboratuvar) "
                "notu varsa ikinci not 0 sayılır (10 + 0 → 5). Derste hem seminer hem laboratuvar varsa 1 seminer + 1 "
                "laboratuvar notu yeterlidir. Kapalıyken ortalama yalnızca girilen notlardan hesaplanır. Yalnızca "
                "2026/2027 ve sonraki dönemler için geçerlidir.",
                "Wenn aktiviert, wird der Aktivitätsdurchschnitt durch mindestens 2 Noten geteilt: Hat ein "
                "Studierender nur 1 Seminar- (oder 1 Labor-)Note, zählt die zweite als 0 (10 + 0 → 5). Hat das Fach "
                "Seminare und Labore, genügen 1 Seminar- + 1 Labornote. Wenn deaktiviert, zählen nur die eingetragenen "
                "Noten. Gilt nur für Semester ab 2026/2027.",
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
