#!/usr/bin/env python3
"""Yazıla bilməyən xanaların saxlanmış qaralaması (form_draft.js) — tərcümələr (2026-12-26). Təkrar işə salmaq olar."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")
CTX = "core.offline"
# msgid: (en, ru, tr, de)
ENTRIES = {
    "Bu xanalar artıq bağlıdır, yazdığınız jurnala düşməyib. Dəyərlər itməsin deyə burada saxlanılıb:": (
        "These cells are now closed, so what you typed was not saved to the journal. The values are kept here so they are not lost:",
        "Эти ячейки уже закрыты, введённое вами не попало в журнал. Значения сохранены здесь, чтобы не потеряться:",
        "Bu hücreler artık kapalı, yazdıklarınız jurnala geçmedi. Değerler kaybolmasın diye burada saklandı:",
        "Diese Zellen sind jetzt geschlossen, Ihre Eingaben wurden nicht ins Journal übernommen. Die Werte bleiben hier erhalten:",
    ),
    "Oxudum, bağla": ("Got it, close", "Прочитано, закрыть", "Okudum, kapat", "Gelesen, schließen"),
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


if __name__ == "__main__":
    main()
