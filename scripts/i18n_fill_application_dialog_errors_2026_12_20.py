#!/usr/bin/env python3
"""Müraciət dialoqlarının səhv mesajları — şöbə/növ seçilməyib, mətn qısadır (2026-12-20).

Yalnız yeni msgid-ləri əlavə edir, mövcud tərcümələrə toxunmur.
"""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

#: {kontekst: {msgid (AZ): (en, ru, tr, de)}}
RAW = {
    "applications": {
        "Müraciətin göndəriləcəyi şöbəni siyahıdan seçin.": (
            "Choose the department to send the request to.",
            "Выберите в списке отдел, в который нужно направить обращение.",
            "Başvurunun gönderileceği birimi listeden seçin.",
            "Wählen Sie in der Liste die Abteilung aus, an die die Anfrage gehen soll.",
        ),
        "Yönləndirmə qeydi ən azı {min} simvol olmalıdır.": (
            "The forwarding note must be at least {min} characters long.",
            "Примечание к перенаправлению должно содержать не менее {min} символов.",
            "Yönlendirme notu en az {min} karakter olmalıdır.",
            "Die Notiz zur Weiterleitung muss mindestens {min} Zeichen lang sein.",
        ),
        "Yazdığım cavab da müraciət sahibinə göndərilsin:": (
            "Also send the reply I wrote to the applicant:",
            "Также отправить заявителю написанный мной ответ:",
            "Yazdığım yanıt da başvuru sahibine gönderilsin:",
            "Auch meine geschriebene Antwort an den Antragsteller senden:",
        ),
        "Müraciətin növünü seçin.": (
            "Choose the type of the request.",
            "Выберите тип обращения.",
            "Başvurunun türünü seçin.",
            "Wählen Sie die Art der Anfrage aus.",
        ),
        "Mövzu ən azı {min} simvol olmalıdır.": (
            "The subject must be at least {min} characters long.",
            "Тема должна содержать не менее {min} символов.",
            "Konu en az {min} karakter olmalıdır.",
            "Der Betreff muss mindestens {min} Zeichen lang sein.",
        ),
        "Müraciətin mətni ən azı {min} simvol olmalıdır.": (
            "The text of the request must be at least {min} characters long.",
            "Текст обращения должен содержать не менее {min} символов.",
            "Başvuru metni en az {min} karakter olmalıdır.",
            "Der Text der Anfrage muss mindestens {min} Zeichen lang sein.",
        ),
    },
}

ENTRIES = {
    context: {msgid: dict(zip(LANGS, (msgid, *texts))) for msgid, texts in messages.items()}
    for context, messages in RAW.items()
}


def quote(text):
    return json.dumps(text, ensure_ascii=False)


def fill():
    counts = {}
    for lang in LANGS:
        path = BASE / "locale" / lang / "LC_MESSAGES" / "django.po"
        existing = {(e.msgctxt or "", e.msgid) for e in polib.pofile(path) if not e.obsolete}
        blocks = []
        for context, messages in ENTRIES.items():
            for msgid, translations in messages.items():
                if (context, msgid) in existing:
                    continue
                lines = ["msgctxt " + quote(context), "msgid " + quote(msgid), "msgstr " + quote(translations[lang])]
                blocks.append("\n".join(lines) + "\n")
        if blocks:
            with path.open("a", encoding="utf-8") as handle:
                handle.write("\n" + "\n".join(blocks))
        counts[lang] = len(blocks)
    print(json.dumps(counts, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    fill()
