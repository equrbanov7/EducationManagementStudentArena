#!/usr/bin/env python3
"""Laboratoriya v7 (2026-12-25): Memarlıq otağının mətnləri; yalnız yeni msgid-lər."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

# kontekst -> {msgid: (en, ru, tr, de)}
CONTEXTS = {
    "labs.science_room": {
        "Memarlıq": (
            "Architecture",
            "Архитектура",
            "Mimarlık",
            "Architektur",
        ),
        "Memarlıq otağı": (
            "Architecture room",
            "Кабинет архитектуры",
            "Mimarlık odası",
            "Architekturraum",
        ),
        "Memarlıq otağına daxil oldunuz": (
            "You entered the architecture room",
            "Вы вошли в кабинет архитектуры",
            "Mimarlık odasına girdiniz",
            "Sie haben den Architekturraum betreten",
        ),
        "Günəş, tağ, plan, zəlzələ və zalın səsi": (
            "Sun, arch, plan, earthquake and hall sound",
            "Солнце, арка, план, землетрясение и звук зала",
            "Güneş, kemer, plan, deprem ve salonun sesi",
            "Sonne, Bogen, Grundriss, Erdbeben und Raumklang",
        ),
        "Günəş və kölgə": (
            "Sun and shadow",
            "Солнце и тень",
            "Güneş ve gölge",
            "Sonne und Schatten",
        ),
        "Tağ və günbəz": (
            "Arch and dome",
            "Арка и купол",
            "Kemer ve kubbe",
            "Bogen und Kuppel",
        ),
        "Mənzil planı": (
            "Apartment plan",
            "План квартиры",
            "Daire planı",
            "Wohnungsgrundriss",
        ),
        "Zəlzələ və bina": (
            "Earthquake and building",
            "Землетрясение и здание",
            "Deprem ve bina",
            "Erdbeben und Gebäude",
        ),
        "Zalın akustikası": (
            "Hall acoustics",
            "Акустика зала",
            "Salon akustiği",
            "Raumakustik",
        ),
        "Divarın istiliyi": (
            "Heat through a wall",
            "Теплота стены",
            "Duvarın ısısı",
            "Wärme in der Wand",
        ),
        "Binanı döndərin, ili və saatı dəyişin; kölgənin həyətə nə vaxt düşdüyünü və otağa neçə saat günəş girdiyini tapın.": (
            "Turn the building, change the date and the hour; find when the shadow falls on the courtyard and how many hours of sun a room gets.",
            "Поворачивайте здание, меняйте дату и час; найдите, когда тень падает на двор и сколько часов солнца получает комната.",
            "Binayı döndürün, tarihi ve saati değiştirin; gölgenin avluya ne zaman düştüğünü ve odanın kaç saat güneş aldığını bulun.",
            "Drehen Sie das Gebäude, ändern Sie Datum und Stunde; finden Sie heraus, wann der Schatten auf den Hof fällt und wie viele Sonnenstunden ein Zimmer hat.",
        ),
        "Zənciri asın, tərsinə çevirib tağa çevirin; daş hörgünün niyə dayandığını və nə vaxt uçduğunu görün.": (
            "Hang a chain and flip it into an arch; see why masonry stands and when it falls.",
            "Подвесьте цепь и переверните её в арку; увидьте, почему каменная кладка стоит и когда рушится.",
            "Zinciri asın, ters çevirip kemere dönüştürün; taş örgünün neden ayakta durduğunu ve ne zaman yıkıldığını görün.",
            "Hängen Sie eine Kette auf und kehren Sie sie zum Bogen um; sehen Sie, warum Mauerwerk steht und wann es einstürzt.",
        ),
        "Divarları çəkin, qapı və pəncərə qoyun; sahə, işıq, keçid və təhlükəsizlik normalarını eyni planda ödəyin.": (
            "Draw walls, place doors and windows; meet the area, light, passage and safety norms in one plan.",
            "Чертите стены, ставьте двери и окна; выполните нормы площади, света, проходов и безопасности в одном плане.",
            "Duvarları çizin, kapı ve pencere yerleştirin; alan, ışık, geçiş ve güvenlik normlarını tek planda sağlayın.",
            "Zeichnen Sie Wände, setzen Sie Türen und Fenster; erfüllen Sie Flächen-, Licht-, Durchgangs- und Sicherheitsnormen in einem Plan.",
        ),
        "Bina yığın, yeri silkələyin, rezonansı tutun; dayaq, sönümləyici və kütlə ilə onu xilas edin.": (
            "Build a tower, shake the ground and catch the resonance; save it with bracing, dampers and a tuned mass.",
            "Соберите здание, встряхните землю, поймайте резонанс; спасите его связями, демпферами и массой.",
            "Bina kurun, zemini sallayın, rezonansı yakalayın; çapraz, sönümleyici ve kütle ile onu kurtarın.",
            "Bauen Sie ein Gebäude, rütteln Sie am Boden, finden Sie die Resonanz; retten Sie es mit Verstrebung, Dämpfern und Masse.",
        ),
        "Səsi buraxın, əksləri izləyin; divar materialını seçib zalı konsertə və mühazirəyə uyğunlaşdırın.": (
            "Release a sound and follow the reflections; choose wall materials to suit the hall for concerts and lectures.",
            "Выпустите звук и следите за отражениями; подберите материал стен для концерта и лекции.",
            "Sesi bırakın, yansımaları izleyin; duvar malzemesini seçip salonu konsere ve derse uygun hale getirin.",
            "Lassen Sie einen Ton los und verfolgen Sie die Reflexionen; wählen Sie Wandmaterial für Konzert und Vorlesung.",
        ),
        "Divarı qat-qat yığın; istilik itkisini, səthin temperaturunu və şehin harada düşdüyünü ölçün.": (
            "Build the wall layer by layer; measure heat loss, surface temperature and where dew forms.",
            "Соберите стену слой за слоем; измерьте теплопотери, температуру поверхности и место выпадения росы.",
            "Duvarı kat kat kurun; ısı kaybını, yüzey sıcaklığını ve çiyin nerede oluştuğunu ölçün.",
            "Bauen Sie die Wand Schicht für Schicht; messen Sie Wärmeverlust, Oberflächentemperatur und den Ort der Tauwasserbildung.",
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
