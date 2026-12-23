#!/usr/bin/env python3
"""«Təkrar imtahan (25%)» imtahan növü (sahib 2026-12-22): sehrbaz, siyahı, giriş səbəbləri.

Yeni msgid-lər 5 kataloqa (az/en/ru/tr/de) əlavə olunur; təkrar işlətmək təhlükəsizdir. Şablondakı ``%`` işarəsi
Django-da ``%%`` kimi axtarılır — msgid də, tərcümə də ``%%`` ilə yazılır.
"""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

_KIND = ("Resit exam (25%)", "Повторный экзамен (25%)", "Telafi sınavı (%25)", "Wiederholungsprüfung (25 %)")

ENTRIES = {
    # 2026-12-23: «Dəyərləndirilmiş nəticələr» və «Apellyasiyalar» — tədris ili / semestr süzgəcləri.
    "accounts.review_results": {
        "Tədris ili": ("Academic year", "Учебный год", "Akademik yıl", "Studienjahr"),
        "Bütün illər": ("All years", "Все годы", "Tüm yıllar", "Alle Jahre"),
        "Semestr": ("Semester", "Семестр", "Dönem", "Semester"),
        "Bütün semestrlər": ("All semesters", "Все семестры", "Tüm dönemler", "Alle Semester"),
    },
    # 2026-12-23: «İmtahan şansı» dialoqunda sənəd könüllüdür.
    "registrar.exam_score_retake": {
        "Yenidən imtahan şansı (midterm və final) və ya 25%% təkrar imtahan (yalnız final). Əsas sənəd istəyə "
        "bağlıdır.": (
            "A new exam chance (midterm and final) or a 25%% resit exam (final only). A supporting document is optional.",
            "Новая попытка экзамена (мидтерм и финал) или повторный экзамен 25%% (только финал). Документ-основание "
            "необязателен.",
            "Yeniden sınav hakkı (ara sınav ve final) veya %%25 telafi sınavı (yalnızca final). Dayanak belge isteğe "
            "bağlıdır.",
            "Erneute Prüfungschance (Midterm und Final) oder 25%%-Wiederholungsprüfung (nur Final). Ein Nachweis ist "
            "optional.",
        ),
    },
    "accounts.exam_chance": {
        "%(n)s tələbəyə 25%% icazəsi verildi. İndi «Təkrar imtahan (25%%)» imtahanı yaradanda onları seçə bilərsiniz.": (
            "The 25%% permission was given to %(n)s student(s). You can now select them when creating a “Resit exam (25%%)”.",
            "Разрешение на 25%% выдано студентам: %(n)s. Теперь их можно выбрать при создании экзамена «Повторный экзамен (25%%)».",
            "%(n)s öğrenciye %%25 izni verildi. Artık «Telafi sınavı (%%25)» oluştururken onları seçebilirsiniz.",
            "Die 25%%-Erlaubnis wurde %(n)s Studierenden erteilt. Sie können sie nun beim Anlegen einer „Wiederholungsprüfung (25%%)“ auswählen.",
        ),
        "25%% icazəsi artıq var": (
            "Already has the 25%% permission",
            "Разрешение на 25%% уже есть",
            "%%25 izni zaten var",
            "25%%-Erlaubnis bereits vorhanden",
        ),
        "25%% icazəsi var": (
            "Has the 25%% permission",
            "Есть разрешение на 25%%",
            "%%25 izni var",
            "25%%-Erlaubnis vorhanden",
        ),
        "Tələbələrə yalnız 25%% icazəsi verilir. Sonra «Təkrar imtahan (25%%)» növündə imtahan yaradıb onları siyahıdan seçirsiniz — PIN onda yaranır.": (
            "Students only get the 25%% permission now. Then create an exam of the type “Resit exam (25%%)” and select them from the list — the PIN is created at that point.",
            "Сейчас студентам выдаётся только разрешение на 25%%. Затем создайте экзамен типа «Повторный экзамен (25%%)» и выберите их из списка — PIN создаётся в этот момент.",
            "Öğrencilere şimdi yalnızca %%25 izni verilir. Sonra «Telafi sınavı (%%25)» türünde sınav oluşturup onları listeden seçersiniz — PIN o anda oluşur.",
            "Die Studierenden erhalten jetzt nur die 25%%-Erlaubnis. Legen Sie danach eine Prüfung der Art „Wiederholungsprüfung (25%%)“ an und wählen Sie sie aus der Liste — die PIN entsteht dann.",
        ),
        "«%(exam)s» 25%% təkrar imtahandır — əvvəlcə 25%% səbəbi ilə şans verin: %(names)s.": (
            "“%(exam)s” is a 25%% resit exam — first give a chance with the 25%% reason: %(names)s.",
            "«%(exam)s» — повторный экзамен 25%%: сначала дайте попытку с причиной 25%%: %(names)s.",
            "«%(exam)s» %%25 telafi sınavıdır — önce %%25 gerekçesiyle hak verin: %(names)s.",
            "„%(exam)s“ ist eine 25%%-Wiederholungsprüfung — geben Sie zuerst eine Chance mit dem Grund 25%%: %(names)s.",
        ),
        "İmtahan sonra yaradılacaq — indi yalnız icazə": (
            "Exam will be created later — permission only for now",
            "Экзамен будет создан позже — сейчас только разрешение",
            "Sınav sonra oluşturulacak — şimdi yalnızca izin",
            "Prüfung wird später angelegt — jetzt nur die Erlaubnis",
        ),
        # 2026-12-23: tələbə siyahısı və «Şansı ver» pəncərəsi.
        "25% verilə bilənlər": ("Eligible for 25%", "Можно дать 25%", "%25 verilebilecekler", "25 % möglich"),
        "25% verilə bilər": ("25% possible", "Можно дать 25%", "%25 verilebilir", "25 % möglich"),
        "25%% verilə bilər": ("25%% possible", "Можно дать 25%%", "%%25 verilebilir", "25 %% möglich"),
        "25% yalnız finala aiddir": (
            "25% applies to the final only",
            "25% — только для финального экзамена",
            "%25 yalnızca final içindir",
            "25 % gilt nur für die Abschlussprüfung",
        ),
        "Ad, ata adı, istifadəçi adı və ya qrup…": (
            "Name, father's name, username or group…",
            "Имя, отчество, имя пользователя или группа…",
            "Ad, baba adı, kullanıcı adı veya grup…",
            "Name, Vatersname, Benutzername oder Gruppe…",
        ),
        "Bu imtahan seçilmiş fənnə aid deyil.": (
            "This exam does not belong to the selected subject.",
            "Этот экзамен не относится к выбранному предмету.",
            "Bu sınav seçilen derse ait değil.",
            "Diese Prüfung gehört nicht zum gewählten Fach.",
        ),
        "Bu imtahan üzrə 25%% artıq verilib": (
            "25%% has already been granted for this exam",
            "По этому экзамену 25%% уже предоставлено",
            "Bu sınav için %%25 zaten verildi",
            "Für diese Prüfung wurden 25 %% bereits gewährt",
        ),
        "Bu tələbə üçün «Şansı ver» pəncərəsini aç": (
            "Open the “Grant chance” window for this student",
            "Открыть окно «Дать попытку» для этого студента",
            "Bu öğrenci için «Hak ver» penceresini aç",
            "Fenster „Chance geben“ für diese Person öffnen",
        ),
        "Bu şans az öncə verilib — təkrar göndəriş yeni cəhd yaratmadı.": (
            "This chance was granted a moment ago — the repeated submission did not create a new attempt.",
            "Эта попытка только что предоставлена — повторная отправка не создала новую.",
            "Bu hak az önce verildi — tekrar gönderim yeni deneme oluşturmadı.",
            "Diese Chance wurde soeben gewährt — die erneute Übermittlung hat keinen neuen Versuch erzeugt.",
        ),
        "Final nəticələri": (
            "Final results",
            "Результаты финала",
            "Final sonuçları",
            "Ergebnisse der Abschlussprüfung",
        ),
        "Midterm nəticələri": ("Midterm results", "Результаты мидтерма", "Vize sonuçları", "Midterm-Ergebnisse"),
        "Fəndən kəsilməyib": (
            "Has not failed the subject",
            "Предмет не провален",
            "Dersten kalmadı",
            "Fach nicht durchgefallen",
        ),
        "Fənn": ("Subject", "Предмет", "Ders", "Fach"),
        "Hamısı": ("All", "Все", "Tümü", "Alle"),
        "Hamısını seç": ("Select all", "Выбрать всех", "Tümünü seç", "Alle auswählen"),
        "Keçib": ("Passed", "Сдал", "Geçti", "Bestanden"),
        "Kəsilib": ("Failed", "Не сдал", "Kaldı", "Durchgefallen"),
        "Kəsilib (q/b)": (
            "Failed (absences)",
            "Не допущен (пропуски)",
            "Kaldı (devamsızlık)",
            "Durchgefallen (Fehlzeiten)",
        ),
        "Kəsilənlər": ("Failed students", "Не сдавшие", "Kalanlar", "Durchgefallene"),
        "Nəticə": ("Result", "Результат", "Sonuç", "Ergebnis"),
        "Nəticə yoxdur": ("No result", "Нет результата", "Sonuç yok", "Kein Ergebnis"),
        "Qrupu, fənni və imtahan növünü seçin, tələbələri işarələyib «Şansı ver» düyməsini basın — şans bir neçə "
        "tələbəyə birdən verilir. 25%% təkrar imtahan yalnız final üçündür.": (
            "Choose the group, subject and exam type, tick the students and press “Grant chance” — it can be given to "
            "several students at once. The 25%% resit exam is for the final only.",
            "Выберите группу, предмет и вид экзамена, отметьте студентов и нажмите «Дать попытку» — её можно дать сразу "
            "нескольким студентам. Повторный экзамен 25%% — только для финала.",
            "Grubu, dersi ve sınav türünü seçin, öğrencileri işaretleyip «Hak ver» düğmesine basın — hak birden fazla "
            "öğrenciye aynı anda verilir. %%25 telafi sınavı yalnızca final içindir.",
            "Wählen Sie Gruppe, Fach und Prüfungsart, markieren Sie die Studierenden und klicken Sie auf „Chance geben“ — "
            "das geht für mehrere gleichzeitig. Die 25-%%-Wiederholungsprüfung gilt nur für die Abschlussprüfung.",
        ),
        "Seçilib": ("Selected", "Выбрано", "Seçildi", "Ausgewählt"),
        "Seçilmiş siyahıda olmayan uyğun tələbələr": (
            "Matching students not in the selected list",
            "Подходящие студенты вне выбранного списка",
            "Seçilen listede olmayan uygun öğrenciler",
            "Passende Studierende außerhalb der gewählten Liste",
        ),
        "Seçilmiş tələbə bu fənnin jurnalında yoxdur.": (
            "A selected student is not in this subject's journal.",
            "Выбранного студента нет в журнале этого предмета.",
            "Seçilen öğrenci bu dersin defterinde yok.",
            "Eine ausgewählte Person steht nicht im Journal dieses Fachs.",
        ),
        "Seçilmiş tələbələr": (
            "Selected students",
            "Выбранные студенты",
            "Seçilen öğrenciler",
            "Ausgewählte Studierende",
        ),
        "Seçilmiş tələbələrin heç birinə 25%% verilə bilməz — səbəbi adın yanında yazılıb.": (
            "25%% cannot be granted to any of the selected students — the reason is shown next to each name.",
            "Никому из выбранных студентов нельзя дать 25%% — причина указана рядом с именем.",
            "Seçilen öğrencilerin hiçbirine %%25 verilemez — nedeni adın yanında yazıyor.",
            "Keiner der ausgewählten Personen können 25 %% gewährt werden — der Grund steht neben dem Namen.",
        ),
        "Seçimi təmizlə": ("Clear selection", "Снять выбор", "Seçimi temizle", "Auswahl aufheben"),
        "Sətrə klikləyin — həmin tələbə işarələnir və «Şansı ver» pəncərəsi açılır.": (
            "Click a row — that student is ticked and the “Grant chance” window opens.",
            "Нажмите на строку — студент будет отмечен и откроется окно «Дать попытку».",
            "Satıra tıklayın — öğrenci işaretlenir ve «Hak ver» penceresi açılır.",
            "Klicken Sie auf eine Zeile — die Person wird markiert und das Fenster „Chance geben“ öffnet sich.",
        ),
        "Tələbənin jurnalı tapılmadı": (
            "No journal was found for the student",
            "Журнал студента не найден",
            "Öğrencinin defteri bulunamadı",
            "Kein Journal für diese Person gefunden",
        ),
        "Tələbənin qrupunu aç": (
            "Open the student's group",
            "Открыть группу студента",
            "Öğrencinin grubunu aç",
            "Gruppe der Person öffnen",
        ),
        "Yazılmayıb": ("Not entered", "Не внесено", "Girilmedi", "Nicht eingetragen"),
        "__N__ tələbədən __K__-nə veriləcək; qalanların səbəbi adın yanında yazılıb.": (
            "__K__ of __N__ students will get it; the reason for the others is shown next to the name.",
            "Получат __K__ из __N__ студентов; причина для остальных указана рядом с именем.",
            "__N__ öğrenciden __K__ tanesine verilecek; diğerlerinin nedeni adın yanında yazıyor.",
            "__K__ von __N__ Personen erhalten sie; der Grund für die übrigen steht neben dem Namen.",
        ),
        "bu fəndən": ("in this subject", "по этому предмету", "bu dersten", "in diesem Fach"),
        "cəmi": ("total", "всего", "toplam", "insgesamt"),
        "cəmi, %(n)s fərqli tələbə": (
            "total, %(n)s different students",
            "всего, разных студентов: %(n)s",
            "toplam, %(n)s farklı öğrenci",
            "insgesamt, %(n)s verschiedene Studierende",
        ),
        "gözlənilir": ("pending", "ожидается", "bekleniyor", "ausstehend"),
        "qaydaya uyğun": ("meets the rules", "по правилам", "kurala uygun", "regelkonform"),
        "seçilmiş qrup və fənn": (
            "selected group and subject",
            "выбранная группа и предмет",
            "seçilen grup ve ders",
            "gewählte Gruppe und Fach",
        ),
        "İmtahan növü": ("Exam type", "Вид экзамена", "Sınav türü", "Prüfungsart"),
        "Şans": ("Chance", "Попытка", "Hak", "Chance"),
        "Şans verilənlər": ("Chance granted", "Попытка предоставлена", "Hak verilenler", "Chance gewährt"),
        "şans veriləcək tələbələri işarələyin.": (
            "tick the students who will get the chance.",
            "отметьте студентов, которым даётся попытка.",
            "hak verilecek öğrencileri işaretleyin.",
            "markieren Sie, wer die Chance erhält.",
        ),
        "Əmr / sərəncam, ərizə və ya qərarın surəti — PDF, Word, JPG və ya PNG, ən çox 10 MB.": (
            "A copy of the order, application or decision — PDF, Word, JPG or PNG, up to 10 MB.",
            "Копия приказа / распоряжения, заявления или решения — PDF, Word, JPG или PNG, не более 10 МБ.",
            "Emir / talimat, dilekçe veya kararın kopyası — PDF, Word, JPG veya PNG, en fazla 10 MB.",
            "Kopie der Anordnung, des Antrags oder des Beschlusses — PDF, Word, JPG oder PNG, höchstens 10 MB.",
        ),
    },
    "exams.assignees": {
        "25% təkrar imtahanın tələbələri «Redaktə et» pəncərəsində, fəndən kəsilənlər siyahısından seçilir.": (
            "Students of a 25% resit exam are chosen in the “Edit” window from the list of those who failed.",
            "Студенты повторного экзамена 25% выбираются в окне «Редактировать» из списка не сдавших предмет.",
            "%25 telafi sınavının öğrencileri «Düzenle» penceresinde, dersten kalanlar listesinden seçilir.",
            "Die Studierenden einer 25%-Wiederholungsprüfung werden im Fenster „Bearbeiten“ aus der Liste der "
            "Durchgefallenen gewählt.",
        ),
    },
    "exams.center_exams": {
        "Bu, 25% təkrar imtahandır. İmtahan yalnız təyin olunmuş vaxt aralığında, imtahan giriş səhifəsindən "
        "istifadəçi adı və PIN ilə verilir. Bir cəhdiniz var; əsas imtahan balınız dəyişmir.": (
            "This is a 25% resit exam. It is taken only within the scheduled time, from the exam entry page, with "
            "your username and PIN. You have one attempt; your main exam score does not change.",
            "Это повторный экзамен 25%. Он сдаётся только в назначенное время, на странице входа в экзамен, по имени "
            "пользователя и PIN. У вас одна попытка; балл основного экзамена не меняется.",
            "Bu, %25 telafi sınavıdır. Yalnızca belirlenen saat aralığında, sınav giriş sayfasından kullanıcı adı ve "
            "PIN ile yapılır. Tek hakkınız var; ana sınav puanınız değişmez.",
            "Dies ist eine 25%-Wiederholungsprüfung. Sie wird nur im festgelegten Zeitraum über die Prüfungs-"
            "Anmeldeseite mit Benutzername und PIN abgelegt. Sie haben einen Versuch; das Ergebnis der Hauptprüfung "
            "bleibt unverändert.",
        ),
    },
    "exams.form.exam.error": {
        "Tələbə seçimi düzgün deyil.": (
            "The student selection is not valid.",
            "Неверный выбор студентов.",
            "Öğrenci seçimi geçerli değil.",
            "Die Auswahl der Studierenden ist ungültig.",
        ),
        "Tələbələrə şans verilib — 25% imtahanının fənni dəyişdirilmir.": (
            "Students have already been given a chance — the subject of a 25% exam cannot be changed.",
            "Студентам уже предоставлена попытка — предмет экзамена 25% изменить нельзя.",
            "Öğrencilere hak verildi — %25 sınavının dersi değiştirilemez.",
            "Die Studierenden haben bereits einen Versuch erhalten — das Fach der 25%-Prüfung ist nicht änderbar.",
        ),
    },
    "exams.form.exam.label": {
        "Fəndən kəsilən tələbələr": (
            "Students who failed the subject",
            "Студенты, не сдавшие предмет",
            "Dersten kalan öğrenciler",
            "Studierende, die das Fach nicht bestanden haben",
        ),
    },
    "exams.model.exam.choice.exam_type_extended": {"Təkrar imtahan (25%)": _KIND},
    "exams.model.exam.field": {"Təkrar imtahan (25%)": _KIND},
    "exams.retake_exam": {
        " və daha {n} nəfər": (" and {n} more", " и ещё {n}", " ve {n} kişi daha", " und {n} weitere"),
        "25%% icazəsi verilməyib": (
            "25%% permission not given",
            "Разрешение на 25%% не выдано",
            "%%25 izni verilmedi",
            "25%%-Erlaubnis nicht erteilt",
        ),
        "Bu tələbəyə 25%% icazəsi verilməyib": (
            "This student has no 25%% permission",
            "Этому студенту не выдано разрешение на 25%%",
            "Bu öğrenciye %%25 izni verilmedi",
            "Diese Person hat keine 25%%-Erlaubnis",
        ),
        "__N__ tələbəyə 25%% icazəsi verilməyib": (
            "__N__ students have no 25%% permission",
            "Разрешение на 25%% не выдано студентам: __N__",
            "__N__ öğrenciye %%25 izni verilmedi",
            "__N__ Studierende haben keine 25%%-Erlaubnis",
        ),
        "Geri": ("Back", "Назад", "Geri dön", "Zurück"),
        "Seçimdən çıxar": ("Remove from selection", "Убрать из выбора", "Seçimden çıkar", "Aus der Auswahl entfernen"),
        "Yenidən yoxla": ("Check again", "Проверить снова", "Yeniden kontrol et", "Erneut prüfen"),
        "İcazə ver": ("Give permission", "Выдать разрешение", "İzin ver", "Erlaubnis erteilen"),
        "Yalnız 25%% icazəsi olan tələbə imtahana əlavə olunur — icazə «Yenidən imtahan cəhdi» bölməsində verilir. Yadda saxlayanda fərdi PIN avtomatik yaranır. Əsas imtahan balı dəyişmir.": (
            "Only students with the 25%% permission can be added — it is given in the “Re-examination attempt” section. A personal PIN is created automatically on saving. The main exam score does not change.",
            "Добавить можно только студентов с разрешением на 25%% — оно выдаётся в разделе «Повторная попытка экзамена». При сохранении личный PIN создаётся автоматически. Балл основного экзамена не меняется.",
            "Yalnızca %%25 izni olan öğrenci eklenebilir — izin «Yeniden sınav hakkı» bölümünde verilir. Kaydederken kişisel PIN otomatik oluşur. Ana sınav puanı değişmez.",
            "Nur Studierende mit 25%%-Erlaubnis können hinzugefügt werden — sie wird im Bereich „Erneuter Prüfungsversuch“ erteilt. Beim Speichern entsteht automatisch eine persönliche PIN. Das Ergebnis der Hauptprüfung ändert sich nicht.",
        ),
        "Əvvəlcə «Yenidən imtahan cəhdi» bölməsində 25% icazəsi verilməlidir. İcazəsi olmayanlar: {names}.": (
            "The 25% permission must first be given in the “Re-examination attempt” section. Without permission: {names}.",
            "Сначала нужно выдать разрешение на 25% в разделе «Повторная попытка экзамена». Без разрешения: {names}.",
            "Önce «Yeniden sınav hakkı» bölümünde %25 izni verilmelidir. İzni olmayanlar: {names}.",
            "Zuerst muss im Bereich „Erneuter Prüfungsversuch“ die 25%-Erlaubnis erteilt werden. Ohne Erlaubnis: {names}.",
        ),
        "Əvvəlcə «Yenidən imtahan cəhdi» bölməsində icazə verin, sonra bura qayıdın — siyahı özü yenilənəcək.": (
            "First give the permission in the “Re-examination attempt” section, then come back here — the list refreshes by itself.",
            "Сначала выдайте разрешение в разделе «Повторная попытка экзамена», затем вернитесь сюда — список обновится сам.",
            "Önce «Yeniden sınav hakkı» bölümünde izin verin, sonra buraya dönün — liste kendiliğinden yenilenir.",
            "Erteilen Sie zuerst im Bereich „Erneuter Prüfungsversuch“ die Erlaubnis und kehren Sie dann hierher zurück — die Liste aktualisiert sich von selbst.",
        ),
        "25% şansı yoxlanıla bilmədi — nəzarətçiyə və ya İmtahan Mərkəzinə müraciət edin.": (
            "Your 25% chance could not be checked — contact the invigilator or the Exam Center.",
            "Не удалось проверить попытку 25% — обратитесь к наблюдателю или в Экзаменационный центр.",
            "%25 hakkınız doğrulanamadı — gözetmene veya Sınav Merkezine başvurun.",
            "Ihr 25%-Versuch konnte nicht geprüft werden — wenden Sie sich an die Aufsicht oder das Prüfungszentrum.",
        ),
        "25%%": ("25%% resit", "Повторный 25%%", "%%25 telafi", "25%%-Wiederholung"),
        "Ad, istifadəçi adı və ya qrup üzrə axtar…": (
            "Search by name, username or group…",
            "Поиск по имени, логину или группе…",
            "Ad, kullanıcı adı veya gruba göre ara…",
            "Nach Name, Benutzername oder Gruppe suchen…",
        ),
        "Artıq başqa 25% imtahanına seçilib: «{title}».": (
            "Already selected for another 25% exam: “{title}”.",
            "Уже выбран(а) для другого экзамена 25%: «{title}».",
            "Zaten başka bir %25 sınavına seçildi: «{title}».",
            "Bereits für eine andere 25%-Prüfung ausgewählt: „{title}“.",
        ),
        "Axtarışa uyğun tələbə yoxdur.": (
            "No student matches the search.",
            "Нет студентов, подходящих под поиск.",
            "Aramaya uygun öğrenci yok.",
            "Keine Studierenden entsprechen der Suche.",
        ),
        "Bu fəndən kəsilən tələbə tapılmadı.": (
            "No students who failed this subject were found.",
            "Студенты, не сдавшие этот предмет, не найдены.",
            "Bu dersten kalan öğrenci bulunamadı.",
            "Es wurden keine Studierenden gefunden, die dieses Fach nicht bestanden haben.",
        ),
        "Bu fənn üzrə 25% təkrar imtahan şansınız yoxdur — İmtahan Mərkəzinə müraciət edin.": (
            "You do not have a 25% resit chance for this subject — contact the Exam Center.",
            "У вас нет попытки повторного экзамена 25% по этому предмету — обратитесь в Экзаменационный центр.",
            "Bu ders için %25 telafi sınavı hakkınız yok — Sınav Merkezine başvurun.",
            "Sie haben für dieses Fach keinen 25%-Wiederholungsversuch — wenden Sie sich an das Prüfungszentrum.",
        ),
        "Fəndən kəsilənlər üçün — «Təkrar imtahan (25%%)».": (
            "For those who failed the subject — “Resit exam (25%%)”.",
            "Для не сдавших предмет — «Повторный экзамен (25%%)».",
            "Dersten kalanlar için — «Telafi sınavı (%%25)».",
            "Für Durchgefallene — „Wiederholungsprüfung (25 %%)“.",
        ),
        "Göstərilənlərin hamısını seç": (
            "Select all shown",
            "Выбрать всех показанных",
            "Gösterilenlerin tümünü seç",
            "Alle angezeigten auswählen",
        ),
        "Kəsilən tələbələr yüklənir…": (
            "Loading students who failed…",
            "Загружаются не сдавшие студенты…",
            "Kalan öğrenciler yükleniyor…",
            "Durchgefallene Studierende werden geladen…",
        ),
        "Seçilib": ("Selected", "Выбрано", "Seçildi", "Ausgewählt"),
        "Seçilmiş tələbələrdən biri bu fəndən kəsilənlər siyahısında deyil.": (
            "One of the selected students is not on the list of those who failed this subject.",
            "Один из выбранных студентов не входит в список не сдавших этот предмет.",
            "Seçilen öğrencilerden biri bu dersten kalanlar listesinde değil.",
            "Eine der ausgewählten Personen steht nicht auf der Liste der in diesem Fach Durchgefallenen.",
        ),
        "Siyahı yüklənmədi. İnterneti yoxlayıb yenidən cəhd edin.": (
            "The list did not load. Check your internet connection and try again.",
            "Список не загрузился. Проверьте интернет и повторите попытку.",
            "Liste yüklenmedi. İnternet bağlantınızı kontrol edip tekrar deneyin.",
            "Die Liste wurde nicht geladen. Prüfen Sie die Internetverbindung und versuchen Sie es erneut.",
        ),
        "Yadda saxlayanda seçilmiş hər tələbəyə 25%% imtahan şansı və fərdi PIN avtomatik verilir. Sənəd tələb "
        "olunmur. Əsas imtahan balı dəyişmir.": (
            "On saving, every selected student automatically gets a 25%% exam chance and a personal PIN. No document "
            "is required. The main exam score does not change.",
            "При сохранении каждый выбранный студент автоматически получает попытку экзамена 25%% и личный PIN. "
            "Документ не требуется. Балл основного экзамена не меняется.",
            "Kaydedildiğinde seçilen her öğrenciye %%25 sınav hakkı ve kişisel PIN otomatik verilir. Belge gerekmez. "
            "Ana sınav puanı değişmez.",
            "Beim Speichern erhält jede ausgewählte Person automatisch einen 25%%-Prüfungsversuch und eine "
            "persönliche PIN. Es ist kein Dokument nötig. Das Ergebnis der Hauptprüfung bleibt unverändert.",
        ),
        "Yenidən yüklə": ("Reload", "Загрузить снова", "Yeniden yükle", "Erneut laden"),
        "{name} imtahana əlavə olunmadı: {why}": (
            "{name} was not added to the exam: {why}",
            "{name} не добавлен(а) к экзамену: {why}",
            "{name} sınava eklenmedi: {why}",
            "{name} wurde nicht zur Prüfung hinzugefügt: {why}",
        ),
        "İmtahana başlamış tələbəni siyahıdan çıxarmaq olmaz.": (
            "A student who has started the exam cannot be removed from the list.",
            "Студента, начавшего экзамен, нельзя удалить из списка.",
            "Sınava başlamış öğrenci listeden çıkarılamaz.",
            "Wer die Prüfung begonnen hat, kann nicht aus der Liste entfernt werden.",
        ),
        "İmtahana başlayıb — siyahıdan çıxarılmır.": (
            "Has started the exam — cannot be removed.",
            "Экзамен начат — удалить из списка нельзя.",
            "Sınava başladı — listeden çıkarılamaz.",
            "Prüfung begonnen — kann nicht entfernt werden.",
        ),
        "Ən azı bir tələbə seçin.": (
            "Select at least one student.",
            "Выберите хотя бы одного студента.",
            "En az bir öğrenci seçin.",
            "Wählen Sie mindestens eine Person aus.",
        ),
        "Əsas imtahan": ("Main exam", "Основной экзамен", "Ana sınav", "Hauptprüfung"),
        "Əvvəlcə «Əsaslar» addımında fənni seçin.": (
            "First choose the subject in the “Basics” step.",
            "Сначала выберите предмет на шаге «Основное».",
            "Önce «Temel bilgiler» adımında dersi seçin.",
            "Wählen Sie zuerst im Schritt „Grundlagen“ das Fach.",
        ),
    },
    "registrar.retake_exam": {
        "25% icazəsi yoxdur — əvvəlcə «Yenidən imtahan cəhdi» bölməsində icazə verin.": (
            "No 25% permission — first give it in the “Re-examination attempt” section.",
            "Нет разрешения на 25% — сначала выдайте его в разделе «Повторная попытка экзамена».",
            "%25 izni yok — önce «Yeniden sınav hakkı» bölümünde izin verin.",
            "Keine 25%-Erlaubnis — erteilen Sie sie zuerst im Bereich „Erneuter Prüfungsversuch“.",
        ),
        "Qayıbdan kəsilib": (
            "Failed due to absences",
            "Не допущен(а) из-за пропусков",
            "Devamsızlıktan kaldı",
            "Wegen Fehlzeiten nicht bestanden",
        ),
        "Tələbə 25% təkrar imtahanın siyahısından çıxarıldı.": (
            "The student was removed from the 25% resit exam list.",
            "Студент удалён из списка повторного экзамена 25%.",
            "Öğrenci %25 telafi sınavı listesinden çıkarıldı.",
            "Die Person wurde von der Liste der 25%-Wiederholungsprüfung entfernt.",
        ),
        "Yekun bal çatmır": (
            "Total score too low",
            "Не хватает итогового балла",
            "Toplam puan yetersiz",
            "Gesamtpunktzahl zu niedrig",
        ),
        "İmtahandan kəsilib": ("Failed the exam", "Не сдал(а) экзамен", "Sınavdan kaldı", "Prüfung nicht bestanden"),
        "Əsas imtahan balı yoxdur": (
            "No main exam score",
            "Нет балла основного экзамена",
            "Ana sınav puanı yok",
            "Kein Ergebnis der Hauptprüfung",
        ),
        "Əvvəlcə əsas imtahan balı yazılmalıdır.": (
            "The main exam score must be entered first.",
            "Сначала нужно внести балл основного экзамена.",
            "Önce ana sınav puanı girilmelidir.",
            "Zuerst muss das Ergebnis der Hauptprüfung eingetragen werden.",
        ),
    },
    # 2026-12-23: cədvəlin Excel-i və otaqlar.
    "registrar.retake": {
        "25% təkrar imtahana icazə": (
            "Permission for the 25% resit exam",
            "Разрешение на повторный экзамен 25%",
            "%25 telafi sınavına izin",
            "Erlaubnis für die 25%-Wiederholungsprüfung",
        ),
        "Bu fənn üzrə 25% icazəsi artıq var: {names}.": (
            "Already has the 25% permission for this subject: {names}.",
            "Разрешение на 25% по этому предмету уже есть: {names}.",
            "Bu ders için %25 izni zaten var: {names}.",
            "25%-Erlaubnis für dieses Fach bereits vorhanden: {names}.",
        ),
        "Ödənişi təsdiqlənmiş 25% müraciəti yoxdur — tələbə üçün ödənişsiz 25% müraciəti açılır. Əsas sənəd varsa, "
        "əlavə edin (məcburi deyil).": (
            "There is no 25% application with a confirmed payment — an unpaid 25% application will be opened for the "
            "student. Attach a supporting document if there is one (not required).",
            "Нет заявки 25% с подтверждённой оплатой — для студента будет открыта заявка 25% без оплаты. Если есть "
            "документ-основание, приложите его (необязательно).",
            "Ödemesi onaylanmış %25 başvurusu yok — öğrenci için ödemesiz %25 başvurusu açılır. Dayanak belge varsa "
            "ekleyin (zorunlu değil).",
            "Es gibt keinen 25%-Antrag mit bestätigter Zahlung — für die Studierenden wird ein unbezahlter 25%-Antrag "
            "eröffnet. Falls vorhanden, fügen Sie einen Nachweis bei (nicht erforderlich).",
        ),
        "Kağız üzərində təkrar imtahan": (
            "Resit exam on paper",
            "Повторный экзамен на бумаге",
            "Kağıt üzerinde telafi sınavı",
            "Wiederholungsprüfung auf Papier",
        ),
    },
    "accounts.schedule_manage": {
        "Müəllimin cədvəlini yüklə": (
            "Download teacher timetable",
            "Скачать расписание преподавателя",
            "Öğretim elemanının programını indir",
            "Stundenplan der Lehrkraft herunterladen",
        ),
        "Qrupun cədvəlini yüklə": (
            "Download group timetable",
            "Скачать расписание группы",
            "Grubun programını indir",
            "Stundenplan der Gruppe herunterladen",
        ),
        "Filtrlə yüklə": (
            "Download with filters",
            "Скачать с фильтром",
            "Filtreleyerek indir",
            "Mit Filter herunterladen",
        ),
        "Excel yüklə": ("Download Excel", "Скачать Excel", "Excel indir", "Excel herunterladen"),
        "Cədvəli Excel-ə yüklə": (
            "Download timetable as Excel",
            "Скачать расписание в Excel",
            "Programı Excel olarak indir",
            "Stundenplan als Excel herunterladen",
        ),
        "Bir müəllim və ya bir qrup seçsəniz, faylda onun həftəlik cədvəli olur: günlər və saatlar üzrə, korpuslar rənglə ayrılır. Seçməsəniz, faylda açıq olan həftənin və bütün semestrin dərsləri siyahı ilə olur.": (
            "If you choose one teacher or one group, the file contains their weekly timetable by day and hour, with buildings shown in different colours. If you choose neither, the file lists the lessons of the open week and of the whole semester.",
            "Если выбрать одного преподавателя или одну группу, в файле будет их недельное расписание по дням и часам, корпуса выделены цветом. Если не выбирать, в файле будет список занятий открытой недели и всего семестра.",
            "Bir öğretim elemanı veya bir grup seçerseniz dosyada onun günlere ve saatlere göre haftalık programı olur, binalar renkle ayrılır. Seçmezseniz dosyada açık olan haftanın ve tüm dönemin dersleri liste halinde olur.",
            "Wenn Sie eine Lehrkraft oder eine Gruppe wählen, enthält die Datei deren Wochenplan nach Tagen und Stunden, die Gebäude sind farblich markiert. Ohne Auswahl enthält die Datei eine Liste der Stunden der geöffneten Woche und des ganzen Semesters.",
        ),
        "Fayl hazırlanır…": (
            "Preparing the file…",
            "Файл готовится…",
            "Dosya hazırlanıyor…",
            "Datei wird vorbereitet…",
        ),
        "Fayl hazırlanmadı. Bir az sonra yenidən cəhd edin.": (
            "The file could not be prepared. Try again in a moment.",
            "Не удалось подготовить файл. Попробуйте ещё раз чуть позже.",
            "Dosya hazırlanamadı. Biraz sonra tekrar deneyin.",
            "Die Datei konnte nicht erstellt werden. Versuchen Sie es gleich noch einmal.",
        ),
        "Seçim artıq keçərli deyil. Səhifəni yeniləyib yenidən seçin.": (
            "This selection is no longer valid. Refresh the page and choose again.",
            "Этот выбор больше не действует. Обновите страницу и выберите снова.",
            "Bu seçim artık geçerli değil. Sayfayı yenileyip tekrar seçin.",
            "Diese Auswahl ist nicht mehr gültig. Laden Sie die Seite neu und wählen Sie erneut.",
        ),
        "Bu seçim üzrə cədvəli yükləməyə icazəniz yoxdur. Başqa seçim edin.": (
            "You do not have permission to download the timetable for this selection. Choose something else.",
            "У вас нет разрешения скачать расписание по этому выбору. Выберите другое.",
            "Bu seçim için programı indirme izniniz yok. Başka bir seçim yapın.",
            "Sie dürfen den Stundenplan für diese Auswahl nicht herunterladen. Treffen Sie eine andere Auswahl.",
        ),
        "Girişin vaxtı bitib. Səhifəni yeniləyib yenidən daxil olun.": (
            "Your session has expired. Refresh the page and sign in again.",
            "Время входа истекло. Обновите страницу и войдите снова.",
            "Oturum süreniz doldu. Sayfayı yenileyip tekrar giriş yapın.",
            "Ihre Anmeldung ist abgelaufen. Laden Sie die Seite neu und melden Sie sich erneut an.",
        ),
        "Bu vaxtda boş otaqlar": (
            "Free rooms at this time",
            "Свободные аудитории в это время",
            "Bu saatte boş derslikler",
            "Freie Räume zu dieser Zeit",
        ),
        "Seçilmiş korpusda uyğun boş otaq yoxdur — başqa otaqlar göstərilir.": (
            "There is no suitable free room in the selected building — other rooms are shown.",
            "В выбранном корпусе нет подходящей свободной аудитории — показаны другие.",
            "Seçilen binada uygun boş derslik yok — diğer derslikler gösteriliyor.",
            "Im gewählten Gebäude gibt es keinen passenden freien Raum — andere Räume werden angezeigt.",
        ),
        "Bu adda otaq bir neçə korpusda var — korpusu göstərmək üçün otağı siyahıdan seçin.": (
            "Several buildings have a room with this name — pick the room from the list to set the building.",
            "Аудитория с таким номером есть в нескольких корпусах — выберите её из списка, чтобы указать корпус.",
            "Bu adda derslik birden fazla binada var — binayı belirtmek için dersliği listeden seçin.",
            "Einen Raum mit diesem Namen gibt es in mehreren Gebäuden — wählen Sie den Raum aus der Liste, um das Gebäude festzulegen.",
        ),
    },
    "registrar.schedule_conflicts": {
        "%(group)s qrupu": ("group %(group)s", "группа %(group)s", "%(group)s grubu", "Gruppe %(group)s"),
        "%(groups)s qrupları": ("groups %(groups)s", "группы %(groups)s", "%(groups)s grupları", "Gruppen %(groups)s"),
        "müəllim %(teacher)s": (
            "teacher %(teacher)s",
            "преподаватель %(teacher)s",
            "öğretmen %(teacher)s",
            "Lehrkraft %(teacher)s",
        ),
        "%(room)s bu saatda tutulub (%(when)s): %(holders)s.": (
            "%(room)s is already taken at this time (%(when)s): %(holders)s.",
            "%(room)s в это время занята (%(when)s): %(holders)s.",
            "%(room)s bu saatte dolu (%(when)s): %(holders)s.",
            "%(room)s ist zu dieser Zeit belegt (%(when)s): %(holders)s.",
        ),
        "tutulub: %(holders)s": (
            "taken: %(holders)s",
            "занята: %(holders)s",
            "dolu: %(holders)s",
            "belegt: %(holders)s",
        ),
    },
}


def main():
    for index, lang in enumerate(LANGS):
        path = BASE / "locale" / lang / "LC_MESSAGES" / "django.po"
        known = {(entry.msgctxt, entry.msgid) for entry in polib.pofile(str(path))}
        with path.open("a", encoding="utf-8") as handle:
            for ctx, entries in ENTRIES.items():
                for msgid, values in entries.items():
                    if (ctx, msgid) in known:
                        continue
                    text = msgid if lang == "az" else values[index - 1]
                    quoted = [json.dumps(item, ensure_ascii=False) for item in (ctx, msgid, text)]
                    handle.write("\nmsgctxt {}\nmsgid {}\nmsgstr {}\n".format(*quoted))


if __name__ == "__main__":
    main()
