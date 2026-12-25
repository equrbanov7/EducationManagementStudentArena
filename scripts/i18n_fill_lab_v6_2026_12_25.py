#!/usr/bin/env python3
"""Laboratoriya v6 (2026-12-25): Dizayn, Ekologiya, Robototexnika, Tibb otaqları, virtual sərgi və icazənin mətnləri; yalnız yeni msgid-lər."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

# kontekst -> {msgid: (en, ru, tr, de)}
CONTEXTS = {
    "labs.science_room": {
        "Bacadan çıxan tüstü": (
            "Smoke from a chimney",
            "Дым из трубы",
            "Bacadan çıkan duman",
            "Rauch aus dem Schornstein",
        ),
        "Bakteriyalar və antibiotik": (
            "Bacteria and antibiotics",
            "Бактерии и антибиотик",
            "Bakteriler ve antibiyotik",
            "Bakterien und Antibiotika",
        ),
        "Bazis vektorlarını sürüşdürün, tor necə əyilir görün, determinantı və məxsusi vektorları tapın.": (
            "Drag the basis vectors, watch the grid bend, and find the determinant and the eigenvectors.",
            "Двигайте базисные векторы, смотрите, как искажается сетка, найдите определитель и собственные векторы.",
            "Taban vektörlerini sürükleyin, ızgaranın nasıl büküldüğünü görün, determinantı ve özvektörleri bulun.",
            "Ziehen Sie die Basisvektoren, sehen Sie, wie sich das Gitter verformt, und finden Sie Determinante und Eigenvektoren.",
        ),
        "Belə sərgi və ya əsər yoxdur.": (
            "There is no such exhibition or work.",
            "Такой выставки или работы нет.",
            "Böyle bir sergi veya eser yok.",
            "Diese Ausstellung oder dieses Werk gibt es nicht.",
        ),
        "Belə zal görünüşü yoxdur.": (
            "There is no such hall style.",
            "Такого оформления зала нет.",
            "Böyle bir salon görünümü yok.",
            "Diese Saalgestaltung gibt es nicht.",
        ),
        "Boru kəmərini qurun, sürəti və təzyiqi ölçün, laminar axının turbulent olduğu anı tutun.": (
            "Build a pipeline, measure speed and pressure, and catch the moment laminar flow turns turbulent.",
            "Соберите трубопровод, измерьте скорость и давление, поймайте момент перехода ламинарного потока в турбулентный.",
            "Boru hattını kurun, hızı ve basıncı ölçün, laminer akışın türbülansa geçtiği anı yakalayın.",
            "Bauen Sie eine Rohrleitung, messen Sie Geschwindigkeit und Druck und erfassen Sie den Umschlag von laminar zu turbulent.",
        ),
        "Boruda axın və Bernulli": (
            "Pipe flow and Bernoulli",
            "Течение в трубе и Бернулли",
            "Boruda akış ve Bernoulli",
            "Rohrströmung und Bernoulli",
        ),
        "Bu bölmə sizin əhatənizdə deyil.": (
            "This unit is outside your scope.",
            "Это подразделение не входит в вашу зону ответственности.",
            "Bu birim sizin yetki alanınızda değil.",
            "Diese Einheit liegt nicht in Ihrem Zuständigkeitsbereich.",
        ),
        "Bu zal hazırda əsər qəbul etmir.": (
            "This hall is not accepting works right now.",
            "Этот зал сейчас не принимает работы.",
            "Bu salon şu anda eser kabul etmiyor.",
            "Dieser Saal nimmt derzeit keine Werke an.",
        ),
        "Bu zalı idarə etmək icazəniz yoxdur.": (
            "You do not have permission to manage this hall.",
            "У вас нет права управлять этим залом.",
            "Bu salonu yönetme izniniz yok.",
            "Sie dürfen diesen Saal nicht verwalten.",
        ),
        "Buta, güzgü və dönmə simmetriyası ilə xalça və şəbəkə naxışı toxuyun.": (
            "Weave carpet and lattice patterns with the buta motif, mirror and rotational symmetry.",
            "Создавайте узоры ковра и решётки-шебеке с бутой, зеркальной и поворотной симметрией.",
            "Buta motifi, ayna ve dönme simetrisiyle halı ve şebeke deseni dokuyun.",
            "Weben Sie Teppich- und Gittermuster mit Buta-Motiv, Spiegel- und Drehsymmetrie.",
        ),
        "Bəndlərin uzunluğunu seçin, dirsəyi fırladın və nöqtənin cızdığı əyridən maşın düzəldin.": (
            "Choose the link lengths, turn the crank and build a machine from the curve the point traces.",
            "Выберите длины звеньев, вращайте кривошип и соберите машину из кривой, которую описывает точка.",
            "Uzuv boylarını seçin, krankı çevirin ve noktanın çizdiği eğriden bir makine yapın.",
            "Wählen Sie die Gliedlängen, drehen Sie die Kurbel und bauen Sie aus der Koppelkurve eine Maschine.",
        ),
        "Dartılma sınağı": (
            "Tensile test",
            "Испытание на растяжение",
            "Çekme deneyi",
            "Zugversuch",
        ),
        "Diferensial tənliyin axınına nöqtə atın, tarazlıqları tapın, yırtıcı–şikar dövrünü qapayın.": (
            "Drop points into the flow of a differential equation, find the equilibria and close the predator–prey cycle.",
            "Бросайте точки в поток дифференциального уравнения, найдите равновесия и замкните цикл «хищник — жертва».",
            "Diferansiyel denklemin akışına nokta bırakın, dengeleri bulun, avcı–av döngüsünü kapatın.",
            "Setzen Sie Punkte in den Fluss einer Differentialgleichung, finden Sie Gleichgewichte und schließen Sie den Räuber-Beute-Zyklus.",
        ),
        "Dizayn otağı": (
            "Design room",
            "Кабинет дизайна",
            "Tasarım odası",
            "Designraum",
        ),
        "Dizayn otağına daxil oldunuz": (
            "You entered the design room",
            "Вы вошли в кабинет дизайна",
            "Tasarım odasına girdiniz",
            "Sie haben den Designraum betreten",
        ),
        "Dizayn": (
            "Design",
            "Дизайн",
            "Tasarım",
            "Design",
        ),
        "Dördbəndli mexanizm": (
            "Four-bar linkage",
            "Четырёхзвенный механизм",
            "Dört çubuk mekanizması",
            "Viergelenkgetriebe",
        ),
        "Düymə, sensor və işıqfor qoşun, bloklarla proqram yığın və siqnalı addım-addım izləyin.": (
            "Connect a button, a sensor and a traffic light, assemble a program from blocks and follow the signal step by step.",
            "Подключите кнопку, датчик и светофор, соберите программу из блоков и проследите сигнал шаг за шагом.",
            "Düğme, sensör ve trafik ışığı bağlayın, bloklarla program kurun ve sinyali adım adım izleyin.",
            "Schließen Sie Taster, Sensor und Ampel an, bauen Sie ein Programm aus Blöcken und verfolgen Sie das Signal Schritt für Schritt.",
        ),
        "Ekologiya otağı": (
            "Ecology room",
            "Кабинет экологии",
            "Ekoloji odası",
            "Ökologieraum",
        ),
        "Ekologiya otağına daxil oldunuz": (
            "You entered the ecology room",
            "Вы вошли в кабинет экологии",
            "Ekoloji odasına girdiniz",
            "Sie haben den Ökologieraum betreten",
        ),
        "Ekologiya": (
            "Ecology",
            "Экология",
            "Ekoloji",
            "Ökologie",
        ),
        "Elektronika, robot əl və mikrokontroller": (
            "Electronics, a robot arm and a microcontroller",
            "Электроника, робот-манипулятор и микроконтроллер",
            "Elektronik, robot kol ve mikrodenetleyici",
            "Elektronik, Roboterarm und Mikrocontroller",
        ),
        "Fayl şəkil kimi oxunmadı.": (
            "The file could not be read as an image.",
            "Файл не удалось прочитать как изображение.",
            "Dosya görsel olarak okunamadı.",
            "Die Datei konnte nicht als Bild gelesen werden.",
        ),
        "Faza portreti": (
            "Phase portrait",
            "Фазовый портрет",
            "Faz portresi",
            "Phasenporträt",
        ),
        "Günəş işığı, buludlar və karbon qazı ilə planetin temperaturunu hesablayın və yüz ili irəli gedin.": (
            "Compute the planet's temperature from sunlight, clouds and carbon dioxide, and move a hundred years ahead.",
            "Рассчитайте температуру планеты по солнечному свету, облакам и углекислому газу и перенеситесь на сто лет вперёд.",
            "Güneş ışığı, bulutlar ve karbondioksitle gezegenin sıcaklığını hesaplayın ve yüz yıl ileri gidin.",
            "Berechnen Sie die Temperatur des Planeten aus Sonnenlicht, Wolken und Kohlendioxid und springen Sie hundert Jahre voraus.",
        ),
        "Havanın, çayın və iqlimin taleyi": (
            "The fate of air, rivers and climate",
            "Судьба воздуха, рек и климата",
            "Havanın, nehrin ve iklimin kaderi",
            "Das Schicksal von Luft, Fluss und Klima",
        ),
        "Küləyi, havanın dayanıqlığını və bacanın hündürlüyünü dəyişin, şəhərdə çirklənməni normaya salın.": (
            "Change the wind, air stability and chimney height, and bring the city's pollution within the limit.",
            "Меняйте ветер, устойчивость воздуха и высоту трубы и приведите загрязнение в городе к норме.",
            "Rüzgârı, hava kararlılığını ve baca yüksekliğini değiştirin, şehirdeki kirliliği sınırın altına indirin.",
            "Ändern Sie Wind, Luftschichtung und Schornsteinhöhe und bringen Sie die Belastung der Stadt unter den Grenzwert.",
        ),
        "Matris və xətti çevrilmə": (
            "Matrix and linear transformation",
            "Матрица и линейное преобразование",
            "Matris ve doğrusal dönüşüm",
            "Matrix und lineare Abbildung",
        ),
        "Metalları məhlullara salın, duz körpüsünü qoyun, gərginliyi ölçün və Nernst tənliyini yoxlayın.": (
            "Dip metals into solutions, place the salt bridge, measure the voltage and test the Nernst equation.",
            "Опустите металлы в растворы, поставьте солевой мостик, измерьте напряжение и проверьте уравнение Нернста.",
            "Metalleri çözeltilere daldırın, tuz köprüsünü koyun, gerilimi ölçün ve Nernst denklemini sınayın.",
            "Tauchen Sie Metalle in Lösungen, setzen Sie die Salzbrücke ein, messen Sie die Spannung und prüfen Sie die Nernst-Gleichung.",
        ),
        "Mikrokontroller": (
            "Microcontroller",
            "Микроконтроллер",
            "Mikrodenetleyici",
            "Mikrocontroller",
        ),
        "Mikroskopa baxın, koloniyanı böyüdün, antibioqram qurun və davamlılığın necə yarandığını görün.": (
            "Look through the microscope, grow a colony, make an antibiogram and see how resistance arises.",
            "Посмотрите в микроскоп, вырастите колонию, составьте антибиограмму и увидьте, как возникает устойчивость.",
            "Mikroskoba bakın, koloni büyütün, antibiyogram hazırlayın ve direncin nasıl oluştuğunu görün.",
            "Schauen Sie durchs Mikroskop, züchten Sie eine Kolonie, erstellen Sie ein Antibiogramm und sehen Sie, wie Resistenz entsteht.",
        ),
        "Müəllifin adını yazın.": (
            "Enter the author's name.",
            "Укажите имя автора.",
            "Eser sahibinin adını yazın.",
            "Geben Sie den Namen der Urheberin oder des Urhebers ein.",
        ),
        "Mərkəzi limit teoremi": (
            "Central limit theorem",
            "Центральная предельная теорема",
            "Merkezi limit teoremi",
            "Zentraler Grenzwertsatz",
        ),
        "Naxış emalatxanası": (
            "Pattern workshop",
            "Мастерская узоров",
            "Desen atölyesi",
            "Musterwerkstatt",
        ),
        "Noxudları çarpazlaşdırın, nəsli sayın, xi-kvadratla yoxlayın və genin populyasiyada taleyini görün.": (
            "Cross peas, count the offspring, check with chi-squared and see a gene's fate in a population.",
            "Скрещивайте горох, считайте потомство, проверяйте хи-квадратом и узнайте судьбу гена в популяции.",
            "Bezelyeleri çaprazlayın, yavruları sayın, ki-kareyle sınayın ve genin popülasyondaki kaderini görün.",
            "Kreuzen Sie Erbsen, zählen Sie die Nachkommen, prüfen Sie mit Chi-Quadrat und sehen Sie das Schicksal eines Gens in der Population.",
        ),
        "Nümunəni qırılana qədər dartın, gərginlik əyrisindən axma həddini və möhkəmliyi oxuyun.": (
            "Pull a specimen until it breaks and read the yield point and strength from the stress curve.",
            "Растяните образец до разрыва и определите по кривой напряжений предел текучести и прочность.",
            "Numuneyi kopana dek çekin, gerilme eğrisinden akma sınırını ve dayanımı okuyun.",
            "Ziehen Sie die Probe bis zum Bruch und lesen Sie Streckgrenze und Festigkeit aus der Spannungskurve ab.",
        ),
        "Otağın planını qurun, mebeli yerləşdirin, keçidləri və işığı ölçün, nəticəyə üçölçülü baxın.": (
            "Draw the room plan, place furniture, measure passages and light, and view the result in 3D.",
            "Постройте план комнаты, расставьте мебель, измерьте проходы и свет и посмотрите результат в 3D.",
            "Oda planını kurun, mobilyayı yerleştirin, geçişleri ve ışığı ölçün, sonuca üç boyutlu bakın.",
            "Zeichnen Sie den Raumplan, stellen Sie Möbel, messen Sie Durchgänge und Licht und sehen Sie das Ergebnis in 3D.",
        ),
        "Oynaqların bucağını idarə edin, düz və tərs kinematika ilə detalı götürüb yerinə qoyun.": (
            "Control the joint angles and use forward and inverse kinematics to pick up a part and put it in place.",
            "Управляйте углами суставов и с помощью прямой и обратной кинематики переложите деталь на место.",
            "Eklem açılarını yönetin, ileri ve ters kinematikle parçayı alıp yerine koyun.",
            "Steuern Sie die Gelenkwinkel und legen Sie ein Teil mit Vorwärts- und Rückwärtskinematik an seinen Platz.",
        ),
        "Perspektiva masası": (
            "Perspective table",
            "Стол перспективы",
            "Perspektif masası",
            "Perspektivtisch",
        ),
        "Plakat və tipoqrafika": (
            "Poster and typography",
            "Плакат и типографика",
            "Afiş ve tipografi",
            "Plakat und Typografie",
        ),
        "Qalvanik element": (
            "Galvanic cell",
            "Гальванический элемент",
            "Galvanik hücre",
            "Galvanische Zelle",
        ),
        "Qərarı seçin.": (
            "Choose a decision.",
            "Выберите решение.",
            "Kararı seçin.",
            "Wählen Sie eine Entscheidung.",
        ),
        "RLC dövrə və ossiloqraf": (
            "RLC circuit and oscilloscope",
            "RLC-цепь и осциллограф",
            "RLC devresi ve osiloskop",
            "RLC-Schaltung und Oszilloskop",
        ),
        "Reaksiyanın sürəti": (
            "Reaction rate",
            "Скорость реакции",
            "Tepkime hızı",
            "Reaktionsgeschwindigkeit",
        ),
        "Robot əl": (
            "Robot arm",
            "Робот-манипулятор",
            "Robot kol",
            "Roboterarm",
        ),
        "Robototexnika otağı": (
            "Robotics room",
            "Кабинет робототехники",
            "Robotik odası",
            "Robotikraum",
        ),
        "Robototexnika otağına daxil oldunuz": (
            "You entered the robotics room",
            "Вы вошли в кабинет робототехники",
            "Robotik odasına girdiniz",
            "Sie haben den Robotikraum betreten",
        ),
        "Robototexnika": (
            "Robotics",
            "Робототехника",
            "Robotik",
            "Robotik",
        ),
        "Rəng laboratoriyası": (
            "Colour laboratory",
            "Лаборатория цвета",
            "Renk laboratuvarı",
            "Farblabor",
        ),
        "Rəngləri işıqla və boya ilə qarışdırın, harmoniya qurun, mətnin fonda oxunmasını ölçün.": (
            "Mix colours with light and with paint, build a harmony and measure how readable text is on its background.",
            "Смешивайте цвета светом и краской, стройте гармонию и измеряйте читаемость текста на фоне.",
            "Renkleri ışıkla ve boyayla karıştırın, uyum kurun, metnin zeminde okunurluğunu ölçün.",
            "Mischen Sie Farben mit Licht und Pigment, bauen Sie Harmonien und messen Sie die Lesbarkeit von Text auf dem Hintergrund.",
        ),
        "Sarğacı, kondensatoru və rezistoru qoşun, rezonansı ossiloqrafda tutun və süzgəc qurun.": (
            "Connect a coil, a capacitor and a resistor, catch the resonance on the oscilloscope and build a filter.",
            "Подключите катушку, конденсатор и резистор, поймайте резонанс на осциллографе и соберите фильтр.",
            "Bobin, kondansatör ve direnci bağlayın, rezonansı osiloskopta yakalayın ve filtre kurun.",
            "Schließen Sie Spule, Kondensator und Widerstand an, finden Sie die Resonanz am Oszilloskop und bauen Sie einen Filter.",
        ),
        "Sərgi zallarında gəzin, əsərlərə yaxından baxın, öz işinizi sərgiyə göndərin və ya öz zalınızı qurun.": (
            "Walk through exhibition halls, look at works up close, submit your own work or build your own hall.",
            "Гуляйте по выставочным залам, рассматривайте работы вблизи, отправьте свою работу или создайте собственный зал.",
            "Sergi salonlarında gezin, eserlere yakından bakın, kendi işinizi gönderin veya kendi salonunuzu kurun.",
            "Gehen Sie durch Ausstellungssäle, betrachten Sie Werke aus der Nähe, reichen Sie Ihre Arbeit ein oder richten Sie einen eigenen Saal ein.",
        ),
        "Sərgi zalı yaratmaq icazəniz yoxdur.": (
            "You do not have permission to create an exhibition hall.",
            "У вас нет права создавать выставочный зал.",
            "Sergi salonu oluşturma izniniz yok.",
            "Sie dürfen keinen Ausstellungssaal anlegen.",
        ),
        "Sərginin adını yazın.": (
            "Enter the exhibition title.",
            "Укажите название выставки.",
            "Serginin adını yazın.",
            "Geben Sie den Titel der Ausstellung ein.",
        ),
        "Sərgiyə yeni əsər göndərildi": (
            "A new work was submitted to the exhibition",
            "На выставку отправлена новая работа",
            "Sergiye yeni eser gönderildi",
            "Ein neues Werk wurde zur Ausstellung eingereicht",
        ),
        "Temperaturu, qatılığı və katalizatoru dəyişin, zərrəciklərin toqquşmasını sayın, aktivləşmə enerjisini tapın.": (
            "Change temperature, concentration and catalyst, count particle collisions and find the activation energy.",
            "Меняйте температуру, концентрацию и катализатор, считайте столкновения частиц и найдите энергию активации.",
            "Sıcaklığı, derişimi ve katalizörü değiştirin, parçacık çarpışmalarını sayın, aktivasyon enerjisini bulun.",
            "Ändern Sie Temperatur, Konzentration und Katalysator, zählen Sie Teilchenstöße und finden Sie die Aktivierungsenergie.",
        ),
        "Tibb və genetika otağı": (
            "Medicine and genetics room",
            "Кабинет медицины и генетики",
            "Tıp ve genetik odası",
            "Raum für Medizin und Genetik",
        ),
        "Tibb və genetika otağına daxil oldunuz": (
            "You entered the medicine and genetics room",
            "Вы вошли в кабинет медицины и генетики",
            "Tıp ve genetik odasına girdiniz",
            "Sie haben den Raum für Medizin und Genetik betreten",
        ),
        "Tibb": (
            "Medicine",
            "Медицина",
            "Tıp",
            "Medizin",
        ),
        "Tirin əyilməsi": (
            "Beam bending",
            "Изгиб балки",
            "Kirişin eğilmesi",
            "Balkenbiegung",
        ),
        "Virtual sərgi zalı, rəng, perspektiva, interyer və naxış": (
            "Virtual exhibition hall, colour, perspective, interior and pattern",
            "Виртуальный выставочный зал, цвет, перспектива, интерьер и узор",
            "Sanal sergi salonu, renk, perspektif, iç mekân ve desen",
            "Virtueller Ausstellungssaal, Farbe, Perspektive, Interieur und Muster",
        ),
        "Virtual sərgi": (
            "Virtual exhibition",
            "Виртуальная выставка",
            "Sanal sergi",
            "Virtuelle Ausstellung",
        ),
        "Video üçün YouTube və ya Vimeo keçidi yazın.": (
            "Enter a YouTube or Vimeo link for the video.",
            "Укажите для видео ссылку на YouTube или Vimeo.",
            "Video için YouTube veya Vimeo bağlantısı yazın.",
            "Geben Sie für das Video einen YouTube- oder Vimeo-Link ein.",
        ),
        "Yerin iqlim balansı": (
            "Earth's climate balance",
            "Климатический баланс Земли",
            "Dünya'nın iklim dengesi",
            "Klimabilanz der Erde",
        ),
        "Yoxlanılmamış əsəriniz çoxdur. Əvvəlkilərin cavabını gözləyin.": (
            "You have too many works awaiting review. Wait for a reply to the earlier ones.",
            "У вас много непроверенных работ. Дождитесь ответа по предыдущим.",
            "İncelenmeyi bekleyen çok eseriniz var. Öncekilerin yanıtını bekleyin.",
            "Sie haben zu viele ungeprüfte Werke. Warten Sie die Antwort auf die früheren ab.",
        ),
        "Yükü tirin üstündə gəzdirin, əyici moment diaqramını oxuyun və düzgün en kəsiyi seçin.": (
            "Move the load along the beam, read the bending moment diagram and choose the right cross-section.",
            "Двигайте груз по балке, читайте эпюру изгибающего момента и выберите правильное сечение.",
            "Yükü kiriş üzerinde gezdirin, eğilme momenti diyagramını okuyun ve doğru kesiti seçin.",
            "Bewegen Sie die Last über den Balken, lesen Sie das Biegemomentdiagramm und wählen Sie den richtigen Querschnitt.",
        ),
        "Zalda yer yoxdur: bir zala ən çox 80 əsər yerləşir.": (
            "The hall is full: one hall holds at most 80 works.",
            "В зале нет места: в один зал помещается не более 80 работ.",
            "Salonda yer yok: bir salona en çok 80 eser sığar.",
            "Der Saal ist voll: Ein Saal fasst höchstens 80 Werke.",
        ),
        "Çayın özünü təmizləməsi": (
            "A river cleans itself",
            "Самоочищение реки",
            "Nehrin kendini temizlemesi",
            "Selbstreinigung des Flusses",
        ),
        "Çirkab suyu çaya axıdın, oksigenin düşdüyü yeri tapın və balıqları xilas edin.": (
            "Release wastewater into the river, find where oxygen drops and save the fish.",
            "Сбросьте сточные воды в реку, найдите место падения кислорода и спасите рыбу.",
            "Atık suyu nehre bırakın, oksijenin düştüğü yeri bulun ve balıkları kurtarın.",
            "Leiten Sie Abwasser in den Fluss, finden Sie den Sauerstofftiefpunkt und retten Sie die Fische.",
        ),
        "Çox zal yaratmısınız. Əvvəl lazım olmayanı arxivləyin.": (
            "You have created too many halls. Archive the ones you do not need first.",
            "Вы создали слишком много залов. Сначала архивируйте ненужные.",
            "Çok fazla salon oluşturdunuz. Önce gereksiz olanı arşivleyin.",
            "Sie haben zu viele Säle angelegt. Archivieren Sie zuerst nicht benötigte.",
        ),
        "Üfüqü və birləşmə nöqtələrini sürüşdürün, küçəni və otağı düzgün dərinliklə qurun.": (
            "Drag the horizon and the vanishing points, and build a street and a room with correct depth.",
            "Двигайте горизонт и точки схода и постройте улицу и комнату с правильной глубиной.",
            "Ufku ve kaçış noktalarını sürükleyin, sokağı ve odayı doğru derinlikle kurun.",
            "Verschieben Sie Horizont und Fluchtpunkte und bauen Sie Straße und Raum mit richtiger Tiefe.",
        ),
        "Ürək və EKQ": (
            "Heart and ECG",
            "Сердце и ЭКГ",
            "Kalp ve EKG",
            "Herz und EKG",
        ),
        "Ürəyin işi, irsiyyət və bakteriyalar": (
            "The working heart, heredity and bacteria",
            "Работа сердца, наследственность и бактерии",
            "Kalbin çalışması, kalıtım ve bakteriler",
            "Herzarbeit, Vererbung und Bakterien",
        ),
        "Ürəyin işini EKQ və təzyiqlə birgə izləyin, ritm pozuntusunu tanıyın, klapanın səsini dinləyin.": (
            "Follow the heart together with ECG and pressure, recognise arrhythmia and listen to the valves.",
            "Следите за работой сердца вместе с ЭКГ и давлением, распознайте аритмию и послушайте клапаны.",
            "Kalbin çalışmasını EKG ve basınçla birlikte izleyin, ritim bozukluğunu tanıyın, kapak sesini dinleyin.",
            "Verfolgen Sie das Herz zusammen mit EKG und Druck, erkennen Sie Rhythmusstörungen und hören Sie die Klappen.",
        ),
        "İli düzgün yazın.": (
            "Enter a valid year.",
            "Укажите правильный год.",
            "Yılı doğru yazın.",
            "Geben Sie ein gültiges Jahr ein.",
        ),
        "İnteryer planlayıcı": (
            "Interior planner",
            "Планировщик интерьера",
            "İç mekân planlayıcı",
            "Interieurplaner",
        ),
        "İrsiyyət: Mendeldən populyasiyaya": (
            "Heredity: from Mendel to populations",
            "Наследственность: от Менделя к популяции",
            "Kalıtım: Mendel'den popülasyona",
            "Vererbung: von Mendel zur Population",
        ),
        "İstənilən paylanmadan seçmə götürün, ortalamaların zəng əyrisinə yığılmasını və etibarlılıq intervalını görün.": (
            "Sample from any distribution, and watch the means gather into a bell curve and form a confidence interval.",
            "Берите выборку из любого распределения и смотрите, как средние складываются в колокол и дают доверительный интервал.",
            "İstediğiniz dağılımdan örneklem alın, ortalamaların çan eğrisinde toplanmasını ve güven aralığını görün.",
            "Ziehen Sie Stichproben aus beliebigen Verteilungen und sehen Sie, wie die Mittelwerte eine Glockenkurve und ein Konfidenzintervall bilden.",
        ),
        "Şrift, tor və boşluqla plakat yığın, oxunaqlığı yoxlayın və hazır işi şəkil kimi saxlayın.": (
            "Compose a poster with type, grid and white space, check readability and save the finished work as an image.",
            "Соберите плакат из шрифта, сетки и пустого пространства, проверьте читаемость и сохраните работу как изображение.",
            "Yazı tipi, ızgara ve boşlukla afiş kurun, okunurluğu denetleyin ve işi görsel olarak kaydedin.",
            "Gestalten Sie ein Plakat mit Schrift, Raster und Weißraum, prüfen Sie die Lesbarkeit und speichern Sie es als Bild.",
        ),
        "Şəkil JPG, PNG və ya WEBP formatında olmalıdır.": (
            "The image must be in JPG, PNG or WEBP format.",
            "Изображение должно быть в формате JPG, PNG или WEBP.",
            "Görsel JPG, PNG veya WEBP biçiminde olmalıdır.",
            "Das Bild muss im Format JPG, PNG oder WEBP vorliegen.",
        ),
        "Şəkil seçin.": (
            "Choose an image.",
            "Выберите изображение.",
            "Görsel seçin.",
            "Wählen Sie ein Bild.",
        ),
        "Şəkil çox kiçikdir: hər tərəfi ən azı 200 piksel olmalıdır.": (
            "The image is too small: each side must be at least 200 pixels.",
            "Изображение слишком маленькое: каждая сторона должна быть не менее 200 пикселей.",
            "Görsel çok küçük: her kenarı en az 200 piksel olmalıdır.",
            "Das Bild ist zu klein: Jede Seite muss mindestens 200 Pixel haben.",
        ),
        "Şəklin həcmi %(mb)s MB-dan çox olmamalıdır.": (
            "The image must not be larger than %(mb)s MB.",
            "Размер изображения не должен превышать %(mb)s МБ.",
            "Görselin boyutu %(mb)s MB'den büyük olmamalıdır.",
            "Das Bild darf höchstens %(mb)s MB groß sein.",
        ),
        "Şəklin ölçüsü çox böyükdür.": (
            "The image dimensions are too large.",
            "Слишком большие размеры изображения.",
            "Görselin ölçüleri çok büyük.",
            "Die Abmessungen des Bildes sind zu groß.",
        ),
        "Əsərin adını yazın.": (
            "Enter the title of the work.",
            "Укажите название работы.",
            "Eserin adını yazın.",
            "Geben Sie den Titel des Werks ein.",
        ),
        "Əsərin eni 10–400 sm arasında olmalıdır.": (
            "The width of the work must be between 10 and 400 cm.",
            "Ширина работы должна быть от 10 до 400 см.",
            "Eserin genişliği 10–400 cm arasında olmalıdır.",
            "Die Breite des Werks muss zwischen 10 und 400 cm liegen.",
        ),
        "Əsəriniz sərgidədir": (
            "Your work is on display",
            "Ваша работа на выставке",
            "Eseriniz sergide",
            "Ihr Werk ist ausgestellt",
        ),
        "Əsəriniz sərgiyə qəbul olunmadı": (
            "Your work was not accepted for the exhibition",
            "Ваша работа не принята на выставку",
            "Eseriniz sergiye kabul edilmedi",
            "Ihr Werk wurde nicht in die Ausstellung aufgenommen",
        ),
    },
    "organizations.permission.label": {
        "Virtual sərgi zalı yaratmaq və əsərləri təsdiqləmək (öz əhatəsində)": (
            "Create virtual exhibition halls and approve works (within own scope)",
            "Создавать виртуальные выставочные залы и утверждать работы (в своей зоне)",
            "Sanal sergi salonu oluşturma ve eserleri onaylama (kendi kapsamında)",
            "Virtuelle Ausstellungssäle anlegen und Werke freigeben (im eigenen Bereich)",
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
