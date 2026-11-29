#!/usr/bin/env python3
"""Laboratoriya otağı v3 (sahib 2026-11-29) — yeni kartlar, tapşırıqlar, ixrac, axtarış; yalnız yeni msgid-ləri əlavə edir.

Şablon: apps/labs/templates/labs/science_room/panel.html (context «labs.science_room»)."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")
CTX = "labs.science_room"

T = {
    "{count} təcrübə": ("{count} experiments", "Опытов: {count}", "{count} deney", "{count} Experimente"),
    "{done}/{total} tapşırıq": (
        "{done}/{total} tasks",
        "Заданий: {done}/{total}",
        "{done}/{total} görev",
        "{done}/{total} Aufgaben",
    ),
    "Atılan cismin hərəkəti": ("Projectile motion", "Движение брошенного тела", "Eğik atış hareketi", "Wurfbewegung"),
    "Batareyanı, lampaları və açarı lövhəyə qoşun, cərəyanı və gərginliyi ölçün.": (
        "Wire the battery, bulbs and switch on the board, then measure current and voltage.",
        "Подключите батарею, лампы и ключ на плате, измерьте ток и напряжение.",
        "Pili, lambaları ve anahtarı devre tahtasına bağlayın, akımı ve gerilimi ölçün.",
        "Verbinden Sie Batterie, Lampen und Schalter auf dem Steckbrett und messen Sie Strom und Spannung.",
    ),
    "Başqa söz yazın və ya bütün fənləri seçin.": (
        "Try another word or select all subjects.",
        "Попробуйте другое слово или выберите все предметы.",
        "Başka bir kelime deneyin veya tüm dersleri seçin.",
        "Versuchen Sie ein anderes Wort oder wählen Sie alle Fächer.",
    ),
    "Bu təcrübənin şəklini yadda saxlamaq alınmadı.": (
        "Could not save an image of this experiment.",
        "Не удалось сохранить изображение этого опыта.",
        "Bu deneyin görüntüsü kaydedilemedi.",
        "Das Bild dieses Experiments konnte nicht gespeichert werden.",
    ),
    "Büretdən titrant damızdırın, indikatorun rəng dəyişməsini tutun və pH əyrisindən qatılığı tapın.": (
        "Drip titrant from the burette, catch the indicator's colour change and find the concentration from the pH curve.",
        "Добавляйте титрант из бюретки, поймайте смену окраски индикатора и найдите концентрацию по кривой pH.",
        "Büretten titrant damlatın, indikatörün renk değişimini yakalayın ve pH eğrisinden derişimi bulun.",
        "Tropfen Sie Titrant aus der Bürette, erfassen Sie den Farbumschlag und bestimmen Sie die Konzentration aus der pH-Kurve.",
    ),
    "Bütün tapşırıqlar yerinə yetirildi — əla iş!": (
        "All tasks completed — great work!",
        "Все задания выполнены — отличная работа!",
        "Tüm görevler tamamlandı — harika iş!",
        "Alle Aufgaben erledigt — großartige Arbeit!",
    ),
    "CSV — Excel-də açılır": (
        "CSV — opens in Excel",
        "CSV — открывается в Excel",
        "CSV — Excel'de açılır",
        "CSV — öffnet sich in Excel",
    ),
    "Dovşan və tülküləri çəmənə buraxın, populyasiya dalğalarını Lotka–Volterra modeli ilə müqayisə edin.": (
        "Release rabbits and foxes on the meadow and compare population waves with the Lotka–Volterra model.",
        "Выпустите кроликов и лис на луг и сравните колебания популяций с моделью Лотки–Вольтерры.",
        "Tavşanları ve tilkileri çayıra bırakın, nüfus dalgalarını Lotka–Volterra modeliyle karşılaştırın.",
        "Lassen Sie Hasen und Füchse auf die Wiese und vergleichen Sie die Populationswellen mit dem Lotka-Volterra-Modell.",
    ),
    "Elektrik dövrəsi": ("Electric circuit", "Электрическая цепь", "Elektrik devresi", "Stromkreis"),
    "Fasilə / davam (Boşluq)": (
        "Pause / resume (Space)",
        "Пауза / продолжить (Пробел)",
        "Duraklat / devam (Boşluk)",
        "Pause / weiter (Leertaste)",
    ),
    "Fayl yükləndi": ("File downloaded", "Файл загружен", "Dosya indirildi", "Datei heruntergeladen"),
    "Jurnalda ixrac olunacaq ölçmə yoxdur.": (
        "There are no measurements in the journal to export.",
        "В журнале нет измерений для экспорта.",
        "Günlükte dışa aktarılacak ölçüm yok.",
        "Im Protokoll gibt es keine Messungen zum Exportieren.",
    ),
    "Lazer şüasını şüşəyə, prizmaya və linzaya yönəldin, bucaqları ölçün.": (
        "Aim the laser at glass, a prism and lenses, and measure the angles.",
        "Направьте лазер на стекло, призму и линзы и измерьте углы.",
        "Lazeri cama, prizmaya ve merceklere yöneltin, açıları ölçün.",
        "Richten Sie den Laser auf Glas, Prisma und Linsen und messen Sie die Winkel.",
    ),
    "Nöqtəni çevrə üzrə fırladın, sinusoidi çəkin və dalğanı əllə qurun.": (
        "Spin the point around the circle, trace the sine wave and build waves by hand.",
        "Вращайте точку по окружности, рисуйте синусоиду и стройте волны вручную.",
        "Noktayı çember üzerinde döndürün, sinüs eğrisini çizin ve dalgayı elle kurun.",
        "Drehen Sie den Punkt um den Kreis, zeichnen Sie die Sinuskurve und bauen Sie Wellen von Hand.",
    ),
    "PNG — hesabata əlavə edin": (
        "PNG — add it to your report",
        "PNG — добавьте в отчёт",
        "PNG — rapora ekleyin",
        "PNG — für Ihren Bericht",
    ),
    "Planet orbitləri": ("Planetary orbits", "Орбиты планет", "Gezegen yörüngeleri", "Planetenbahnen"),
    "Planeti itələyin, elliptik orbiti, sahələr qanununu və periodu ölçün.": (
        "Launch a planet and measure its elliptical orbit, the law of areas and the period.",
        "Запустите планету и измерьте эллиптическую орбиту, закон площадей и период.",
        "Gezegeni fırlatın; eliptik yörüngeyi, alanlar yasasını ve periyodu ölçün.",
        "Starten Sie einen Planeten und messen Sie Ellipsenbahn, Flächensatz und Umlaufzeit.",
    ),
    "Sıfırla (R)": ("Reset (R)", "Сбросить (R)", "Baştan başlat (R)", "Zurücksetzen (R)"),
    "Tam ekran (F)": ("Full screen (F)", "Во весь экран (F)", "Tam ekran modu (F)", "Vollbild (F)"),
    "Tapşırıq yerinə yetirildi": ("Task completed", "Задание выполнено", "Görev tamamlandı", "Aufgabe erledigt"),
    "Tapşırıqlar": ("Tasks", "Задания", "Görevler", "Aufgaben"),
    "Titrləmə": ("Titration", "Титрование", "Titrasyon", "Titration"),
    "Topun bucağını və sürətini qurun, mərmini atıb hədəfi vurun, uçuş məsafəsini ölçün.": (
        "Set the cannon's angle and speed, hit the target and measure the range.",
        "Задайте угол и скорость пушки, попадите в цель и измерьте дальность полёта.",
        "Topun açısını ve hızını ayarlayın, hedefi vurun ve menzili ölçün.",
        "Stellen Sie Winkel und Geschwindigkeit der Kanone ein, treffen Sie das Ziel und messen Sie die Wurfweite.",
    ),
    "Təcrübə axtar": ("Search experiments", "Поиск опытов", "Deney ara", "Experimente suchen"),
    "Təcrübə axtar: fotoeffekt, pH, orbit…": (
        "Search: photoelectric, pH, orbit…",
        "Поиск: фотоэффект, pH, орбита…",
        "Ara: fotoelektrik, pH, yörünge…",
        "Suchen: Fotoeffekt, pH, Umlaufbahn…",
    ),
    "Təcrübənin şəkli": ("Experiment image", "Изображение опыта", "Deneyin görüntüsü", "Bild des Experiments"),
    "Uyğun təcrübə tapılmadı": (
        "No matching experiments",
        "Подходящих опытов не найдено",
        "Eşleşen deney bulunamadı",
        "Keine passenden Experimente",
    ),
    "Vahid çevrə və sinusoid": (
        "Unit circle and sine wave",
        "Единичная окружность и синусоида",
        "Birim çember ve sinüs eğrisi",
        "Einheitskreis und Sinuskurve",
    ),
    "Yadda saxla (S)": ("Save (S)", "Сохранить (S)", "Kaydet (S)", "Speichern (S)"),
    "Yırtıcı və şikar": ("Predator and prey", "Хищник и жертва", "Avcı ve av", "Räuber und Beute"),
    "Ölçmə cədvəli": ("Measurement table", "Таблица измерений", "Ölçüm tablosu", "Messtabelle"),
    "İxrac": ("Export", "Экспорт", "Dışa aktar", "Exportieren"),
    "İşığın sınması": ("Refraction of light", "Преломление света", "Işığın kırılması", "Lichtbrechung"),
}


def quote(text):
    return json.dumps(text, ensure_ascii=False)


def fill():
    counts = {}
    for i, lang in enumerate(LANGS):
        path = BASE / "locale" / lang / "LC_MESSAGES" / "django.po"
        existing = {(e.msgctxt or "", e.msgid) for e in polib.pofile(path) if not e.obsolete}
        blocks = []
        for msgid, tr in T.items():
            if (CTX, msgid) in existing:
                continue
            value = msgid if lang == "az" else tr[i - 1]
            blocks.append(f"msgctxt {quote(CTX)}\nmsgid {quote(msgid)}\nmsgstr {quote(value)}\n")
        if blocks:
            with path.open("a", encoding="utf-8") as handle:
                handle.write("\n" + "\n".join(blocks))
        counts[lang] = len(blocks)
    print(json.dumps(counts, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    fill()
