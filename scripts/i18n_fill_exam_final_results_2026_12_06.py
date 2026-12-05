#!/usr/bin/env python3
"""İmtahan mərkəzi «Yekun imtahan nəticələri» bölməsi (sahib 2026-12-06) — yalnız yeni msgid-lər.

Filtrlər, xülasə, ÜMG reytinqi, cədvəl başlıqları, «Səhv var? RİM-ə yaz» modalı, Excel başlığı, nəticə etiketləri.
Mövcud tərcümələrə toxunmur; təkrar işlətmək təhlükəsizdir (artıq olan ``(context, msgid)`` ötürülür).
"""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")


def t(en, ru, tr, de):
    return dict(zip(LANGS[1:], (en, ru, tr, de)))


def quote(text):
    return json.dumps(text, ensure_ascii=False)


ENTRIES = {
    "django": {
        "": {
            "Apellyasiya": t("Appeal", "Апелляция", "İtiraz", "Einspruch"),
            "Apellyasiya verənlər": t("Appealed", "Подавшие апелляцию", "İtiraz edenler", "Mit Einspruch"),
            "Apellyasiyada artırılıb": t(
                "Raised on appeal", "Повышено по апелляции", "İtirazda artırıldı", "Im Einspruch erhöht"
            ),
            "Apellyasiyada azaldılıb": t(
                "Lowered on appeal", "Понижено по апелляции", "İtirazda düşürüldü", "Im Einspruch gesenkt"
            ),
            "Apellyasiyada dəyişməyib": t(
                "Unchanged on appeal", "Не изменено по апелляции", "İtirazda değişmedi", "Im Einspruch unverändert"
            ),
            "Axtar…": t("Search…", "Поиск…", "Ara…", "Suchen…"),
            "Bu balda səhv var — RİM-ə yaz": t(
                "This score is wrong — write to the Registrar",
                "В этом балле ошибка — написать в РИМ",
                "Bu puanda hata var — RİM'e yaz",
                "Diese Punktzahl ist falsch — an das Prüfungsamt schreiben",
            ),
            "Bu filtrlərə uyğun nəticə tapılmadı.": t(
                "No results match these filters.",
                "По этим фильтрам результатов нет.",
                "Bu filtrelere uygun sonuç bulunamadı.",
                "Keine Ergebnisse für diese Filter.",
            ),
            "Distant": t("Distance", "Дистанционное", "Uzaktan", "Fernstudium"),
            "Dövr": t("Period", "Период", "Dönem", "Zeitraum"),
            "Göndərilmədi — mətni yoxlayın və yenidən cəhd edin.": t(
                "Not sent — check the text and try again.",
                "Не отправлено — проверьте текст и повторите.",
                "Gönderilmedi — metni kontrol edip tekrar deneyin.",
                "Nicht gesendet — Text prüfen und erneut versuchen.",
            ),
            "Keçənlər": t("Passed", "Сдавшие", "Geçenler", "Bestanden"),
            "Kəsilən — q/b (buraxılmayıb)": t(
                "Failed — not admitted (n/a)",
                "Не сдал — не допущен (н/д)",
                "Kalan — sınava alınmadı (d/y)",
                "Nicht bestanden — nicht zugelassen (n. z.)",
            ),
            "Kəsilən — təkrar imtahan": t(
                "Failed — resit exam",
                "Не сдал — пересдача",
                "Kalan — bütünleme",
                "Nicht bestanden — Wiederholungsprüfung",
            ),
            "Kəsilənlər (hamısı)": t("Failed (all)", "Не сдавшие (все)", "Kalanlar (tümü)", "Nicht bestanden (alle)"),
            "Müraciət RİM-ə göndərildi.": t(
                "The request was sent to the Registrar.",
                "Обращение отправлено в РИМ.",
                "Başvuru RİM'e gönderildi.",
                "Die Anfrage wurde an das Prüfungsamt gesendet.",
            ),
            "Məlumat yüklənmədi. Yenidən cəhd edin.": t(
                "Data could not be loaded. Please try again.",
                "Данные не загрузились. Повторите попытку.",
                "Veriler yüklenemedi. Tekrar deneyin.",
                "Daten konnten nicht geladen werden. Bitte erneut versuchen.",
            ),
            "Nəticələr hesablanır…": t(
                "Calculating results…",
                "Результаты вычисляются…",
                "Sonuçlar hesaplanıyor…",
                "Ergebnisse werden berechnet…",
            ),
            "Nəticəsi yoxdur": t("No result", "Нет результата", "Sonucu yok", "Kein Ergebnis"),
            "Orta yekun bal": t(
                "Average final score", "Средний итоговый балл", "Ortalama final puanı", "Durchschnittliche Endnote"
            ),
            "Praktiki": t("Practical", "Практический", "Uygulamalı", "Praktisch"),
            "Qiyabi": t("Part-time", "Заочное", "Açıköğretim", "Fernstudium (Teilzeit)"),
            "Sistemdə: giriş / imtahan / apellyasiya / yekun": t(
                "In the system: entry / exam / appeal / final",
                "В системе: допуск / экзамен / апелляция / итог",
                "Sistemde: giriş / sınav / itiraz / final",
                "Im System: Zulassung / Prüfung / Einspruch / Endnote",
            ),
            "Səhv var?": t("Wrong?", "Ошибка?", "Hata mı?", "Fehler?"),
            "Təkrar imtahan balı": t("Resit score", "Балл пересдачи", "Bütünleme puanı", "Punktzahl der Wiederholung"),
            "Təkrar imtahan balı ilə": t(
                "With resit score", "С баллом пересдачи", "Bütünleme puanıyla", "Mit Wiederholungspunktzahl"
            ),
            "Tələbə × fənn": t("Student × subject", "Студент × предмет", "Öğrenci × ders", "Student × Fach"),
            "Uyğun nəticə yoxdur": t(
                "No matching results", "Нет подходящих результатов", "Uygun sonuç yok", "Keine passenden Ergebnisse"
            ),
            "Yekun bal səhvi": t(
                "Final score error", "Ошибка итогового балла", "Final puanı hatası", "Fehler in der Endnote"
            ),
            "Yekun imtahan nəticələrində səhv": t(
                "Error in final exam results",
                "Ошибка в итоговых результатах экзаменов",
                "Final sınav sonuçlarında hata",
                "Fehler in den Abschlussprüfungsergebnissen",
            ),
            "fənn": t("subjects", "предм.", "ders", "Fächer"),
            "hesablanıb": t("calculated at", "рассчитано в", "hesaplandı", "berechnet um"),
            "keçid faizi": t("pass rate", "процент сдачи", "geçme oranı", "Bestehensquote"),
            "kredit": t("credits", "кредитов", "kredi", "Credits"),
            "kəsr": t("failed", "не сдано", "kalan", "nicht bestanden"),
            "q/b (buraxılmayıb)": t(
                "n/a (not admitted)", "н/д (не допущен)", "d/y (alınmadı)", "n. z. (nicht zugelassen)"
            ),
            "sətir": t("rows", "строк", "satır", "Zeilen"),
            "təkrar imtahan": t("resit", "пересдача", "bütünleme", "Wiederholung"),
            "ÜMG hesablamaq üçün qiymətlənmiş nəticə yoxdur.": t(
                "There are no graded results to calculate the GPA.",
                "Нет оценённых результатов для расчёта среднего балла.",
                "Not ortalamasını hesaplamak için notlandırılmış sonuç yok.",
                "Keine benoteten Ergebnisse zur Berechnung des Notendurchschnitts.",
            ),
            "Ən azı 20 simvol yazın — nə səhvdir və düzgün bal nə olmalıdır.": t(
                "Write at least 20 characters — what is wrong and what the correct score should be.",
                "Напишите не менее 20 символов — что неверно и каким должен быть балл.",
                "En az 20 karakter yazın — ne yanlış ve doğru puan ne olmalı.",
                "Mindestens 20 Zeichen — was falsch ist und wie die richtige Punktzahl lautet.",
            ),
            "Əyani": t("Full-time", "Очное", "Örgün", "Vollzeit"),
        },
        "exams.final_results": {
            "Soyad Ad Ata adı": t(
                "Last name, first name, patronymic",
                "Фамилия, имя, отчество",
                "Soyad, ad, baba adı",
                "Nachname, Vorname, Vatersname",
            ),
            "İstifadəçi adı": t("Username", "Логин", "Kullanıcı adı", "Benutzername"),
            "Giriş balı": t("Entry score", "Балл допуска", "Giriş puanı", "Zulassungspunktzahl"),
            "İmtahan balı": t("Exam score", "Балл экзамена", "Sınav puanı", "Prüfungspunktzahl"),
            "Apellyasiya balı": t("Appeal score", "Балл апелляции", "İtiraz puanı", "Einspruchspunktzahl"),
            "Dəyişiklik": t("Change", "Изменение", "Değişiklik (fark)", "Änderung"),
            "Yekun bal": t("Final score", "Итоговый балл", "Final puanı", "Endpunktzahl"),
            "Yekun nəticələr": t("Final results", "Итоговые результаты", "Final sonuçları", "Endergebnisse"),
            "Kəsildi": t("Failed", "Не сдал", "Kaldı", "Nicht bestanden"),
            "q/b": t("n/a", "н/д", "d/y", "n. z."),
            "təkrar": t("resit", "пересдача", "bütünleme", "Wiederholung"),
            "Tədris ili": t("Academic year", "Учебный год", "Öğretim yılı", "Studienjahr"),
            "Semestr": t("Semester", "Семестр", "Dönem (yarıyıl)", "Semester (Halbjahr)"),
            "Fakültə": t("Faculty", "Факультет", "Fakülte", "Fakultät"),
            "İxtisas": t("Specialty", "Специальность", "Bölüm", "Fachrichtung"),
            "Kafedra (fənnin)": t(
                "Department (of subject)", "Кафедра (предмета)", "Bölüm (dersin)", "Lehrstuhl (des Fachs)"
            ),
            "Kurs": t("Year", "Курс", "Sınıf", "Studienjahr (Jahrgang)"),
            "Təhsil forması": t("Study form", "Форма обучения", "Öğrenim şekli", "Studienform"),
            "İmtahan növü": t("Exam type", "Тип экзамена", "Sınav türü", "Prüfungsart"),
            "Ad, soyad, ata adı, istifadəçi adı və ya FİN": t(
                "First name, last name, patronymic, username or PIN",
                "Имя, фамилия, отчество, логин или ФИН",
                "Ad, soyad, baba adı, kullanıcı adı veya FİN",
                "Vorname, Nachname, Vatersname, Benutzername oder FIN",
            ),
            "Apellyasiya": t("Appeal", "Апелляция", "İtiraz", "Einspruch"),
            "Axtar…": t("Search…", "Поиск…", "Ara…", "Suchen…"),
            "Balda səhv var? — RİM-ə müraciət": t(
                "Wrong score? — Request to the Registrar",
                "Ошибка в балле? — Обращение в РИМ",
                "Puanda hata mı var? — RİM'e başvuru",
                "Falsche Punktzahl? — Anfrage an das Prüfungsamt",
            ),
            "Bu semestr": t("This semester", "Этот семестр", "Bu dönem", "Dieses Semester"),
            "Bütün tədris ili": t(
                "Whole academic year", "Весь учебный год", "Tüm öğretim yılı", "Gesamtes Studienjahr"
            ),
            "Excel yüklə": t("Download Excel", "Скачать Excel", "Excel indir", "Excel herunterladen"),
            "FİN": t("PIN", "ФИН", "FİN kodu", "FIN"),
            "Fənn": t("Subject", "Предмет", "Ders", "Fach"),
            "Giriş": t("Entry", "Допуск", "Giriş puanı", "Zulassung"),
            "Göndər": t("Send", "Отправить", "Gönder", "Senden"),
            "Hamısı": t("All", "Все", "Tümü", "Alle"),
            "Hər tələbənin hər fənn üzrə yekun nəticəsi: giriş balı, imtahan balı, apellyasiya, yekun bal və qiymət "
            "(A–F). Filtrləri seçin — cədvəl dərhal yenilənir; sütun başlığı sıralayır.": t(
                "Each student's final result per subject: entry score, exam score, appeal, final score and grade "
                "(A–F). Choose filters — the table updates at once; a column header sorts it.",
                "Итоговый результат каждого студента по каждому предмету: балл допуска, экзамена, апелляция, итог "
                "и оценка (A–F). Выберите фильтры — таблица обновится сразу; заголовок столбца сортирует.",
                "Her öğrencinin her dersteki final sonucu: giriş puanı, sınav puanı, itiraz, final puanı ve harf "
                "notu (A–F). Filtreleri seçin — tablo hemen güncellenir; sütun başlığı sıralar.",
                "Endergebnis jedes Studierenden je Fach: Zulassungs-, Prüfungspunktzahl, Einspruch, Endnote und "
                "Note (A–F). Filter wählen — die Tabelle aktualisiert sich sofort; ein Spaltenkopf sortiert.",
            ),
            "Müraciət": t("Request", "Обращение", "Başvuru", "Anfrage"),
            "Müraciət «Texniki problem» kimi RİM-ə gedir; cavabı «Müraciətlər» bölməsində görəcəksiniz.": t(
                "The request goes to the Registrar as a «Technical problem»; you will see the reply in «Requests».",
                "Обращение уходит в РИМ как «Техническая проблема»; ответ вы увидите в разделе «Обращения».",
                "Başvuru RİM'e «Teknik sorun» olarak gider; cevabı «Başvurular» bölümünde göreceksiniz.",
                "Die Anfrage geht als «Technisches Problem» an das Prüfungsamt; die Antwort sehen Sie unter «Anfragen».",
            ),
            "Məsələn: imtahan balı 38 olmalıdır, sistemdə 28 görünür. Vərəqin şəkli məndədir.": t(
                "For example: the exam score should be 38, the system shows 28. I have a photo of the sheet.",
                "Например: балл за экзамен должен быть 38, в системе 28. Фото листа у меня есть.",
                "Örneğin: sınav puanı 38 olmalı, sistemde 28 görünüyor. Kâğıdın fotoğrafı bende.",
                "Beispiel: Die Prüfungspunktzahl sollte 38 sein, im System steht 28. Ein Foto des Blatts liegt vor.",
            ),
            "Nə səhvdir?": t("What is wrong?", "Что неверно?", "Ne yanlış?", "Was ist falsch?"),
            "Nəticə": t("Result", "Результат", "Sonuç", "Ergebnis"),
            "Qiymət": t("Grade", "Оценка", "Harf notu", "Note"),
            "Qrup": t("Group", "Группа", "Grup", "Gruppe"),
            "Seçilmiş fakültə / ixtisas / qrup / kurs / forma üzrə ilk 10 tələbə": t(
                "Top 10 students for the chosen faculty / specialty / group / year / form",
                "Первые 10 студентов по выбранному факультету / специальности / группе / курсу / форме",
                "Seçilen fakülte / bölüm / grup / sınıf / öğrenim şekli için ilk 10 öğrenci",
                "Die besten 10 Studierenden für Fakultät / Fachrichtung / Gruppe / Jahrgang / Form",
            ),
            "Sıfırla": t("Reset", "Сбросить", "Temizle", "Zurücksetzen"),
            "Səhv var? RİM-ə yaz": t(
                "Wrong? Write to the Registrar",
                "Ошибка? Написать в РИМ",
                "Hata mı? RİM'e yaz",
                "Fehler? An das Prüfungsamt",
            ),
            "Tədris dövrü tapılmadı.": t(
                "No academic period found.",
                "Учебный период не найден.",
                "Öğretim dönemi bulunamadı.",
                "Kein Studienzeitraum gefunden.",
            ),
            "Tələbə": t("Student", "Студент", "Öğrenci", "Student"),
            "Tələbə axtar": t("Search student", "Поиск студента", "Öğrenci ara", "Studierende suchen"),
            "Tələbə, fənn və sistemdəki ballar müraciətə avtomatik əlavə olunur.": t(
                "The student, subject and scores in the system are added to the request automatically.",
                "Студент, предмет и баллы из системы добавляются в обращение автоматически.",
                "Öğrenci, ders ve sistemdeki puanlar başvuruya otomatik eklenir.",
                "Studierende, Fach und Punktzahlen im System werden der Anfrage automatisch hinzugefügt.",
            ),
            "Uyğun nəticə yoxdur": t(
                "No matching results", "Нет подходящих результатов", "Uygun sonuç yok", "Keine passenden Ergebnisse"
            ),
            "Yekun": t("Final", "Итог", "Final puanı", "Endnote"),
            "Yekun imtahan nəticələri — %(period)s": t(
                "Final exam results — %(period)s",
                "Итоговые результаты экзаменов — %(period)s",
                "Final sınav sonuçları — %(period)s",
                "Abschlussprüfungsergebnisse — %(period)s",
            ),
            "Yenilə": t("Refresh", "Обновить", "Yenile", "Aktualisieren"),
            "Yüklənir…": t("Loading…", "Загрузка…", "Yükleniyor…", "Wird geladen…"),
            "ÜMG əhatəsi": t("GPA scope", "Охват среднего балла", "Ortalama kapsamı", "Umfang des Notendurchschnitts"),
            "İmtahan": t("Exam", "Экзамен", "Sınav", "Prüfung"),
            "Ən son balları yenidən hesabla": t(
                "Recalculate with the latest scores",
                "Пересчитать по последним баллам",
                "En son puanlarla yeniden hesapla",
                "Mit den neuesten Punktzahlen neu berechnen",
            ),
            "Ən yüksək ÜMG": t(
                "Highest GPA", "Высший средний балл", "En yüksek not ortalaması", "Höchster Notendurchschnitt"
            ),
        },
        "profile.section": {
            "Yekun imtahan nəticələri": t(
                "Final exam results",
                "Итоговые результаты экзаменов",
                "Final sınav sonuçları",
                "Abschlussprüfungsergebnisse",
            ),
        },
        "registrar.final_results": {
            "1-ci kurs": t("Year 1", "1 курс", "1. sınıf", "1. Studienjahr"),
            "2-ci kurs": t("Year 2", "2 курс", "2. sınıf", "2. Studienjahr"),
            "3-cü kurs": t("Year 3", "3 курс", "3. sınıf", "3. Studienjahr"),
            "4-cü kurs": t("Year 4", "4 курс", "4. sınıf", "4. Studienjahr"),
            "5-ci kurs": t("Year 5", "5 курс", "5. sınıf", "5. Studienjahr"),
            "6-cı kurs": t("Year 6", "6 курс", "6. sınıf", "6. Studienjahr"),
            "Keçdi": t("Passed", "Сдал", "Geçti", "Bestanden"),
            "Kəsildi — imtahana buraxılmayıb (q/b)": t(
                "Failed — not admitted to the exam (n/a)",
                "Не сдал — не допущен к экзамену (н/д)",
                "Kaldı — sınava alınmadı (d/y)",
                "Nicht bestanden — nicht zur Prüfung zugelassen (n. z.)",
            ),
            "Kəsildi — təkrar imtahan": t(
                "Failed — resit exam",
                "Не сдал — пересдача",
                "Kaldı — bütünleme",
                "Nicht bestanden — Wiederholungsprüfung",
            ),
            "Nəticə yoxdur": t("No result", "Нет результата", "Sonuç yok", "Kein Ergebnis"),
        },
    },
}


def fill():
    counts = {}
    for domain, contexts in ENTRIES.items():
        for lang in LANGS:
            path = BASE / "locale" / lang / "LC_MESSAGES" / f"{domain}.po"
            existing = {(e.msgctxt or "", e.msgid) for e in polib.pofile(path) if not e.obsolete}
            blocks = []
            for context, messages in contexts.items():
                for msgid, translations in messages.items():
                    if (context, msgid) in existing:
                        continue
                    value = msgid if lang == "az" else translations[lang]
                    lines = []
                    if "%(" in msgid:
                        lines.append("#, javascript-format" if domain == "djangojs" else "#, python-format")
                    if context:
                        lines.append("msgctxt " + quote(context))
                    lines += ["msgid " + quote(msgid), "msgstr " + quote(value)]
                    blocks.append("\n".join(lines) + "\n")
            if blocks:
                with path.open("a", encoding="utf-8") as handle:
                    handle.write("\n" + "\n".join(blocks))
            counts[f"{domain}/{lang}"] = len(blocks)
    print(json.dumps(counts, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    fill()
