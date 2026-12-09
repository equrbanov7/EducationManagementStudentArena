#!/usr/bin/env python3
"""EMSArena i18n — 2026-12-09: bal ekranında «Təkrar imtahan (25%)» + apellyasiyası sütunları və tələbə «İmtahan şansı»
dialoqu (adına klik; 25 % yalnız final, yenidən imtahan şansı midterm + final). ``django`` kataloquna beş dildə
əlavə edir; AZ msgstr = msgid. İdempotent.
İstifadə:  python scripts/i18n_add_retake25_column_2026_12_09.py
"""

import os
import subprocess

import polib

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ("az", "en", "ru", "tr", "de")
_R = "registrar.exam_score_retake"
_C = "accounts.exam_score_chance"
_T = "registrar.retake"
_X = "accounts.exam_chance"

#: (kontekst, msgid) → (en, ru, tr, de)
STRINGS = {
    (
        "upload.security.error",
        "Makros (VBA) olan ofis faylı qəbul edilmir — sənədi makrossuz (.docx və ya PDF) saxlayıb yükləyin.",
    ): (
        "Office files with macros (VBA) are not accepted — save the document without macros (.docx or PDF) and upload it.",
        "Офисные файлы с макросами (VBA) не принимаются — сохраните документ без макросов (.docx или PDF) и загрузите.",
        "Makro (VBA) içeren ofis dosyaları kabul edilmez — belgeyi makrosuz (.docx veya PDF) kaydedip yükleyin.",
        "Office-Dateien mit Makros (VBA) werden nicht angenommen — Dokument ohne Makros (.docx oder PDF) speichern und hochladen.",
    ),
    (
        "accounts.exam_score_chance",
        "Bu şans az öncə verilib — təkrar göndəriş yeni cəhd yaratmadı.",
    ): (
        "This chance was just granted — the repeated submission did not create a new attempt.",
        "Этот шанс только что предоставлен — повторная отправка не создала новую попытку.",
        "Bu hak az önce verildi — tekrar gönderim yeni bir deneme oluşturmadı.",
        "Diese Chance wurde soeben gewährt — die wiederholte Übermittlung hat keinen neuen Versuch erzeugt.",
    ),
    (
        "registrar.exam_score_entry",
        "Bu tələbənin balı səhifə açılandan sonra başqası tərəfindən dəyişdirilib — səhifəni yeniləyin.",
    ): (
        "This student's score was changed by someone else after the page was opened — reload the page.",
        "Балл этого студента изменён другим пользователем после открытия страницы — обновите страницу.",
        "Bu öğrencinin puanı sayfa açıldıktan sonra başka biri tarafından değiştirildi — sayfayı yenileyin.",
        "Die Punktzahl dieses Studierenden wurde nach dem Öffnen der Seite von jemand anderem geändert — Seite neu laden.",
    ),
    (_R, "Əvvəlcə yekun imtahanın nəticəsi yazılmalıdır — sonra 25% təkrar imtahan xanası açılır."): (
        "The final exam result must be entered first — then the 25% retake cell opens.",
        "Сначала должен быть внесён результат итогового экзамена — затем откроется ячейка пересдачи 25%.",
        "Önce final sınavının sonucu girilmelidir — ardından %25 tekrar sınav hücresi açılır.",
        "Zuerst muss das Ergebnis der Abschlussprüfung eingetragen werden — dann öffnet sich die 25%-Wiederholungszelle.",
    ),
    (_R, "Tələbəyə 25% təkrar imtahan şansı verilməyib — xana şans verildikdən sonra açılır."): (
        "The student has not been granted a 25% retake chance — the cell opens once it is granted.",
        "Студенту не предоставлен шанс пересдачи 25% — ячейка откроется после его предоставления.",
        "Öğrenciye %25 tekrar sınav hakkı verilmedi — hücre hak verildikten sonra açılır.",
        "Dem Studierenden wurde keine 25%-Wiederholungschance gewährt — die Zelle öffnet sich danach.",
    ),
    (_R, "Tələbənin yeni 25% müraciətinə hələ imtahan şansı verilməyib."): (
        "The student's new 25% application has not been granted an exam chance yet.",
        "По новой заявке студента на 25% шанс экзамена ещё не предоставлен.",
        "Öğrencinin yeni %25 başvurusuna henüz sınav hakkı verilmedi.",
        "Für den neuen 25%-Antrag wurde noch keine Prüfungschance gewährt.",
    ),
    (
        _R,
        "Test imtahanı — təkrar imtahanın balı onlayn cəhddən avtomatik gəlir (düzəliş yalnız RİM təqdimatı ilə).",
    ): (
        "Test exam — the retake score comes automatically from the online attempt (corrections only via a RİM submission).",
        "Тестовый экзамен — балл пересдачи поступает автоматически из онлайн-попытки (исправление только через представление РИМ).",
        "Test sınavı — tekrar sınav puanı çevrimiçi denemeden otomatik gelir (düzeltme yalnızca RİM başvurusuyla).",
        "Testprüfung — die Wiederholungspunktzahl kommt automatisch aus dem Online-Versuch (Korrektur nur per RİM-Antrag).",
    ),
    (
        _R,
        "Təkrar imtahanın apellyasiya balı var — dəyişikliyi «Təkrar imtahan apellyasiyası» xanasında edin.",
    ): (
        "The retake already has an appeal score — make the change in the «Retake appeal» cell.",
        "У пересдачи есть балл апелляции — вносите изменение в ячейке «Апелляция пересдачи».",
        "Tekrar sınavın itiraz puanı var — değişikliği «Tekrar sınav itirazı» hücresinde yapın.",
        "Die Wiederholung hat bereits eine Einspruchspunktzahl — ändern Sie sie in der Zelle «Einspruch Wiederholung».",
    ),
    (
        _R,
        "Təkrar imtahanın balı təsdiqlənib — dəyişiklik yalnız apellyasiya və ya RİM təqdimatı ilə mümkündür.",
    ): (
        "The retake score is confirmed — it can only be changed by an appeal or a RİM submission.",
        "Балл пересдачи подтверждён — изменить можно только апелляцией или представлением РИМ.",
        "Tekrar sınav puanı onaylandı — yalnızca itiraz veya RİM başvurusuyla değiştirilebilir.",
        "Die Wiederholungspunktzahl ist bestätigt — Änderung nur per Einspruch oder RİM-Antrag.",
    ),
    (_R, "Əvvəlcə təkrar imtahanın balı yazılmalıdır — apellyasiya ondan sonra yazılır."): (
        "The retake score must be entered first — the appeal comes after it.",
        "Сначала должен быть внесён балл пересдачи — апелляция вносится после него.",
        "Önce tekrar sınav puanı girilmelidir — itiraz ondan sonra girilir.",
        "Zuerst muss die Wiederholungspunktzahl eingetragen werden — der Einspruch folgt danach.",
    ),
    (_R, "Təkrar imtahanın apellyasiya balını yalnız RİM rəhbəri və İmtahan Mərkəzi yazır."): (
        "Only the RİM head and the Exam Center enter the retake appeal score.",
        "Балл апелляции пересдачи вносят только руководитель РИМ и Экзаменационный центр.",
        "Tekrar sınav itiraz puanını yalnızca RİM başkanı ve Sınav Merkezi girer.",
        "Die Einspruchspunktzahl der Wiederholung tragen nur die RİM-Leitung und das Prüfungszentrum ein.",
    ),
    (_R, "Təkrar imtahan apellyasiyası"): (
        "Retake appeal",
        "Апелляция пересдачи",
        "Tekrar sınav itirazı",
        "Einspruch Wiederholung",
    ),
    (_R, "Təkrar imtahan (25%)"): ("Retake (25%)", "Пересдача (25%)", "Tekrar sınav (%25)", "Wiederholung (25%)"),
    (_R, "25% təkrar imtahan yalnız yekun (final) imtahana aiddir — midterm üçün yazılmır."): (
        "The 25% retake applies only to the final exam — it is not entered for the midterm.",
        "Пересдача 25% относится только к итоговому экзамену — для мидтерма не вносится.",
        "%25 tekrar sınav yalnızca final sınavı içindir — ara sınav için girilmez.",
        "Die 25%-Wiederholung gilt nur für die Abschlussprüfung — für den Midterm wird sie nicht eingetragen.",
    ),
    (_R, "Bal rəqəm olmalıdır."): (
        "The score must be a number.",
        "Балл должен быть числом.",
        "Puan bir sayı olmalıdır.",
        "Die Punktzahl muss eine Zahl sein.",
    ),
    (_R, "Bal tam ədəd olmalıdır."): (
        "The score must be a whole number.",
        "Балл должен быть целым числом.",
        "Puan tam sayı olmalıdır.",
        "Die Punktzahl muss eine ganze Zahl sein.",
    ),
    (_R, "Bal 0 ilə %(max)s arasında olmalıdır."): (
        "The score must be between 0 and %(max)s.",
        "Балл должен быть от 0 до %(max)s.",
        "Puan 0 ile %(max)s arasında olmalıdır.",
        "Die Punktzahl muss zwischen 0 und %(max)s liegen.",
    ),
    (_R, "Tələbə bu jurnalda tapılmadı."): (
        "The student was not found in this journal.",
        "Студент не найден в этом журнале.",
        "Öğrenci bu yoklama defterinde bulunamadı.",
        "Der Studierende wurde in diesem Journal nicht gefunden.",
    ),
    (_R, "İmtahan balının daxil edilməsi — təkrar imtahan apellyasiyası"): (
        "Exam score entry — retake appeal",
        "Ввод экзаменационных баллов — апелляция пересдачи",
        "Sınav puanı girişi — tekrar sınav itirazı",
        "Prüfungsnoteneingabe — Einspruch Wiederholung",
    ),
    (_T, "Nəticə yalnız imtahan şansı verilmiş 25% müraciətinə yazılır."): (
        "A result is recorded only for a 25% application that has been granted an exam chance.",
        "Результат вносится только по заявке 25%, которой предоставлен шанс экзамена.",
        "Sonuç yalnızca sınav hakkı verilmiş %25 başvurusuna girilir.",
        "Ein Ergebnis wird nur für einen 25%-Antrag mit gewährter Prüfungschance eingetragen.",
    ),
    (_T, "apellyasiya ilə"): ("after appeal", "по апелляции", "itirazla", "nach Einspruch"),
    (_T, "Yenidən imtahan şansı"): ("Re-exam chance", "Шанс пересдачи", "Yeniden sınav hakkı", "Wiederholungschance"),
    (_C, "25% təkrar imtahan yalnız yekun (final) imtahana aiddir — midterm üçün verilmir."): (
        "The 25% retake applies only to the final exam — it is not granted for the midterm.",
        "Пересдача 25% относится только к итоговому экзамену — для мидтерма не предоставляется.",
        "%25 tekrar sınav yalnızca final sınavı içindir — ara sınav için verilmez.",
        "Die 25%-Wiederholung gilt nur für die Abschlussprüfung — für den Midterm wird sie nicht gewährt.",
    ),
    (_C, "Bu əməliyyat üçün icazəniz yoxdur."): (
        "You do not have permission for this action.",
        "У вас нет прав на это действие.",
        "Bu işlem için yetkiniz yok.",
        "Sie haben keine Berechtigung für diese Aktion.",
    ),
    (_C, "İmtahan komponenti düzgün deyil."): (
        "Invalid exam component.",
        "Неверный компонент экзамена.",
        "Geçersiz sınav bileşeni.",
        "Ungültige Prüfungskomponente.",
    ),
    (_C, "Fənn jurnalı tapılmadı."): (
        "The course journal was not found.",
        "Журнал предмета не найден.",
        "Ders defteri bulunamadı.",
        "Das Fachjournal wurde nicht gefunden.",
    ),
    (_C, "Tələbə tapılmadı."): (
        "Student not found.",
        "Студент не найден.",
        "Öğrenci bulunamadı.",
        "Studierender nicht gefunden.",
    ),
    (_C, "Tələbə bu jurnalda tapılmadı."): (
        "The student was not found in this journal.",
        "Студент не найден в этом журнале.",
        "Öğrenci bu yoklama defterinde bulunamadı.",
        "Der Studierende wurde in diesem Journal nicht gefunden.",
    ),
    (
        _C,
        "Bu fənn üzrə ödənişi təsdiqlənmiş və buraxılmış 25% müraciəti yoxdur — 25% şansı verilə bilməz.",
    ): (
        "There is no paid-and-admitted 25% application for this subject — a 25% chance cannot be granted.",
        "По этому предмету нет оплаченной и допущенной заявки 25% — шанс 25% предоставить нельзя.",
        "Bu ders için ödemesi onaylanmış ve kabul edilmiş %25 başvurusu yok — %25 hakkı verilemez.",
        "Für dieses Fach gibt es keinen bezahlten und zugelassenen 25%-Antrag — keine 25%-Chance möglich.",
    ),
    (_C, "Şans vermək üçün qərar səlahiyyətiniz yoxdur."): (
        "You do not have the decision right to grant a chance.",
        "У вас нет полномочий предоставлять шанс.",
        "Hak vermek için karar yetkiniz yok.",
        "Sie haben keine Entscheidungsbefugnis, eine Chance zu gewähren.",
    ),
    (_C, "Şansın səbəbini seçin."): (
        "Choose the reason for the chance.",
        "Выберите причину шанса.",
        "Hakkın gerekçesini seçin.",
        "Wählen Sie den Grund für die Chance.",
    ),
    (_C, "Bu fənnin həmin komponentə aid imtahanını seçin."): (
        "Choose this subject's exam for that component.",
        "Выберите экзамен этого предмета для данного компонента.",
        "Bu dersin o bileşene ait sınavını seçin.",
        "Wählen Sie die Prüfung dieses Fachs für diese Komponente.",
    ),
    (_C, "25% təkrar imtahan şansı verildi — «Təkrar imtahan (25%)» xanası açıldı."): (
        "25% retake chance granted — the «Retake (25%)» cell is now open.",
        "Шанс пересдачи 25% предоставлен — ячейка «Пересдача (25%)» открыта.",
        "%25 tekrar sınav hakkı verildi — «Tekrar sınav (%25)» hücresi açıldı.",
        "25%-Wiederholungschance gewährt — die Zelle «Wiederholung (25%)» ist geöffnet.",
    ),
    (_C, "Yenidən imtahan şansı verildi (+%(n)s cəhd)."): (
        "Re-exam chance granted (+%(n)s attempt).",
        "Шанс пересдачи предоставлен (+%(n)s попытка).",
        "Yeniden sınav hakkı verildi (+%(n)s deneme).",
        "Wiederholungschance gewährt (+%(n)s Versuch).",
    ),
    (_R, "Təkrar imtahan xanasında bal 0 ilə maksimum arasında tam ədəd olmalıdır."): (
        "The retake cell must hold a whole number between 0 and the maximum.",
        "В ячейке пересдачи должен быть целый балл от 0 до максимума.",
        "Tekrar sınav hücresinde puan 0 ile maksimum arasında tam sayı olmalıdır.",
        "Die Wiederholungszelle muss eine ganze Zahl zwischen 0 und dem Maximum enthalten.",
    ),
    (_R, "təkrar imtahan (25%) dəyişikliyi"): (
        "retake (25%) change",
        "изменение пересдачи (25%)",
        "tekrar sınav (%25) değişikliği",
        "Änderung Wiederholung (25%)",
    ),
    (_R, "onlayn"): ("online", "онлайн", "çevrimiçi", "online"),
    (_R, "sənəd"): ("document", "документ", "belge", "Dokument"),
    (_R, "İmtahan şansı"): ("Exam chance", "Шанс экзамена", "Sınav hakkı", "Prüfungschance"),
    (
        _R,
        "Yenidən imtahan şansı (midterm və final) və ya 25% təkrar imtahan (yalnız final). "
        "Əsas sənəd hər səbəbdə məcburidir.",
    ): (
        "Re-exam chance (midterm and final) or 25% retake (final only). A supporting document is mandatory for every reason.",
        "Шанс пересдачи (мидтерм и итоговый) или пересдача 25% (только итоговый). Документ обязателен при любой причине.",
        "Yeniden sınav hakkı (ara sınav ve final) veya %25 tekrar sınav (yalnızca final). Her gerekçede belge zorunludur.",
        "Wiederholungschance (Midterm und Abschluss) oder 25%-Wiederholung (nur Abschluss). Ein Nachweis ist bei jedem Grund Pflicht.",
    ),
    (_R, "Məlumat yüklənmədi — bağlantını yoxlayıb yenidən cəhd edin."): (
        "Data did not load — check the connection and try again.",
        "Данные не загрузились — проверьте соединение и повторите.",
        "Veriler yüklenmedi — bağlantıyı kontrol edip tekrar deneyin.",
        "Daten wurden nicht geladen — Verbindung prüfen und erneut versuchen.",
    ),
    (_R, "İmtahanı seçin."): ("Choose the exam.", "Выберите экзамен.", "Sınavı seçin.", "Wählen Sie die Prüfung."),
    (_R, "Şansın səbəbini seçin."): (
        "Choose the reason for the chance.",
        "Выберите причину шанса.",
        "Hakkın gerekçesini seçin.",
        "Wählen Sie den Grund für die Chance.",
    ),
    (_R, "Əsas sənədi (əmr / sərəncam / ərizə) yükləyin — sənədsiz şans verilmir."): (
        "Upload the supporting document (order / directive / application) — no chance is granted without it.",
        "Загрузите документ-основание (приказ / распоряжение / заявление) — без него шанс не предоставляется.",
        "Dayanak belgesini (emir / yönerge / dilekçe) yükleyin — belgesiz hak verilmez.",
        "Laden Sie den Nachweis (Anordnung / Verfügung / Antrag) hoch — ohne ihn keine Chance.",
    ),
    (_R, "Bu səbəb üçün qeyd məcburidir (ən azı __N__ simvol)."): (
        "A note is required for this reason (at least __N__ characters).",
        "Для этой причины примечание обязательно (не менее __N__ символов).",
        "Bu gerekçe için not zorunludur (en az __N__ karakter).",
        "Für diesen Grund ist eine Notiz Pflicht (mindestens __N__ Zeichen).",
    ),
    (_R, "Əmr / sərəncam nömrəsi və tarixi məcburidir."): (
        "The order / directive number and date are required.",
        "Номер и дата приказа / распоряжения обязательны.",
        "Emir / yönerge numarası ve tarihi zorunludur.",
        "Nummer und Datum der Anordnung / Verfügung sind Pflicht.",
    ),
    (
        _R,
        "Bu fənn üzrə bu komponentin imtahanı tapılmadı — əvvəlcə İmtahan Mərkəzində imtahan yaradın.",
    ): (
        "No exam for this component of the subject was found — create one in the Exam Center first.",
        "Экзамен этого компонента по предмету не найден — сначала создайте его в Экзаменационном центре.",
        "Bu dersin bu bileşene ait sınavı bulunamadı — önce Sınav Merkezinde sınav oluşturun.",
        "Für diese Komponente des Fachs wurde keine Prüfung gefunden — zuerst im Prüfungszentrum anlegen.",
    ),
    (_R, "«Digər» seçildikdə səbəbi yazmaq məcburidir (ən azı __N__ simvol)."): (
        "When «Other» is chosen, the reason must be written (at least __N__ characters).",
        "При выборе «Другое» причину нужно написать (не менее __N__ символов).",
        "«Diğer» seçildiğinde gerekçe yazılmalıdır (en az __N__ karakter).",
        "Bei «Sonstiges» muss der Grund angegeben werden (mindestens __N__ Zeichen).",
    ),
    (_R, "Qeyd"): ("Note", "Примечание", "Not", "Notiz"),
    (_R, "Səbəbi yazın"): ("Write the reason", "Укажите причину", "Gerekçeyi yazın", "Grund angeben"),
    (_R, "Hələ şans verilməyib."): (
        "No chance has been granted yet.",
        "Шанс ещё не предоставлялся.",
        "Henüz hak verilmedi.",
        "Noch keine Chance gewährt.",
    ),
    (_R, "verən"): ("granted by", "предоставил", "veren", "gewährt von"),
    (_R, "«Təkrar imtahan (25%)» xanası açıqdır."): (
        "The «Retake (25%)» cell is open.",
        "Ячейка «Пересдача (25%)» открыта.",
        "«Tekrar sınav (%25)» hücresi açık.",
        "Die Zelle «Wiederholung (25%)» ist geöffnet.",
    ),
    (_R, "Verilmiş şanslar"): ("Chances granted", "Предоставленные шансы", "Verilen haklar", "Gewährte Chancen"),
    (
        _R,
        "Verilmiş şans rəsmi qeyddir və geri alınmır (25% müraciətinin cəhdi yalnız müraciətin rəsmi bağlanması ilə "
        "geri alınır). Şans heç bir balı silmir və dəyişmir.",
    ): (
        "A granted chance is an official record and is not revoked (a 25% attempt is withdrawn only when the "
        "application is officially closed). A chance never deletes or changes any score.",
        "Предоставленный шанс — официальная запись и не отзывается (попытка 25% отзывается только при официальном "
        "закрытии заявки). Шанс не удаляет и не меняет баллы.",
        "Verilen hak resmi kayıttır ve geri alınmaz (%25 denemesi yalnızca başvurunun resmi kapanışıyla geri alınır). "
        "Hak hiçbir puanı silmez veya değiştirmez.",
        "Eine gewährte Chance ist ein offizieller Eintrag und wird nicht widerrufen (ein 25%-Versuch nur bei "
        "offiziellem Abschluss des Antrags). Eine Chance löscht oder ändert keine Punktzahl.",
    ),
    (_R, "Səbəb"): ("Reason", "Причина", "Gerekçe", "Grund"),
    (_R, "Midterm imtahanı"): ("Midterm exam", "Мидтерм-экзамен", "Ara sınav", "Midterm-Prüfung"),
    (_R, "Yekun (final) imtahan"): ("Final exam", "Итоговый экзамен", "Final sınavı", "Abschlussprüfung"),
    (_R, "İmtahan"): ("Exam", "Экзамен", "Sınav", "Prüfung"),
    (_R, "Əmr / sərəncam №"): (
        "Order / directive no.",
        "№ приказа / распоряжения",
        "Emir / yönerge no.",
        "Anordnung / Verfügung Nr.",
    ),
    (_R, "Əmrin tarixi"): ("Order date", "Дата приказа", "Emir tarihi", "Datum der Anordnung"),
    (_R, "Əsas sənəd (PDF / Word / şəkil, 10 MB)"): (
        "Supporting document (PDF / Word / image, 10 MB)",
        "Документ-основание (PDF / Word / изображение, 10 МБ)",
        "Dayanak belgesi (PDF / Word / görsel, 10 MB)",
        "Nachweis (PDF / Word / Bild, 10 MB)",
    ),
    (_R, "Şansı ver"): ("Grant the chance", "Предоставить шанс", "Hakkı ver", "Chance gewähren"),
    (
        _X,
        "Əmr / sərəncam, ərizə və ya qərarın surəti — PDF, Word, JPG və ya PNG, ən çox 10 MB. "
        "Sənədsiz cəhd hüququ verilmir.",
    ): (
        "Copy of the order / directive, application or decision — PDF, Word, JPG or PNG, up to 10 MB. "
        "No attempt is granted without a document.",
        "Копия приказа / распоряжения, заявления или решения — PDF, Word, JPG или PNG, до 10 МБ. "
        "Без документа попытка не предоставляется.",
        "Emir / yönerge, dilekçe veya karar kopyası — PDF, Word, JPG veya PNG, en fazla 10 MB. Belgesiz deneme hakkı verilmez.",
        "Kopie der Anordnung / Verfügung, des Antrags oder der Entscheidung — PDF, Word, JPG oder PNG, max. 10 MB. "
        "Ohne Dokument wird kein Versuch gewährt.",
    ),
}


#: Şablonda ``{% trans %}`` ilə işlənən, ``%`` olan mətnlər — Django onları ``%%`` ilə axtarır (python-format).
#: «Təkrar imtahan (25%)» Python-da da işlənir — hər iki forma yazılır.
TEMPLATE_PERCENT = {
    (_R, "Təkrar imtahan (25%)"): True,
    (_R, "təkrar imtahan (25%) dəyişikliyi"): False,
    (_R, "«Təkrar imtahan (25%)» xanası açıqdır."): False,
    (
        _R,
        "Yenidən imtahan şansı (midterm və final) və ya 25% təkrar imtahan (yalnız final). "
        "Əsas sənəd hər səbəbdə məcburidir.",
    ): False,
    (
        _R,
        "Verilmiş şans rəsmi qeyddir və geri alınmır (25% müraciətinin cəhdi yalnız müraciətin rəsmi bağlanması ilə "
        "geri alınır). Şans heç bir balı silmir və dəyişmir.",
    ): False,
}


def _entries():
    """``(ctx, msgid, translations, python_format)`` — şablon faizləri ``%%`` formasında."""
    for (ctx, msgid), values in STRINGS.items():
        keep_plain = TEMPLATE_PERCENT.get((ctx, msgid), True)
        if keep_plain:
            yield ctx, msgid, values, "%(" in msgid
        if (ctx, msgid) in TEMPLATE_PERCENT:
            yield ctx, msgid.replace("%", "%%"), tuple(v.replace("%", "%%") for v in values), True


def main():
    """Yalnız yeni qeydləri faylın SONUNA yazır — mövcud kataloq yenidən formatlanmır (kiçik diff)."""
    for lang in LOCALES:
        path = os.path.join(BASE, "locale", lang, "LC_MESSAGES", "django.po")
        existing = {(e.msgctxt, e.msgid) for e in polib.pofile(path)}
        chunks = []
        for ctx, msgid, (en, ru, tr, de), python_format in _entries():
            if (ctx, msgid) in existing:
                continue
            msgstr = {"az": msgid, "en": en, "ru": ru, "tr": tr, "de": de}[lang]
            flags = ["python-format"] if python_format else []
            entry = polib.POEntry(msgctxt=ctx, msgid=msgid, msgstr=msgstr, flags=flags)
            chunks.append(entry.__unicode__(wrapwidth=0))
        if chunks:
            with open(path, "a", encoding="utf-8") as handle:
                handle.write("\n" + "\n".join(chunks))
        subprocess.check_call(["msgfmt", "-o", path[:-3] + ".mo", path])
        print(f"django/{lang}: +{len(chunks)}")


if __name__ == "__main__":
    main()
