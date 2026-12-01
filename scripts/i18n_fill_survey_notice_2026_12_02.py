#!/usr/bin/env python3
"""Kabinetdə gözləyən sorğu lenti (sahib 2026-12-02) — yalnız yeni msgid-lər (``surveys.notice``).

«Sizin üçün doldurulmalı sorğu var: «…»» + «Sorğunu doldur» / «Sonra». Mövcud tərcümələrə toxunmur;
təkrar işlətmək təhlükəsizdir.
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
        "surveys.notice": {
            "Sizin üçün doldurulmalı sorğu var": t(
                "You have a survey to fill in",
                "Вам нужно заполнить опрос",
                "Doldurmanız gereken bir anket var",
                "Sie haben eine Umfrage auszufüllen",
            ),
            "Sizin üçün doldurulmalı məcburi sorğu var": t(
                "You have a mandatory survey to fill in",
                "Вам нужно заполнить обязательный опрос",
                "Doldurmanız gereken zorunlu bir anket var",
                "Sie haben eine Pflichtumfrage auszufüllen",
            ),
            "Son gün: %(day)s.": t(
                "Deadline: %(day)s.", "Последний день: %(day)s.", "Son tarih: %(day)s.", "Frist: %(day)s."
            ),
            "Doldurmaq bir neçə dəqiqə çəkir.": t(
                "It takes a few minutes.",
                "Это займёт несколько минут.",
                "Doldurmak birkaç dakika sürer.",
                "Das Ausfüllen dauert nur wenige Minuten.",
            ),
            "Gözləyən digər sorğular: %(n)s": t(
                "Other pending surveys: %(n)s",
                "Другие ожидающие опросы: %(n)s",
                "Bekleyen diğer anketler: %(n)s",
                "Weitere offene Umfragen: %(n)s",
            ),
            "Sorğunu doldur": t("Fill in the survey", "Заполнить опрос", "Anketi doldur", "Umfrage ausfüllen"),
            "Sonra": t("Later", "Позже", "Daha sonra", "Später"),
            "Müəllimin tədrisinin qiymətləndirilməsi": t(
                "Teaching evaluation",
                "Оценка преподавания",
                "Öğretimin değerlendirilmesi",
                "Bewertung der Lehre",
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
