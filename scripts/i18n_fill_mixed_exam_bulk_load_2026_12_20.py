#!/usr/bin/env python3
"""«Test + Yazılı» imtahan növü + bir Excel ilə bütün kafedraların dərs yükü (sahib 2026-12-20).

Yalnız yeni msgid-ləri əlavə edir, mövcud tərcümələrə toxunmur.
"""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

#: {kontekst: {msgid (AZ): (en, ru, tr, de)}}
RAW = {
    "accounts.review_results": {
        "Test + Yazılı": ("Test + Written", "Тест + Письменный", "Test + Yazılı sınav", "Test + Schriftlich")
    },
    "exams.model.exam.choice.exam_type": {
        "Test + Yazılı": ("Test + Written", "Тест + Письменный", "Test + Yazılı sınav", "Test + Schriftlich")
    },
    "profile.my_exams": {
        "Test + Yazılı": ("Test + Written", "Тест + Письменный", "Test + Yazılı sınav", "Test + Schriftlich")
    },
    "accounts.workload_load": {
        "Bir neçə kafedra — faylda yazılıb": (
            "Several departments — named in the file",
            "Несколько кафедр — указаны в файле",
            "Birden çok bölüm — dosyada yazılı",
            "Mehrere Lehrstühle — in der Datei angegeben",
        ),
        "Bütün kafedralar üçün bir fayl": (
            "One file for all departments",
            "Один файл для всех кафедр",
            "Tüm bölümler için tek dosya",
            "Eine Datei für alle Lehrstühle",
        ),
        "Daha %(count)s problemli sətir var — bu kafedranı ayrıca yükləyəndə hamısı görünür.": (
            "%(count)s "
            "more "
            "rows "
            "have "
            "problems "
            "— "
            "upload "
            "this "
            "department "
            "separately "
            "to "
            "see "
            "them "
            "all.",
            "Ещё "
            "строк "
            "с "
            "проблемами: "
            "%(count)s "
            "— "
            "загрузите "
            "эту "
            "кафедру "
            "отдельно, "
            "чтобы "
            "увидеть "
            "все.",
            "%(count)s "
            "sorunlu "
            "satır "
            "daha "
            "var "
            "— "
            "hepsini "
            "görmek "
            "için "
            "bu "
            "bölümü "
            "ayrıca "
            "yükleyin.",
            "%(count)s "
            "weitere "
            "Zeilen "
            "mit "
            "Problemen "
            "— "
            "laden "
            "Sie "
            "diesen "
            "Lehrstuhl "
            "einzeln "
            "hoch, "
            "um "
            "alle "
            "zu "
            "sehen.",
        ),
        "Davam et": ("Continue", "Продолжить", "Devam et", "Fortfahren"),
        "Fayl sətri: %(rows)s · yeni sətir: %(created)s · təyin/dəyişiklik: %(assigned)s · dəyişməyən: %(same)s · yeni müəllim: %(teachers)s · tələbə qeydiyyatı: %(students)s": (
            "File "
            "rows: "
            "%(rows)s "
            "· "
            "new "
            "rows: "
            "%(created)s "
            "· "
            "assigned/changed: "
            "%(assigned)s "
            "· "
            "unchanged: "
            "%(same)s "
            "· "
            "new "
            "teachers: "
            "%(teachers)s "
            "· "
            "student "
            "enrolments: "
            "%(students)s",
            "Строк "
            "в "
            "файле: "
            "%(rows)s "
            "· "
            "новых "
            "строк: "
            "%(created)s "
            "· "
            "назначено/изменено: "
            "%(assigned)s "
            "· "
            "без "
            "изменений: "
            "%(same)s "
            "· "
            "новых "
            "преподавателей: "
            "%(teachers)s "
            "· "
            "записей "
            "студентов: "
            "%(students)s",
            "Dosya "
            "satırı: "
            "%(rows)s "
            "· "
            "yeni "
            "satır: "
            "%(created)s "
            "· "
            "atama/değişiklik: "
            "%(assigned)s "
            "· "
            "değişmeyen: "
            "%(same)s "
            "· "
            "yeni "
            "öğretmen: "
            "%(teachers)s "
            "· "
            "öğrenci "
            "kaydı: "
            "%(students)s",
            "Dateizeilen: "
            "%(rows)s "
            "· "
            "neue "
            "Zeilen: "
            "%(created)s "
            "· "
            "zugewiesen/geändert: "
            "%(assigned)s "
            "· "
            "unverändert: "
            "%(same)s "
            "· "
            "neue "
            "Lehrkräfte: "
            "%(teachers)s "
            "· "
            "Einschreibungen: "
            "%(students)s",
        ),
        "Geri qaytar": ("Put back", "Вернуть", "Geri al", "Wieder aufnehmen"),
        "Hazırdır": ("Ready", "Готово", "Hazır", "Bereit"),
        "KAFEDRA": ("DEPARTMENTS", "КАФЕДРЫ", "BÖLÜM", "LEHRSTÜHLE"),
        "Kafedra tapılmadı və ya ona icazəniz yoxdur": (
            "Department not found, or you have no " "access to it",
            "Кафедра не найдена или у вас нет к ней " "доступа",
            "Bölüm bulunamadı veya yetkiniz yok",
            "Lehrstuhl nicht gefunden oder keine " "Berechtigung",
        ),
        "Kafedra yazılmayıb": (
            "No department given",
            "Кафедра не указана",
            "Bölüm yazılmamış",
            "Kein Lehrstuhl angegeben",
        ),
        "Kafedralar bir-bir işlənir. Səhifəni bağlasanız, bu bölməni yenidən açanda qaldığı yerdən davam edir.": (
            "Departments "
            "are "
            "processed "
            "one "
            "by "
            "one. "
            "If "
            "you "
            "close "
            "the "
            "page, "
            "it "
            "continues "
            "from "
            "the "
            "same "
            "place "
            "when "
            "you "
            "reopen "
            "this "
            "section.",
            "Кафедры "
            "обрабатываются "
            "по "
            "одной. "
            "Если "
            "закрыть "
            "страницу, "
            "при "
            "повторном "
            "открытии "
            "раздела "
            "работа "
            "продолжится "
            "с "
            "того "
            "же "
            "места.",
            "Bölümler "
            "tek "
            "tek "
            "işlenir. "
            "Sayfayı "
            "kapatırsanız, "
            "bu "
            "bölümü "
            "yeniden "
            "açtığınızda "
            "kaldığı "
            "yerden "
            "devam "
            "eder.",
            "Die "
            "Lehrstühle "
            "werden "
            "einzeln "
            "verarbeitet. "
            "Wenn "
            "Sie "
            "die "
            "Seite "
            "schließen, "
            "geht "
            "es "
            "beim "
            "erneuten "
            "Öffnen "
            "an "
            "derselben "
            "Stelle "
            "weiter.",
        ),
        "Kafedralar yoxlanılır — hələ heç nə yazılmır": (
            "Checking departments — nothing is " "saved yet",
            "Кафедры проверяются — пока ничего не " "записывается",
            "Bölümler kontrol ediliyor — henüz " "hiçbir şey kaydedilmiyor",
            "Lehrstühle werden geprüft — es wird " "noch nichts gespeichert",
        ),
        "Kafedrası tanınmayan sətirlər — yazılmır": (
            "Rows with an unknown department — not " "saved",
            "Строки с неизвестной кафедрой — не " "записываются",
            "Bölümü tanınmayan satırlar — kaydedilmez",
            "Zeilen mit unbekanntem Lehrstuhl — werden " "nicht gespeichert",
        ),
        "Seçilmiş kafedraların dərs yükü sistemə yazılsın? Müəllimlərə bildiriş gedəcək, fənlər tələbələrin kabinetinə düşəcək.": (
            "Save "
            "the "
            "workload "
            "of "
            "the "
            "selected "
            "departments? "
            "Teachers "
            "will "
            "be "
            "notified "
            "and "
            "the "
            "courses "
            "will "
            "appear "
            "in "
            "students' "
            "accounts.",
            "Записать "
            "нагрузку "
            "выбранных "
            "кафедр? "
            "Преподаватели "
            "получат "
            "уведомление, "
            "предметы "
            "появятся "
            "в "
            "кабинетах "
            "студентов.",
            "Seçilen "
            "bölümlerin "
            "ders "
            "yükü "
            "kaydedilsin "
            "mi? "
            "Öğretmenlere "
            "bildirim "
            "gider, "
            "dersler "
            "öğrencilerin "
            "hesaplarında "
            "görünür.",
            "Lehrdeputat "
            "der "
            "ausgewählten "
            "Lehrstühle "
            "speichern? "
            "Lehrkräfte "
            "werden "
            "benachrichtigt, "
            "die "
            "Fächer "
            "erscheinen "
            "in "
            "den "
            "Konten "
            "der "
            "Studierenden.",
        ),
        "Yazıldı": ("Saved", "Записано", "Kaydedildi", "Gespeichert"),
        "Yazılmadı": ("Not saved", "Не записано", "Kaydedilmedi", "Nicht gespeichert"),
        "Yazılmayan və yoxlanmalı sətirlər": (
            "Rows not saved or to be checked",
            "Незаписанные строки и строки для проверки",
            "Kaydedilmeyen ve kontrol edilecek satırlar",
            "Nicht gespeicherte und zu prüfende Zeilen",
        ),
        "Yoxlanmalı sətir var": (
            "Some rows need checking",
            "Есть строки для проверки",
            "Kontrol edilecek satır var",
            "Einige Zeilen sind zu prüfen",
        ),
        "Yüklər sistemə yazıldı": (
            "Workloads saved",
            "Нагрузки записаны",
            "Ders yükleri kaydedildi",
            "Lehrdeputate gespeichert",
        ),
        "Yüklər sistemə yazılır…": (
            "Saving workloads…",
            "Нагрузки записываются…",
            "Ders yükleri kaydediliyor…",
            "Lehrdeputate werden gespeichert…",
        ),
        "Yükləri topluca yükləmək üçün: birinci sütunda kafedra yazılır, bütün kafedralar bir Excel-də olur.": (
            "To "
            "upload "
            "all "
            "workloads "
            "at "
            "once: "
            "the "
            "first "
            "column "
            "holds "
            "the "
            "department, "
            "so "
            "every "
            "department "
            "fits "
            "in "
            "one "
            "Excel "
            "file.",
            "Для "
            "загрузки "
            "всех "
            "нагрузок "
            "сразу: "
            "в "
            "первом "
            "столбце "
            "указывается "
            "кафедра, "
            "все "
            "кафедры "
            "— "
            "в "
            "одном "
            "Excel.",
            "Yükleri "
            "toplu "
            "yüklemek "
            "için: "
            "ilk "
            "sütuna "
            "bölüm "
            "yazılır, "
            "tüm "
            "bölümler "
            "tek "
            "Excel'de "
            "olur.",
            "Für "
            "den "
            "Sammel-Upload: "
            "Die "
            "erste "
            "Spalte "
            "enthält "
            "den "
            "Lehrstuhl, "
            "alle "
            "Lehrstühle "
            "stehen "
            "in "
            "einer "
            "Excel-Datei.",
        ),
        "sətir": ("row", "строка", "satır", "Zeile"),
        "«%(file)s». Hər kafedranın nəticəsi aşağıdadır. Müəllimlərə bildiriş getdi, fənlər tələbələrin kabinetində görünür.": (
            "«%(file)s». "
            "The "
            "result "
            "for "
            "each "
            "department "
            "is "
            "below. "
            "Teachers "
            "were "
            "notified "
            "and "
            "the "
            "courses "
            "are "
            "visible "
            "in "
            "students' "
            "accounts.",
            "«%(file)s». "
            "Результат "
            "по "
            "каждой "
            "кафедре "
            "ниже. "
            "Преподаватели "
            "уведомлены, "
            "предметы "
            "видны "
            "в "
            "кабинетах "
            "студентов.",
            "«%(file)s». "
            "Her "
            "bölümün "
            "sonucu "
            "aşağıdadır. "
            "Öğretmenlere "
            "bildirim "
            "gitti, "
            "dersler "
            "öğrencilerin "
            "hesaplarında "
            "görünüyor.",
            "«%(file)s». "
            "Das "
            "Ergebnis "
            "je "
            "Lehrstuhl "
            "steht "
            "unten. "
            "Lehrkräfte "
            "wurden "
            "benachrichtigt, "
            "die "
            "Fächer "
            "sind "
            "in "
            "den "
            "Konten "
            "der "
            "Studierenden "
            "sichtbar.",
        ),
        "«%(file)s». Kafedraları yoxlayın. Yazılmasını istəmədiyiniz kafedranı «Çıxar» ilə siyahıdan çıxarın, sonra «Tətbiq et» basın.": (
            "«%(file)s». "
            "Check "
            "the "
            "departments. "
            "Use "
            "«Exclude» "
            "for "
            "any "
            "department "
            "you "
            "do "
            "not "
            "want "
            "saved, "
            "then "
            "press "
            "«Apply».",
            "«%(file)s». "
            "Проверьте "
            "кафедры. "
            "Кафедру, "
            "которую "
            "не "
            "нужно "
            "записывать, "
            "уберите "
            "кнопкой "
            "«Исключить», "
            "затем "
            "нажмите "
            "«Применить».",
            "«%(file)s». "
            "Bölümleri "
            "kontrol "
            "edin. "
            "Kaydedilmesini "
            "istemediğiniz "
            "bölümü "
            "«Çıkar» "
            "ile "
            "çıkarın, "
            "sonra "
            "«Uygula» "
            "düğmesine "
            "basın.",
            "«%(file)s». "
            "Prüfen "
            "Sie "
            "die "
            "Lehrstühle. "
            "Schließen "
            "Sie "
            "nicht "
            "gewünschte "
            "mit "
            "«Ausschließen» "
            "aus "
            "und "
            "klicken "
            "Sie "
            "dann "
            "auf "
            "«Anwenden».",
        ),
        "Çıxar": ("Exclude", "Исключить", "Çıkar", "Ausschließen"),
        "Çıxarılıb": ("Excluded", "Исключена", "Çıkarıldı", "Ausgeschlossen"),
        "Əlaqə kəsildi. «Davam et» basın — qaldığı yerdən davam edəcək.": (
            "Connection lost. " "Press «Continue» — " "it will resume from " "the same place.",
            "Связь прервана. " "Нажмите «Продолжить» " "— работа продолжится " "с того же места.",
            "Bağlantı kesildi. " "«Devam et» düğmesine " "basın — kaldığı " "yerden devam eder.",
            "Verbindung "
            "unterbrochen. "
            "Klicken Sie auf "
            "«Fortfahren» — es "
            "geht an derselben "
            "Stelle weiter.",
        ),
    },
    "exams.attempt_review": {
        "Konkret cavab (avtomatik yoxlanılıb)": (
            "Exact answer (checked automatically)",
            "Точный ответ (проверен автоматически)",
            "Kesin cevap (otomatik kontrol edildi)",
            "Exakte Antwort (automatisch geprüft)",
        )
    },
    "exams.form.exam.error": {
        "Yazılı sual sayı ən azı 1 və ümumi sual sayından (%(total)s) az olmalıdır.": (
            "The "
            "number of "
            "written "
            "questions "
            "must be "
            "at least "
            "1 and "
            "less than "
            "the total "
            "(%(total)s).",
            "Количество "
            "письменных "
            "вопросов "
            "должно "
            "быть не "
            "меньше 1 "
            "и меньше "
            "общего "
            "числа "
            "(%(total)s).",
            "Yazılı " "soru " "sayısı en " "az 1 ve " "toplam " "soru " "sayısından " "(%(total)s) " "az " "olmalıdır.",
            "Die "
            "Anzahl "
            "der "
            "schriftlichen "
            "Fragen "
            "muss "
            "mindestens "
            "1 und "
            "kleiner "
            "als die "
            "Gesamtzahl "
            "(%(total)s) "
            "sein.",
        )
    },
    "exams.form.exam.help": {
        "Qalan suallar test olacaq; yazılı suallar tələbəyə imtahanın sonunda verilir.": (
            "The "
            "rest "
            "will be "
            "test "
            "questions; "
            "written "
            "questions "
            "come at "
            "the end "
            "of the "
            "exam.",
            "Остальные " "вопросы " "будут " "тестовыми; " "письменные " "даются " "студенту " "в конце " "экзамена.",
            "Kalan " "sorular " "test " "olur; " "yazılı " "sorular " "sınavın " "sonunda " "verilir.",
            "Die "
            "übrigen "
            "Fragen "
            "sind "
            "Testfragen; "
            "schriftliche "
            "Fragen "
            "kommen "
            "am Ende "
            "der "
            "Prüfung.",
        )
    },
    "exams.form.exam.label": {
        "Onlardan yazılı sual sayı": (
            "Of these, written questions",
            "Из них письменных вопросов",
            "Bunlardan yazılı soru sayısı",
            "Davon schriftliche Fragen",
        )
    },
    "exams.form.question.choice": {
        "Test — bir düzgün cavab": (
            "Test — one correct answer",
            "Тест — один правильный ответ",
            "Test — tek doğru cevap",
            "Test — eine richtige Antwort",
        ),
        "Test — bir neçə düzgün cavab": (
            "Test — several correct answers",
            "Тест — несколько правильных ответов",
            "Test — birden çok doğru cevap",
            "Test — mehrere richtige Antworten",
        ),
        "Yazılı cavab": ("Written answer", "Письменный ответ", "Yazılı cevap", "Schriftliche Antwort"),
    },
    "exams.model.question.choice.answer_mode": {
        "Yazılı cavab": ("Written answer", "Письменный ответ", "Yazılı cevap", "Schriftliche Antwort")
    },
    "exams.form.question.error": {
        "Avtomatik yoxlama üçün düzgün cavabı yazın.": (
            "Enter the correct answer for " "automatic checking.",
            "Для автоматической проверки укажите " "правильный ответ.",
            "Otomatik kontrol için doğru cevabı " "yazın.",
            "Geben Sie für die automatische " "Prüfung die richtige Antwort ein.",
        )
    },
    "exams.form.question.label": {"Sualın növü": ("Question type", "Тип вопроса", "Soru türü", "Fragetyp")},
    "exams.template.question_form": {
        "Sualın növü": ("Question type", "Тип вопроса", "Soru türü", "Fragetyp"),
        "Hər sətir bir qəbul olunan cavabdır. Böyük/kiçik hərf və artıq boşluq fərq etmir.": (
            "Each "
            "line "
            "is "
            "one "
            "accepted "
            "answer. "
            "Letter "
            "case "
            "and "
            "extra "
            "spaces "
            "do "
            "not "
            "matter.",
            "Каждая "
            "строка "
            "— "
            "один "
            "принимаемый "
            "ответ. "
            "Регистр "
            "и "
            "лишние "
            "пробелы "
            "не "
            "важны.",
            "Her "
            "satır "
            "kabul "
            "edilen "
            "bir "
            "cevaptır. "
            "Büyük/küçük "
            "harf "
            "ve "
            "fazla "
            "boşluk "
            "fark "
            "etmez.",
            "Jede "
            "Zeile "
            "ist "
            "eine "
            "akzeptierte "
            "Antwort. "
            "Groß-/Kleinschreibung "
            "und "
            "zusätzliche "
            "Leerzeichen "
            "spielen "
            "keine "
            "Rolle.",
        ),
        "Nümunə cavab yalnız yoxlayan müəllimə görünür; balı müəllim verir.": (
            "The sample " "answer is " "visible " "only to " "the " "grading " "teacher, " "who gives " "the score.",
            "Образец " "ответа " "виден " "только " "проверяющему " "преподавателю; " "балл " "ставит он.",
            "Örnek " "cevap " "yalnızca " "kontrol " "eden " "öğretmene " "görünür; " "puanı " "öğretmen " "verir.",
            "Die " "Musterantwort " "sieht nur " "die " "prüfende " "Lehrkraft; " "sie " "vergibt " "die " "Punkte.",
        ),
        "Test sualı avtomatik yoxlanılır; yazılı sual tələbəyə imtahanın sonunda verilir.": (
            "Test "
            "questions "
            "are "
            "checked "
            "automatically; "
            "written "
            "questions "
            "come "
            "at "
            "the "
            "end "
            "of "
            "the "
            "exam.",
            "Тестовые " "вопросы " "проверяются " "автоматически; " "письменные " "даются " "в " "конце " "экзамена.",
            "Test " "sorusu " "otomatik " "kontrol " "edilir; " "yazılı " "soru " "sınavın " "sonunda " "verilir.",
            "Testfragen "
            "werden "
            "automatisch "
            "geprüft; "
            "schriftliche "
            "Fragen "
            "kommen "
            "am "
            "Ende "
            "der "
            "Prüfung.",
        ),
        "Yazılı cavabın yoxlanması": (
            "How the written answer is checked",
            "Проверка письменного ответа",
            "Yazılı cevabın kontrolü",
            "Prüfung der schriftlichen Antwort",
        ),
    },
    "exams.model.exam.field": {
        "Yazılı sual sayı": (
            "Number of written questions",
            "Количество письменных вопросов",
            "Yazılı soru sayısı",
            "Anzahl schriftlicher Fragen",
        )
    },
    "exams.model.exam.help": {
        "Ümumi sual sayından neçəsi yazılıdır (sonda verilir).": (
            "How many of the total are " "written (given at the end).",
            "Сколько из общего числа " "вопросов письменные (даются в " "конце).",
            "Toplam sorulardan kaçı " "yazılıdır (sonda verilir).",
            "Wie viele der Fragen " "schriftlich sind (am Ende " "gestellt).",
        )
    },
    "exams.model.question.field": {
        "Konkret cavab (avtomatik yoxlanılsın)": (
            "Exact answer (check automatically)",
            "Точный ответ (проверять автоматически)",
            "Kesin cevap (otomatik kontrol edilsin)",
            "Exakte Antwort (automatisch prüfen)",
        )
    },
    "exams.question_kind": {
        "Test": ("Test question", "Тест", "Test sorusu", "Testfrage"),
        "Yazılı · konkret cavab": (
            "Written · exact answer",
            "Письменный · точный ответ",
            "Yazılı · kesin cevap",
            "Schriftlich · exakte Antwort",
        ),
        "Yazılı · müəllim yoxlayır": (
            "Written · checked by teacher",
            "Письменный · проверяет преподаватель",
            "Yazılı · öğretmen kontrol eder",
            "Schriftlich · Prüfung durch Lehrkraft",
        ),
    },
    "exams.teacher.grading": {
        "Avtomatik": ("Automatic", "Автоматически", "Otomatik", "Automatisch"),
        "Test sualı avtomatik yoxlanılır.": (
            "The test question is checked automatically.",
            "Тестовый вопрос проверяется автоматически.",
            "Test sorusu otomatik kontrol edilir.",
            "Die Testfrage wird automatisch geprüft.",
        ),
    },
    "exams.template.bank_picker": {
        "Kitabxanadakı sual bankından sual seçib bu imtahana əlavə edin. Həm test, həm yazılı sual bankları göstərilir.": (
            "Pick "
            "questions "
            "from "
            "the "
            "library's "
            "question "
            "banks "
            "and "
            "add "
            "them "
            "to "
            "this "
            "exam. "
            "Both "
            "test "
            "and "
            "written "
            "banks "
            "are "
            "shown.",
            "Выберите "
            "вопросы "
            "из "
            "банков "
            "библиотеки "
            "и "
            "добавьте "
            "их "
            "в "
            "этот "
            "экзамен. "
            "Показаны "
            "и "
            "тестовые, "
            "и "
            "письменные "
            "банки.",
            "Kütüphanedeki "
            "soru "
            "bankalarından "
            "soru "
            "seçip "
            "bu "
            "sınava "
            "ekleyin. "
            "Hem "
            "test "
            "hem "
            "yazılı "
            "soru "
            "bankaları "
            "gösterilir.",
            "Wählen "
            "Sie "
            "Fragen "
            "aus "
            "den "
            "Fragenbanken "
            "der "
            "Bibliothek "
            "und "
            "fügen "
            "Sie "
            "sie "
            "dieser "
            "Prüfung "
            "hinzu. "
            "Test- "
            "und "
            "schriftliche "
            "Banken "
            "werden "
            "angezeigt.",
        ),
        "Sual": ("Question", "Вопрос", "Soru", "Frage"),
    },
    "exams.template.student_exam_result": {
        "Düz/səhv yoxlama bitəndən sonra görünəcək": (
            "Correct/incorrect marks will " "appear after grading is " "finished",
            "Верно/неверно появится после " "завершения проверки",
            "Doğru/yanlış, kontrol bitince " "görünecek",
            "Richtig/falsch wird nach " "Abschluss der Prüfung " "angezeigt",
        )
    },
    "exams.template.teacher_exam_detail": {
        "Test suallarını toplu əlavə et": (
            "Add test questions in bulk",
            "Добавить тестовые вопросы списком",
            "Test sorularını toplu ekle",
            "Testfragen gesammelt hinzufügen",
        ),
        "Yazılı sualları toplu əlavə et": (
            "Add written questions in bulk",
            "Добавить письменные вопросы списком",
            "Yazılı soruları toplu ekle",
            "Schriftliche Fragen gesammelt " "hinzufügen",
        ),
    },
    "exams.wizard": {
        "{test} test + {written} yazılı sual": (
            "{test} test + {written} written questions",
            "{test} тестовых + {written} письменных вопросов",
            "{test} test + {written} yazılı soru",
            "{test} Test- + {written} schriftliche Fragen",
        ),
        "Əvvəl test, sonda yazılı suallar — ballar toplanır": (
            "Test first, written questions at the end — " "points are added up",
            "Сначала тест, в конце письменные вопросы — " "баллы суммируются",
            "Önce test, sonda yazılı sorular — puanlar " "toplanır",
            "Erst Test, am Ende schriftliche Fragen — " "Punkte werden addiert",
        ),
    },
}

ENTRIES = {
    context: {msgid: dict(zip(LANGS, (msgid, *texts))) for msgid, texts in messages.items()}
    for context, messages in RAW.items()
}


def quote(text):
    return json.dumps(text, ensure_ascii=False)


def fill():
    counts = {}
    for lang in LANGS:
        path = BASE / "locale" / lang / "LC_MESSAGES" / "django.po"
        existing = {(e.msgctxt or "", e.msgid) for e in polib.pofile(path) if not e.obsolete}
        blocks = []
        for context, messages in ENTRIES.items():
            for msgid, translations in messages.items():
                if (context, msgid) in existing:
                    continue
                lines = ["msgctxt " + quote(context), "msgid " + quote(msgid), "msgstr " + quote(translations[lang])]
                blocks.append("\n".join(lines) + "\n")
        if blocks:
            with path.open("a", encoding="utf-8") as handle:
                handle.write("\n" + "\n".join(blocks))
        counts[lang] = len(blocks)
    print(json.dumps(counts, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    fill()
