"""Ana səhifə blokları (2026-12-26) — 5 kataloqa tərcümələr; mövcud sətirlərə toxunmur, sona əlavə edir."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

# kontekst -> {msgid: (en, ru, tr, de)}
CONTEXTS = {
    "announcements.model": {
        "Göstərilmir": (
            "Not shown",
            "Не показывается",
            "Gösterilmiyor",
            "Wird nicht angezeigt",
        ),
        "Tünd mavi": ("Dark blue", "Тёмно-синий", "Koyu mavi", "Dunkelblau"),
        "Qarlı": (
            "Snowy",
            "Со снегом",
            "Karlı",
            "Verschneit",
        ),
        "Yaşıl": (
            "Green",
            "Зелёный",
            "Yeşil",
            "Grün",
        ),
        "Bayram qırmızısı": (
            "Festive red",
            "Праздничный красный",
            "Bayram kırmızısı",
            "Festliches Rot",
        ),
    },
    "announcements.home": {
        "Keçid et": (
            "Open link",
            "Перейти",
            "Bağlantıyı aç",
            "Link öffnen",
        ),
    },
    "announcements.manage": {
        "Ana səhifədə blok": (
            "Block on the home page",
            "Блок на главной странице",
            "Ana sayfada blok",
            "Block auf der Startseite",
        ),
        "Blokun görünüşü": (
            "Block style",
            "Вид блока",
            "Blok görünümü",
            "Aussehen des Blocks",
        ),
        "Ana səhifə": (
            "Home page",
            "Главная страница",
            "Ana sayfa",
            "Startseite",
        ),
        "Ana səhifədə belə görünəcək": (
            "This is how it will look on the home page",
            "Так это будет выглядеть на главной странице",
            "Ana sayfada böyle görünecek",
            "So wird es auf der Startseite aussehen",
        ),
        "Blok ana səhifənin yuxarısında, yalnız seçdiyiniz auditoriyaya və seçdiyiniz vaxtda görünür. Başlıq, xülasə, şəkil və düymə bu formadan götürülür. Eyni anda ən çox 3 blok göstərilir.": (
            "The block appears at the top of the home page, only to the audience and during the time you choose. The title, summary, image and button come from this form. At most 3 blocks are shown at once.",
            "Блок показывается вверху главной страницы только выбранной аудитории и в выбранное время. Заголовок, краткое описание, изображение и кнопка берутся из этой формы. Одновременно показывается не более 3 блоков.",
            "Blok ana sayfanın üst kısmında, yalnızca seçtiğiniz kitleye ve seçtiğiniz zamanda görünür. Başlık, özet, görsel ve düğme bu formdan alınır. Aynı anda en fazla 3 blok gösterilir.",
            "Der Block erscheint oben auf der Startseite, nur für die gewählte Zielgruppe und im gewählten Zeitraum. Titel, Kurzfassung, Bild und Schaltfläche stammen aus diesem Formular. Es werden höchstens 3 Blöcke gleichzeitig angezeigt.",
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
