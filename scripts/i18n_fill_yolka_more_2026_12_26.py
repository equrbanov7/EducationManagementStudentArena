"""Yolka: yeni oyuncaqlar və «Qış rejimi» (2026-12-26) — 5 kataloqa tərcümələr; sona əlavə edir."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

# kontekst -> {msgid: (en, ru, tr, de)}
CONTEXTS = {
    "labs.yolka": {
        "Ürək": (
            "Heart",
            "Сердце",
            "Kalp",
            "Herz",
        ),
        "Qoza": (
            "Pine cone",
            "Шишка",
            "Kozalak",
            "Zapfen",
        ),
        "Şam": (
            "Candle",
            "Свеча",
            "Mum",
            "Kerze",
        ),
        "Əlcək": (
            "Mitten",
            "Варежка",
            "Eldiven",
            "Fäustling",
        ),
        "Qar adamı": (
            "Snowman",
            "Снеговик",
            "Kardan adam",
            "Schneemann",
        ),
        "Buz salxımı": (
            "Icicles",
            "Сосульки",
            "Buz sarkıtı",
            "Eiszapfen",
        ),
        "Evcik": (
            "Little house",
            "Домик",
            "Küçük ev",
            "Häuschen",
        ),
        "Buta": (
            "Paisley (buta)",
            "Бута",
            "Şal deseni (buta)",
            "Paisley (Buta)",
        ),
        "Qış rejimi": (
            "Winter mode",
            "Зимний режим",
            "Kış modu",
            "Wintermodus",
        ),
        "Ortalamanız hələ hesablanmayıb: birinci pillənin oyuncaqları açıqdır. Ortalama yüksəldikcə daha gözəl oyuncaqlar açılır.": (
            "Your average has not been calculated yet: the first-level ornaments are available. Nicer ornaments unlock as your average rises.",
            "Ваш средний балл ещё не рассчитан: доступны игрушки первого уровня. С ростом среднего балла открываются более красивые игрушки.",
            "Ortalamanız henüz hesaplanmadı: ilk kademenin süsleri açık. Ortalamanız yükseldikçe daha güzel süsler açılır.",
            "Ihr Durchschnitt wurde noch nicht berechnet: Der Schmuck der ersten Stufe ist verfügbar. Mit steigendem Durchschnitt wird schönerer Schmuck freigeschaltet.",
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
