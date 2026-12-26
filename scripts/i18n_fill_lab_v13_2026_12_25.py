#!/usr/bin/env python3
"""Laboratoriya v13 (2026-12-25): Tarix otağında «Dünya tarixi» kartının mətnləri; yalnız yeni msgid-lər."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

# kontekst -> {msgid: (en, ru, tr, de)}
CONTEXTS = {
    "labs.science_room": {
        "Dünya tarixi": ("World history", "Всемирная история", "Dünya tarihi", "Weltgeschichte"),
        "Qədim dünyadan bu günə səkkiz dövr: lenti çəkin, dövlətlər və hadisələr dəyişsin; eyni vaxtda Azərbaycanda nə baş verdiyini görün.": (
            "Eight eras from the ancient world to today: drag the timeline to see states and events change, and what was happening in Azerbaijan at the same time.",
            "Восемь эпох от древнего мира до наших дней: двигайте ленту — меняются государства и события; смотрите, что в это же время происходило в Азербайджане.",
            "Eski dünyadan bugüne sekiz dönem: şeridi sürükleyin, devletler ve olaylar değişsin; aynı anda Azerbaycan'da ne olduğunu görün.",
            "Acht Epochen von der Antike bis heute: Ziehen Sie die Zeitleiste, Staaten und Ereignisse wechseln; sehen Sie, was zur selben Zeit in Aserbaidschan geschah.",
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
