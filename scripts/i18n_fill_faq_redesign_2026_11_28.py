#!/usr/bin/env python3
"""«Ən çox verilən suallar» yenidən dizayn (sahib 2026-11-28): axtarış kartının izahı, sətirdəki «Videoda» nişanı
və onun izahı — yalnız yeni msgid-ləri əlavə edir."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

ENTRIES = {
    "django": {
        "": {
            "Sualınızı yazın və ya aşağıdakı siyahıdan seçin — hər cavabda addımlar və qısa video var.": {
                "en": "Type your question or pick one from the list below — every answer has steps and a short video.",
                "ru": "Введите вопрос или выберите его из списка ниже — в каждом ответе есть шаги и короткое видео.",
                "tr": "Sorunuzu yazın veya aşağıdaki listeden seçin — her cevapta adımlar ve kısa bir video var.",
                "de": "Geben Sie Ihre Frage ein oder wählen Sie sie unten aus — jede Antwort enthält Schritte und ein kurzes Video.",
            },
            "Videoda": {"en": "In video", "ru": "В видео", "tr": "Videoda izle", "de": "Im Video"},
            "Kabinet videosunda bu sualın yerindən izlə": {
                "en": "Watch this question in the dashboard video",
                "ru": "Смотреть этот вопрос в видео по кабинету",
                "tr": "Bu soruyu panel videosunda izle",
                "de": "Diese Frage im Video zum Kabinett ansehen",
            },
        },
    },
}


def quote(text):
    return json.dumps(text, ensure_ascii=False)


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
                    lines = ["msgctxt " + quote(context)] if context else []
                    lines += ["msgid " + quote(msgid), "msgstr " + quote(value)]
                    blocks.append("\n".join(lines) + "\n")
            if blocks:
                with path.open("a", encoding="utf-8") as handle:
                    handle.write("\n" + "\n".join(blocks))
            counts[f"{domain}/{lang}"] = len(blocks)
    print(json.dumps(counts, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    fill()
