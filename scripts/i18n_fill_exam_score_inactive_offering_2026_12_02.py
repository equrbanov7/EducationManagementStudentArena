#!/usr/bin/env python3
"""Ləğv olunmuş jurnala imtahan balı yazılmır (2026-12-02) — yalnız yeni msgid (``registrar.exam_score_entry``).

İmtahan Mərkəzi ekranı ``is_active=False`` açılışa midterm / final yazmır. Mövcud tərcümələrə toxunmur;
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
        "registrar.exam_score_entry": {
            (
                "Bu fənn jurnalı ləğv olunub (aktiv deyil) — imtahan balı yazıla bilməz. "
                "Tələbələrin aktiv jurnalını seçin."
            ): t(
                "This subject journal has been cancelled (inactive) — exam scores cannot be entered. "
                "Choose the students' active journal.",
                "Этот журнал предмета отменён (неактивен) — экзаменационный балл записать нельзя. "
                "Выберите активный журнал студентов.",
                "Bu ders defteri iptal edilmiş (aktif değil) — sınav puanı girilemez. "
                "Öğrencilerin aktif defterini seçin.",
                "Dieses Fachjournal wurde storniert (inaktiv) — Prüfungsnoten können nicht eingetragen werden. "
                "Wählen Sie das aktive Journal der Studierenden.",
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
