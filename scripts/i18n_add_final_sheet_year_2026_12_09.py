#!/usr/bin/env python3
"""EMSArena i18n — 2026-12-09: «Yekun bal vərəqi» — tədris ili başlıqda + qiymət şkalası altlıqda.

``django`` kataloquna beş dildə əlavə edir (``registrar.final_sheet`` + hərflərin sözlə adı ``registrar.grade_word``);
AZ msgstr = msgid. İdempotent. Polib işlədilmir (bütün faylı yenidən sarır) — mətn kimi sona əlavə olunur.
İstifadə:  python scripts/i18n_add_final_sheet_year_2026_12_09.py
"""

import os
import subprocess

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ("az", "en", "ru", "tr", "de")
CTX = "registrar.final_sheet"
WORD = "registrar.grade_word"

#: (domen, kontekst, msgid) → (en, ru, tr, de)
STRINGS = {
    ("django", CTX, "Tədris ili"): ("Academic year", "Учебный год", "Eğitim-öğretim yılı", "Studienjahr"),
    ("django", CTX, "Qiymət şkalası: %(scale)s"): (
        "Grading scale: %(scale)s",
        "Шкала оценок: %(scale)s",
        "Not ölçeği: %(scale)s",
        "Notenskala: %(scale)s",
    ),
    ("django", WORD, "əla"): ("excellent", "отлично", "mükemmel", "ausgezeichnet"),
    ("django", WORD, "çox yaxşı"): ("very good", "очень хорошо", "çok iyi", "sehr gut"),
    ("django", WORD, "yaxşı"): ("good", "хорошо", "iyi", "gut"),
    ("django", WORD, "kafi"): ("satisfactory", "удовлетворительно", "orta", "befriedigend"),
    ("django", WORD, "qənaətbəxş"): ("sufficient", "достаточно", "yeterli", "ausreichend"),
    ("django", WORD, "qeyri-kafi"): ("fail", "неудовлетворительно", "yetersiz", "nicht bestanden"),
}


def _quote(text: str) -> str:
    return '"' + text.replace("\\", "\\\\").replace('"', '\\"') + '"'


def main():
    """Kataloqun sonuna mətn kimi əlavə edir (polib bütün faylı yenidən sardığı üçün işlədilmir)."""
    for domain in ("django",):
        for index, lang in enumerate(LOCALES):
            path = os.path.join(BASE, "locale", lang, "LC_MESSAGES", f"{domain}.po")
            with open(path, encoding="utf-8") as handle:
                text = handle.read()
            chunks = []
            for (dom, ctx, msgid), translations in STRINGS.items():
                head = f"msgctxt {_quote(ctx)}\nmsgid {_quote(msgid)}\n"
                if dom != domain or head in text:
                    continue
                msgstr = msgid if lang == "az" else translations[index - 1]
                flag = "#, python-format\n" if "%(" in msgid else ""
                chunks.append(f"\n{flag}{head}msgstr {_quote(msgstr)}\n")
            if not text.endswith("\n"):
                text += "\n"
            with open(path, "w", encoding="utf-8") as handle:
                handle.write(text + "".join(chunks))
            subprocess.check_call(["msgfmt", "--check-format", "-o", path[:-3] + ".mo", path])
            print(f"{domain}/{lang}: +{len(chunks)}")


if __name__ == "__main__":
    main()
