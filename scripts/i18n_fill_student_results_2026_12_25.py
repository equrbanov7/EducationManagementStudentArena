#!/usr/bin/env python3
"""«Akademik qeydlər» tələbə səhifəsi, Excel, «Düzəlt» və iç-içə menyu (2026-12-25) — yalnız yeni msgid-ləri əlavə edir."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

# kontekst -> {msgid: (en, ru, tr, de)}
CONTEXTS = {
    "profile.sidebar": {
        "Cədvəl və təqvim": (
            "Timetable and calendar",
            "Расписание и календарь",
            "Program ve takvim",
            "Stundenplan und Kalender",
        ),
        "Jurnal və dərslər": (
            "Journal and lessons",
            "Журнал и занятия",
            "Yoklama defteri ve dersler",
            "Journal und Unterricht",
        ),
        "Fənn, yük və laboratoriya": (
            "Subjects, workload and lab",
            "Предметы, нагрузка и лаборатория",
            "Dersler, yük ve laboratuvar",
            "Fächer, Lehrdeputat und Labor",
        ),
        "Struktur və ixtisaslar": (
            "Structure and programmes",
            "Структура и специальности",
            "Yapı ve bölümler",
            "Struktur und Studiengänge",
        ),
        "Tədris planı və semestr": (
            "Curriculum and semester",
            "Учебный план и семестр",
            "Müfredat ve dönem",
            "Studienplan und Semester",
        ),
        "Qruplar və alt qruplar": (
            "Groups and subgroups",
            "Группы и подгруппы",
            "Gruplar ve alt gruplar",
            "Gruppen und Untergruppen",
        ),
        "Tələbə müraciətləri və sənədlər": (
            "Student requests and documents",
            "Заявления студентов и документы",
            "Öğrenci başvuruları ve belgeler",
            "Studierendenanträge und Dokumente",
        ),
        "Bal və nəticələr": (
            "Scores and results",
            "Баллы и результаты",
            "Puanlar ve sonuçlar",
            "Punkte und Ergebnisse",
        ),
        "Zal və PIN": ("Rooms and PIN", "Залы и PIN", "Salonlar ve PIN", "Räume und PIN"),
        "Müddətlər və əlavə cəhd": (
            "Deadlines and extra attempts",
            "Сроки и дополнительные попытки",
            "Süreler ve ek haklar",
            "Fristen und Zusatzversuche",
        ),
        "Tədris və imtahan": ("Teaching and exams", "Обучение и экзамены", "Eğitim ve sınavlar", "Lehre und Prüfungen"),
        "Heyət, sorğu və müraciət": (
            "Staff, surveys and applications",
            "Персонал, опросы и обращения",
            "Personel, anketler ve başvurular",
            "Personal, Umfragen und Anträge",
        ),
        "Sistemdən istifadə": ("System usage", "Использование системы", "Sistem kullanımı", "Systemnutzung"),
        "Rol və icazələr": ("Roles and permissions", "Роли и права", "Roller ve yetkiler", "Rollen und Rechte"),
        "Heyətin əlavəsi və idarəsi": (
            "Adding and managing staff",
            "Добавление и управление персоналом",
            "Personel ekleme ve yönetimi",
            "Personal hinzufügen und verwalten",
        ),
        "Jurnal və dəyişiklik nəzarəti": (
            "Journal and change oversight",
            "Контроль журнала и изменений",
            "Defter ve değişiklik denetimi",
            "Journal- und Änderungskontrolle",
        ),
        "Təşkilatlar və otaqlar": (
            "Organisations and rooms",
            "Организации и аудитории",
            "Kurumlar ve odalar",
            "Organisationen und Räume",
        ),
        "İstifadəçilər və süni intellekt": (
            "Users and AI",
            "Пользователи и ИИ",
            "Kullanıcılar ve yapay zekâ",
            "Benutzer und KI",
        ),
        "Monitorinq və təhlükəsizlik": (
            "Monitoring and security",
            "Мониторинг и безопасность",
            "İzleme ve güvenlik",
            "Überwachung und Sicherheit",
        ),
    },
    "accounts.runtime_settings": {
        "Tədris və jurnal": (
            "Teaching and journal",
            "Обучение и журнал",
            "Eğitim ve yoklama defteri",
            "Lehre und Journal",
        ),
        "İmtahan və təkrar imtahan": (
            "Exams and retakes",
            "Экзамены и пересдачи",
            "Sınavlar ve tekrar sınavları",
            "Prüfungen und Wiederholungen",
        ),
        "Giriş və təhlükəsizlik": (
            "Sign-in and security",
            "Вход и безопасность",
            "Giriş ve güvenlik",
            "Anmeldung und Sicherheit",
        ),
        "Heyət, dərs yükü və maliyyə": (
            "Staff, workload and finance",
            "Персонал, нагрузка и финансы",
            "Personel, ders yükü ve finans",
            "Personal, Lehrdeputat und Finanzen",
        ),
        "Müraciət, sorğu və bildirişlər": (
            "Applications, surveys and notifications",
            "Обращения, опросы и уведомления",
            "Başvurular, anketler ve bildirimler",
            "Anträge, Umfragen und Benachrichtigungen",
        ),
        "Sayt və əlavə imkanlar": (
            "Site and extra features",
            "Сайт и дополнительные возможности",
            "Site ve ek özellikler",
            "Website und Zusatzfunktionen",
        ),
        "Digər": ("Other", "Другое", "Diğer", "Sonstiges"),
    },
    "registrar.model.records_correction": {
        "Giriş balı": ("Entry score", "Входной балл", "Giriş puanı", "Vorleistungspunkte"),
        "İmtahan": ("Exam", "Экзамен", "Sınav", "Prüfung"),
        "25% təkrar imtahan": (
            "25% retake exam",
            "Повторный экзамен 25%",
            "%25 tekrar sınavı",
            "25-%-Wiederholungsprüfung",
        ),
        "akademik qeyd düzəlişi": (
            "academic record correction",
            "исправление академической записи",
            "akademik kayıt düzeltmesi",
            "Korrektur des Studienverlaufs",
        ),
        "akademik qeyd düzəlişləri": (
            "academic record corrections",
            "исправления академических записей",
            "akademik kayıt düzeltmeleri",
            "Korrekturen des Studienverlaufs",
        ),
    },
    "accounts.student_results": {
        "İmtahan cəhdləri yüklənmədi. Səhifəni yeniləyin.": (
            "Exam attempts could not be loaded. Reload the page.",
            "Не удалось загрузить попытки экзаменов. Обновите страницу.",
            "Sınav denemeleri yüklenemedi. Sayfayı yenileyin.",
            "Die Prüfungsversuche konnten nicht geladen werden. Laden Sie die Seite neu.",
        ),
        "Balı düzəlt": ("Correct the score", "Исправить балл", "Puanı düzelt", "Punktzahl korrigieren"),
        "Çıxış (imtahan)": ("Exam", "Экзамен", "Sınav", "Prüfung"),
        "Balı seçin": ("Select the score", "Выберите балл", "Puanı seçin", "Punktzahl auswählen"),
        "Yeni balı siyahıdan seçin.": (
            "Select the new score from the list.",
            "Выберите новый балл из списка.",
            "Yeni puanı listeden seçin.",
            "Wählen Sie die neue Punktzahl aus der Liste.",
        ),
        "Giriş {a} + çıxış {b} = {c}": (
            "Entry {a} + exam {b} = {c}",
            "Входной {a} + экзамен {b} = {c}",
            "Giriş {a} + sınav {b} = {c}",
            "Vorleistung {a} + Prüfung {b} = {c}",
        ),
        "Cəm 100-dən çox ola bilməz.": (
            "The total cannot exceed 100.",
            "Сумма не может превышать 100.",
            "Toplam 100'ü geçemez.",
            "Die Summe darf 100 nicht überschreiten.",
        ),
        "Bu fənnin giriş balı jurnaldakı ballardan yığılır — onu jurnalda düzəldin.": (
            "The entry score of this subject comes from the journal marks — correct it in the journal.",
            "Входной балл по этому предмету складывается из оценок журнала — исправьте его в журнале.",
            "Bu dersin giriş puanı yoklama defterindeki puanlardan oluşur — defterde düzeltin.",
            "Die Vorleistungspunkte dieses Fachs ergeben sich aus dem Journal — korrigieren Sie sie dort.",
        ),
        "Sənəd (istəyə bağlı)": (
            "Document (optional)",
            "Документ (необязательно)",
            "Belge (isteğe bağlı)",
            "Dokument (optional)",
        ),
        "PDF, Word və ya şəkil": (
            "PDF, Word or image",
            "PDF, Word или изображение",
            "PDF, Word veya resim",
            "PDF, Word oder Bild",
        ),
        "Düzəldilib": ("Corrected", "Исправлено", "Düzeltildi", "Korrigiert"),
        "Sənəd": ("Document", "Документ", "Belge", "Dokument"),
        "25%% ilə təkrar imtahan verib": (
            "Retook the exam with 25%%",
            "Пересдача за 25%%",
            "%%25 ile tekrar sınava girdi",
            "Wiederholungsprüfung mit 25 %%",
        ),
        "25%% ilə təkrar verib": (
            "Retaken with 25%%",
            "Пересдано за 25%%",
            "%%25 ile tekrar verdi",
            "Mit 25 %% wiederholt",
        ),
        "25%% təkrar": ("25%% retake", "Пересдача 25%%", "%%25 tekrar", "25-%%-Wiederholung"),
        "25%% təkrar imtahan": (
            "25%% retake exam",
            "Повторный экзамен 25%%",
            "%%25 tekrar sınavı",
            "25-%%-Wiederholungsprüfung",
        ),
        "25% təkrar imtahan": (
            "25% retake exam",
            "Повторный экзамен 25%",
            "%25 tekrar sınavı",
            "25-%-Wiederholungsprüfung",
        ),
        "Akademik nəticələr": (
            "Academic results",
            "Академические результаты",
            "Akademik sonuçlar",
            "Akademische Ergebnisse",
        ),
        "Akademik qeydlər": ("Academic records", "Академические записи", "Akademik kayıtlar", "Akademische Unterlagen"),
        "Alt qrup: %(group)s": (
            "Subgroup: %(group)s",
            "Подгруппа: %(group)s",
            "Alt grup: %(group)s",
            "Untergruppe: %(group)s",
        ),
        "Apellyasiya": ("Appeal", "Апелляция", "İtiraz", "Einspruch"),
        "Apellyasiya və ya güzəşt var — «İmtahan balının daxil edilməsi»ndən dəyişin": (
            "There is an appeal or a concession — change it in “Exam score entry”",
            "Есть апелляция или льгота — измените в разделе «Ввод экзаменационных баллов»",
            "İtiraz veya ayrıcalık var — «Sınav puanı girişi» bölümünden değiştirin",
            "Es gibt einen Einspruch oder eine Vergünstigung – bitte unter „Prüfungspunkte eingeben“ ändern",
        ),
        "Bal dəqiqləşdirildi, dəyişmədi.": (
            "The score was confirmed and not changed.",
            "Балл уточнён, изменений нет.",
            "Puan teyit edildi, değişmedi.",
            "Die Punktzahl wurde bestätigt und nicht geändert.",
        ),
        "Bal dəyişdirildi: %(old)s → %(new)s": (
            "Score changed: %(old)s → %(new)s",
            "Балл изменён: %(old)s → %(new)s",
            "Puan değiştirildi: %(old)s → %(new)s",
            "Punktzahl geändert: %(old)s → %(new)s",
        ),
        "Balın yığıldığı qrup": (
            "Group where the score was earned",
            "Группа, где набран балл",
            "Puanın alındığı grup",
            "Gruppe, in der die Punkte erzielt wurden",
        ),
        "Bağla": ("Close", "Закрыть", "Kapat", "Schließen"),
        "Başlamayıb": ("Not started", "Не начался", "Başlamadı", "Nicht begonnen"),
        "Bu fayl üçün icazəniz yoxdur.": (
            "You do not have permission for this file.",
            "У вас нет доступа к этому файлу.",
            "Bu dosya için yetkiniz yok.",
            "Sie haben keine Berechtigung für diese Datei.",
        ),
        "Bu rejimdə bal dəyişmir.": (
            "Scores cannot be changed in this mode.",
            "В этом режиме баллы не меняются.",
            "Bu modda puan değiştirilemez.",
            "In diesem Modus können Punkte nicht geändert werden.",
        ),
        "Bu süzgəcdə nəticə yoxdur.": (
            "No results for this filter.",
            "По этому фильтру результатов нет.",
            "Bu filtrede sonuç yok.",
            "Keine Ergebnisse für diesen Filter.",
        ),
        "Bu tələbənin hələ tədris qeydi yoxdur.": (
            "This student has no academic records yet.",
            "У этого студента пока нет учебных записей.",
            "Bu öğrencinin henüz öğrenim kaydı yok.",
            "Für diese studierende Person gibt es noch keine Einträge.",
        ),
        "Düzəlt": ("Correct", "Исправить", "Düzelt", "Korrigieren"),
        "Dəyişiklik audit jurnalına yazılır; RİM-ə, tələbəyə, prorektorlara və rektora bildiriş gedir. Bal doğrudursa eyni balı yazıb səbəbi göstərin — yalnız «dəqiqləşdirilsin» yazısı götürüləcək.": (
            "The change is written to the audit log; the digital centre, the student, the vice-rectors and the rector are notified. If the score is correct, enter the same score with a reason — only the “to be clarified” note will be removed.",
            "Изменение записывается в журнал аудита; уведомления получают ЦЦР, студент, проректоры и ректор. Если балл верный, введите тот же балл и причину — будет убрана только пометка «уточнить».",
            "Değişiklik denetim günlüğüne yazılır; RİM, öğrenci, rektör yardımcıları ve rektöre bildirim gider. Puan doğruysa aynı puanı yazıp nedeni belirtin — yalnızca «netleştirilsin» notu kaldırılır.",
            "Die Änderung wird im Audit-Protokoll erfasst; das Digitalzentrum, die studierende Person, die Prorektoren und der Rektor werden benachrichtigt. Ist die Punktzahl richtig, geben Sie sie mit Begründung erneut ein – nur der Klärungshinweis entfällt.",
        ),
        "Excel yüklə": ("Download Excel", "Скачать Excel", "Excel indir", "Excel herunterladen"),
        "Fənn": ("Subject", "Предмет", "Ders", "Fach"),
        "Fənn kodu": ("Subject code", "Код предмета", "Ders kodu", "Fachcode"),
        "Fənni təkrar oxuyub: %(group)s": (
            "Repeated the subject: %(group)s",
            "Повторно изучал(а) предмет: %(group)s",
            "Dersi tekrar aldı: %(group)s",
            "Fach wiederholt: %(group)s",
        ),
        "Giriş balı": ("Entry score", "Входной балл", "Giriş puanı", "Eingangspunkte"),
        "Göndərilmədi — interneti yoxlayıb yenidən cəhd edin.": (
            "Not sent — check the internet and try again.",
            "Не отправлено — проверьте интернет и повторите.",
            "Gönderilmedi — interneti kontrol edip yeniden deneyin.",
            "Nicht gesendet – prüfen Sie die Verbindung und versuchen Sie es erneut.",
        ),
        "Güzəşt": ("Concession", "Льгота", "Ayrıcalık", "Vergünstigung"),
        "Hansı bal": ("Which score", "Какой балл", "Hangi puan", "Welche Punktzahl"),
        "Hərf": ("Letter", "Буква", "Harf", "Note"),
        "Keçib": ("Passed", "Сдано", "Geçti", "Bestanden"),
        "Kredit": ("Credits", "Кредиты", "Kredi", "Credits"),
        "Köhnə sistemdən": ("From the old system", "Из старой системы", "Eski sistemden", "Aus dem alten System"),
        "Kəsilib — imtahan": ("Failed — exam", "Не сдано — экзамен", "Kaldı — sınav", "Nicht bestanden – Prüfung"),
        "Kəsilib — q/b": (
            "Failed — absences",
            "Не допущен(а) — пропуски",
            "Kaldı — devamsızlık",
            "Nicht bestanden – Fehlzeiten",
        ),
        "Kəsr": ("Failed", "Задолженность", "Kalan", "Nicht bestanden"),
        "Ləğv et": ("Cancel", "Отмена", "İptal", "Abbrechen"),
        "Məsələn: imtahan vərəqində 32-dir, köçürmədə 23 yazılıb": (
            "For example: the exam sheet says 32, but 23 was imported",
            "Например: в экзаменационном листе 32, а перенесено 23",
            "Örneğin: sınav kâğıdında 32, aktarımda 23 yazılmış",
            "Zum Beispiel: Auf dem Prüfungsbogen steht 32, übernommen wurde 23",
        ),
        "Naviqasiya": ("Navigation", "Навигация", "Gezinme", "Navigation"),
        "Nəticə": ("Result", "Результат", "Sonuç", "Ergebnis"),
        "Nəticə yoxdur": ("No result", "Нет результата", "Sonuç yok", "Kein Ergebnis"),
        "Nəticə çoxdur (%(n)s sətirdən artıq) — semestr, qrup və ya fənn seçib daraldın.": (
            "Too many results (more than %(n)s rows) — narrow by semester, group or subject.",
            "Слишком много результатов (более %(n)s строк) — уточните семестр, группу или предмет.",
            "Çok fazla sonuç (%(n)s satırdan fazla) — dönem, grup veya ders seçerek daraltın.",
            "Zu viele Ergebnisse (mehr als %(n)s Zeilen) – schränken Sie nach Semester, Gruppe oder Fach ein.",
        ),
        "Nəticələr": ("Results", "Результаты", "Sonuçlar", "Ergebnisse"),
        "Qeyd tapılmadı.": ("Record not found.", "Запись не найдена.", "Kayıt bulunamadı.", "Eintrag nicht gefunden."),
        "Qrup": ("Group", "Группа", "Grup", "Gruppe"),
        "Qrup: %(group)s": ("Group: %(group)s", "Группа: %(group)s", "Grup: %(group)s", "Gruppe: %(group)s"),
        "Semestr": ("Semester", "Семестр", "Dönem", "Semester"),
        "Səbəb": ("Reason", "Причина", "Neden", "Grund"),
        "Səbəbi yazın — məcburidir.": (
            "Enter the reason — it is required.",
            "Укажите причину — это обязательно.",
            "Nedeni yazın — zorunludur.",
            "Geben Sie den Grund an – Pflichtfeld.",
        ),
        "Toplanmış kredit": ("Credits earned", "Набранные кредиты", "Kazanılan kredi", "Erworbene Credits"),
        "Tədris ili": ("Academic year", "Учебный год", "Öğretim yılı", "Studienjahr"),
        "Tələbə": ("Student", "Студент", "Öğrenci", "Studierende"),
        "Tələbə nəticələrinin yüklənməsi": (
            "Download of student results",
            "Выгрузка результатов студентов",
            "Öğrenci sonuçlarının indirilmesi",
            "Download der Studienergebnisse",
        ),
        "Yadda saxla": ("Save", "Сохранить", "Kaydet", "Speichern"),
        "Yekun": ("Total", "Итог", "Toplam", "Gesamt"),
        "Yeni bal": ("New score", "Новый балл", "Yeni puan", "Neue Punktzahl"),
        "cəhd": ("attempt", "попытка", "deneme", "Versuch"),
        "fənn": ("subjects", "предм.", "ders", "Fächer"),
        "kredit": ("credits", "кредитов", "kredi", "Credits"),
        "kəsr": ("failed", "задолж.", "kalan", "nicht bestanden"),
        "nəzarətçi çıxarıb": (
            "removed by the proctor",
            "удалён(а) наблюдателем",
            "gözetmen çıkardı",
            "von der Aufsicht ausgeschlossen",
        ),
        "rəsmi": ("official", "официальный", "resmi", "offiziell"),
        "ÜOMG": ("GPA", "Средний балл", "GNO", "Notendurchschnitt"),
        "Ümumi mənzərə": ("Overview", "Общая картина", "Genel görünüm", "Überblick"),
        "İcazə yoxdur.": ("No permission.", "Нет доступа.", "Yetki yok.", "Keine Berechtigung."),
        "İmtahan": ("Exam", "Экзамен", "Sınav", "Prüfung"),
        "İmtahan cəhdləri və apellyasiyalar": (
            "Exam attempts and appeals",
            "Попытки экзаменов и апелляции",
            "Sınav denemeleri ve itirazlar",
            "Prüfungsversuche und Einsprüche",
        ),
        "İndiki bal": ("Current score", "Текущий балл", "Şimdiki puan", "Aktuelle Punktzahl"),
        "Əməliyyat": ("Action", "Действие", "İşlem", "Aktion"),
        "Əvvəl süzgəcdən ən azı birini seçin: qrup, fənn, ixtisas, kafedra və ya fakültə.": (
            "First choose at least one filter: group, subject, programme, department or faculty.",
            "Сначала выберите хотя бы один фильтр: группа, предмет, специальность, кафедра или факультет.",
            "Önce en az bir filtre seçin: grup, ders, bölüm, kürsü veya fakülte.",
            "Wählen Sie zuerst mindestens einen Filter: Gruppe, Fach, Studiengang, Lehrstuhl oder Fakultät.",
        ),
    },
    "registrar.records": {
        "Excel yüklə": ("Download Excel", "Скачать Excel", "Excel indir", "Excel herunterladen"),
        "Fayl yüklənmədi — bir azdan yenidən cəhd edin.": (
            "The file was not downloaded — try again shortly.",
            "Файл не загружен — повторите чуть позже.",
            "Dosya indirilemedi — biraz sonra yeniden deneyin.",
            "Die Datei wurde nicht geladen – versuchen Sie es gleich erneut.",
        ),
        "Fənn": ("Subject", "Предмет", "Ders", "Fach"),
        "fənn axtar…": ("search subject…", "поиск предмета…", "ders ara…", "Fach suchen…"),
    },
    "core.runtime_settings": {
        "Akademik qeydlərdə imtahan balını düzəltmək": (
            "Correcting exam scores in academic records",
            "Исправление экзаменационных баллов в академических записях",
            "Akademik kayıtlarda sınav puanını düzeltme",
            "Prüfungspunkte in den akademischen Unterlagen korrigieren",
        ),
        "Yandırılanda «Akademik qeydlər»də tələbənin səhifəsində hər fənnin sağında «Düzəlt» düyməsi çıxır (yalnız RİM rəhbəri və superadmin). Səbəb məcburidir; köhnə və yeni bal audit jurnalına yazılır, RİM-ə, tələbəyə, prorektorlara və rektora bildiriş gedir. Söndürüləndə düymə heç kimdə görünmür; əvvəl edilmiş düzəlişlər qalır.": (
            "When on, a “Correct” button appears to the right of each subject on the student's page in “Academic records” (head of the digital centre and superadmin only). A reason is required; the old and new scores are written to the audit log, and the digital centre, the student, the vice-rectors and the rector are notified. When off, nobody sees the button; earlier corrections are kept.",
            "Если включено, на странице студента в «Академических записях» справа от каждого предмета появляется кнопка «Исправить» (только руководитель ЦЦР и суперадмин). Причина обязательна; старый и новый балл записываются в журнал аудита, уведомления получают ЦЦР, студент, проректоры и ректор. Если выключено, кнопку не видит никто; прежние исправления сохраняются.",
            "Açıkken «Akademik kayıtlar»da öğrencinin sayfasında her dersin sağında «Düzelt» düğmesi çıkar (yalnızca RİM başkanı ve süper yönetici). Neden zorunludur; eski ve yeni puan denetim günlüğüne yazılır, RİM, öğrenci, rektör yardımcıları ve rektöre bildirim gider. Kapalıyken düğmeyi kimse görmez; önceki düzeltmeler korunur.",
            "Ist die Option aktiv, erscheint auf der Seite der studierenden Person rechts neben jedem Fach die Schaltfläche „Korrigieren“ (nur Leitung des Digitalzentrums und Superadmin). Ein Grund ist Pflicht; alte und neue Punktzahl werden im Audit-Protokoll erfasst, Digitalzentrum, studierende Person, Prorektoren und Rektor werden benachrichtigt. Ist sie aus, sieht niemand die Schaltfläche; frühere Korrekturen bleiben erhalten.",
        ),
    },
    "registrar.records_correction": {
        "%(cell)s: %(old)s → %(new)s. Dəyişdirən: %(actor)s. Səbəb: %(reason)s": (
            "%(cell)s: %(old)s → %(new)s. Changed by: %(actor)s. Reason: %(reason)s",
            "%(cell)s: %(old)s → %(new)s. Изменил(а): %(actor)s. Причина: %(reason)s",
            "%(cell)s: %(old)s → %(new)s. Değiştiren: %(actor)s. Neden: %(reason)s",
            "%(cell)s: %(old)s → %(new)s. Geändert von: %(actor)s. Grund: %(reason)s",
        ),
        "%(subject)s — %(cell)s: %(old)s → %(new)s. Dəyişdirən: %(actor)s. Səbəb: %(reason)s": (
            "%(subject)s — %(cell)s: %(old)s → %(new)s. Changed by: %(actor)s. Reason: %(reason)s",
            "%(subject)s — %(cell)s: %(old)s → %(new)s. Изменил(а): %(actor)s. Причина: %(reason)s",
            "%(subject)s — %(cell)s: %(old)s → %(new)s. Değiştiren: %(actor)s. Neden: %(reason)s",
            "%(subject)s – %(cell)s: %(old)s → %(new)s. Geändert von: %(actor)s. Grund: %(reason)s",
        ),
        "25% təkrar imtahan balı": (
            "25% retake exam score",
            "Балл повторного экзамена 25%",
            "%25 tekrar sınavı puanı",
            "Punkte der 25-%-Wiederholungsprüfung",
        ),
        "Balı yalnız RİM rəhbəri düzəldə bilər.": (
            "Only the head of the digital centre can correct the score.",
            "Исправить балл может только руководитель ЦЦР.",
            "Puanı yalnızca RİM başkanı düzeltebilir.",
            "Nur die Leitung des Digitalzentrums kann die Punktzahl korrigieren.",
        ),
        "Balın düzəldilməsi «Sistem tənzimləmələri»ndə söndürülüb.": (
            "Score correction is switched off in “System settings”.",
            "Исправление баллов отключено в «Системных настройках».",
            "Puan düzeltme «Sistem ayarları»nda kapatılmış.",
            "Die Punktekorrektur ist in den „Systemeinstellungen“ ausgeschaltet.",
        ),
        "Balınız dəyişdirildi: %(subject)s": (
            "Your score was changed: %(subject)s",
            "Ваш балл изменён: %(subject)s",
            "Puanınız değiştirildi: %(subject)s",
            "Ihre Punktzahl wurde geändert: %(subject)s",
        ),
        "Bu fəndən 25% təkrar imtahan balı yoxdur.": (
            "There is no 25% retake score for this subject.",
            "По этому предмету нет балла повторного экзамена 25%.",
            "Bu dersten %25 tekrar sınavı puanı yok.",
            "Für dieses Fach gibt es keine Punkte einer 25-%-Wiederholungsprüfung.",
        ),
        "Giriş balı": ("Entry score", "Входной балл", "Giriş puanı", "Vorleistungspunkte"),
        "Giriş balı 0 ilə %(max)s arasında tam ədəd olmalıdır.": (
            "The entry score must be a whole number from 0 to %(max)s.",
            "Входной балл должен быть целым числом от 0 до %(max)s.",
            "Giriş puanı 0 ile %(max)s arasında tam sayı olmalıdır.",
            "Die Vorleistungspunkte müssen eine ganze Zahl von 0 bis %(max)s sein.",
        ),
        "Kollokvium balları birlikdə %(points)s-dir — giriş balı ondan az ola bilməz.": (
            "The colloquium scores add up to %(points)s — the entry score cannot be lower.",
            "Баллы коллоквиумов в сумме составляют %(points)s — входной балл не может быть меньше.",
            "Kolokyum puanlarının toplamı %(points)s — giriş puanı bundan az olamaz.",
            "Die Kolloquiumspunkte ergeben zusammen %(points)s — die Vorleistung darf nicht niedriger sein.",
        ),
        "Giriş balı yazılmadı — səhifəni yeniləyib yenidən yoxlayın.": (
            "The entry score was not saved — reload the page and check again.",
            "Входной балл не записан — обновите страницу и проверьте снова.",
            "Giriş puanı kaydedilmedi — sayfayı yenileyip tekrar kontrol edin.",
            "Die Vorleistungspunkte wurden nicht gespeichert — laden Sie die Seite neu und prüfen Sie erneut.",
        ),
        "Bu fənnin giriş balı jurnaldakı ballardan yığılır — düzəlişi jurnalda edin.": (
            "The entry score of this subject comes from the journal marks — make the correction in the journal.",
            "Входной балл по этому предмету складывается из оценок журнала — внесите исправление в журнале.",
            "Bu dersin giriş puanı yoklama defterindeki puanlardan oluşur — düzeltmeyi defterde yapın.",
            "Die Vorleistungspunkte dieses Fachs ergeben sich aus dem Journal — korrigieren Sie sie dort.",
        ),
        "Naməlum bal xanası.": (
            "Unknown score cell.",
            "Неизвестное поле балла.",
            "Bilinmeyen puan alanı.",
            "Unbekanntes Punktefeld.",
        ),
        "Qeyd tapılmadı.": ("Record not found.", "Запись не найдена.", "Kayıt bulunamadı.", "Eintrag nicht gefunden."),
        "Səbəbi yazın — ən azı %(n)s simvol. Səbəbsiz bal dəyişmir.": (
            "Enter a reason of at least %(n)s characters. Scores do not change without a reason.",
            "Укажите причину — не менее %(n)s символов. Без причины балл не меняется.",
            "Nedeni yazın — en az %(n)s karakter. Nedensiz puan değişmez.",
            "Geben Sie einen Grund mit mindestens %(n)s Zeichen an. Ohne Grund wird nichts geändert.",
        ),
        "Tələbənin balı dəyişdirildi: %(student)s": (
            "A student's score was changed: %(student)s",
            "Балл студента изменён: %(student)s",
            "Öğrencinin puanı değiştirildi: %(student)s",
            "Punktzahl geändert: %(student)s",
        ),
        "Yeni bal indiki balla eynidir — heç nə dəyişmədi.": (
            "The new score equals the current one — nothing changed.",
            "Новый балл совпадает с текущим — ничего не изменено.",
            "Yeni puan mevcut puanla aynı — hiçbir şey değişmedi.",
            "Die neue Punktzahl entspricht der aktuellen – nichts geändert.",
        ),
        "Yeni balı yazın.": (
            "Enter the new score.",
            "Введите новый балл.",
            "Yeni puanı yazın.",
            "Geben Sie die neue Punktzahl ein.",
        ),
        "İmtahan balı": ("Exam score", "Экзаменационный балл", "Sınav puanı", "Prüfungspunkte"),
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
