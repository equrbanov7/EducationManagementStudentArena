#!/usr/bin/env python3
"""«Yeni il yolkası» (2026-12-25): bayram otağı, ana səhifədəki blok və söndürmə açarının mətnləri; yalnız yeni msgid-lər."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

# kontekst -> {msgid: (en, ru, tr, de)}
CONTEXTS = {
    "core.runtime_settings": {
        "Yeni il yolkası": ("New Year tree", "Новогодняя ёлка", "Yılbaşı ağacı", "Neujahrsbaum"),
        "Laboratoriyadakı yolka otağı və ana səhifədəki kiçik yolka (1 dekabr – 31 yanvar). Hər kəs bir oyuncaq asır; içindəki arzunu yalnız RİM rəhbəri oxuyur. Söndürüləndə yolka heç kimdə görünmür, asılmış oyuncaqlar və arzular qalır.": (
            "The tree room in the laboratory and the small tree on the home page (1 December – 31 January). Everyone hangs one ornament; only the head of the Digital Development Centre reads the wish inside. When switched off, nobody sees the tree; the ornaments and wishes are kept.",
            "Комната с ёлкой в лаборатории и маленькая ёлка на главной странице (1 декабря – 31 января). Каждый вешает одну игрушку; желание внутри читает только руководитель ЦЦР. При отключении ёлку никто не видит, игрушки и желания сохраняются.",
            "Laboratuvardaki ağaç odası ve ana sayfadaki küçük ağaç (1 Aralık – 31 Ocak). Herkes bir süs asar; içindeki dileği yalnızca DGM başkanı okur. Kapatıldığında ağacı kimse görmez, asılan süsler ve dilekler kalır.",
            "Der Baumraum im Labor und der kleine Baum auf der Startseite (1. Dezember – 31. Januar). Jeder hängt einen Schmuck auf; den Wunsch darin liest nur die Leitung des Zentrums für digitale Entwicklung. Ausgeschaltet sieht niemand den Baum; Schmuck und Wünsche bleiben erhalten.",
        ),
    },
    "labs.yolka": {
        "Yeni il yolkası": ("New Year tree", "Новогодняя ёлка", "Yılbaşı ağacı", "Neujahrsbaum"),
        "Yeni il yolkası %(year)s": (
            "New Year tree %(year)s",
            "Новогодняя ёлка %(year)s",
            "Yılbaşı ağacı %(year)s",
            "Neujahrsbaum %(year)s",
        ),
        "Yolka": ("Tree", "Ёлка", "Ağaç", "Baum"),
        "1. Oyuncaq": ("1. Ornament", "1. Игрушка", "1. Süs", "1. Schmuck"),
        "2. Rəng": ("2. Colour", "2. Цвет", "2. Renk", "2. Farbe"),
        "3. Yer": ("3. Spot", "3. Место", "3. Konum", "3. Platz"),
        "4. Arzu (istəyə görə)": (
            "4. Wish (optional)",
            "4. Желание (по желанию)",
            "4. Dilek (isteğe bağlı)",
            "4. Wunsch (optional)",
        ),
        "Alınmadı. Bir az sonra yenidən cəhd edin.": (
            "That did not work. Please try again a little later.",
            "Не получилось. Попробуйте ещё раз чуть позже.",
            "Olmadı. Biraz sonra yeniden deneyin.",
            "Das hat nicht geklappt. Bitte versuchen Sie es etwas später erneut.",
        ),
        "Arzular": ("Wishes", "Желания", "Dilekler", "Wünsche"),
        "Arzuları göstər": ("Show wishes", "Показать желания", "Dilekleri göster", "Wünsche anzeigen"),
        "Oyuncağınızı və adınızı hamı görür. Arzunuzu isə yalnız siz və RİM rəhbəri oxuyur.": (
            "Everyone sees your ornament and your name. Only you and the head of the Digital Development Centre read your wish.",
            "Вашу игрушку и ваше имя видят все. Желание читаете только вы и руководитель ЦЦР.",
            "Süsünüzü ve adınızı herkes görür. Dileğinizi ise yalnızca siz ve DGM başkanı okur.",
            "Ihren Schmuck und Ihren Namen sehen alle. Ihren Wunsch lesen nur Sie und die Leitung des Zentrums für digitale Entwicklung.",
        ),
        "Asdı: {name}": ("Hung by: {name}", "Повесил(а): {name}", "Asan: {name}", "Aufgehängt von: {name}"),
        "Asanın adı qeyd olunmayıb": (
            "The name is not recorded",
            "Имя не указано",
            "Asanın adı kayıtlı değil",
            "Der Name ist nicht hinterlegt",
        ),
        "Son oyuncağı asdı: %(name)s": (
            "Latest ornament hung by: %(name)s",
            "Последнюю игрушку повесил(а): %(name)s",
            "Son süsü asan: %(name)s",
            "Zuletzt geschmückt von: %(name)s",
        ),
        "Başqa istifadəçinin adından baxırsınız: yolkada heç nə dəyişmir və arzu göstərilmir.": (
            "You are viewing as another user: nothing changes on the tree and no wish is shown.",
            "Вы смотрите от имени другого пользователя: на ёлке ничего не меняется, желание не показывается.",
            "Başka bir kullanıcı adına bakıyorsunuz: ağaçta hiçbir şey değişmez ve dilek gösterilmez.",
            "Sie sehen als anderer Benutzer: am Baum ändert sich nichts und es wird kein Wunsch angezeigt.",
        ),
        "Başqa istifadəçinin adından baxarkən yolkada heç nə dəyişmir.": (
            "Nothing changes on the tree while viewing as another user.",
            "При просмотре от имени другого пользователя на ёлке ничего не меняется.",
            "Başka bir kullanıcı adına bakarken ağaçta hiçbir şey değişmez.",
            "In der Ansicht als anderer Benutzer ändert sich am Baum nichts.",
        ),
        "Bu siyahını yalnız RİM rəhbəri görür.": (
            "Only the head of the Digital Development Centre sees this list.",
            "Этот список видит только руководитель ЦЦР.",
            "Bu listeyi yalnızca DGM başkanı görür.",
            "Diese Liste sieht nur die Leitung des Zentrums für digitale Entwicklung.",
        ),
        "Arzuları yalnız RİM rəhbəri oxuya bilər.": (
            "Only the head of the Digital Development Centre can read the wishes.",
            "Желания может читать только руководитель ЦЦР.",
            "Dilekleri yalnızca DGM başkanı okuyabilir.",
            "Die Wünsche kann nur die Leitung des Zentrums für digitale Entwicklung lesen.",
        ),
        "Kürə": ("Bauble", "Шар", "Top süs", "Kugel"),
        "Zınqırov": ("Bell", "Колокольчик", "Çan", "Glöckchen"),
        "Şirniyyat çubuğu": ("Candy cane", "Карамельная трость", "Şeker baston", "Zuckerstange"),
        "Qar dənəciyi": ("Snowflake", "Снежинка", "Kar tanesi", "Schneeflocke"),
        "Hədiyyə qutusu": ("Gift box", "Подарочная коробка", "Hediye kutusu", "Geschenkbox"),
        "Fənər": ("Lantern", "Фонарик", "Fener", "Laterne"),
        "Nar": ("Pomegranate", "Гранат", "Nar meyvesi", "Granatapfel"),
        "Büllur ulduz": ("Crystal star", "Хрустальная звезда", "Kristal yıldız", "Kristallstern"),
        "Qırmızı": ("Red", "Красный", "Kırmızı", "Rot"),
        "Qızılı": ("Gold", "Золотой", "Altın", "Gold"),
        "Mavi": ("Blue", "Синий", "Mavi renk", "Blau"),
        "Yaşıl": ("Green", "Зелёный", "Yeşil", "Grün"),
        "Bənövşəyi": ("Violet", "Фиолетовый", "Mor", "Violett"),
        "Gümüşü": ("Silver", "Серебряный", "Gümüş", "Silber"),
        "Hamı üçün": ("For everyone", "Для всех", "Herkes için", "Für alle"),
        "Əməkdaşlar üçün": ("For staff", "Для сотрудников", "Çalışanlar için", "Für Mitarbeitende"),
        "Ortalama 51 və yuxarı": (
            "Average 51 and above",
            "Средний балл 51 и выше",
            "Ortalama 51 ve üzeri",
            "Durchschnitt 51 und höher",
        ),
        "Ortalama 71 və yuxarı": (
            "Average 71 and above",
            "Средний балл 71 и выше",
            "Ortalama 71 ve üzeri",
            "Durchschnitt 71 und höher",
        ),
        "Ortalama 81 və yuxarı": (
            "Average 81 and above",
            "Средний балл 81 и выше",
            "Ortalama 81 ve üzeri",
            "Durchschnitt 81 und höher",
        ),
        "Ortalama 91 və yuxarı": (
            "Average 91 and above",
            "Средний балл 91 и выше",
            "Ortalama 91 ve üzeri",
            "Durchschnitt 91 und höher",
        ),
        "bağlıdır": ("locked", "закрыто", "kilitli", "gesperrt"),
        "Dəyişiklik yadda saxlanıldı.": (
            "The change was saved.",
            "Изменение сохранено.",
            "Değişiklik kaydedildi.",
            "Die Änderung wurde gespeichert.",
        ),
        "Dəyişikliyi saxla": ("Save the change", "Сохранить изменение", "Değişikliği kaydet", "Änderung speichern"),
        "Hələ heç kim arzu yazmayıb.": (
            "Nobody has written a wish yet.",
            "Пока никто не написал желание.",
            "Henüz kimse dilek yazmadı.",
            "Noch hat niemand einen Wunsch geschrieben.",
        ),
        "Hələ oyuncaq asmamısınız. Hər kəs yolkadan bir oyuncaq asa bilər.": (
            "You have not hung an ornament yet. Everyone may hang one ornament on the tree.",
            "Вы ещё не повесили игрушку. Каждый может повесить на ёлку одну игрушку.",
            "Henüz süs asmadınız. Herkes ağaca bir süs asabilir.",
            "Sie haben noch keinen Schmuck aufgehängt. Jeder darf einen Schmuck an den Baum hängen.",
        ),
        "Kabinetə qayıt": ("Back to the cabinet", "Вернуться в кабинет", "Kabine dön", "Zurück zum Kabinett"),
        "Laboratoriyalara qayıt": (
            "Back to the laboratories",
            "Вернуться к лабораториям",
            "Laboratuvarlara dön",
            "Zurück zu den Laboren",
        ),
        "Növbəti": ("Next", "Далее", "Sonraki", "Weiter"),
        "Əvvəlki": ("Previous", "Назад", "Önceki", "Zurück"),
        "Ortalamanız (ÜMG): <strong>%(average)s</strong>. Ortalama yüksəldikcə daha gözəl oyuncaqlar açılır.": (
            "Your average (GPA): <strong>%(average)s</strong>. The higher the average, the nicer the ornaments that open.",
            "Ваш средний балл: <strong>%(average)s</strong>. Чем выше средний балл, тем красивее открываются игрушки.",
            "Ortalamanız: <strong>%(average)s</strong>. Ortalama yükseldikçe daha güzel süsler açılır.",
            "Ihr Durchschnitt: <strong>%(average)s</strong>. Je höher der Durchschnitt, desto schönerer Schmuck wird freigeschaltet.",
        ),
        "Ortalamanız hələ hesablanmayıb: birinci pillənin oyuncağı açıqdır. Ortalama yüksəldikcə daha gözəl oyuncaqlar açılır.": (
            "Your average has not been calculated yet: the first-tier ornament is open. The higher the average, the nicer the ornaments that open.",
            "Ваш средний балл ещё не рассчитан: открыта игрушка первой ступени. Чем выше средний балл, тем красивее открываются игрушки.",
            "Ortalamanız henüz hesaplanmadı: ilk basamağın süsü açık. Ortalama yükseldikçe daha güzel süsler açılır.",
            "Ihr Durchschnitt ist noch nicht berechnet: der Schmuck der ersten Stufe ist offen. Je höher der Durchschnitt, desto schönerer Schmuck wird freigeschaltet.",
        ),
        "Otağa daxil ol": ("Enter the room", "Войти в комнату", "Odaya gir", "Raum betreten"),
        "Oyuncaq asmaq üçün brauzerdə JavaScript-i aktiv edin.": (
            "Enable JavaScript in your browser to hang an ornament.",
            "Чтобы повесить игрушку, включите JavaScript в браузере.",
            "Süs asmak için tarayıcıda JavaScript'i etkinleştirin.",
            "Aktivieren Sie JavaScript im Browser, um Schmuck aufzuhängen.",
        ),
        "Oyuncağı as": ("Hang the ornament", "Повесить игрушку", "Süsü as", "Schmuck aufhängen"),
        "Oyuncağı yolkanın budaqlarından birinə asın.": (
            "Hang the ornament on one of the tree's branches.",
            "Повесьте игрушку на одну из веток ёлки.",
            "Süsü ağacın dallarından birine asın.",
            "Hängen Sie den Schmuck an einen der Zweige des Baums.",
        ),
        "Oyuncağımı götür": ("Take my ornament down", "Снять мою игрушку", "Süsümü kaldır", "Meinen Schmuck abnehmen"),
        "Oyuncağın növünü və rəngini seçin.": (
            "Choose the kind and colour of the ornament.",
            "Выберите вид и цвет игрушки.",
            "Süsün türünü ve rengini seçin.",
            "Wählen Sie Art und Farbe des Schmucks.",
        ),
        "Bu oyuncaq sizin üçün hələ açıq deyil.": (
            "This ornament is not open for you yet.",
            "Эта игрушка для вас пока не открыта.",
            "Bu süs sizin için henüz açık değil.",
            "Dieser Schmuck ist für Sie noch nicht freigeschaltet.",
        ),
        "Oyuncağınız və içindəki arzu yolkadan götürülsün?": (
            "Take your ornament and the wish inside it down from the tree?",
            "Снять с ёлки вашу игрушку и желание внутри неё?",
            "Süsünüz ve içindeki dilek ağaçtan kaldırılsın mı?",
            "Ihren Schmuck und den Wunsch darin vom Baum nehmen?",
        ),
        "Oyuncağınız yolkadadır. Yolkada %(total)s oyuncaq var.": (
            "Your ornament is on the tree. There are %(total)s ornaments on the tree.",
            "Ваша игрушка на ёлке. Игрушек на ёлке: %(total)s.",
            "Süsünüz ağaçta. Ağaçta %(total)s süs var.",
            "Ihr Schmuck hängt am Baum. Am Baum hängen %(total)s Schmuckstücke.",
        ),
        "Oyuncağınız yolkadadır: onu dəyişə və ya başqa budağa köçürə bilərsiniz.": (
            "Your ornament is on the tree: you can change it or move it to another branch.",
            "Ваша игрушка на ёлке: её можно изменить или перевесить на другую ветку.",
            "Süsünüz ağaçta: onu değiştirebilir veya başka bir dala taşıyabilirsiniz.",
            "Ihr Schmuck hängt am Baum: Sie können ihn ändern oder an einen anderen Zweig hängen.",
        ),
        "Oyuncağınız yolkadan asıldı.": (
            "Your ornament is on the tree.",
            "Ваша игрушка повешена на ёлку.",
            "Süsünüz ağaca asıldı.",
            "Ihr Schmuck hängt am Baum.",
        ),
        "Oyuncağınız yolkadan götürüldü.": (
            "Your ornament was taken down.",
            "Ваша игрушка снята с ёлки.",
            "Süsünüz ağaçtan kaldırıldı.",
            "Ihr Schmuck wurde abgenommen.",
        ),
        "Səhifə {page} / {pages}": (
            "Page {page} / {pages}",
            "Страница {page} / {pages}",
            "Sayfa {page} / {pages}",
            "Seite {page} / {pages}",
        ),
        "Təsadüfi yer seç": (
            "Pick a random spot",
            "Выбрать случайное место",
            "Rastgele yer seç",
            "Zufälligen Platz wählen",
        ),
        "Ulduz yolkanın başına taxıldı. Təbrik edirik!": (
            "The star is on top of the tree. Congratulations!",
            "Звезда установлена на верхушку ёлки. Поздравляем!",
            "Yıldız ağacın tepesine takıldı. Tebrikler!",
            "Der Stern sitzt auf der Spitze des Baums. Glückwunsch!",
        ),
        "Ulduz artıq taxılıb.": (
            "The star has already been placed.",
            "Звезда уже установлена.",
            "Yıldız zaten takıldı.",
            "Der Stern wurde bereits aufgesetzt.",
        ),
        "Ulduzu tax": ("Place the star", "Установить звезду", "Yıldızı tak", "Stern aufsetzen"),
        "Ulduzu taxdı: {name}": (
            "Star placed by: {name}",
            "Звезду установил(а): {name}",
            "Yıldızı takan: {name}",
            "Stern aufgesetzt von: {name}",
        ),
        "Ulduzu yalnız ən yüksək ortalamalı tələbə taxa bilər.": (
            "Only the student with the highest average can place the star.",
            "Звезду может установить только студент с самым высоким средним баллом.",
            "Yıldızı yalnızca en yüksek ortalamalı öğrenci takabilir.",
            "Den Stern kann nur die oder der Studierende mit dem höchsten Durchschnitt aufsetzen.",
        ),
        "Ulduzu ən yüksək ortalamalı tələbə taxır (ən azı %(credits)s kreditlik nəticəsi olan). Ortalamalar bərabərdirsə krediti çox olan, o da bərabərdirsə ilk taxan.": (
            "The star is placed by the student with the highest average (with results for at least %(credits)s credits). If averages are equal, the one with more credits; if those are equal too, whoever places it first.",
            "Звезду устанавливает студент с самым высоким средним баллом (с результатами не менее чем на %(credits)s кредитов). При равных баллах — у кого больше кредитов, а если и они равны — кто установит первым.",
            "Yıldızı en yüksek ortalamalı öğrenci takar (en az %(credits)s kredilik sonucu olan). Ortalamalar eşitse kredisi çok olan, o da eşitse ilk takan.",
            "Den Stern setzt die oder der Studierende mit dem höchsten Durchschnitt auf (mit Ergebnissen für mindestens %(credits)s Credits). Bei gleichem Durchschnitt entscheidet die höhere Creditzahl, ist auch sie gleich, wer zuerst aufsetzt.",
        ),
        "Yeni ildən arzunuzu oyuncağın içinə yazın…": (
            "Write your wish for the New Year inside the ornament…",
            "Напишите своё новогоднее желание внутри игрушки…",
            "Yeni yıldan dileğinizi süsün içine yazın…",
            "Schreiben Sie Ihren Wunsch für das neue Jahr in den Schmuck…",
        ),
        "Arzu çox uzundur: ən çoxu %(max)s işarə yazın.": (
            "The wish is too long: write at most %(max)s characters.",
            "Желание слишком длинное: не более %(max)s знаков.",
            "Dilek çok uzun: en fazla %(max)s karakter yazın.",
            "Der Wunsch ist zu lang: höchstens %(max)s Zeichen.",
        ),
        "Yer seçildi. Ox düymələri ilə dəqiqləşdirə bilərsiniz.": (
            "Spot chosen. You can fine-tune it with the arrow keys.",
            "Место выбрано. Его можно уточнить клавишами со стрелками.",
            "Yer seçildi. Ok tuşlarıyla ince ayar yapabilirsiniz.",
            "Platz gewählt. Mit den Pfeiltasten können Sie ihn feiner einstellen.",
        ),
        "Yolka hazırda yığışdırılıb. O, hər il dekabrın 1-dən yanvarın 31-dək qurulur.": (
            "The tree is packed away for now. It is put up every year from 1 December to 31 January.",
            "Сейчас ёлка убрана. Её ставят каждый год с 1 декабря по 31 января.",
            "Ağaç şu an kaldırılmış durumda. Her yıl 1 Aralık – 31 Ocak arasında kurulur.",
            "Der Baum ist derzeit abgebaut. Er steht jedes Jahr vom 1. Dezember bis zum 31. Januar.",
        ),
        "Yolka hazırda bağlıdır.": (
            "The tree is closed for now.",
            "Сейчас ёлка закрыта.",
            "Ağaç şu an kapalı.",
            "Der Baum ist derzeit geschlossen.",
        ),
        "Yolka. Yer seçmək üçün budağa toxunun və ya ox düymələrindən istifadə edin.": (
            "Tree. Tap a branch or use the arrow keys to choose a spot.",
            "Ёлка. Чтобы выбрать место, коснитесь ветки или используйте клавиши со стрелками.",
            "Ağaç. Yer seçmek için bir dala dokunun veya ok tuşlarını kullanın.",
            "Baum. Tippen Sie auf einen Zweig oder nutzen Sie die Pfeiltasten, um einen Platz zu wählen.",
        ),
        "Yolkada %(total)s oyuncaq var. Siz də öz oyuncağınızı asın və arzunuzu yazın.": (
            "There are %(total)s ornaments on the tree. Hang yours too and write your wish.",
            "Игрушек на ёлке: %(total)s. Повесьте и свою и напишите желание.",
            "Ağaçta %(total)s süs var. Siz de süsünüzü asın ve dileğinizi yazın.",
            "Am Baum hängen %(total)s Schmuckstücke. Hängen Sie auch Ihren auf und schreiben Sie Ihren Wunsch.",
        ),
        "Yolkada istədiyiniz budağa toxunun. Klaviatura ilə: yolkanı seçin və ox düymələri ilə yeri dəyişin (Shift ilə daha iri addım).": (
            "Tap any branch of the tree. With the keyboard: focus the tree and move the spot with the arrow keys (hold Shift for bigger steps).",
            "Коснитесь любой ветки ёлки. С клавиатуры: выберите ёлку и перемещайте место стрелками (с Shift — шаг крупнее).",
            "Ağaçta istediğiniz dala dokunun. Klavyeyle: ağacı seçin ve ok tuşlarıyla yeri değiştirin (Shift ile daha büyük adım).",
            "Tippen Sie auf einen beliebigen Zweig. Mit der Tastatur: Baum fokussieren und den Platz mit den Pfeiltasten verschieben (mit Shift größere Schritte).",
        ),
        "Yolkada {count} oyuncaq var": (
            "{count} ornaments on the tree",
            "Игрушек на ёлке: {count}",
            "Ağaçta {count} süs var",
            "{count} Schmuckstücke am Baum",
        ),
        "Yolkadan ilk oyuncağı siz asın və arzunuzu yazın.": (
            "Be the first to hang an ornament and write your wish.",
            "Повесьте первую игрушку на ёлку и напишите желание.",
            "Ağaca ilk süsü siz asın ve dileğinizi yazın.",
            "Hängen Sie den ersten Schmuck auf und schreiben Sie Ihren Wunsch.",
        ),
        "Yolkadan öz oyuncağınızı asın və arzunuzu yazın": (
            "Hang your own ornament on the tree and write your wish",
            "Повесьте на ёлку свою игрушку и напишите желание",
            "Ağaca kendi süsünüzü asın ve dileğinizi yazın",
            "Hängen Sie Ihren eigenen Schmuck auf und schreiben Sie Ihren Wunsch",
        ),
        "Yolkanın ulduzu": ("The star of the tree", "Звезда ёлки", "Ağacın yıldızı", "Der Stern des Baums"),
        "Yolkanın ulduzunu siz taxmısınız.": (
            "You placed the star of the tree.",
            "Звезду ёлки установили вы.",
            "Ağacın yıldızını siz taktınız.",
            "Sie haben den Stern des Baums aufgesetzt.",
        ),
        "Yolkaya get": ("Go to the tree", "Перейти к ёлке", "Ağaca git", "Zum Baum"),
        "ortalama {average}": (
            "average {average}",
            "средний балл {average}",
            "ortalama puan {average}",
            "Durchschnitt {average}",
        ),
        "{count} arzu": ("{count} wishes", "Желаний: {count}", "{count} dilek", "{count} Wünsche"),
        "Əvvəlcə yolkada yer seçin: budağa toxunun.": (
            "Choose a spot on the tree first: tap a branch.",
            "Сначала выберите место на ёлке: коснитесь ветки.",
            "Önce ağaçta yer seçin: bir dala dokunun.",
            "Wählen Sie zuerst einen Platz am Baum: Tippen Sie auf einen Zweig.",
        ),
        "Çox tez-tez sorğu göndərirsiniz. Bir dəqiqə gözləyin.": (
            "You are sending requests too often. Wait a minute.",
            "Вы отправляете запросы слишком часто. Подождите минуту.",
            "Çok sık istek gönderiyorsunuz. Bir dakika bekleyin.",
            "Sie senden zu häufig Anfragen. Warten Sie eine Minute.",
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
