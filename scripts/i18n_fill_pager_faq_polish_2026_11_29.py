#!/usr/bin/env python3
"""Vahid səhifələmə komponenti + FAQ cilalanması (sahib 2026-11-29) — yalnız yeni msgid-ləri əlavə edir.

Server: templates/partials/_pagination.html (context «partials.pagination»), FAQ «Daha N sual göstər».
Klient: static/js/ems_pager.js eyni mətnləri djangojs kataloqundan oxuyur."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

PAGER = {
    "Səhifələmə": {"en": "Pagination", "ru": "Пагинация", "tr": "Sayfalama", "de": "Seitennavigation"},
    "Əvvəlki səhifə": {
        "en": "Previous page",
        "ru": "Предыдущая страница",
        "tr": "Önceki sayfa",
        "de": "Vorherige Seite",
    },
    "Növbəti səhifə": {"en": "Next page", "ru": "Следующая страница", "tr": "Sonraki sayfa", "de": "Nächste Seite"},
    "Səhifə %(number)s": {
        "en": "Page %(number)s",
        "ru": "Страница %(number)s",
        "tr": "Sayfa %(number)s",
        "de": "Seite %(number)s",
    },
    "%(total)s nəticədən %(first)s–%(last)s": {
        "en": "%(first)s–%(last)s of %(total)s",
        "ru": "%(first)s–%(last)s из %(total)s",
        "tr": "%(total)s sonuçtan %(first)s–%(last)s",
        "de": "%(first)s–%(last)s von %(total)s",
    },
}

ENTRIES = {
    "django": {
        "partials.pagination": PAGER,
        "": {
            "Daha %(number)s sual göstər": {
                "en": "Show %(number)s more questions",
                "ru": "Показать ещё %(number)s вопросов",
                "tr": "%(number)s soru daha göster",
                "de": "%(number)s weitere Fragen anzeigen",
            },
        },
    },
    "djangojs": {
        "partials.pagination": {
            "action_prev": {"az": "Əvvəlki", "en": "Previous", "ru": "Назад", "tr": "Önceki", "de": "Zurück"},
            "action_next": {"az": "Növbəti", "en": "Next", "ru": "Далее", "tr": "Sonraki", "de": "Weiter"},
            **PAGER,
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
                    value = translations.get(lang, msgid)
                    flags = ["#, python-format"] if "%(" in msgid else []
                    lines = flags + (["msgctxt " + quote(context)] if context else [])
                    lines += ["msgid " + quote(msgid), "msgstr " + quote(value)]
                    blocks.append("\n".join(lines) + "\n")
            if blocks:
                with path.open("a", encoding="utf-8") as handle:
                    handle.write("\n" + "\n".join(blocks))
            counts[f"{domain}/{lang}"] = len(blocks)
    print(json.dumps(counts, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    fill()
