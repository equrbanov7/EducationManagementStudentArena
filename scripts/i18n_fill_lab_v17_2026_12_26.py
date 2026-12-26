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
        "Brend kitabçası": ("Brand book", "Брендбук", "Marka kitapçığı", "Markenhandbuch"),
        "Uydurma şirkətə nişan, palitra və şrift qurun, onları kartda, stəkanda, lövhədə və telefonda sınayın.": (
            "Build a logo, palette and typefaces for a fictional company, then try them on a card, a cup, a sign and a phone.",
            "Создайте знак, палитру и шрифты для вымышленной компании и проверьте их на визитке, стакане, вывеске и телефоне.",
            "Hayali bir şirket için amblem, renk paleti ve yazı tipleri kurun; kartta, bardakta, tabelada ve telefonda deneyin.",
            "Entwerfen Sie Logo, Farbpalette und Schriften für eine erfundene Firma und testen Sie sie auf Karte, Becher, Schild und Handy.",
        ),
        "İnfoqrafika": ("Infographics", "Инфографика", "İnfografik", "Infografik"),
        "Cədvələ uyğun qrafik seçin, yanıldıcı qrafikləri düzəldin və oxucunun gördüyünü həqiqətlə tutuşdurun.": (
            "Choose the right chart for a table, fix misleading charts and compare what the reader sees with the truth.",
            "Подберите график к таблице, исправьте вводящие в заблуждение графики и сравните увиденное читателем с истиной.",
            "Tabloya uygun grafiği seçin, yanıltıcı grafikleri düzeltin ve okurun gördüğünü gerçekle karşılaştırın.",
            "Wählen Sie das passende Diagramm zur Tabelle, korrigieren Sie irreführende Diagramme und vergleichen Sie den Eindruck des Lesers mit der Wahrheit.",
        ),
        "Əvvəl və sonra": ("Before and after", "До и после", "Önce ve sonra", "Vorher und nachher"),
        "Zəif hazırlanmış elanın, menyunun və vizit kartının problemlərini tapıb düzəldin, pərdəni çəkərək əvvəlki halı ilə müqayisə edin.": (
            "Find and fix the problems of a poorly made poster, menu and business card, then drag the curtain to compare with the original.",
            "Найдите и исправьте ошибки в слабо сделанных афише, меню и визитке, затем сдвигайте шторку и сравнивайте с исходным видом.",
            "Zayıf hazırlanmış afişin, menünün ve kartvizitin sorunlarını bulup düzeltin, perdeyi çekerek önceki hâliyle karşılaştırın.",
            "Finden und beheben Sie die Fehler eines schwachen Plakats, einer Speisekarte und einer Visitenkarte und vergleichen Sie mit dem Schieberegler vorher und nachher.",
        ),
        "Kompozisiya və tor": (
            "Composition and grid",
            "Композиция и сетка",
            "Kompozisyon ve ızgara",
            "Komposition und Raster",
        ),
        "Şəkli, başlığı və düyməni kadrda sürüşdürün: tərəzi vizual çəkini göstərir, üçdə bir və qızıl xətlər diqqətin yerini tapır.": (
            "Move the picture, title and button around the frame: the scales show visual weight, while the thirds and golden lines help place the point of attention.",
            "Двигайте изображение, заголовок и кнопку в кадре: весы показывают визуальный вес, а линии третей и золотого сечения помогают найти место для точки внимания.",
            "Görseli, başlığı ve düğmeyi çerçevede kaydırın: terazi görsel ağırlığı gösterir, üçte bir ve altın oran çizgileri dikkat noktasının yerini bulmaya yardım eder.",
            "Verschieben Sie Bild, Titel und Schaltfläche im Rahmen: Die Waage zeigt das visuelle Gewicht, Drittel- und Goldene-Schnitt-Linien helfen, den Blickpunkt zu setzen.",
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
        "Heykəl düzəltmə": ("Sculpting", "Лепка скульптуры", "Heykel yapımı", "Bildhauerei"),
        "Gil özəyi yonun, yapışdırın, dulus çarxında fırladın; material və işıq seçin, heykəlin kütləsini və dayanıqlığını ölçün.": (
            "Carve and build up a clay core, shape it on the potter's wheel, choose the material and light, and measure the sculpture's mass and stability.",
            "Срезайте и наращивайте глиняную заготовку, формуйте её на гончарном круге, выбирайте материал и свет, измеряйте массу и устойчивость скульптуры.",
            "Kil çekirdeği yontun, ekleyin, çömlekçi çarkında döndürün; malzeme ve ışık seçin, heykelin kütlesini ve dengesini ölçün.",
            "Bearbeiten Sie einen Tonkern, formen Sie ihn auf der Töpferscheibe, wählen Sie Material und Licht und messen Sie Masse und Standfestigkeit der Skulptur.",
        ),
        "Şrift emalatxanası": ("Type workshop", "Шрифтовая мастерская", "Yazı tipi atölyesi", "Schriftwerkstatt"),
        "Hərf aralarını gözlə bərabərləşdirin, mətn blokunu oxunaqlı edin, qarışıq elanı səliqəyə salın, ə, ğ, ı, İ hərflərini düzgün yığın.": (
            "Even out letter spacing by eye, make a text block readable, tidy up a jumbled notice and set the letters ə, ğ, ı, İ correctly.",
            "Выровняйте на глаз расстояния между буквами, сделайте текстовый блок удобочитаемым, приведите в порядок запутанное объявление и правильно наберите буквы ə, ğ, ı, İ.",
            "Harf aralarını gözle eşitleyin, metin bloğunu okunaklı yapın, karışık duyuruyu düzenleyin, ə, ğ, ı, İ harflerini doğru dizin.",
            "Gleichen Sie Buchstabenabstände nach Augenmaß aus, machen Sie einen Textblock lesbar, ordnen Sie einen unübersichtlichen Aushang und setzen Sie die Buchstaben ə, ğ, ı, İ richtig.",
        ),
        "Heykəllər muzeyi": ("Sculpture museum", "Музей скульптуры", "Heykel müzesi", "Skulpturenmuseum"),
        "Bakının abidələrindən və qədim daş qoçlardan Nike, Davud və «Mütəfəkkir»ə qədər otuz əsər: necə yonulub, nəyə baxmaq lazımdır.": (
            "Thirty works, from Baku's monuments and ancient stone rams to Nike, David and The Thinker: how they were carved and what to look at.",
            "Тридцать работ: от памятников Баку и древних каменных баранов до Ники, Давида и «Мыслителя». Как они созданы и на что смотреть.",
            "Bakü anıtlarından ve eski taş koçlardan Nike, Davut ve «Düşünen Adam»a kadar otuz eser: nasıl yontuldu, nelere bakmalı.",
            "Dreißig Werke von Bakus Denkmälern und alten Steinwiddern bis zu Nike, David und dem «Denker»: wie sie entstanden und worauf man achten sollte.",
        ),
        "Məşhur tablolar": ("Famous paintings", "Знаменитые картины", "Ünlü tablolar", "Berühmte Gemälde"),
        "Təbriz miniatürlərindən Van Qoq və Klimtə qədər otuz iki tablo. Yaxınlaşın, böyüdün, hər əsərin sirrini oxuyun.": (
            "Thirty-two paintings, from Tabriz miniatures to Van Gogh and Klimt. Step closer, zoom in and read the secret of each work.",
            "Тридцать две картины: от тебризских миниатюр до Ван Гога и Климта. Подойдите ближе, увеличьте и прочитайте секрет каждой работы.",
            "Tebriz minyatürlerinden Van Gogh ve Klimt'e kadar otuz iki tablo. Yaklaşın, büyütün, her eserin sırrını okuyun.",
            "Zweiunddreißig Gemälde von Täbris-Miniaturen bis zu van Gogh und Klimt. Treten Sie näher, vergrößern Sie und lesen Sie das Geheimnis jedes Werks.",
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
