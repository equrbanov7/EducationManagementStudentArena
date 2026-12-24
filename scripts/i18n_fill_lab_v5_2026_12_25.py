#!/usr/bin/env python3
"""Laboratoriya v5 (2026-12-25): 4 yeni otaq və universitet səviyyəli 21 təcrübənin qapı və kart mətnləri; yalnız yeni msgid-lər.

Təcrübənin səhnə mətnləri digər otaqlardakı kimi yalnız azərbaycancadır və kataloqa düşmür."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

# kontekst -> {msgid: (en, ru, tr, de)}
CONTEXTS = {
    "labs.science_room": {
        "Mühəndislik": (
            "Engineering",
            "Инженерия",
            "Mühendislik",
            "Ingenieurwesen",
        ),
        "İqtisadiyyat": (
            "Economics",
            "Экономика",
            "İktisat",
            "Wirtschaft",
        ),
        "Psixologiya": (
            "Psychology",
            "Психология",
            "Psikoloji",
            "Psychologie",
        ),
        "Dilçilik": (
            "Linguistics",
            "Лингвистика",
            "Dilbilim",
            "Sprachwissenschaft",
        ),
        "Mühəndislik otağı": (
            "Engineering room",
            "Кабинет инженерии",
            "Mühendislik odası",
            "Ingenieurraum",
        ),
        "İqtisadiyyat otağı": (
            "Economics room",
            "Кабинет экономики",
            "İktisat odası",
            "Wirtschaftsraum",
        ),
        "Psixologiya otağı": (
            "Psychology room",
            "Кабинет психологии",
            "Psikoloji odası",
            "Psychologieraum",
        ),
        "Dilçilik otağı": (
            "Linguistics room",
            "Кабинет лингвистики",
            "Dilbilim odası",
            "Linguistikraum",
        ),
        "Mühəndislik otağına daxil oldunuz": (
            "You have entered the engineering room",
            "Вы вошли в кабинет инженерии",
            "Mühendislik odasına girdiniz",
            "Sie haben den Ingenieurraum betreten",
        ),
        "İqtisadiyyat otağına daxil oldunuz": (
            "You have entered the economics room",
            "Вы вошли в кабинет экономики",
            "İktisat odasına girdiniz",
            "Sie haben den Wirtschaftsraum betreten",
        ),
        "Psixologiya otağına daxil oldunuz": (
            "You have entered the psychology room",
            "Вы вошли в кабинет психологии",
            "Psikoloji odasına girdiniz",
            "Sie haben den Psychologieraum betreten",
        ),
        "Dilçilik otağına daxil oldunuz": (
            "You have entered the linguistics room",
            "Вы вошли в кабинет лингвистики",
            "Dilbilim odasına girdiniz",
            "Sie haben den Linguistikraum betreten",
        ),
        "Körpülər, rəqəmsal sxemlər, avtomatik idarəetmə və aerodinamika": (
            "Bridges, digital circuits, automatic control and aerodynamics",
            "Мосты, цифровые схемы, автоматическое управление и аэродинамика",
            "Köprüler, dijital devreler, otomatik kontrol ve aerodinamik",
            "Brücken, Digitalschaltungen, Regelungstechnik und Aerodynamik",
        ),
        "Bazar, Mərkəzi Bank siyasəti və investisiya portfeli": (
            "Markets, central bank policy and investment portfolios",
            "Рынок, политика центрального банка и инвестиционный портфель",
            "Piyasa, merkez bankası politikası ve yatırım portföyü",
            "Markt, Zentralbankpolitik und Anlageportfolio",
        ),
        "Özünüz üzərində təcrübə: diqqət, reaksiya vaxtı və yaddaş": (
            "Experiment on yourself: attention, reaction time and memory",
            "Эксперимент на себе: внимание, время реакции и память",
            "Kendiniz üzerinde deney: dikkat, tepki süresi ve bellek",
            "Experiment an sich selbst: Aufmerksamkeit, Reaktionszeit und Gedächtnis",
        ),
        "Danışıq səsləri, formantlar və mətnlərin statistikası": (
            "Speech sounds, formants and text statistics",
            "Звуки речи, форманты и статистика текстов",
            "Konuşma sesleri, formantlar ve metin istatistiği",
            "Sprachlaute, Formanten und Textstatistik",
        ),
        "Dalğa optikası": (
            "Wave optics",
            "Волновая оптика",
            "Dalga optiği",
            "Wellenoptik",
        ),
        "İşığı iki yarıqdan keçirin, interferensiya zolaqlarını ölçün və fotonları tək-tək sayın.": (
            "Send light through two slits, measure the interference fringes and count photons one by one.",
            "Пропустите свет через две щели, измерьте интерференционные полосы и сосчитайте фотоны по одному.",
            "Işığı iki yarıktan geçirin, girişim saçaklarını ölçün ve fotonları tek tek sayın.",
            "Schicken Sie Licht durch zwei Spalte, messen Sie die Interferenzstreifen und zählen Sie Photonen einzeln.",
        ),
        "Yüklü zərrəcik maqnit sahəsində": (
            "Charged particle in a magnetic field",
            "Заряженная частица в магнитном поле",
            "Manyetik alanda yüklü parçacık",
            "Geladenes Teilchen im Magnetfeld",
        ),
        "Zərrəciyi maqnit sahəsinə atın, kütlə spektrometrində izotopları ayırın, siklotronda sürətləndirin.": (
            "Fire a particle into a magnetic field, separate isotopes in a mass spectrometer and accelerate it in a cyclotron.",
            "Запустите частицу в магнитное поле, разделите изотопы в масс-спектрометре и разгоните её в циклотроне.",
            "Parçacığı manyetik alana gönderin, kütle spektrometresinde izotopları ayırın, siklotronda hızlandırın.",
            "Schießen Sie ein Teilchen ins Magnetfeld, trennen Sie Isotope im Massenspektrometer und beschleunigen Sie es im Zyklotron.",
        ),
        "İstilik mühərriki və PV diaqramı": (
            "Heat engine and PV diagram",
            "Тепловой двигатель и PV-диаграмма",
            "Isı makinesi ve PV diyagramı",
            "Wärmekraftmaschine und pV-Diagramm",
        ),
        "Porşeni isidin və sıxın, dövrü PV diaqramında qapayın, faydalı iş əmsalını Karno ilə müqayisə edin.": (
            "Heat and compress the piston, close the cycle on the PV diagram and compare the efficiency with Carnot.",
            "Нагревайте и сжимайте поршень, замкните цикл на PV-диаграмме и сравните КПД с циклом Карно.",
            "Pistonu ısıtıp sıkıştırın, çevrimi PV diyagramında kapatın, verimi Carnot ile karşılaştırın.",
            "Erhitzen und verdichten Sie den Kolben, schließen Sie den Kreisprozess im pV-Diagramm und vergleichen Sie den Wirkungsgrad mit Carnot.",
        ),
        "Ekzoplanet ovu": (
            "Exoplanet hunt",
            "Охота на экзопланеты",
            "Ötegezegen avı",
            "Jagd auf Exoplaneten",
        ),
        "Teleskopla ulduzun parlaqlığını izləyin, tranziti tutun, planetin ölçüsünü və orbitini tapın.": (
            "Track a star's brightness with a telescope, catch the transit and find the planet's size and orbit.",
            "Следите за яркостью звезды в телескоп, поймайте транзит и найдите размер и орбиту планеты.",
            "Teleskopla yıldızın parlaklığını izleyin, geçişi yakalayın, gezegenin boyutunu ve yörüngesini bulun.",
            "Verfolgen Sie die Helligkeit eines Sterns, erfassen Sie den Transit und bestimmen Sie Größe und Umlaufbahn des Planeten.",
        ),
        "Spektrofotometr": (
            "Spectrophotometer",
            "Спектрофотометр",
            "Spektrofotometre",
            "Spektralphotometer",
        ),
        "Məhlulları küvetə töküb işığın udulmasını ölçün, kalibrləmə qrafiki ilə naməlum qatılığı tapın.": (
            "Pour solutions into a cuvette, measure light absorption and find an unknown concentration from the calibration line.",
            "Налейте растворы в кювету, измерьте поглощение света и найдите неизвестную концентрацию по калибровочному графику.",
            "Çözeltileri küvete doldurup ışık soğurmasını ölçün, kalibrasyon grafiğiyle bilinmeyen derişimi bulun.",
            "Füllen Sie Lösungen in die Küvette, messen Sie die Lichtabsorption und bestimmen Sie eine unbekannte Konzentration mit der Kalibriergeraden.",
        ),
        "Neftin distilləsi": (
            "Oil distillation",
            "Перегонка нефти",
            "Petrolün damıtılması",
            "Erdöldestillation",
        ),
        "Xam nefti sobada qızdırın, kolonda benzin, kerosin və dizeli ayırın, məhsulun keyfiyyətini tənzimləyin.": (
            "Heat crude oil in the furnace, separate petrol, kerosene and diesel in the column and control product quality.",
            "Нагрейте сырую нефть в печи, разделите в колонне бензин, керосин и дизель, управляйте качеством продукта.",
            "Ham petrolü fırında ısıtın, kolonda benzin, gazyağı ve dizeli ayırın, ürün kalitesini ayarlayın.",
            "Erhitzen Sie Rohöl im Ofen, trennen Sie in der Kolonne Benzin, Kerosin und Diesel und steuern Sie die Produktqualität.",
        ),
        "Furye sirləri": (
            "Secrets of Fourier",
            "Секреты Фурье",
            "Fourier'nin sırları",
            "Fouriers Geheimnisse",
        ),
        "Öz şəklinizi çəkin, fırlanan çevrələr onu təkrar çəksin; siqnalı harmoniklərə ayırıb eşidin.": (
            "Draw your own shape and let rotating circles redraw it; split a signal into harmonics and hear it.",
            "Нарисуйте свою фигуру, и вращающиеся окружности повторят её; разложите сигнал на гармоники и услышьте его.",
            "Kendi şeklinizi çizin, dönen çemberler onu yeniden çizsin; sinyali harmoniklerine ayırıp dinleyin.",
            "Zeichnen Sie eine eigene Form, die rotierende Kreise nachzeichnen; zerlegen Sie ein Signal in Harmonische und hören Sie es.",
        ),
        "Qradiyent enişi": (
            "Gradient descent",
            "Градиентный спуск",
            "Gradyan inişi",
            "Gradientenabstieg",
        ),
        "Topu itki səthindən aşağı buraxın, addımı və momentumu seçin, reqressiyanı özünüz öyrədin.": (
            "Roll a ball down the loss surface, choose the step size and momentum, and train a regression yourself.",
            "Пустите шар вниз по поверхности потерь, выберите шаг и импульс и сами обучите регрессию.",
            "Topu kayıp yüzeyinden aşağı bırakın, adımı ve momentumu seçin, regresyonu kendiniz eğitin.",
            "Lassen Sie eine Kugel die Verlustfläche hinabrollen, wählen Sie Schrittweite und Impuls und trainieren Sie selbst eine Regression.",
        ),
        "DNT ekspertizası: PZR və gel": (
            "DNA forensics: PCR and gel",
            "Экспертиза ДНК: ПЦР и гель",
            "DNA incelemesi: PZR ve jel",
            "DNA-Gutachten: PCR und Gel",
        ),
        "DNT-ni PZR ilə çoxaldın, gel elektroforezində fraqmentləri ayırın və cinayətin izini tapın.": (
            "Amplify DNA with PCR, separate the fragments by gel electrophoresis and solve the case.",
            "Размножьте ДНК методом ПЦР, разделите фрагменты гель-электрофорезом и раскройте дело.",
            "DNA'yı PZR ile çoğaltın, jel elektroforezinde parçaları ayırın ve olayı çözün.",
            "Vervielfältigen Sie DNA per PCR, trennen Sie die Fragmente per Gelelektrophorese und lösen Sie den Fall.",
        ),
        "Neyronun impulsu": (
            "Nerve impulse",
            "Импульс нейрона",
            "Nöronun uyarısı",
            "Der Nervenimpuls",
        ),
        "Aksona cərəyan verin, hədd potensialını tapın, natrium və kalium kanallarının işini izləyin.": (
            "Stimulate the axon, find the threshold potential and watch the sodium and potassium channels at work.",
            "Подайте ток на аксон, найдите пороговый потенциал и наблюдайте работу натриевых и калиевых каналов.",
            "Aksona akım verin, eşik potansiyelini bulun, sodyum ve potasyum kanallarının çalışmasını izleyin.",
            "Reizen Sie das Axon, finden Sie das Schwellenpotenzial und beobachten Sie die Natrium- und Kaliumkanäle.",
        ),
        "Körpü qur və sına": (
            "Build and test a bridge",
            "Построй и испытай мост",
            "Köprü kur ve sına",
            "Brücke bauen und testen",
        ),
        "Dirəklərdən körpü yığın, üstündən yük maşını keçirin, hansı elementin qırılacağını görün.": (
            "Assemble a truss bridge, drive a lorry across it and see which member breaks.",
            "Соберите мост из стержней, проведите по нему грузовик и посмотрите, какой элемент сломается.",
            "Çubuklardan köprü kurun, üzerinden kamyon geçirin, hangi elemanın kırılacağını görün.",
            "Bauen Sie eine Fachwerkbrücke, lassen Sie einen Lkw darüberfahren und sehen Sie, welcher Stab bricht.",
        ),
        "Rəqəmsal sxemlər": (
            "Digital circuits",
            "Цифровые схемы",
            "Dijital devreler",
            "Digitalschaltungen",
        ),
        "Məntiq elementlərini naqillə birləşdirin, cəmləyici və yaddaş yığın, doğruluq cədvəlini qurun.": (
            "Wire logic gates together, build an adder and a memory cell, and fill in the truth table.",
            "Соедините логические элементы, соберите сумматор и ячейку памяти, постройте таблицу истинности.",
            "Mantık kapılarını kabloyla bağlayın, toplayıcı ve bellek kurun, doğruluk tablosunu oluşturun.",
            "Verdrahten Sie Logikgatter, bauen Sie Addierer und Speicher und stellen Sie die Wahrheitstabelle auf.",
        ),
        "PID tənzimləyici: dron": (
            "PID controller: drone",
            "ПИД-регулятор: дрон",
            "PID denetleyici: dron",
            "PID-Regler: Drohne",
        ),
        "Dronu küləkdə hündürlükdə saxlayın, P, I və D əmsallarını tənzimləyib titrəməni söndürün.": (
            "Hold a drone at altitude in the wind and tune P, I and D to damp the oscillation.",
            "Удерживайте дрон на высоте при ветре, настройте коэффициенты P, I и D и погасите колебания.",
            "Dronu rüzgârda yükseklikte tutun, P, I ve D katsayılarını ayarlayıp salınımı söndürün.",
            "Halten Sie die Drohne im Wind auf Höhe und dämpfen Sie die Schwingung mit P, I und D.",
        ),
        "Aerodinamik boru": (
            "Wind tunnel",
            "Аэродинамическая труба",
            "Rüzgâr tüneli",
            "Windkanal",
        ),
        "Qanadın hücum bucağını dəyişin, axını tüstü ilə görün, qaldırıcı qüvvəni və axın qopmasını ölçün.": (
            "Change the wing's angle of attack, see the flow with smoke, and measure lift and stall.",
            "Меняйте угол атаки крыла, увидьте поток с помощью дыма, измерьте подъёмную силу и срыв потока.",
            "Kanadın hücum açısını değiştirin, akışı dumanla görün, kaldırma kuvvetini ve akış ayrılmasını ölçün.",
            "Ändern Sie den Anstellwinkel, machen Sie die Strömung mit Rauch sichtbar und messen Sie Auftrieb und Strömungsabriss.",
        ),
        "Canlı bazar": (
            "Live market",
            "Живой рынок",
            "Canlı pazar",
            "Lebendiger Markt",
        ),
        "Alıcı və satıcıların sövdələşdiyi bazarda tarazlığı tapın, vergi və qiymət tavanı qoyun, itkini ölçün.": (
            "Find the equilibrium in a market of bargaining buyers and sellers, set a tax and a price ceiling, and measure the loss.",
            "Найдите равновесие на рынке, где торгуются покупатели и продавцы, введите налог и потолок цен, измерьте потери.",
            "Alıcı ve satıcıların pazarlık ettiği pazarda dengeyi bulun, vergi ve tavan fiyat koyun, kaybı ölçün.",
            "Finden Sie das Gleichgewicht auf einem Markt mit feilschenden Käufern und Verkäufern, setzen Sie Steuer und Höchstpreis und messen Sie den Verlust.",
        ),
        "Mərkəzi Bank kreslosu": (
            "The central banker's chair",
            "Кресло главы Центробанка",
            "Merkez Bankası koltuğu",
            "Im Chefsessel der Zentralbank",
        ),
        "Uçot dərəcəsini rüb-rüb təyin edin, neft şokunda inflyasiyanı və işsizliyi sabit saxlayın.": (
            "Set the policy rate quarter by quarter and keep inflation and unemployment stable through an oil shock.",
            "Задавайте учётную ставку по кварталам и удерживайте инфляцию и безработицу при нефтяном шоке.",
            "Politika faizini çeyrek çeyrek belirleyin, petrol şokunda enflasyonu ve işsizliği sabit tutun.",
            "Legen Sie den Leitzins Quartal für Quartal fest und halten Sie Inflation und Arbeitslosigkeit im Ölschock stabil.",
        ),
        "İnvestisiya portfeli": (
            "Investment portfolio",
            "Инвестиционный портфель",
            "Yatırım portföyü",
            "Anlageportfolio",
        ),
        "Səhm, istiqraz və qızılı qarışdırın, riski diversifikasiya ilə azaldın, səmərəli sərhədi tapın.": (
            "Mix shares, bonds and gold, reduce risk through diversification and find the efficient frontier.",
            "Смешайте акции, облигации и золото, снизьте риск диверсификацией и найдите эффективную границу.",
            "Hisse, tahvil ve altını karıştırın, riski çeşitlendirmeyle azaltın, etkin sınırı bulun.",
            "Mischen Sie Aktien, Anleihen und Gold, senken Sie das Risiko durch Streuung und finden Sie die Effizienzlinie.",
        ),
        "Stroop effekti": (
            "Stroop effect",
            "Эффект Струпа",
            "Stroop etkisi",
            "Stroop-Effekt",
        ),
        "Sözün mənası ilə rəngi toqquşanda beyniniz nə qədər yavaşlayır? Özünüzü sınayın, nəticəni statistika ilə yoxlayın.": (
            "How much does your brain slow down when a word's meaning and colour clash? Test yourself and check the result with statistics.",
            "Насколько замедляется мозг, когда смысл слова и его цвет расходятся? Проверьте себя и оцените результат статистикой.",
            "Sözcüğün anlamı ile rengi çakıştığında beyniniz ne kadar yavaşlar? Kendinizi sınayın, sonucu istatistikle denetleyin.",
            "Wie stark bremst es Ihr Gehirn, wenn Bedeutung und Farbe eines Wortes kollidieren? Testen Sie sich und prüfen Sie das Ergebnis statistisch.",
        ),
        "Yaddaş laboratoriyası": (
            "Memory laboratory",
            "Лаборатория памяти",
            "Bellek laboratuvarı",
            "Gedächtnislabor",
        ),
        "Söz siyahısını yadda saxlayın, unutma əyrisini və birinci–sonuncu effektini öz nəticənizdə görün.": (
            "Memorise a word list and see the forgetting curve and the primacy–recency effect in your own results.",
            "Запомните список слов и увидьте кривую забывания и эффект края на собственных результатах.",
            "Sözcük listesini ezberleyin, unutma eğrisini ve ilk–son etkisini kendi sonucunuzda görün.",
            "Merken Sie sich eine Wortliste und sehen Sie Vergessenskurve und Primär-Rezenz-Effekt in Ihren eigenen Ergebnissen.",
        ),
        "Saitlərin səsi": (
            "The sound of vowels",
            "Звучание гласных",
            "Ünlülerin sesi",
            "Der Klang der Vokale",
        ),
        "Dilin və dodağın yerini dəyişib danışan ağız modelində saitləri səsləndirin, formantları xəritədə tapın.": (
            "Move the tongue and lips of a talking mouth model to produce vowels, and find their formants on the map.",
            "Меняйте положение языка и губ в говорящей модели рта, озвучивайте гласные и находите форманты на карте.",
            "Dilin ve dudağın yerini değiştirip konuşan ağız modelinde ünlüleri seslendirin, formantları haritada bulun.",
            "Bewegen Sie Zunge und Lippen eines sprechenden Mundmodells, erzeugen Sie Vokale und finden Sie die Formanten auf der Karte.",
        ),
        "Korpus və Zipf qanunu": (
            "Corpus and Zipf's law",
            "Корпус и закон Ципфа",
            "Derlem ve Zipf yasası",
            "Korpus und Zipfsches Gesetz",
        ),
        "İstənilən mətni analiz edin: söz tezliyi, Zipf əyrisi, leksik zənginlik və müəllifin üslub izi.": (
            "Analyse any text: word frequency, the Zipf curve, lexical richness and the author's style fingerprint.",
            "Проанализируйте любой текст: частоту слов, кривую Ципфа, лексическое богатство и почерк автора.",
            "İstediğiniz metni çözümleyin: sözcük sıklığı, Zipf eğrisi, sözcük zenginliği ve yazarın üslup izi.",
            "Analysieren Sie beliebige Texte: Worthäufigkeit, Zipf-Kurve, Wortschatzreichtum und den Stilabdruck des Autors.",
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
