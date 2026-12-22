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
