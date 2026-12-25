#!/usr/bin/env python3
"""Laboratoriya v7 (2026-12-25): Memarlıq və Detektiv otaqlarının mətnləri; yalnız yeni msgid-lər."""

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
