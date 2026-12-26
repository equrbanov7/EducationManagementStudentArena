#!/usr/bin/env python3
"""Laboratoriya (2026-12-26): sərgi zalının musiqisi; yalnız yeni msgid-lər."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

# kontekst -> {msgid: (en, ru, tr, de)}
CONTEXTS = {
    "labs.science_room": {
        "Bu zalın öz musiqisi yoxdur.": (
            "This hall has no music of its own.",
            "У этого зала нет своей музыки.",
            "Bu salonun kendi müziği yok.",
            "Dieser Saal hat keine eigene Musik.",
        ),
        "Hazır zalın musiqisini yalnız RİM dəyişir.": (
            "Only the digital centre changes the music of a ready-made hall.",
            "Музыку готового зала меняет только цифровой центр.",
            "Hazır salonun müziğini yalnızca dijital merkez değiştirir.",
            "Die Musik eines fertigen Saals ändert nur das Digitalzentrum.",
        ),
        "Musiqi MP3, M4A və ya OGG formatında olmalıdır.": (
            "The music must be an MP3, M4A or OGG file.",
            "Музыка должна быть в формате MP3, M4A или OGG.",
            "Müzik MP3, M4A veya OGG biçiminde olmalıdır.",
            "Die Musik muss im Format MP3, M4A oder OGG vorliegen.",
        ),
        "Musiqinin həcmi %(mb)s MB-dan çox olmamalıdır.": (
            "The music file must not exceed %(mb)s MB.",
            "Размер музыкального файла не должен превышать %(mb)s МБ.",
            "Müzik dosyası %(mb)s MB boyutunu aşmamalıdır.",
            "Die Musikdatei darf %(mb)s MB nicht überschreiten.",
        ),
        "Fayl musiqi kimi oxunmadı.": (
            "The file could not be read as music.",
            "Файл не удалось прочитать как музыку.",
            "Dosya müzik olarak okunamadı.",
            "Die Datei konnte nicht als Musik gelesen werden.",
        ),
        "Musiqi faylını seçin.": (
            "Choose a music file.",
            "Выберите музыкальный файл.",
            "Müzik dosyasını seçin.",
            "Wählen Sie eine Musikdatei.",
        ),
        "Musiqinin adını yazın.": (
            "Enter the title of the music.",
            "Введите название музыки.",
            "Müziğin adını yazın.",
            "Geben Sie den Titel der Musik ein.",
        ),
    },
}


def quote(text):
    return json.dumps(text, ensure_ascii=False)


def fill():
    counts = {}
    for i, lang in enumerate(LANGS):
        path = BASE / "locale" / lang / "LC_MESSAGES" / "django.po"
        existing = {(e.msgctxt or "", e.msgid) for e in polib.pofile(str(path)) if not e.obsolete}
        blocks = []
        for ctx, table in CONTEXTS.items():
            for msgid, tr in table.items():
                if (ctx, msgid) in existing:
                    continue
                value = msgid if lang == "az" else tr[i - 1]
                blocks.append(f"msgctxt {quote(ctx)}\nmsgid {quote(msgid)}\nmsgstr {quote(value)}\n")
        if blocks:
            with path.open("a", encoding="utf-8") as handle:
                handle.write("\n" + "\n".join(blocks))
        counts[lang] = len(blocks)
    print(json.dumps(counts, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    fill()
