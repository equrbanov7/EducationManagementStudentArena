#!/usr/bin/env python3
"""Yükləmə antivirus yoxlaması (core/upload_av.py, 2026-12-19): yalnız yeni msgid-ləri əlavə edir.

Mövcud tərcümələrə toxunmur; artıq olan (msgctxt, msgid) cütü ötürülür.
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
        "upload.security.error": {
            "Faylda zərərli proqram aşkarlandı, yükləmə rədd edildi.": t(
                "Malicious software was detected in the file; the upload was rejected.",
                "В файле обнаружена вредоносная программа, загрузка отклонена.",
                "Dosyada kötü amaçlı yazılım tespit edildi, yükleme reddedildi.",
                "In der Datei wurde Schadsoftware erkannt; der Upload wurde abgelehnt.",
            ),
            "Fayl yoxlanıla bilmədi, bir az sonra yenidən cəhd edin.": t(
                "The file could not be checked. Please try again a little later.",
                "Не удалось проверить файл. Повторите попытку немного позже.",
                "Dosya kontrol edilemedi. Lütfen biraz sonra tekrar deneyin.",
                "Die Datei konnte nicht geprüft werden. Bitte versuchen Sie es etwas später erneut.",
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
                    lines = ["#, python-format"] if "%s" in msgid else []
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
