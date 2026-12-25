#!/usr/bin/env python3
"""Laboratoriya v12 (2026-12-25): Tarix otağından sərgi zallarına aparan iki kartın mətnləri; yalnız yeni msgid-lər."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

# kontekst -> {msgid: (en, ru, tr, de)}
CONTEXTS = {
    "core.runtime_settings": {
        "Dövlətlərin sərhədinin illər üzrə dəyişməsi. Tarixlərin mənbəyi Vikipediyadır, sərhədlər sxematikdir. Tarix kafedrası səhv tapsa, düzəldilənə qədər söndürün; söndürülü ikən otaqda heç kimə görünmür.": (
            "How state borders changed over the years. Dates are sourced from Wikipedia and borders are schematic. If the History department finds a mistake, switch it off until it is fixed; while off, nobody sees it in the room.",
            "Изменение границ государств по годам. Источник дат — Википедия, границы схематичны. Если кафедра истории найдёт ошибку, отключите карту до исправления; в отключённом виде её никто не видит.",
            "Devlet sınırlarının yıllara göre değişimi. Tarihlerin kaynağı Vikipedi'dir, sınırlar şematiktir. Tarih bölümü hata bulursa düzeltilene kadar kapatın; kapalıyken odada kimse görmez.",
            "Wie sich Staatsgrenzen im Lauf der Jahre änderten. Quelle der Daten ist Wikipedia, die Grenzen sind schematisch. Findet der Lehrstuhl für Geschichte einen Fehler, schalten Sie die Karte bis zur Korrektur aus; ausgeschaltet sieht sie niemand.",
        ),
    },
    "labs.science_room": {
        "Şəhidlərimizin və Milli Qəhrəmanlarımızın xatirə zalı": (
            "Memorial hall of our martyrs and National Heroes",
            "Мемориальный зал наших шехидов и Национальных героев",
            "Şehitlerimizin ve Millî Kahramanlarımızın anma salonu",
            "Gedenksaal für unsere Märtyrer und Nationalhelden",
        ),
        "Zala daxil ol": ("Enter the hall", "Войти в зал", "Salona gir", "Saal betreten"),
        "Şəhidlər və Milli Qəhrəmanlar": (
            "Martyrs and National Heroes",
            "Шехиды и Национальные герои",
            "Şehitler ve Millî Kahramanlar",
            "Märtyrer und Nationalhelden",
        ),
        "Xatirə zalı: Şəhidlər xiyabanı, Qara Yanvar, Xocalı, Milli Qəhrəmanlar və Vətən müharibəsi. Lövhələrə yaxınlaşın, onların hekayəsini oxuyun.": (
            "Memorial hall: Martyrs' Lane, Black January, Khojaly, National Heroes and the Patriotic War. Step up to the plaques and read their stories.",
            "Мемориальный зал: Аллея шехидов, Чёрный январь, Ходжалы, Национальные герои и Отечественная война. Подойдите к стендам и прочитайте их истории.",
            "Anma salonu: Şehitler Hıyabanı, Kara Ocak, Hocalı, Millî Kahramanlar ve Vatan Savaşı. Levhalara yaklaşın, hikâyelerini okuyun.",
            "Gedenksaal: Allee der Märtyrer, Schwarzer Januar, Chodschali, Nationalhelden und der Vaterländische Krieg. Treten Sie an die Tafeln heran und lesen Sie ihre Geschichten.",
        ),
        "Tariximizin simaları": (
            "Faces of our history",
            "Лица нашей истории",
            "Tarihimizin simaları",
            "Gesichter unserer Geschichte",
        ),
        "Sərgi zalı: Heydər Əliyev, İlham Əliyev və tariximizin şairləri, alimləri, maarifçiləri. Zalda gəzin və lövhələri oxuyun.": (
            "Exhibition hall: Heydar Aliyev, Ilham Aliyev and the poets, scholars and educators of our history. Walk through the hall and read the plaques.",
            "Выставочный зал: Гейдар Алиев, Ильхам Алиев, а также поэты, учёные и просветители нашей истории. Пройдитесь по залу и прочитайте стенды.",
            "Sergi salonu: Haydar Aliyev, İlham Aliyev ve tarihimizin şairleri, bilginleri, aydınları. Salonda gezin ve levhaları okuyun.",
            "Ausstellungssaal: Heydər Əliyev, İlham Əliyev sowie Dichter, Gelehrte und Aufklärer unserer Geschichte. Gehen Sie durch den Saal und lesen Sie die Tafeln.",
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
