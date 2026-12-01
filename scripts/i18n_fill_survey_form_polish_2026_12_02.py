#!/usr/bin/env python3
"""Sorğu cavab forması (sahib 2026-12-02): yeni dizayn + neytral NPS ucları + «Doldur» yeni tabda — yalnız yeni msgid-lər.

Başlıq kartının nişanları («Könüllü», «Sual sayı: N»), «* işarəli suallar məcburidir» qeydi, standart NPS ucları
«Ən aşağı / Ən yüksək» (köhnə «Heç ehtimal etmirəm / Mütləq» əvəzinə) və kabinetdə «(yeni tabda açılır)» ipucu.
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
        "surveys.respond": {
            "Ən aşağı": t("Lowest", "Самая низкая", "En düşük", "Am niedrigsten"),
            "Ən yüksək": t("Highest", "Самая высокая", "En yüksek", "Am höchsten"),
            "Sorğu haqqında": t("About this survey", "Об опросе", "Anket hakkında", "Über die Umfrage"),
            "Könüllü": t("Voluntary", "Добровольный", "Gönüllü", "Freiwillig"),
            "Sual sayı: %(n)s": t("Questions: %(n)s", "Вопросов: %(n)s", "Soru sayısı: %(n)s", "Fragen: %(n)s"),
            "işarəli suallar məcburidir": t(
                "marks a required question",
                "— обязательный вопрос",
                "işaretli sorular zorunludur",
                "kennzeichnet Pflichtfragen",
            ),
        },
        "surveys.inbox": {
            "(yeni tabda açılır)": t(
                "(opens in a new tab)", "(откроется в новой вкладке)", "(yeni sekmede açılır)", "(öffnet in neuem Tab)"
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
