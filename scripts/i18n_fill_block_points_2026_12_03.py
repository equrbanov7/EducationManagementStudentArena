#!/usr/bin/env python3
"""Sual bankında bölmə üzrə bal (sahib 2026-12-03) — yalnız yeni msgid-lər.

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


_POINTS_LABEL = t("Points (each question)", "Баллы (каждый вопрос)", "Puan (her soru)", "Punkte (je Frage)")

ENTRIES = {
    "django": {
        "exams.template.create_question_bank": {
            "Bal (hər sual)": _POINTS_LABEL,
            "Boş: hər sual öz balı": t(
                "Blank: each question keeps its own points",
                "Пусто: у каждого вопроса свои баллы",
                "Boş: her soru kendi puanını korur",
                "Leer: jede Frage behält ihre Punkte",
            ),
        },
        "exams.model.question_block.field": {
            "Bal (hər sual)": _POINTS_LABEL,
        },
        "exams.model.question_block.help": {
            "Bölmənin hər sualının balı. Boş qalsa hər sual öz balını saxlayır.": t(
                "Points for every question in the section. If blank, each question keeps its own points.",
                "Баллы за каждый вопрос раздела. Если пусто, у каждого вопроса остаются свои баллы.",
                "Bölümdeki her sorunun puanı. Boş bırakılırsa her soru kendi puanını korur.",
                "Punkte für jede Frage des Abschnitts. Leer: jede Frage behält ihre eigenen Punkte.",
            ),
        },
        "exams.form.question.placeholder": {
            "Boş: bölmənin balı (yoxdursa 1)": t(
                "Blank: the section's points (or 1)",
                "Пусто: баллы раздела (или 1)",
                "Boş: bölümün puanı (yoksa 1)",
                "Leer: Punkte des Abschnitts (sonst 1)",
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
