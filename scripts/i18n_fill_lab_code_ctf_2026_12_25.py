#!/usr/bin/env python3
"""Kod otağı və CTF otağı (2026-12-25) — qapılar, kartlar, API mesajları və söndürmə açarı; yalnız yeni msgid-ləri əlavə edir.

Tapşırıqların öz mətni (şərt, ipucu, izah) İT laboratoriyası kimi yalnız azərbaycancadır və kataloqa düşmür."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

# kontekst -> {msgid: (en, ru, tr, de)}
CONTEXTS = {
    "core.runtime_settings": {
        "Laboratoriya otağı": ("Laboratory room", "Лаборатория", "Laboratuvar odası", "Laborraum"),
        "Laboratoriyada kod işlətmək": (
            "Running code in the laboratory",
            "Запуск кода в лаборатории",
            "Laboratuvarda kod çalıştırma",
            "Code im Labor ausführen",
        ),
        "Kod otağında yazılan proqramlar imtahanın icra serverində, ayrıca aşağı limitlə işləyir və kod imtahanı gedəndə özü dayanır. Söndürüləndə «İşlət» və «Yoxla» heç kimdə işləmir; yazılmış kodlar və irəliləyiş qalır.": (
            "Programs written in the code room run on the exam execution server under a separate low limit and pause automatically during a coding exam. When switched off, “Run” and “Check” stop working for everyone; written code and progress are kept.",
            "Программы из комнаты кода выполняются на сервере экзаменов с отдельным низким лимитом и сами приостанавливаются во время экзамена по программированию. Если выключить, «Запустить» и «Проверить» не работают ни у кого; написанный код и прогресс сохраняются.",
            "Kod odasında yazılan programlar sınav yürütme sunucusunda ayrı ve düşük bir limitle çalışır, kodlama sınavı sırasında kendiliğinden durur. Kapatıldığında «Çalıştır» ve «Kontrol et» kimsede çalışmaz; yazılan kodlar ve ilerleme korunur.",
            "Programme aus dem Code-Raum laufen auf dem Prüfungsserver mit einem eigenen niedrigen Limit und pausieren während einer Programmierprüfung automatisch. Ist die Option aus, funktionieren „Ausführen“ und „Prüfen“ bei niemandem; Code und Fortschritt bleiben erhalten.",
        ),
    },
    "labs.science_room": {
        "Kod": ("Code", "Код", "Kodlama", "Programmieren"),
        "Kod otağı": ("Code room", "Комната кода", "Kod odası", "Code-Raum"),
        "CTF otağı": ("CTF room", "Комната CTF", "CTF odası", "CTF-Raum"),
        "Kod otağına daxil oldunuz": (
            "You entered the code room",
            "Вы вошли в комнату кода",
            "Kod odasına girdiniz",
            "Sie haben den Code-Raum betreten",
        ),
        "CTF otağına daxil oldunuz": (
            "You entered the CTF room",
            "Вы вошли в комнату CTF",
            "CTF odasına girdiniz",
            "Sie haben den CTF-Raum betreten",
        ),
        "Redaktor, icra və avtomatik yoxlanan tapşırıqlar": (
            "Editor, code execution and automatically checked tasks",
            "Редактор, запуск кода и задачи с автоматической проверкой",
            "Düzenleyici, çalıştırma ve otomatik kontrol edilen görevler",
            "Editor, Ausführung und automatisch geprüfte Aufgaben",
        ),
        "Kriptoqrafiya, steqanoqrafiya, veb, paketlər və məntiq tapmacaları": (
            "Cryptography, steganography, web, packets and logic puzzles",
            "Криптография, стеганография, веб, пакеты и логические загадки",
            "Kriptografi, steganografi, web, paketler ve mantık bulmacaları",
            "Kryptografie, Steganografie, Web, Pakete und Logikrätsel",
        ),
        "Sərbəst kod": ("Free coding", "Свободный код", "Serbest kod", "Freies Programmieren"),
        "Python, JavaScript, C++ və ya Java-da kod yazın, giriş verin və nəticəyə dərhal baxın.": (
            "Write code in Python, JavaScript, C++ or Java, give it input and see the result at once.",
            "Пишите код на Python, JavaScript, C++ или Java, задавайте ввод и сразу смотрите результат.",
            "Python, JavaScript, C++ veya Java ile kod yazın, girdi verin ve sonucu hemen görün.",
            "Schreiben Sie Code in Python, JavaScript, C++ oder Java, geben Sie Eingaben an und sehen Sie sofort das Ergebnis.",
        ),
        "Kod: ilk addımlar": ("Code: first steps", "Код: первые шаги", "Kod: ilk adımlar", "Code: erste Schritte"),
        "Giriş oxuyun, hesablayın, şərt və dövr qurun: altı qısa tapşırıq avtomatik yoxlanılır.": (
            "Read input, calculate, use conditions and loops: six short tasks are checked automatically.",
            "Читайте ввод, считайте, используйте условия и циклы: шесть коротких задач проверяются автоматически.",
            "Girdi okuyun, hesaplayın, koşul ve döngü kurun: altı kısa görev otomatik kontrol edilir.",
            "Eingaben lesen, rechnen, Bedingungen und Schleifen nutzen: Sechs kurze Aufgaben werden automatisch geprüft.",
        ),
        "Kod: sətirlər və siyahılar": (
            "Code: strings and lists",
            "Код: строки и списки",
            "Kod: dizgiler ve listeler",
            "Code: Zeichenketten und Listen",
        ),
        "FizzBuzz, palindrom, sadə ədəd, sıralama və söz sayma: dövrləri məlumatla birləşdirin.": (
            "FizzBuzz, palindromes, primes, sorting and word counting: combine loops with data.",
            "FizzBuzz, палиндромы, простые числа, сортировка и подсчёт слов: соедините циклы с данными.",
            "FizzBuzz, palindrom, asal sayı, sıralama ve sözcük sayma: döngüleri verilerle birleştirin.",
            "FizzBuzz, Palindrome, Primzahlen, Sortieren und Wörterzählen: Verbinden Sie Schleifen mit Daten.",
        ),
        "Kod: alqoritmlər": ("Code: algorithms", "Код: алгоритмы", "Kod: algoritmalar", "Code: Algorithmen"),
        "Stek, şifr, dinamik proqramlaşdırma və labirintdə ən qısa yol: sürətli həll düşünün.": (
            "Stack, cipher, dynamic programming and the shortest path through a maze: think of a fast solution.",
            "Стек, шифр, динамическое программирование и кратчайший путь в лабиринте: придумайте быстрое решение.",
            "Yığın, şifre, dinamik programlama ve labirentte en kısa yol: hızlı bir çözüm düşünün.",
            "Stapel, Chiffre, dynamische Programmierung und der kürzeste Weg im Labyrinth: Finden Sie eine schnelle Lösung.",
        ),
        "Kriptoqrafiya": ("Cryptography", "Криптография", "Kriptografi", "Kryptografie"),
        "Sezar, Vijener, XOR, Base64 və kiçik RSA: şifri sındırın və onun niyə zəif olduğunu anlayın.": (
            "Caesar, Vigenère, XOR, Base64 and small RSA: break the cipher and see why it is weak.",
            "Цезарь, Виженер, XOR, Base64 и маленький RSA: взломайте шифр и поймите, почему он слабый.",
            "Sezar, Vigenère, XOR, Base64 ve küçük RSA: şifreyi kırın ve neden zayıf olduğunu anlayın.",
            "Caesar, Vigenère, XOR, Base64 und kleines RSA: Knacken Sie die Chiffre und verstehen Sie, warum sie schwach ist.",
        ),
        "Steqanoqrafiya": ("Steganography", "Стеганография", "Steganografi", "Steganografie"),
        "Şəklin və adi mətnin içində gizlədilmiş mesajı tapın: metadata, rəng bitləri, görünməz simvollar.": (
            "Find the message hidden in a picture or plain text: metadata, colour bits, invisible characters.",
            "Найдите сообщение, скрытое в картинке и обычном тексте: метаданные, биты цвета, невидимые символы.",
            "Resmin ve düz metnin içine gizlenmiş mesajı bulun: meta veriler, renk bitleri, görünmez karakterler.",
            "Finden Sie die in Bild und Text versteckte Nachricht: Metadaten, Farbbits, unsichtbare Zeichen.",
        ),
        "Veb təhlükəsizlik": ("Web security", "Веб-безопасность", "Web güvenliği", "Websicherheit"),
        "Uydurma saytlarda tipik səhvləri tapın: açıq fayl, icazə yoxlaması, kuki və SQL sorğusu.": (
            "Find typical mistakes on made-up sites: exposed files, permission checks, cookies and SQL queries.",
            "Найдите типичные ошибки на вымышленных сайтах: открытый файл, проверка прав, cookie и SQL-запрос.",
            "Kurgusal sitelerde tipik hataları bulun: açık dosya, yetki kontrolü, çerez ve SQL sorgusu.",
            "Finden Sie typische Fehler auf erfundenen Websites: offene Dateien, Rechteprüfung, Cookies und SQL-Abfragen.",
        ),
        "Rəqəmsal ekspertiza": (
            "Digital forensics",
            "Цифровая экспертиза",
            "Dijital adli inceleme",
            "Digitale Forensik",
        ),
        "Zədəli faylı bərpa edin, server jurnalında hücumun izini və şəklin arxasındakı arxivi tapın.": (
            "Repair a damaged file, trace an attack in a server log and find the archive behind a picture.",
            "Восстановите повреждённый файл, найдите след атаки в журнале сервера и архив, спрятанный за картинкой.",
            "Bozuk dosyayı onarın, sunucu günlüğünde saldırının izini ve resmin arkasındaki arşivi bulun.",
            "Reparieren Sie eine beschädigte Datei, finden Sie die Angriffsspur im Serverprotokoll und das Archiv hinter dem Bild.",
        ),
        "Şəbəkə paketləri": ("Network packets", "Сетевые пакеты", "Ağ paketleri", "Netzwerkpakete"),
        "Tutulmuş paketləri oxuyun: açıq parol, port yoxlaması və DNS ilə sızan məlumat.": (
            "Read captured packets: a clear-text password, a port scan and data leaking over DNS.",
            "Читайте перехваченные пакеты: открытый пароль, сканирование портов и утечка данных через DNS.",
            "Yakalanan paketleri okuyun: açık parola, port taraması ve DNS ile sızan veri.",
            "Lesen Sie mitgeschnittene Pakete: Klartextpasswort, Portscan und Datenabfluss über DNS.",
        ),
        "Tərs mühəndislik": (
            "Reverse engineering",
            "Обратная разработка",
            "Tersine mühendislik",
            "Reverse Engineering",
        ),
        "Kiçik proqramın kodunu geriyə oxuyun və onun qəbul etdiyi açarı hesablayın.": (
            "Read a small program backwards and work out the key it accepts.",
            "Прочитайте код маленькой программы в обратную сторону и вычислите ключ, который она принимает.",
            "Küçük bir programın kodunu geriye doğru okuyun ve kabul ettiği anahtarı hesaplayın.",
            "Lesen Sie ein kleines Programm rückwärts und berechnen Sie den Schlüssel, den es akzeptiert.",
        ),
        "Məntiq": ("Logic", "Логика", "Mantık", "Logik"),
        "Lampaların dili, seyfin kodu və on açar: xüsusi bilik lazım deyil, diqqət və ardıcıllıq bəsdir.": (
            "The language of lamps, a safe code and ten switches: no special knowledge, just attention and order.",
            "Язык ламп, код сейфа и десять выключателей: специальные знания не нужны, хватит внимания и последовательности.",
            "Lambaların dili, kasanın şifresi ve on anahtar: özel bilgi gerekmez, dikkat ve düzen yeter.",
            "Die Sprache der Lampen, der Tresorcode und zehn Schalter: kein Spezialwissen, nur Aufmerksamkeit und Ordnung.",
        ),
        "Belə tapşırıq yoxdur.": (
            "There is no such task.",
            "Такого задания нет.",
            "Böyle bir görev yok.",
            "Diese Aufgabe gibt es nicht.",
        ),
        "Cavabı yazın.": ("Enter an answer.", "Введите ответ.", "Cevabı yazın.", "Geben Sie eine Antwort ein."),
        "Əvvəlcə kod yazın.": (
            "Write some code first.",
            "Сначала напишите код.",
            "Önce kod yazın.",
            "Schreiben Sie zuerst Code.",
        ),
        "Bu proqramlaşdırma dili dəstəklənmir.": (
            "This programming language is not supported.",
            "Этот язык программирования не поддерживается.",
            "Bu programlama dili desteklenmiyor.",
            "Diese Programmiersprache wird nicht unterstützt.",
        ),
        "Kod çox uzundur. Laboratoriyada 20 KB-a qədər kod işləyir.": (
            "The code is too long. The laboratory runs code up to 20 KB.",
            "Код слишком длинный. В лаборатории выполняется код до 20 КБ.",
            "Kod çok uzun. Laboratuvarda 20 KB'a kadar kod çalışır.",
            "Der Code ist zu lang. Im Labor läuft Code bis 20 KB.",
        ),
        "Giriş məlumatı çox uzundur (ən çox 8 KB).": (
            "The input is too long (8 KB at most).",
            "Ввод слишком длинный (не более 8 КБ).",
            "Girdi çok uzun (en fazla 8 KB).",
            "Die Eingabe ist zu lang (höchstens 8 KB).",
        ),
        "Açıq imtahanınız var. Laboratoriyada kodu imtahandan sonra işlədə bilərsiniz.": (
            "You have an exam in progress. You can run code in the laboratory after the exam.",
            "У вас идёт экзамен. Запускать код в лаборатории можно будет после экзамена.",
            "Devam eden bir sınavınız var. Laboratuvarda kodu sınavdan sonra çalıştırabilirsiniz.",
            "Sie haben eine laufende Prüfung. Code im Labor können Sie nach der Prüfung ausführen.",
        ),
        "Hazırda kod imtahanı gedir, ona görə laboratoriyada kod işlətmək müvəqqəti dayandırılıb.": (
            "A coding exam is in progress, so running code in the laboratory is paused for now.",
            "Сейчас идёт экзамен по программированию, поэтому запуск кода в лаборатории временно приостановлен.",
            "Şu anda bir kodlama sınavı yapılıyor, bu yüzden laboratuvarda kod çalıştırma geçici olarak durduruldu.",
            "Gerade läuft eine Programmierprüfung, daher ist das Ausführen von Code im Labor vorübergehend pausiert.",
        ),
        "Kod işlətmək hazırda söndürülüb. Kodunuzu yazıb saxlaya bilərsiniz.": (
            "Running code is switched off at the moment. You can still write and save your code.",
            "Запуск кода сейчас отключён. Код можно писать и сохранять.",
            "Kod çalıştırma şu anda kapalı. Kodunuzu yazıp kaydedebilirsiniz.",
            "Das Ausführen von Code ist derzeit ausgeschaltet. Sie können Code schreiben und speichern.",
        ),
        "Kod icra serveri hazırda əlçatan deyil. Kodunuz saxlanılıb, sonra yoxlayın.": (
            "The code execution server is not available right now. Your code is saved, try again later.",
            "Сервер выполнения кода сейчас недоступен. Ваш код сохранён, попробуйте позже.",
            "Kod çalıştırma sunucusuna şu anda ulaşılamıyor. Kodunuz kaydedildi, daha sonra deneyin.",
            "Der Ausführungsserver ist gerade nicht erreichbar. Ihr Code ist gespeichert, versuchen Sie es später.",
        ),
        "İcra serveri məşğuldur. Bir neçə saniyədən sonra yenidən yoxlayın.": (
            "The execution server is busy. Try again in a few seconds.",
            "Сервер выполнения занят. Повторите через несколько секунд.",
            "Çalıştırma sunucusu meşgul. Birkaç saniye sonra yeniden deneyin.",
            "Der Ausführungsserver ist ausgelastet. Versuchen Sie es in einigen Sekunden erneut.",
        ),
        "Əvvəlki icra hələ bitməyib. Bitməsini gözləyin.": (
            "The previous run has not finished yet. Wait for it to end.",
            "Предыдущий запуск ещё не завершён. Дождитесь его окончания.",
            "Önceki çalıştırma henüz bitmedi. Bitmesini bekleyin.",
            "Die vorherige Ausführung läuft noch. Warten Sie, bis sie beendet ist.",
        ),
        "Çox tez-tez işlədirsiniz. Bir az gözləyib yenidən yoxlayın.": (
            "You are running code too often. Wait a little and try again.",
            "Вы запускаете код слишком часто. Немного подождите и повторите.",
            "Çok sık çalıştırıyorsunuz. Biraz bekleyip yeniden deneyin.",
            "Sie führen Code zu häufig aus. Warten Sie kurz und versuchen Sie es erneut.",
        ),
        "Bu gün üçün kod işlətmə limiti dolub. Sabah davam edin.": (
            "You have reached today's limit for running code. Continue tomorrow.",
            "Лимит запусков кода на сегодня исчерпан. Продолжите завтра.",
            "Bugünkü kod çalıştırma limiti doldu. Yarın devam edin.",
            "Das heutige Limit für Codeausführungen ist erreicht. Machen Sie morgen weiter.",
        ),
        "Çox tez-tez sorğu göndərirsiniz. Bir dəqiqə gözləyin.": (
            "You are sending requests too often. Wait a minute.",
            "Вы отправляете запросы слишком часто. Подождите минуту.",
            "Çok sık istek gönderiyorsunuz. Bir dakika bekleyin.",
            "Sie senden zu viele Anfragen. Warten Sie eine Minute.",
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
