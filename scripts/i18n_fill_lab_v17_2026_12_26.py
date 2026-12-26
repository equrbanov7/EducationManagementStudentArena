#!/usr/bin/env python3
"""Laboratoriya v17 (2026-12-26): dəhlizin istiqamətləri, dizayn otağının yeni təcrübələri, muzey zalları və sərgiyə göndərmə; yalnız yeni msgid-lər sona yazılır."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

# kontekst -> {msgid: (en, ru, tr, de)}
CONTEXTS = {
    "labs.science_room": {
        "Təbriklər! Semestrin qalibi: {name}": (
            "Congratulations! Winner of the semester: {name}",
            "Поздравляем! Победитель семестра: {name}",
            "Tebrikler! Dönemin birincisi: {name}",
            "Herzlichen Glückwunsch! Semestersieger: {name}",
        ),
        "Təbiət elmləri": ("Natural sciences", "Естественные науки", "Doğa bilimleri", "Naturwissenschaften"),
        "Texnologiya və mühəndislik": (
            "Technology and engineering",
            "Технологии и инженерия",
            "Teknoloji ve mühendislik",
            "Technik und Ingenieurwesen",
        ),
        "Humanitar elmlər və sənət": (
            "Humanities and arts",
            "Гуманитарные науки и искусство",
            "Beşerî bilimler ve sanat",
            "Geisteswissenschaften und Kunst",
        ),
        "Biznes və cəmiyyət": (
            "Business and society",
            "Бизнес и общество",
            "İşletme ve toplum",
            "Wirtschaft und Gesellschaft",
        ),
        "Təsvir": ("Description", "Описание", "Açıklama", "Beschreibung"),
        "Sərgiyə göndər": (
            "Send to the exhibition",
            "Отправить на выставку",
            "Sergiye gönder",
            "Zur Ausstellung einreichen",
        ),
        "Təsdiqdən sonra virtual zalda asılır": (
            "Hung in the virtual hall after approval",
            "После одобрения размещается в виртуальном зале",
            "Onaydan sonra sanal salonda sergilenir",
            "Wird nach der Freigabe im virtuellen Saal gezeigt",
        ),
        "Sərgidəki işlərim": (
            "My works in the exhibition",
            "Мои работы на выставке",
            "Sergideki çalışmalarım",
            "Meine Werke in der Ausstellung",
        ),
        "Rəng əlçatanlığı": (
            "Colour accessibility",
            "Доступность цвета",
            "Renk erişilebilirliği",
            "Farbliche Barrierefreiheit",
        ),
        "Metro xəritəsinə, qrafikə və formaya rəngi fərqli görən insanın gözü ilə baxın, itən fərqləri tapıb düzəldin.": (
            "Look at a metro map, a chart and a form through the eyes of a person who sees colour differently, then find and fix the differences that disappear.",
            "Посмотрите на схему метро, график и форму глазами человека, который иначе видит цвета, найдите и исправьте исчезающие различия.",
            "Metro haritasına, grafiğe ve forma renkleri farklı gören birinin gözüyle bakın, kaybolan farkları bulup düzeltin.",
            "Betrachten Sie einen U-Bahn-Plan, ein Diagramm und ein Formular mit den Augen eines Menschen, der Farben anders sieht, und beheben Sie verschwindende Unterschiede.",
        ),
        "Əvvəl və sonra": ("Before and after", "До и после", "Önce ve sonra", "Vorher und nachher"),
        "Zəif hazırlanmış elanın, menyunun və vizit kartının problemlərini tapıb düzəldin, pərdəni çəkərək əvvəlki halı ilə müqayisə edin.": (
            "Find and fix the problems of a poorly made poster, menu and business card, then drag the curtain to compare with the original.",
            "Найдите и исправьте ошибки в слабо сделанных афише, меню и визитке, затем сдвигайте шторку и сравнивайте с исходным видом.",
            "Zayıf hazırlanmış afişin, menünün ve kartvizitin sorunlarını bulup düzeltin, perdeyi çekerek önceki hâliyle karşılaştırın.",
            "Finden und beheben Sie die Fehler eines schwachen Plakats, einer Speisekarte und einer Visitenkarte und vergleichen Sie mit dem Schieberegler vorher und nachher.",
        ),
        "İnterfeys dizaynı": ("Interface design", "Дизайн интерфейса", "Arayüz tasarımı", "Interface-Design"),
        "Telefon ekranını komponentlərdən yığın, istifadəçinin yolunu qısaldın və maketi şərti istifadəçilərlə sınayın.": (
            "Build a phone screen from components, shorten the user’s path and try the mock-up with simulated users.",
            "Соберите экран телефона из компонентов, сократите путь пользователя и проверьте макет на условных пользователях.",
            "Telefon ekranını bileşenlerden kurun, kullanıcının yolunu kısaltın ve maketi sanal kullanıcılarla deneyin.",
            "Bauen Sie einen Smartphone-Bildschirm aus Komponenten, verkürzen Sie den Weg der Nutzer und erproben Sie den Entwurf mit simulierten Nutzern.",
        ),
        "Parça və divar kağızı": ("Fabric and wallpaper", "Ткань и обои", "Kumaş ve duvar kâğıdı", "Stoff und Tapete"),
        "Plitədə motivləri düzün, kənardan keçəni o biri tərəfdə davam etdirin, rulonu az itki ilə kəsib naxışı pərdədə və divarda görün.": (
            "Arrange motifs on a tile, continue the ones that cross the edge on the other side, cut the roll with little waste and see the pattern on a curtain and a wall.",
            "Расставьте мотивы на плитке, продолжите выходящие за край с другой стороны, раскроите рулон с малыми отходами и посмотрите узор на шторе и стене.",
            "Motifleri karoya yerleştirin, kenardan taşanı öbür tarafta sürdürün, ruloyu az fireyle kesip deseni perdede ve duvarda görün.",
            "Ordnen Sie Motive auf einer Kachel an, setzen Sie über den Rand ragende auf der anderen Seite fort, schneiden Sie die Rolle mit wenig Verschnitt zu und sehen Sie das Muster an Vorhang und Wand.",
        ),
    }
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
