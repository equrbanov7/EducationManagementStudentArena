#!/usr/bin/env python3
"""Sorğu nəticəsi — dəqiq rəqəmlər hər icazəli baxıcıya (sahib 2026-12-17): XLSX qeydindən «RİM hesabatı» çıxdı.

Yeni msgid-lər əlavə olunur və ``.mo`` yığılır; təkrar işlətmək təhlükəsizdir.
"""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")
CTX = "surveys.export"

ENTRIES = {
    "Dəqiq saylar və faizlər; k-dan az cavablı xana «<k» kimi gizlidir.": (
        "Exact counts and percentages; cells with fewer than k answers are hidden as «<k».",
        "Точные количества и проценты; ячейки, где ответов меньше k, скрыты как «<k».",
        "Kesin sayılar ve yüzdeler; k'dan az yanıtlı hücreler «<k» olarak gizlenir.",
        "Genaue Anzahlen und Prozentwerte; Zellen mit weniger als k Antworten sind als «<k» verborgen.",
    ),
}


def main():
    for index, lang in enumerate(LANGS):
        path = BASE / "locale" / lang / "LC_MESSAGES" / "django.po"
        known = {(entry.msgctxt, entry.msgid) for entry in polib.pofile(str(path))}
        with path.open("a", encoding="utf-8") as handle:
            for msgid, values in ENTRIES.items():
                if (CTX, msgid) in known:
                    continue
                text = msgid if lang == "az" else values[index - 1]
                quoted = [json.dumps(item, ensure_ascii=False) for item in (CTX, msgid, text)]
                handle.write("\nmsgctxt {}\nmsgid {}\nmsgstr {}\n".format(*quoted))
        polib.pofile(str(path)).save_as_mofile(str(path.with_suffix(".mo")))


if __name__ == "__main__":
    main()
