#!/usr/bin/env python3
"""İmtahan balı və birgə jurnal — QA düzəlişlərinin (2026-12-26) mətnləri: tərcümələr (en, ru, tr, de).

Kataloqa yazan məntiq ``i18n_fill_exam_score_checks_2026_12_24.main``-dədir; təkrar işlətmək təhlükəsizdir.
"""

import i18n_fill_exam_score_checks_2026_12_24 as writer

ENTRIES = {
    "registrar.exam_score_import": {
        "Fayl yoxlanandan sonra bu tələbənin balı dəyişib — faylı yenidən yoxlayın.": (
            "This student's score changed after the file was checked — check the file again.",
            "Балл этого студента изменился после проверки файла — проверьте файл ещё раз.",
            "Dosya kontrol edildikten sonra bu öğrencinin puanı değişti — dosyayı yeniden kontrol edin.",
            "Die Punkte dieser Person haben sich nach der Prüfung der Datei geändert — prüfen Sie die Datei erneut.",
        ),
    },
    "registrar.exam_score_entry": {
        "Boş xana balı silmir — əvvəlki bal qalır.": (
            "An empty cell does not delete the score — the previous score stays.",
            "Пустая ячейка не удаляет балл — остаётся прежний.",
            "Boş hücre puanı silmez — önceki puan kalır.",
            "Ein leeres Feld löscht die Punkte nicht — der bisherige Wert bleibt.",
        ),
    },
    "registrar.exempt_final": {
        "Yazılmış yekun balı təsdiqdən sonra %(w)s ərzində dəyişə bilərsiniz; sonra yalnız İmtahan Mərkəzinin rəhbəri / işçisi və ya RİM rəhbəri.": (
            "You can change a saved final score within %(w)s after confirming it; after that only the head or staff of the Exam Center or the head of RIM can.",
            "Записанный итоговый балл можно изменить в течение %(w)s после подтверждения; затем — только руководитель или сотрудник Экзаменационного центра либо руководитель RİM.",
            "Kaydedilen final puanını onaydan sonra %(w)s içinde değiştirebilirsiniz; sonrasında yalnızca Sınav Merkezi yöneticisi / çalışanı veya RİM yöneticisi değiştirebilir.",
            "Gespeicherte Endpunkte können Sie innerhalb von %(w)s nach der Bestätigung ändern; danach nur noch die Leitung oder Mitarbeitende des Prüfungszentrums oder die RİM-Leitung.",
        ),
    },
    "registrar.joint_journal": {
        "Vaxtı bitib, yadda saxlanmayıb:": (
            "Time is up, not saved:",
            "Время истекло, не сохранено:",
            "Süresi doldu, kaydedilmedi:",
            "Zeit abgelaufen, nicht gespeichert:",
        ),
        "Birgə jurnalda heç bir xana yazılmadı. Bu qeydlər qəbul olunmadı: %(cells)s. Onları düzəldib yenidən yadda saxlayın.": (
            "Nothing was saved in the joint journal. These entries were not accepted: %(cells)s. Correct them and save again.",
            "В совместном журнале ничего не записано. Эти записи не приняты: %(cells)s. Исправьте их и сохраните снова.",
            "Ortak deftere hiçbir hücre yazılmadı. Bu kayıtlar kabul edilmedi: %(cells)s. Düzeltip yeniden kaydedin.",
            "Im gemeinsamen Journal wurde nichts gespeichert. Diese Einträge wurden nicht angenommen: %(cells)s. Korrigieren Sie sie und speichern Sie erneut.",
        ),
        "Birgə jurnalda heç bir xana yazılmadı. Üzrlü və ya qorunan davamiyyət qeydi burada dəyişmir: %(cells)s. Səhifəni yeniləyib qalan qeydləri yazın.": (
            "Nothing was saved in the joint journal. An excused or protected attendance entry cannot be changed here: %(cells)s. Reload the page and enter the remaining entries.",
            "В совместном журнале ничего не записано. Уважительная или защищённая отметка посещаемости здесь не меняется: %(cells)s. Обновите страницу и внесите остальные записи.",
            "Ortak deftere hiçbir hücre yazılmadı. Mazeretli veya korunan devam kaydı burada değişmez: %(cells)s. Sayfayı yenileyip kalan kayıtları girin.",
            "Im gemeinsamen Journal wurde nichts gespeichert. Entschuldigte oder geschützte Anwesenheitseinträge lassen sich hier nicht ändern: %(cells)s. Laden Sie die Seite neu und tragen Sie die übrigen Einträge ein.",
        ),
        "Birgə jurnalda heç bir xana yazılmadı. Bu tələbə və ya dərs artıq bu jurnalda deyil: %(cells)s. Səhifəni yeniləyib qalan qeydləri yazın.": (
            "Nothing was saved in the joint journal. This student or lesson is no longer in this journal: %(cells)s. Reload the page and enter the remaining entries.",
            "В совместном журнале ничего не записано. Этого студента или занятия больше нет в журнале: %(cells)s. Обновите страницу и внесите остальные записи.",
            "Ortak deftere hiçbir hücre yazılmadı. Bu öğrenci veya ders artık bu defterde değil: %(cells)s. Sayfayı yenileyip kalan kayıtları girin.",
            "Im gemeinsamen Journal wurde nichts gespeichert. Diese Person oder Stunde gehört nicht mehr zu diesem Journal: %(cells)s. Laden Sie die Seite neu und tragen Sie die übrigen Einträge ein.",
        ),
    },
}

if __name__ == "__main__":
    writer.ENTRIES = ENTRIES
    writer.main()
