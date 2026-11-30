#!/usr/bin/env python3
"""Laboratoriya otağı v4 (sahib 2026-11-29) — beş yeni təcrübə kartı və səs düyməsi; yalnız yeni msgid-ləri əlavə edir.

Şablon: apps/labs/templates/labs/science_room/panel.html (context «labs.science_room»)."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")
CTX = "labs.science_room"

T = {
    "Avtomobilin hərəkəti": ("Car motion", "Движение автомобиля", "Otomobilin hareketi", "Bewegung des Autos"),
    "Qazı və əyləci idarə edin, sürəti, təcili və gedilən yolu qrafiklərdən oxuyun, əyləc yolunu ölçün.": (
        "Work the throttle and brake, read speed, acceleration and distance from the graphs, and measure braking distance.",
        "Управляйте газом и тормозом, читайте скорость, ускорение и путь по графикам, измерьте тормозной путь.",
        "Gazı ve freni kontrol edin, hızı, ivmeyi ve alınan yolu grafiklerden okuyun, fren mesafesini ölçün.",
        "Bedienen Sie Gas und Bremse, lesen Sie Geschwindigkeit, Beschleunigung und Weg aus den Diagrammen und messen Sie den Bremsweg.",
    ),
    "Toqquşmalar": ("Collisions", "Столкновения", "Çarpışmalar", "Stöße"),
    "Arabacıqları toqquşdurun və ya partlayışla ayırın, impulsun və enerjinin saxlanmasını yoxlayın.": (
        "Collide the carts or push them apart with an explosion, and check conservation of momentum and energy.",
        "Столкните тележки или разведите их взрывом, проверьте сохранение импульса и энергии.",
        "Arabaları çarpıştırın veya patlamayla ayırın, momentumun ve enerjinin korunumunu sınayın.",
        "Lassen Sie die Wagen zusammenstoßen oder durch eine Explosion auseinanderfliegen und prüfen Sie Impuls- und Energieerhaltung.",
    ),
    "İstilik və hal dəyişməsi": (
        "Heat and phase change",
        "Теплота и фазовые переходы",
        "Isı ve hâl değişimi",
        "Wärme und Phasenübergang",
    ),
    "Buzu qızdırın: əriməni, qaynamanı və qızma əyrisini müşahidə edin, istilik miqdarını hesablayın.": (
        "Heat ice: watch it melt and boil, follow the heating curve and calculate the heat supplied.",
        "Нагрейте лёд: наблюдайте плавление, кипение и кривую нагревания, рассчитайте количество теплоты.",
        "Buzu ısıtın: erimeyi, kaynamayı ve ısınma eğrisini gözlemleyin, ısı miktarını hesaplayın.",
        "Erhitzen Sie Eis: Beobachten Sie Schmelzen, Sieden und die Erwärmungskurve und berechnen Sie die Wärmemenge.",
    ),
    "Reaksiya konstruktoru": ("Reaction builder", "Конструктор реакций", "Tepkime kurucu", "Reaktionsbaukasten"),
    "İstənilən reaksiyanın tənliyini yazın: əmsallar tarazlanır, molekullar toqquşur, reaksiya gözünüzün önündə baş verir.": (
        "Type the equation of any reaction: the coefficients are balanced, the molecules collide and the reaction happens before your eyes.",
        "Запишите уравнение любой реакции: коэффициенты уравниваются, молекулы сталкиваются, реакция идёт у вас на глазах.",
        "İstediğiniz tepkimenin denklemini yazın: katsayılar denkleştirilir, moleküller çarpışır, tepkime gözünüzün önünde gerçekleşir.",
        "Schreiben Sie die Gleichung einer beliebigen Reaktion: Die Koeffizienten werden ausgeglichen, die Moleküle stoßen zusammen, die Reaktion läuft vor Ihren Augen ab.",
    ),
    "Funksiya qrafikləri": ("Function graphs", "Графики функций", "Fonksiyon grafikleri", "Funktionsgraphen"),
    "Öz funksiyanızı yazın: qrafiki, kökləri, ekstremumları və kəsişmələri dərhal görün, parametrləri sürgü ilə dəyişin.": (
        "Type your own function: see its graph, zeros, extrema and intersections at once, and change parameters with sliders.",
        "Запишите свою функцию: сразу увидите график, нули, экстремумы и пересечения, меняйте параметры ползунком.",
        "Kendi fonksiyonunuzu yazın: grafiği, kökleri, ekstremumları ve kesişimleri anında görün, parametreleri sürgüyle değiştirin.",
        "Geben Sie Ihre eigene Funktion ein: Graph, Nullstellen, Extrema und Schnittpunkte erscheinen sofort, Parameter ändern Sie per Schieberegler.",
    ),
    "Öz funksiyanızı yazın və ya nöqtələri sürüşdürün, düz xəttin tənliyini və bucaq əmsalını kəşf edin.": (
        "Type your own function or drag the points, and discover the line's equation and slope.",
        "Запишите свою функцию или перетащите точки, откройте уравнение прямой и угловой коэффициент.",
        "Kendi fonksiyonunuzu yazın veya noktaları sürükleyin, doğrunun denklemini ve eğimini keşfedin.",
        "Geben Sie Ihre eigene Funktion ein oder ziehen Sie die Punkte und entdecken Sie Geradengleichung und Steigung.",
    ),
    "Səs": ("Sound", "Звук", "Ses düzeyi", "Ton"),
    "Səsi aç / söndür (M)": (
        "Sound on / off (M)",
        "Включить / выключить звук (M)",
        "Sesi aç / kapat (M)",
        "Ton ein / aus (M)",
    ),
    "Səs açıqdır": ("Sound is on", "Звук включён", "Ses açık", "Ton ist an"),
    "Səs söndürüldü": ("Sound is off", "Звук выключен", "Ses kapatıldı", "Ton ist aus"),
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
