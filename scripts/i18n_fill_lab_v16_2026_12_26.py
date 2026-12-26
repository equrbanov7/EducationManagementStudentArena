#!/usr/bin/env python3
"""Laboratoriya v16 (2026-12-26): yeddi yeni otaq, «Növbətçi mühəndis», qaliblər lövhəsi və həftənin marşrutu; yalnız yeni msgid-lər sona yazılır."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

# kontekst -> {msgid: (en, ru, tr, de)}
CONTEXTS = {
    "labs.science_room": {
        "Meşə və su təsərrüfatı": (
            "Forestry and water resources",
            "Лесное и водное хозяйство",
            "Orman ve su kaynakları",
            "Forst- und Wasserwirtschaft",
        ),
        "Meşə və su": ("Forest & water", "Лес и вода", "Orman ve su", "Wald & Wasser"),
        "Meşə və su təsərrüfatı otağı": (
            "Forestry and water resources room",
            "Кабинет лесного и водного хозяйства",
            "Orman ve su kaynakları odası",
            "Raum für Forst- und Wasserwirtschaft",
        ),
        "Ağac ölçmə, meşə idarəsi və balıq gölməçəsi": (
            "Tree measurement, forest management and a fish pond",
            "Таксация деревьев, управление лесом и рыбоводный пруд",
            "Ağaç ölçümü, orman yönetimi ve balık havuzu",
            "Baumvermessung, Waldbewirtschaftung und Fischteich",
        ),
        "Meşə və su təsərrüfatı otağına daxil oldunuz": (
            "You have entered the forestry and water resources room",
            "Вы вошли в кабинет лесного и водного хозяйства",
            "Orman ve su kaynakları odasına girdiniz",
            "Sie haben den Raum für Forst- und Wasserwirtschaft betreten",
        ),
        "Ağac ölçmə (taksasiya)": (
            "Tree measurement (forest mensuration)",
            "Измерение деревьев (таксация)",
            "Ağaç ölçümü (dendrometri)",
            "Baumvermessung (Forsttaxation)",
        ),
        "Klinometrlə ağacın hündürlüyünü, lentlə diametrini ölçün, gövdənin həcmini və meşənin hektara ehtiyatını hesablayın.": (
            "Measure tree height with a clinometer and diameter with a tape, then calculate stem volume and the growing stock per hectare.",
            "Измерьте высоту дерева клинометром, а диаметр — лентой, вычислите объём ствола и запас леса на гектар.",
            "Klinometreyle ağacın boyunu, şeritle çapını ölçün; gövde hacmini ve ormanın hektardaki servetini hesaplayın.",
            "Messen Sie die Baumhöhe mit dem Klinometer und den Durchmesser mit dem Maßband, berechnen Sie Stammvolumen und Holzvorrat pro Hektar.",
        ),
        "Meşə idarəsi": ("Forest management", "Управление лесом", "Orman yönetimi", "Waldbewirtschaftung"),
        "60 hektar meşəni 100 il idarə edin: dövriyyə yaşını seçin, seyrəldin, kəsimi artımdan çox etməyin, yaş siniflərini tarazlayın.": (
            "Manage 60 hectares of forest for 100 years: choose the rotation age, thin the stands, keep the harvest within the growth and balance the age classes.",
            "Управляйте 60 гектарами леса 100 лет: выберите возраст рубки, проводите прореживание, не рубите больше прироста и выровняйте классы возраста.",
            "60 hektar ormanı 100 yıl yönetin: idare süresini seçin, aralama yapın, kesimi artımın üzerine çıkarmayın, yaş sınıflarını dengeleyin.",
            "Bewirtschaften Sie 60 Hektar Wald 100 Jahre lang: Umtriebszeit wählen, durchforsten, nicht mehr ernten als zuwächst und die Altersklassen ausgleichen.",
        ),
        "Balıq gölməçəsi": ("Fish pond", "Рыбоводный пруд", "Balık havuzu", "Fischteich"),
        "Balıq sıxlığını, yemi, aerasiyanı və su dəyişimini idarə edin: gecə oksigen böhranının qarşısını alıb mövsümü mənfəətlə bitirin.": (
            "Control stocking density, feeding, aeration and water exchange: prevent the night-time oxygen crisis and finish the season with a profit.",
            "Управляйте плотностью посадки, кормлением, аэрацией и водообменом: не допустите ночного дефицита кислорода и завершите сезон с прибылью.",
            "Balık yoğunluğunu, yemi, havalandırmayı ve su değişimini yönetin: gece oksijen krizini önleyip sezonu kârla tamamlayın.",
            "Steuern Sie Besatzdichte, Fütterung, Belüftung und Wasseraustausch: Verhindern Sie die nächtliche Sauerstoffkrise und beenden Sie die Saison mit Gewinn.",
        ),
        "Süni intellekt": (
            "Artificial intelligence",
            "Искусственный интеллект",
            "Yapay zekâ",
            "Künstliche Intelligenz",
        ),
        "Süni intellekt otağı": (
            "Artificial intelligence room",
            "Кабинет искусственного интеллекта",
            "Yapay zekâ odası",
            "Raum für künstliche Intelligenz",
        ),
        "Klasterləşdirmə, qərar ağacı və neyron şəbəkə": (
            "Clustering, decision trees and neural networks",
            "Кластеризация, дерево решений и нейронная сеть",
            "Kümeleme, karar ağacı ve sinir ağı",
            "Clustering, Entscheidungsbaum und neuronales Netz",
        ),
        "Süni intellekt otağına daxil oldunuz": (
            "You have entered the artificial intelligence room",
            "Вы вошли в кабинет искусственного интеллекта",
            "Yapay zekâ odasına girdiniz",
            "Sie haben den Raum für künstliche Intelligenz betreten",
        ),
        "Klasterləşdirmə": ("Clustering", "Кластеризация", "Kümeleme", "Clustering"),
        "Nöqtələri k-orta ilə qruplara bölün: mərkəzləri sürükləyin, dirsək qrafiki ilə k seçin, pis başlanğıcın nəticəsini görün.": (
            "Split points into groups with k-means: drag the centroids, pick k with the elbow plot and see what a bad start does.",
            "Разбейте точки на группы методом k-средних: перетаскивайте центры, выбирайте k по графику «локтя» и посмотрите, к чему приводит плохое начало.",
            "Noktaları k-ortalamalar ile gruplara ayırın: merkezleri sürükleyin, dirsek grafiğiyle k seçin, kötü başlangıcın sonucunu görün.",
            "Teilen Sie Punkte mit k-Means in Gruppen: Zentren verschieben, k mit dem Ellbogen-Diagramm wählen und sehen, was ein schlechter Start bewirkt.",
        ),
        "Qərar ağacı və kNN": (
            "Decision tree and kNN",
            "Дерево решений и kNN",
            "Karar ağacı ve kNN",
            "Entscheidungsbaum und kNN",
        ),
        "Meyvələri çəki və rəngə görə ayırın: kəsimləri özünüz qoyun, həddən artıq uyğunlaşmanı yoxlama dəstində tutun.": (
            "Separate fruit by weight and colour: place the splits yourself and catch overfitting on the validation set.",
            "Разделите фрукты по весу и цвету: ставьте разбиения сами и ловите переобучение на проверочной выборке.",
            "Meyveleri ağırlık ve renge göre ayırın: kesimleri kendiniz koyun, aşırı öğrenmeyi doğrulama kümesinde yakalayın.",
            "Trennen Sie Früchte nach Gewicht und Farbe: Schnitte selbst setzen und Überanpassung an der Validierungsmenge erkennen.",
        ),
        "Neyron şəbəkə meydançası": (
            "Neural network playground",
            "Песочница нейронной сети",
            "Sinir ağı oyun alanı",
            "Spielwiese für neuronale Netze",
        ),
        "Kiçik neyron şəbəkəni qurub canlı öyrədin: XOR, dairə və spiralı ayırın, öyrənmə sürətinin təsirini görün.": (
            "Build a small neural network and train it live: separate XOR, a circle and a spiral, and see what the learning rate does.",
            "Соберите небольшую нейронную сеть и обучайте её вживую: разделите XOR, круг и спираль, посмотрите, как влияет скорость обучения.",
            "Küçük bir sinir ağı kurup canlı eğitin: XOR, daire ve spirali ayırın, öğrenme hızının etkisini görün.",
            "Bauen Sie ein kleines neuronales Netz und trainieren Sie es live: XOR, Kreis und Spirale trennen und die Wirkung der Lernrate sehen.",
        ),
        "Biznes və idarəetmə otağı": (
            "Business and Management room",
            "Кабинет бизнеса и управления",
            "İşletme ve Yönetim odası",
            "Raum für Wirtschaft und Management",
        ),
        "Mühasibat, zərərsizlik nöqtəsi, layihə qrafiki və marketinq hunisi": (
            "Accounting, break-even point, project schedule and marketing funnel",
            "Бухгалтерский учёт, точка безубыточности, график проекта и маркетинговая воронка",
            "Muhasebe, başabaş noktası, proje takvimi ve pazarlama hunisi",
            "Buchführung, Break-even-Punkt, Projektplan und Marketing-Trichter",
        ),
        "Biznes və idarəetmə otağına daxil oldunuz": (
            "You have entered the Business and Management room",
            "Вы вошли в кабинет бизнеса и управления",
            "İşletme ve Yönetim odasına girdiniz",
            "Sie haben den Raum für Wirtschaft und Management betreten",
        ),
        "Biznes": ("Business", "Бизнес", "İşletme", "Wirtschaft"),
        "Biznes və idarəetmə": (
            "Business and Management",
            "Бизнес и управление",
            "İşletme ve Yönetim",
            "Wirtschaft und Management",
        ),
        "İkili yazılış": ("Double-entry bookkeeping", "Двойная запись", "Çift taraflı kayıt", "Doppelte Buchführung"),
        "Firmanın bir aylıq əməliyyatlarını T-hesablara debet və kredit kimi yazın, balansı tarazlayın, jurnaldakı səhvləri tapın.": (
            "Post a company's month of transactions to T-accounts as debits and credits, keep the balance sheet in balance and find the errors in the journal.",
            "Разнесите операции фирмы за месяц по Т-счетам как дебет и кредит, сведите баланс и найдите ошибки в журнале.",
            "Bir şirketin aylık işlemlerini T hesaplarına borç ve alacak olarak kaydedin, bilançoyu dengeleyin, yevmiye defterindeki hataları bulun.",
            "Buchen Sie die Geschäftsvorfälle eines Monats als Soll und Haben auf T-Konten, halten Sie die Bilanz im Gleichgewicht und finden Sie die Fehler im Journal.",
        ),
        "Zərərsizlik nöqtəsi": ("Break-even point", "Точка безубыточности", "Başabaş noktası", "Break-even-Punkt"),
        "Qəhvəxananın qiymətini və xərclərini dəyişin, gəlir və xərc xətlərinin kəsişməsini tapın, ayı gün-gün oynadın.": (
            "Change a coffee shop's price and costs, find where the revenue and cost lines cross, and play the month day by day.",
            "Меняйте цену и затраты кофейни, найдите пересечение линий выручки и затрат и проиграйте месяц день за днём.",
            "Bir kahve dükkânının fiyatını ve maliyetlerini değiştirin, gelir ve maliyet doğrularının kesişimini bulun, ayı gün gün oynatın.",
            "Ändern Sie Preis und Kosten eines Cafés, finden Sie den Schnittpunkt von Erlös- und Kostenlinie und spielen Sie den Monat Tag für Tag durch.",
        ),
        "Layihə qrafiki": ("Project schedule", "График проекта", "Proje takvimi", "Projektplan"),
        "İşlərin asılılıq şəbəkəsində kritik yolu tapın, Gantt zolaqlarını sürükləyin, layihəni ən ucuz yolla qısaldın.": (
            "Find the critical path in the task dependency network, drag the Gantt bars and shorten the project the cheapest way.",
            "Найдите критический путь в сети зависимостей работ, перетаскивайте полосы диаграммы Ганта и сократите проект самым дешёвым способом.",
            "İşlerin bağımlılık ağında kritik yolu bulun, Gantt çubuklarını sürükleyin, projeyi en ucuz yoldan kısaltın.",
            "Finden Sie den kritischen Pfad im Abhängigkeitsnetz der Vorgänge, verschieben Sie die Gantt-Balken und verkürzen Sie das Projekt auf die günstigste Weise.",
        ),
        "Marketinq hunisi": ("Marketing funnel", "Маркетинговая воронка", "Pazarlama hunisi", "Marketing-Trichter"),
        "Reklam büdcəsini kanallar arasında bölün, CAC və LTV-ni hesablayın, A/B sınağında tələsik nəticədən qorunun.": (
            "Split the advertising budget across channels, calculate CAC and LTV, and avoid hasty conclusions in an A/B test.",
            "Распределите рекламный бюджет между каналами, рассчитайте CAC и LTV и не делайте поспешных выводов в A/B-тесте.",
            "Reklam bütçesini kanallar arasında paylaştırın, CAC ve LTV'yi hesaplayın, A/B testinde aceleci sonuçtan kaçının.",
            "Verteilen Sie das Werbebudget auf die Kanäle, berechnen Sie CAC und LTV und vermeiden Sie voreilige Schlüsse im A/B-Test.",
        ),
        "Növbətçi mühəndis: növbə": (
            "On-call engineer: the shift",
            "Дежурный инженер: смена",
            "Nöbetçi mühendis: vardiya",
            "Bereitschaftsingenieur: die Schicht",
        ),
        "Gecə növbəsində altı bilet: port, VLAN, marşrut, DNS, firewall və dayanmış xidmət. Sonda növbə hesabatı — ipucusuz və az addımla həll daha yüksək bal gətirir. Bal yalnız oyundur, qiymətə təsir etmir.": (
            "Six tickets on a night shift: port, VLAN, route, DNS, firewall and a stopped service. A shift report at the end — solving without hints and in fewer steps scores higher. The score is only a game and does not affect grades.",
            "Шесть заявок за ночную смену: порт, VLAN, маршрут, DNS, межсетевой экран и остановленная служба. В конце — отчёт о смене: решение без подсказок и за меньшее число шагов приносит больше баллов. Баллы — только игра и на оценку не влияют.",
            "Gece vardiyasında altı kayıt: port, VLAN, yönlendirme, DNS, güvenlik duvarı ve durmuş bir servis. Sonunda vardiya raporu — ipucu kullanmadan ve az adımla çözmek daha yüksek puan getirir. Puan yalnızca oyundur, notu etkilemez.",
            "Sechs Tickets in einer Nachtschicht: Port, VLAN, Route, DNS, Firewall und ein gestoppter Dienst. Am Ende ein Schichtbericht — wer ohne Hinweise und mit weniger Schritten löst, erhält mehr Punkte. Die Punkte sind nur ein Spiel und beeinflussen die Note nicht.",
        ),
        "Ədəbiyyat və tərcümə otağı": (
            "Literature and translation room",
            "Комната литературы и перевода",
            "Edebiyat ve çeviri odası",
            "Raum für Literatur und Übersetzung",
        ),
        "Heca vəzni, tərcümə emalatxanası və cümlə üzvləri": (
            "Syllabic verse, a translation workshop and parts of the sentence",
            "Силлабический стих, мастерская перевода и члены предложения",
            "Hece ölçüsü, çeviri atölyesi ve cümlenin ögeleri",
            "Silbenvers, Übersetzungswerkstatt und Satzglieder",
        ),
        "Ədəbiyyat və tərcümə otağına daxil oldunuz": (
            "You have entered the literature and translation room",
            "Вы вошли в комнату литературы и перевода",
            "Edebiyat ve çeviri odasına girdiniz",
            "Sie haben den Raum für Literatur und Übersetzung betreten",
        ),
        "Ədəbiyyat": ("Literature", "Литература", "Edebiyat", "Literatur"),
        "Ədəbiyyat və tərcümə": (
            "Literature and translation",
            "Литература и перевод",
            "Edebiyat ve çeviri",
            "Literatur und Übersetzung",
        ),
        "Heca vəzni": ("Syllabic verse", "Силлабический стих", "Hece ölçüsü", "Silbenvers"),
        "Misranı hecalara bölün, fasilə xətləri ilə bölgünü tapın, bayatı və qoşmanın qafiyə sxemini rənglərlə işarələyin.": (
            "Split a line into syllables, find its division with caesura bars, and colour the rhyme scheme of a bayati and a goshma.",
            "Разбейте строку на слоги, найдите её членение с помощью линий цезуры и отметьте цветом схему рифмовки баяты и гошмы.",
            "Dizeyi hecelere ayırın, durak çizgileriyle durakları bulun, mani ve koşmanın kafiye düzenini renklerle işaretleyin.",
            "Zerlegen Sie den Vers in Silben, finden Sie mit Zäsurlinien seine Gliederung und markieren Sie das Reimschema von Bajaty und Goschma farbig.",
        ),
        "Tərcümə emalatxanası": (
            "Translation workshop",
            "Мастерская перевода",
            "Çeviri atölyesi",
            "Übersetzungswerkstatt",
        ),
        "İngiliscə cümlələri azərbaycancaya çevirin: söz sırası, yalançı dostlar, idiomlar və şəkilçilərin uzlaşması.": (
            "Translate English sentences into Azerbaijani: word order, false friends, idioms and agreement of endings.",
            "Переводите английские предложения на азербайджанский: порядок слов, ложные друзья переводчика, идиомы и согласование окончаний.",
            "İngilizce cümleleri Azerbaycan Türkçesine çevirin: söz dizimi, yalancı eş değerler, deyimler ve eklerin uyumu.",
            "Übersetzen Sie englische Sätze ins Aserbaidschanische: Wortstellung, falsche Freunde, Redewendungen und Kongruenz der Endungen.",
        ),
        "Cümlə üzvləri": ("Parts of the sentence", "Члены предложения", "Cümlenin ögeleri", "Satzglieder"),
        "Cümlədə mübtəda, xəbər, tamamlıq, təyin və zərfliyi işarələyin, asılılıq ağacını qurun, sadə cümləni mürəkkəbdən ayırın.": (
            "Mark the subject, predicate, object, attribute and adverbial in a sentence, build its dependency tree, and tell simple sentences from complex ones.",
            "Отметьте в предложении подлежащее, сказуемое, дополнение, определение и обстоятельство, постройте дерево зависимостей и отличите простое предложение от сложного.",
            "Cümlede özne, yüklem, nesne, sıfat tamlayıcısı ve zarf tümlecini işaretleyin, bağımlılık ağacını kurun, basit cümleyi birleşik cümleden ayırın.",
            "Markieren Sie im Satz Subjekt, Prädikat, Objekt, Attribut und Adverbial, bauen Sie den Abhängigkeitsbaum und unterscheiden Sie einfache von zusammengesetzten Sätzen.",
        ),
        "Fəlsəfə və məntiq": (
            "Philosophy and logic",
            "Философия и логика",
            "Felsefe ve mantık",
            "Philosophie und Logik",
        ),
        "Fəlsəfə": ("Philosophy", "Философия", "Felsefe", "Philosophie"),
        "Fəlsəfə və məntiq otağı": (
            "Philosophy and logic room",
            "Кабинет философии и логики",
            "Felsefe ve mantık odası",
            "Raum für Philosophie und Logik",
        ),
        "Sillogizm, doğruluq cədvəli və arqument xəritəsi": (
            "Syllogisms, truth tables and argument maps",
            "Силлогизм, таблица истинности и карта аргументов",
            "Kıyas, doğruluk tablosu ve argüman haritası",
            "Syllogismus, Wahrheitstafel und Argumentkarte",
        ),
        "Fəlsəfə və məntiq otağına daxil oldunuz": (
            "You have entered the philosophy and logic room",
            "Вы вошли в кабинет философии и логики",
            "Felsefe ve mantık odasına girdiniz",
            "Sie haben den Raum für Philosophie und Logik betreten",
        ),
        "Sillogizm və Venn dairələri": (
            "Syllogisms and Venn circles",
            "Силлогизм и круги Венна",
            "Kıyas ve Venn daireleri",
            "Syllogismus und Venn-Kreise",
        ),
        "Müqəddimələri üç dairədə ştrix və x ilə göstərin, 256 formanın içindən keçərli olanları tapın.": (
            "Draw the premises on three circles with shading and an x, and find the valid forms among all 256.",
            "Изобразите посылки на трёх кругах штриховкой и знаком x и найдите правильные формы среди 256.",
            "Öncülleri üç dairede tarama ve x ile gösterin, 256 biçim içinden geçerli olanları bulun.",
            "Stellen Sie die Prämissen in drei Kreisen mit Schraffur und x dar und finden Sie unter 256 Formen die gültigen.",
        ),
        "Doğruluq cədvəli": ("Truth table", "Таблица истинности", "Doğruluk tablosu", "Wahrheitstafel"),
        "Düsturu düymələrlə yığın, cədvəli sətir-sətir doldurun: tavtologiya, ekvivalentlik və arqumentin keçərliliyi.": (
            "Build a formula with the keys and fill the table row by row: tautology, equivalence and the validity of an argument.",
            "Наберите формулу кнопками и заполните таблицу строка за строкой: тавтология, эквивалентность и правильность аргумента.",
            "Formülü tuşlarla kurun, tabloyu satır satır doldurun: totoloji, denklik ve argümanın geçerliliği.",
            "Bauen Sie eine Formel mit den Tasten und füllen Sie die Tafel Zeile für Zeile: Tautologie, Äquivalenz und Gültigkeit eines Arguments.",
        ),
        "Arqument xəritəsi": ("Argument map", "Карта аргументов", "Argüman haritası", "Argumentkarte"),
        "Mübahisənin tezis, dəlil, etiraz və cavabını lövhədə düzün, zəif həlqəni tapıb məntiqi səhvi adlandırın.": (
            "Arrange the thesis, reason, objection and reply of a dispute on the board, find the weak link and name the logical fallacy.",
            "Расставьте на доске тезис, довод, возражение и ответ, найдите слабое звено и назовите логическую ошибку.",
            "Tartışmanın tezini, gerekçesini, itirazını ve yanıtını panoya dizin, zayıf halkayı bulup mantık hatasını adlandırın.",
            "Ordnen Sie These, Begründung, Einwand und Antwort eines Streits an der Tafel an, finden Sie das schwache Glied und benennen Sie den Fehlschluss.",
        ),
        "Diplomatiya və idarəçilik otağı": (
            "Diplomacy and Governance room",
            "Кабинет дипломатии и управления",
            "Diplomasi ve Yönetim odası",
            "Raum für Diplomatie und Verwaltung",
        ),
        "Bələdiyyə büdcəsi, etimad oyunu və koalisiya hökuməti": (
            "Municipal budget, the trust game and coalition government",
            "Муниципальный бюджет, игра на доверие и коалиционное правительство",
            "Belediye bütçesi, güven oyunu ve koalisyon hükümeti",
            "Kommunalhaushalt, Vertrauensspiel und Koalitionsregierung",
        ),
        "Diplomatiya və idarəçilik otağına daxil oldunuz": (
            "You have entered the Diplomacy and Governance room",
            "Вы вошли в кабинет дипломатии и управления",
            "Diplomasi ve Yönetim odasına girdiniz",
            "Sie haben den Raum für Diplomatie und Verwaltung betreten",
        ),
        "Diplomatiya": ("Diplomacy", "Дипломатия", "Diplomasi", "Diplomatie"),
        "Bələdiyyə idarəetməsi": (
            "Municipal governance",
            "Муниципальное управление",
            "Belediye yönetimi",
            "Kommunalverwaltung",
        ),
        "Bələdiyyə büdcəsi": ("Municipal budget", "Муниципальный бюджет", "Belediye bütçesi", "Kommunalhaushalt"),
        "Şəhərin vergilərini və xərclərini seçin: büdcəni tarazlayın, sakinləri razı salın, borcu azaldın və selə ehtiyat fondu ilə hazır olun.": (
            "Set the city's taxes and spending: balance the budget, keep residents satisfied, cut the debt and be ready for a flood with a reserve fund.",
            "Выберите налоги и расходы города: сбалансируйте бюджет, сохраните довольство жителей, сократите долг и подготовьтесь к паводку с помощью резервного фонда.",
            "Şehrin vergilerini ve harcamalarını belirleyin: bütçeyi dengeleyin, sakinleri memnun edin, borcu azaltın ve sele yedek fonla hazır olun.",
            "Legen Sie Steuern und Ausgaben der Stadt fest: Gleichen Sie den Haushalt aus, halten Sie die Einwohner zufrieden, senken Sie die Schulden und sorgen Sie mit einem Reservefonds für ein Hochwasser vor.",
        ),
        "Beynəlxalq münasibətlər": (
            "International relations",
            "Международные отношения",
            "Uluslararası ilişkiler",
            "Internationale Beziehungen",
        ),
        "Etimad oyunu": ("The trust game", "Игра на доверие", "Güven oyunu", "Vertrauensspiel"),
        "İki dövlətin təkrarlanan məhbus dilemması: strategiyaları yarışdırın, küyün və gələcəyin kölgəsinin etimada təsirini ölçün.": (
            "A repeated prisoner's dilemma between two states: pit strategies against each other and measure how noise and the shadow of the future affect trust.",
            "Повторяющаяся дилемма заключённого между двумя государствами: устройте состязание стратегий и измерьте, как шум и тень будущего влияют на доверие.",
            "İki devlet arasında tekrarlanan mahkûm ikilemi: stratejileri yarıştırın, gürültünün ve geleceğin gölgesinin güvene etkisini ölçün.",
            "Ein wiederholtes Gefangenendilemma zwischen zwei Staaten: Lassen Sie Strategien gegeneinander antreten und messen Sie, wie Rauschen und der Schatten der Zukunft das Vertrauen beeinflussen.",
        ),
        "Politologiya": ("Political science", "Политология", "Siyaset bilimi", "Politikwissenschaft"),
        "Koalisiya hökuməti": (
            "Coalition government",
            "Коалиционное правительство",
            "Koalisyon hükümeti",
            "Koalitionsregierung",
        ),
        "Parlamentdə çoxluq koalisiyası yığın, nazir portfellərini Qemson qaydası ilə bölün, Banzaf gücünü ölçün və etimad səsverməsini qazanın.": (
            "Build a majority coalition in parliament, share the ministerial portfolios by Gamson's law, measure Banzhaf power and win the confidence vote.",
            "Соберите коалицию большинства в парламенте, распределите министерские портфели по правилу Гэмсона, измерьте индекс влияния Банцафа и выиграйте голосование о доверии.",
            "Parlamentoda çoğunluk koalisyonu kurun, bakanlıkları Gamson kuralına göre paylaştırın, Banzhaf gücünü ölçün ve güven oylamasını kazanın.",
            "Bilden Sie im Parlament eine Mehrheitskoalition, verteilen Sie die Ministerposten nach Gamsons Gesetz, messen Sie die Banzhaf-Macht und gewinnen Sie die Vertrauensabstimmung.",
        ),
        "Bu semestr": ("This semester", "Этот семестр", "Bu dönem", "Dieses Semester"),
        "Qaliblər": ("Winners", "Победители", "Kazananlar", "Sieger"),
        "Keçən semestr": ("Last semester", "Прошлый семестр", "Geçen dönem", "Letztes Semester"),
        "Semestr": ("Semester", "Семестр", "Dönem", "Semester"),
        "{year} · Payız semestri": (
            "{year} · Autumn semester",
            "{year} · Осенний семестр",
            "{year} · Güz dönemi",
            "{year} · Wintersemester",
        ),
        "{year} · Yaz semestri": (
            "{year} · Spring semester",
            "{year} · Весенний семестр",
            "{year} · Bahar dönemi",
            "{year} · Sommersemester",
        ),
        "Semestrin bitməsinə {n} gün qalıb: yerlər hələ dəyişə bilər.": (
            "{n} days until the semester ends: places can still change.",
            "До конца семестра {n} дн.: места ещё могут измениться.",
            "Dönemin bitmesine {n} gün kaldı: sıralama hâlâ değişebilir.",
            "Noch {n} Tage bis zum Semesterende: Die Plätze können sich noch ändern.",
        ),
        "Bu gün semestrin son günüdür.": (
            "Today is the last day of the semester.",
            "Сегодня последний день семестра.",
            "Bugün dönemin son günü.",
            "Heute ist der letzte Tag des Semesters.",
        ),
        "Semestr bitib: bunlar yekun nəticələrdir.": (
            "The semester is over: these are the final results.",
            "Семестр завершён: это итоговые результаты.",
            "Dönem bitti: bunlar kesin sonuçlardır.",
            "Das Semester ist beendet: Dies sind die Endergebnisse.",
        ),
        "Semestrin qalibləri": (
            "Semester winners",
            "Победители семестра",
            "Dönemin kazananları",
            "Sieger des Semesters",
        ),
        "Bu semestrdə hələ qalib yoxdur. Yarışa qoşulun və birinci olun.": (
            "No winners yet this semester. Join the race and be the first.",
            "В этом семестре пока нет победителей. Присоединяйтесь и станьте первым.",
            "Bu dönemde henüz kazanan yok. Yarışa katılın ve birinci olun.",
            "In diesem Semester gibt es noch keine Sieger. Machen Sie mit und werden Sie Erster.",
        ),
        "Otaqların çempionları": ("Room champions", "Чемпионы комнат", "Odaların şampiyonları", "Champions der Räume"),
        "Fakültələrarası yarış": (
            "Faculty race",
            "Соревнование факультетов",
            "Fakülteler arası yarış",
            "Wettbewerb der Fakultäten",
        ),
        "Fakültənin bütün tələbələrinin semestr xalları toplanır. Burada ad yoxdur, ona görə reytinqə qoşulmayanların xalı da sayılır.": (
            "The semester points of all students of a faculty are added up. No names are shown here, so points of students who did not join the ranking count too.",
            "Суммируются баллы всех студентов факультета за семестр. Имён здесь нет, поэтому учитываются и баллы тех, кто не присоединился к рейтингу.",
            "Fakültenin tüm öğrencilerinin dönem puanları toplanır. Burada isim yoktur, bu yüzden sıralamaya katılmayanların puanı da sayılır.",
            "Die Semesterpunkte aller Studierenden einer Fakultät werden addiert. Namen erscheinen hier nicht, daher zählen auch die Punkte derer, die der Rangliste nicht beigetreten sind.",
        ),
        "Fakültə": ("Faculty", "Факультет", "Fakülte", "Fakultät"),
        "İştirakçı": ("Participants", "Участники", "Katılımcı", "Teilnehmende"),
        "Adambaşına": ("Per person", "На человека", "Kişi başına", "Pro Person"),
        "Sizin fakültə": ("Your faculty", "Ваш факультет", "Fakülteniz", "Ihre Fakultät"),
        "Bu semestrdə hələ heç bir fakültənin xalı yoxdur.": (
            "No faculty has points yet this semester.",
            "В этом семестре ни у одного факультета пока нет баллов.",
            "Bu dönemde henüz hiçbir fakültenin puanı yok.",
            "In diesem Semester hat noch keine Fakultät Punkte.",
        ),
        "Həftənin marşrutu": ("Route of the week", "Маршрут недели", "Haftanın rotası", "Route der Woche"),
        "Üç otaqdan üç təcrübə: hamısını bu həftə bitirin, +{n} xal qazanın.": (
            "Three experiments from three rooms: finish them all this week and earn +{n} points.",
            "Три опыта из трёх комнат: завершите все на этой неделе и получите +{n} баллов.",
            "Üç odadan üç deney: hepsini bu hafta bitirin, +{n} puan kazanın.",
            "Drei Experimente aus drei Räumen: Schließen Sie alle in dieser Woche ab und erhalten Sie +{n} Punkte.",
        ),
        "Marşrut tamamlandı: +{n} xal sizindir. Yeni marşrut bazar ertəsi açılır.": (
            "Route complete: +{n} points are yours. A new route opens on Monday.",
            "Маршрут пройден: +{n} баллов ваши. Новый маршрут откроется в понедельник.",
            "Rota tamamlandı: +{n} puan sizin. Yeni rota pazartesi açılır.",
            "Route abgeschlossen: +{n} Punkte gehören Ihnen. Die neue Route öffnet am Montag.",
        ),
        "bitib": ("done", "готово", "bitti", "fertig"),
        "Həftənin marşrutu tamamlandı": (
            "Route of the week complete",
            "Маршрут недели пройден",
            "Haftanın rotası tamamlandı",
            "Route der Woche abgeschlossen",
        ),
        "Sosial iş və pedaqogika otağı": (
            "Social work and pedagogy room",
            "Кабинет социальной работы и педагогики",
            "Sosyal hizmet ve pedagoji odası",
            "Raum für Soziale Arbeit und Pädagogik",
        ),
        "Sosiometriya, sorğu və seçmə, sosial işçinin həftəsi": (
            "Sociometry, surveys and sampling, a social worker's week",
            "Социометрия, опрос и выборка, неделя социального работника",
            "Sosyometri, anket ve örnekleme, sosyal hizmet uzmanının haftası",
            "Soziometrie, Umfrage und Stichprobe, die Woche einer Sozialarbeiterin",
        ),
        "Sosial iş və pedaqogika otağına daxil oldunuz": (
            "You have entered the social work and pedagogy room",
            "Вы вошли в кабинет социальной работы и педагогики",
            "Sosyal hizmet ve pedagoji odasına girdiniz",
            "Sie haben den Raum für Soziale Arbeit und Pädagogik betreten",
        ),
        "Sosial iş": ("Social work", "Социальная работа", "Sosyal hizmet", "Soziale Arbeit"),
        "Sosiometriya": ("Sociometry", "Социометрия", "Sosyometri", "Soziometrie"),
        "Sinfin sorğusunu sosioqrama çevirin, təcrid olunmuş şagirdləri tapın və oturma planı ilə heç kəsi kənarda qoymayın.": (
            "Turn a class survey into a sociogram, find the isolated pupils and use the seating plan so that nobody is left out.",
            "Превратите опрос класса в социограмму, найдите изолированных учеников и с помощью плана рассадки никого не оставьте в стороне.",
            "Sınıf anketini sosyograma dönüştürün, yalnız kalan öğrencileri bulun ve oturma planıyla kimseyi dışarıda bırakmayın.",
            "Verwandeln Sie die Klassenbefragung in ein Soziogramm, finden Sie isolierte Schüler und lassen Sie mit dem Sitzplan niemanden außen vor.",
        ),
        "Sorğu və seçmə": ("Surveys and sampling", "Опрос и выборка", "Anket ve örnekleme", "Umfrage und Stichprobe"),
        "Şəhərin fikrini seçmə ilə öyrənin: üsul, seçmə ölçüsü və sualın ifadəsi nəticəni necə dəyişir.": (
            "Learn a city's opinion from a sample: how the method, the sample size and the wording of the question change the result.",
            "Узнайте мнение города по выборке: как метод, объём выборки и формулировка вопроса меняют результат.",
            "Şehrin görüşünü örneklemle öğrenin: yöntem, örneklem büyüklüğü ve sorunun ifadesi sonucu nasıl değiştirir.",
            "Ermitteln Sie die Meinung einer Stadt per Stichprobe: wie Verfahren, Stichprobengröße und Frageformulierung das Ergebnis verändern.",
        ),
        "Sosial işçinin həftəsi": (
            "A social worker's week",
            "Неделя социального работника",
            "Sosyal hizmet uzmanının haftası",
            "Die Woche einer Sozialarbeiterin",
        ),
        "Yeddi ailənin ehtiyacını qiymətləndirin, məhdud vaxtı və xidmətləri bölün, böhrana vaxtında çatın.": (
            "Assess the needs of seven families, share out limited time and services, and reach a crisis in time.",
            "Оцените потребности семи семей, распределите ограниченное время и услуги, вовремя придите на помощь в кризисе.",
            "Yedi ailenin ihtiyaçlarını değerlendirin, sınırlı zamanı ve hizmetleri paylaştırın, krize zamanında yetişin.",
            "Schätzen Sie den Bedarf von sieben Familien ein, teilen Sie knappe Zeit und Hilfsangebote auf und greifen Sie in Krisen rechtzeitig ein.",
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
