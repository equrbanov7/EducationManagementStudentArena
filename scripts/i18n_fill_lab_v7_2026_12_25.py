#!/usr/bin/env python3
"""Laboratoriya v7 (2026-12-25): Memarlıq, Detektiv, Tarix və Turizm otaqlarının mətnləri; yalnız yeni msgid-lər."""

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
        "Detektiv": (
            "Detective",
            "Детектив",
            "Dedektif",
            "Detektiv",
        ),
        "Detektiv otağı": (
            "Detective room",
            "Кабинет детектива",
            "Dedektif odası",
            "Detektivraum",
        ),
        "Detektiv otağına daxil oldunuz": (
            "You entered the detective room",
            "Вы вошли в кабинет детектива",
            "Dedektif odasına girdiniz",
            "Sie haben den Detektivraum betreten",
        ),
        "Gizli izlər, dəlillər, saxta sənəd və kilidli otaq": (
            "Hidden traces, evidence, a forged document and a locked room",
            "Скрытые следы, улики, поддельный документ и запертая комната",
            "Gizli izler, deliller, sahte belge ve kilitli oda",
            "Verborgene Spuren, Beweise, ein gefälschtes Dokument und ein verschlossener Raum",
        ),
        "Muzeydə oğurluq": (
            "Theft at the museum",
            "Кража в музее",
            "Müzede hırsızlık",
            "Diebstahl im Museum",
        ),
        "Barmaq izi": (
            "Fingerprint",
            "Отпечаток пальца",
            "Parmak izi",
            "Fingerabdruck",
        ),
        "Saxta sənəd": (
            "Forged document",
            "Поддельный документ",
            "Sahte belge",
            "Gefälschtes Dokument",
        ),
        "İzlər danışır": (
            "Tracks tell the story",
            "Следы говорят",
            "İzler konuşuyor",
            "Spuren sprechen",
        ),
        "Alibi və vaxt xətti": (
            "Alibi and timeline",
            "Алиби и шкала времени",
            "Mazeret ve zaman çizelgesi",
            "Alibi und Zeitachse",
        ),
        "Kilidli otaq": (
            "Locked room",
            "Запертая комната",
            "Kilitli oda",
            "Verschlossener Raum",
        ),
        "Qaranlıq zalda fənər və UB lampa ilə gizli izləri tapın, dəlilləri birləşdirib əsərin kim tərəfindən götürüldüyünü sübut edin.": (
            "Find hidden traces in a dark hall with a torch and a UV lamp, link the evidence and prove who took the work.",
            "Найдите скрытые следы в тёмном зале с фонарём и УФ-лампой, свяжите улики и докажите, кто взял экспонат.",
            "Karanlık salonda fener ve UV lamba ile gizli izleri bulun, delilleri birleştirip eseri kimin aldığını kanıtlayın.",
            "Finden Sie im dunklen Saal mit Taschenlampe und UV-Lampe verborgene Spuren, verknüpfen Sie die Beweise und belegen Sie, wer das Werk nahm.",
        ),
        "İzi toz ilə üzə çıxarın, xətlərin naxışını və ayrılma nöqtələrini işarələyin, şübhəlilərin izləri ilə müqayisə edin.": (
            "Bring out a print with powder, mark the ridge pattern and branching points, and compare it with the suspects' prints.",
            "Проявите след порошком, отметьте узор линий и точки разветвления, сравните с отпечатками подозреваемых.",
            "İzi tozla ortaya çıkarın, çizgi desenini ve ayrılma noktalarını işaretleyin, şüphelilerin izleriyle karşılaştırın.",
            "Machen Sie den Abdruck mit Pulver sichtbar, markieren Sie Linienmuster und Verzweigungen und vergleichen Sie ihn mit den Verdächtigen.",
        ),
        "Mürəkkəbi rənglərə ayırın, kağıza UB və yandan işıq salın, silinmiş yazını oxuyub saxtanı tapın.": (
            "Separate ink into colours, light the paper with UV and from the side, read the erased text and find the forgery.",
            "Разделите чернила на цвета, осветите бумагу УФ и сбоку, прочтите стёртую запись и найдите подделку.",
            "Mürekkebi renklerine ayırın, kâğıda UV ve yandan ışık tutun, silinmiş yazıyı okuyup sahteyi bulun.",
            "Trennen Sie Tinte in Farben, beleuchten Sie das Papier mit UV und Streiflicht, lesen Sie den gelöschten Text und finden Sie die Fälschung.",
        ),
        "Ayaq və təkər izlərini ölçün; boyu, sürəti və əyləc yolunu hesablayıb hadisənin ardıcıllığını qurun.": (
            "Measure shoe and tyre tracks; work out height, speed and braking distance and rebuild the order of events.",
            "Измерьте следы обуви и шин; рассчитайте рост, скорость и тормозной путь и восстановите ход событий.",
            "Ayak ve lastik izlerini ölçün; boyu, hızı ve fren mesafesini hesaplayıp olayın sırasını kurun.",
            "Vermessen Sie Schuh- und Reifenspuren; berechnen Sie Körpergröße, Tempo und Bremsweg und rekonstruieren Sie den Ablauf.",
        ),
        "Kamera, bilet və telefon qeydlərini vaxt xəttinə düzün; ifadələrdəki ziddiyyəti tapıb kimin yalan dediyini göstərin.": (
            "Place camera, ticket and phone records on a timeline; find the contradiction and show who is lying.",
            "Расставьте записи камер, билетов и телефона на шкале времени; найдите противоречие и покажите, кто лжёт.",
            "Kamera, bilet ve telefon kayıtlarını zaman çizelgesine dizin; ifadelerdeki çelişkiyi bulup kimin yalan söylediğini gösterin.",
            "Ordnen Sie Kamera-, Ticket- und Telefondaten auf der Zeitachse; finden Sie den Widerspruch und zeigen Sie, wer lügt.",
        ),
        "Otaqdakı əşyaları araşdırın; işıq, ağırlıq, su və maqnit tapmacalarını həll edib qapının şifrəsini tapın.": (
            "Explore the objects in the room; solve puzzles with light, weight, water and a magnet to find the door code.",
            "Исследуйте предметы в комнате; решите загадки со светом, весом, водой и магнитом и найдите код двери.",
            "Odadaki eşyaları inceleyin; ışık, ağırlık, su ve mıknatıs bulmacalarını çözüp kapının şifresini bulun.",
            "Untersuchen Sie die Gegenstände im Raum; lösen Sie Rätsel mit Licht, Gewicht, Wasser und Magnet und finden Sie den Türcode.",
        ),
        "Tarix": (
            "History",
            "История",
            "Tarih",
            "Geschichte",
        ),
        "Tarix və siyasət otağı": (
            "History and politics room",
            "Кабинет истории и политики",
            "Tarih ve siyaset odası",
            "Raum für Geschichte und Politik",
        ),
        "Tarix və siyasət otağına daxil oldunuz": (
            "You entered the history and politics room",
            "Вы вошли в кабинет истории и политики",
            "Tarih ve siyaset odasına girdiniz",
            "Sie haben den Raum für Geschichte und Politik betreten",
        ),
        "Qazıntı, danışıqlar masası və seçki sistemləri": (
            "Excavation, negotiation table and electoral systems",
            "Раскопки, стол переговоров и избирательные системы",
            "Kazı, müzakere masası ve seçim sistemleri",
            "Ausgrabung, Verhandlungstisch und Wahlsysteme",
        ),
        "Qazıntı və yaş": (
            "Excavation and age",
            "Раскопки и возраст",
            "Kazı ve yaş",
            "Ausgrabung und Alter",
        ),
        "Təbəqələri fırça ilə açın, tapıntıları xəritəyə yazın və karbon-14 ilə yaşını hesablayıb hadisələri sıraya düzün.": (
            "Open the layers with a brush, map the finds, compute their age with carbon-14 and put events in order.",
            "Раскройте слои кистью, нанесите находки на план, вычислите возраст по углероду-14 и расставьте события.",
            "Katmanları fırçayla açın, buluntuları haritaya işleyin, karbon-14 ile yaşı hesaplayıp olayları sıralayın.",
            "Legen Sie die Schichten mit dem Pinsel frei, kartieren Sie die Funde, bestimmen Sie das Alter mit Kohlenstoff-14 und ordnen Sie die Ereignisse.",
        ),
        "Danışıqlar masası": (
            "Negotiation table",
            "Стол переговоров",
            "Müzakere masası",
            "Verhandlungstisch",
        ),
        "İki ölkənin maraqlarını öyrənin, güzəştləri tərəziyə qoyun və hər iki tərəfin imzalayacağı sazişi tapın.": (
            "Learn what two countries want, weigh concessions and find an agreement both sides will sign.",
            "Изучите интересы двух стран, взвесьте уступки и найдите соглашение, которое подпишут обе стороны.",
            "İki ülkenin çıkarlarını öğrenin, tavizleri tartın ve iki tarafın da imzalayacağı anlaşmayı bulun.",
            "Lernen Sie die Interessen zweier Länder kennen, wägen Sie Zugeständnisse ab und finden Sie ein Abkommen, das beide unterschreiben.",
        ),
        "Seçki sistemləri": (
            "Electoral systems",
            "Избирательные системы",
            "Seçim sistemleri",
            "Wahlsysteme",
        ),
        "Eyni səsləri müxtəlif qaydalarla sayın, dairələrin sərhədini çəkin və qalibin niyə dəyişdiyini görün.": (
            "Count the same votes under different rules, draw district borders and see why the winner changes.",
            "Посчитайте одни и те же голоса по разным правилам, проведите границы округов и увидите, почему меняется победитель.",
            "Aynı oyları farklı kurallarla sayın, bölge sınırlarını çizin ve kazananın neden değiştiğini görün.",
            "Zählen Sie dieselben Stimmen nach verschiedenen Regeln, ziehen Sie Wahlkreisgrenzen und sehen Sie, warum der Sieger wechselt.",
        ),
        "Turizm": (
            "Tourism",
            "Туризм",
            "Turizm",
            "Tourismus",
        ),
        "Turizm və coğrafiya otağı": (
            "Tourism and geography room",
            "Кабинет туризма и географии",
            "Turizm ve coğrafya odası",
            "Raum für Tourismus und Geografie",
        ),
        "Turizm və coğrafiya otağına daxil oldunuz": (
            "You entered the tourism and geography room",
            "Вы вошли в кабинет туризма и географии",
            "Turizm ve coğrafya odasına girdiniz",
            "Sie haben den Raum für Tourismus und Geografie betreten",
        ),
        "İpək Yolu marşrutu, otel idarəsi və xəritə": (
            "Silk Road route, hotel management and maps",
            "Маршрут Шёлкового пути, управление отелем и карта",
            "İpek Yolu rotası, otel yönetimi ve harita",
            "Seidenstraßen-Route, Hotelführung und Karte",
        ),
        "İpək Yolu marşrutu": (
            "Silk Road route",
            "Маршрут Шёлкового пути",
            "İpek Yolu rotası",
            "Seidenstraßen-Route",
        ),
        "Azərbaycan xəritəsində turun yolunu qurun; vaxtı, xərci və yorğunluğu tarazlayıb ən yaxşı marşrutu tapın.": (
            "Build a tour on the map of Azerbaijan; balance time, cost and fatigue to find the best route.",
            "Постройте тур на карте Азербайджана; уравновесьте время, расходы и усталость и найдите лучший маршрут.",
            "Azerbaycan haritasında tur yolunu kurun; süreyi, maliyeti ve yorgunluğu dengeleyip en iyi rotayı bulun.",
            "Stellen Sie auf der Karte Aserbaidschans eine Tour zusammen; wägen Sie Zeit, Kosten und Ermüdung ab und finden Sie die beste Route.",
        ),
        "Otel müdiri": (
            "Hotel manager",
            "Управляющий отелем",
            "Otel müdürü",
            "Hoteldirektor",
        ),
        "Otağın qiymətini gündən-günə idarə edin, ləğvləri nəzərə alın və mövsümü ən yaxşı gəlirlə bağlayın.": (
            "Manage the room price day by day, allow for cancellations and close the season with the best revenue.",
            "Управляйте ценой номера изо дня в день, учитывайте отмены и закройте сезон с лучшим доходом.",
            "Oda fiyatını günden güne yönetin, iptalleri hesaba katın ve sezonu en iyi gelirle kapatın.",
            "Steuern Sie den Zimmerpreis Tag für Tag, berücksichtigen Sie Stornierungen und schließen Sie die Saison mit dem besten Ertrag ab.",
        ),
        "Xəritə və relyef": (
            "Map and relief",
            "Карта и рельеф",
            "Harita ve kabartma",
            "Karte und Relief",
        ),
        "Relyefi əllə yoğurun, horizontalları oxuyun, yolun mailliyini ölçün və yastı xəritənin nəyi təhrif etdiyini görün.": (
            "Shape the relief by hand, read contour lines, measure a road's slope and see what a flat map distorts.",
            "Лепите рельеф руками, читайте горизонтали, измеряйте уклон дороги и смотрите, что искажает плоская карта.",
            "Kabartmayı elle şekillendirin, eşyükselti eğrilerini okuyun, yolun eğimini ölçün ve düz haritanın neyi bozduğunu görün.",
            "Formen Sie das Relief von Hand, lesen Sie Höhenlinien, messen Sie die Steigung einer Straße und sehen Sie, was eine flache Karte verzerrt.",
        ),
        "Zaman xəritəsi": (
            "Map of time",
            "Карта времени",
            "Zaman haritası",
            "Zeitkarte",
        ),
        "İlləri sürüşdürün, dövlətlərin sərhədi necə dəyişir görün; ərazinin üstünə basıb hökmdarı, paytaxtı və hadisələri oxuyun.": (
            "Move through the years and watch state borders change; click a territory to read about its ruler, capital and events.",
            "Двигайте годы и смотрите, как меняются границы государств; нажмите на территорию, чтобы узнать о правителе, столице и событиях.",
            "Yılları kaydırın, devletlerin sınırlarının nasıl değiştiğini görün; bölgeye tıklayıp hükümdarı, başkenti ve olayları okuyun.",
            "Schieben Sie die Jahre und sehen Sie, wie sich Staatsgrenzen ändern; klicken Sie auf ein Gebiet, um Herrscher, Hauptstadt und Ereignisse zu lesen.",
        ),
        "Kompas və azimut": (
            "Compass and bearing",
            "Компас и азимут",
            "Pusula ve azimut",
            "Kompass und Azimut",
        ),
        "Kompası tutub istiqaməti ölçün, iki azimutla yerinizi tapın və maqnit meylini nəzərə alıb gizli nöqtəyə çatın.": (
            "Take bearings with a compass, find your position from two of them, allow for magnetic declination and reach a hidden point.",
            "Измеряйте направление компасом, найдите своё место по двум азимутам, учтите магнитное склонение и дойдите до скрытой точки.",
            "Pusulayla yön ölçün, iki azimutla yerinizi bulun, manyetik sapmayı hesaba katıp gizli noktaya ulaşın.",
            "Peilen Sie mit dem Kompass, bestimmen Sie Ihren Standort aus zwei Azimuten, berücksichtigen Sie die Missweisung und erreichen Sie einen verborgenen Punkt.",
        ),
        "Qlobus və dünya": (
            "Globe and world",
            "Глобус и мир",
            "Küre ve dünya",
            "Globus und Welt",
        ),
        "Qlobusu fırladın, koordinatla yer tapın, iki şəhər arasında ən qısa yolu çəkin və saat qurşaqlarını hesablayın.": (
            "Spin the globe, find places by coordinates, draw the shortest path between two cities and work out time zones.",
            "Вращайте глобус, находите места по координатам, проведите кратчайший путь между городами и рассчитайте часовые пояса.",
            "Küreyi döndürün, koordinatla yer bulun, iki şehir arasındaki en kısa yolu çizin ve saat dilimlerini hesaplayın.",
            "Drehen Sie den Globus, finden Sie Orte über Koordinaten, zeichnen Sie den kürzesten Weg zwischen zwei Städten und berechnen Sie Zeitzonen.",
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
