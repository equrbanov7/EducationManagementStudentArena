"""Fırlanan 3D yolka (2026-12-26) — 5 kataloqa tərcümələr; mövcud sətirlərə toxunmur, sona əlavə edir."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

# kontekst -> {msgid: (en, ru, tr, de)}
CONTEXTS = {
    "labs.yolka": {
        "Yolkanın görünüşü": (
            "Tree view",
            "Вид ёлки",
            "Ağacın görünümü",
            "Baumansicht",
        ),
        "Sola fırlat": (
            "Rotate left",
            "Повернуть влево",
            "Sola döndür",
            "Nach links drehen",
        ),
        "Sağa fırlat": (
            "Rotate right",
            "Повернуть вправо",
            "Sağa döndür",
            "Nach rechts drehen",
        ),
        "Yaxınlaşdır": (
            "Zoom in",
            "Приблизить",
            "Yakınlaştır",
            "Vergrößern",
        ),
        "Uzaqlaşdır": (
            "Zoom out",
            "Отдалить",
            "Uzaklaştır",
            "Verkleinern",
        ),
        "Yolkanı barmaqla və ya siçanla fırladın, sonra istədiyiniz budağa toxunun. Klaviatura ilə: yolkanı seçin və ox düymələri ilə yeri dəyişin (Shift ilə daha iri addım).": (
            "Rotate the tree with your finger or mouse, then tap any branch you like. With the keyboard: select the tree and move the spot with the arrow keys (hold Shift for bigger steps).",
            "Поверните ёлку пальцем или мышью, затем коснитесь любой ветки. С клавиатуры: выберите ёлку и меняйте место стрелками (с Shift шаг крупнее).",
            "Ağacı parmağınızla veya fareyle döndürün, ardından istediğiniz dala dokunun. Klavyeyle: ağacı seçin ve yeri ok tuşlarıyla değiştirin (Shift ile daha büyük adım).",
            "Drehen Sie den Baum mit dem Finger oder der Maus und tippen Sie dann auf einen beliebigen Zweig. Mit der Tastatur: Baum auswählen und die Stelle mit den Pfeiltasten ändern (mit Umschalt größere Schritte).",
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
