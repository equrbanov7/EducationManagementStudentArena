#!/usr/bin/env python3
"""Jurnalın bal tabları, kurs işi və dərs pəncərəsi: yazılmayan dəyərin səbəbi — tərcümələr (2026-12-23).

Təkrar işə salmaq təhlükəsizdir (mövcud giriş yenidən yazılmır).
"""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")
ENTRIES = {
    "registrar.cell_save": {
        "%(n)s xana başqa vərəqdə və ya cihazda artıq dəyişdirilib — yazdığınız dəyər yazılmadı: %(names)s. "
        "Cari dəyəri yoxlayıb lazım olsa yenidən yazın.": (
            "%(n)s cell(s) were already changed in another tab or on another device — your value was not saved: "
            "%(names)s. Check the current value and enter it again if needed.",
            "Ячеек: %(n)s — уже изменены в другой вкладке или на другом устройстве, ваше значение не записано: "
            "%(names)s. Проверьте текущее значение и при необходимости введите его снова.",
            "%(n)s hücre başka bir sekmede veya cihazda zaten değiştirilmiş — yazdığınız değer kaydedilmedi: "
            "%(names)s. Güncel değeri kontrol edin ve gerekirse yeniden yazın.",
            "%(n)s Zelle(n) wurden bereits in einem anderen Tab oder auf einem anderen Gerät geändert — Ihr Wert "
            "wurde nicht gespeichert: %(names)s. Prüfen Sie den aktuellen Wert und tragen Sie ihn bei Bedarf erneut ein.",
        ),
        "%(n)s xana dəyişdirilmədi — redaktə müddəti bitib və ya bal avtomatik yazılıb: %(names)s. "
        "Düzəliş üçün RİM-ə müraciət edin.": (
            "%(n)s cell(s) were not changed — the editing period has ended or the score was entered automatically: "
            "%(names)s. Contact RİM for a correction.",
            "Ячеек: %(n)s — не изменены: срок редактирования истёк или балл записан автоматически: %(names)s. "
            "Для исправления обратитесь в RİM.",
            "%(n)s hücre değiştirilmedi — düzenleme süresi doldu veya puan otomatik yazıldı: %(names)s. "
            "Düzeltme için RİM ile iletişime geçin.",
            "%(n)s Zelle(n) wurden nicht geändert — die Bearbeitungsfrist ist abgelaufen oder die Punktzahl wurde "
            "automatisch eingetragen: %(names)s. Wenden Sie sich für eine Korrektur an RİM.",
        ),
        "%(n)s xana yazılmadı — tələbə və ya sütun artıq bu jurnalda yoxdur: %(names)s.": (
            "%(n)s cell(s) were not saved — the student or column is no longer in this journal: %(names)s.",
            "Ячеек: %(n)s — не записаны: студента или столбца больше нет в этом журнале: %(names)s.",
            "%(n)s hücre kaydedilmedi — öğrenci veya sütun artık bu defterde yok: %(names)s.",
            "%(n)s Zelle(n) wurden nicht gespeichert — die Person oder Spalte ist nicht mehr in diesem Journal: "
            "%(names)s.",
        ),
        "%(name)s (indi: %(value)s)": (
            "%(name)s (now: %(value)s)",
            "%(name)s (сейчас: %(value)s)",
            "%(name)s (şu an: %(value)s)",
            "%(name)s (jetzt: %(value)s)",
        ),
        "Dəyişiklik yoxdur — yazılacaq yeni dəyər tapılmadı.": (
            "No changes — there was no new value to save.",
            "Изменений нет — новых значений для записи не найдено.",
            "Değişiklik yok — kaydedilecek yeni değer bulunamadı.",
            "Keine Änderungen — es gab keinen neuen Wert zum Speichern.",
        ),
    },
    "registrar.coursework": {
        "%(name)s artıq bu jurnalda yoxdur — kurs işi yazılmadı.": (
            "%(name)s is no longer in this journal — the coursework was not saved.",
            "%(name)s — больше нет в этом журнале, курсовая работа не записана.",
            "%(name)s artık bu defterde yok — dönem ödevi kaydedilmedi.",
            "%(name)s ist nicht mehr in diesem Journal — die Kursarbeit wurde nicht gespeichert.",
        ),
        "%(name)s — boş qoyduğunuz sahədə əvvəlki dəyər saxlanıldı.": (
            "%(name)s — the previous value was kept in the field you left empty.",
            "%(name)s — в поле, которое вы оставили пустым, сохранено прежнее значение.",
            "%(name)s — boş bıraktığınız alanda önceki değer korundu.",
            "%(name)s — im leer gelassenen Feld wurde der bisherige Wert beibehalten.",
        ),
        "%(name)s — kurs işi başqa vərəqdə artıq dəyişdirilib, yazdığınız saxlanılmadı. İndi: %(current)s. "
        "Yoxlayıb lazım olsa yenidən yazın.": (
            "%(name)s — the coursework was already changed in another tab, your entry was not saved. "
            "Now: %(current)s. Check it and enter it again if needed.",
            "%(name)s — курсовая работа уже изменена в другой вкладке, ваша запись не сохранена. "
            "Сейчас: %(current)s. Проверьте и при необходимости введите снова.",
            "%(name)s — dönem ödevi başka bir sekmede zaten değiştirilmiş, yazdığınız kaydedilmedi. "
            "Şu an: %(current)s. Kontrol edin ve gerekirse yeniden yazın.",
            "%(name)s — die Kursarbeit wurde bereits in einem anderen Tab geändert, Ihr Eintrag wurde nicht "
            "gespeichert. Jetzt: %(current)s. Prüfen Sie dies und tragen Sie es bei Bedarf erneut ein.",
        ),
        "%(name)s — kurs işi dəyişdirilmədi: redaktə müddəti bitib. Düzəliş üçün RİM-ə müraciət edin.": (
            "%(name)s — the coursework was not changed: the editing period has ended. Contact RİM for a correction.",
            "%(name)s — курсовая работа не изменена: срок редактирования истёк. Для исправления обратитесь в RİM.",
            "%(name)s — dönem ödevi değiştirilmedi: düzenleme süresi doldu. Düzeltme için RİM ile iletişime geçin.",
            "%(name)s — die Kursarbeit wurde nicht geändert: Die Bearbeitungsfrist ist abgelaufen. Wenden Sie sich "
            "für eine Korrektur an RİM.",
        ),
        "%(name)s — kurs işi yazılmadı: bal rəqəm, tarix isə düzgün tarix olmalıdır.": (
            "%(name)s — the coursework was not saved: the score must be a number and the date must be valid.",
            "%(name)s — курсовая работа не записана: балл должен быть числом, а дата — корректной.",
            "%(name)s — dönem ödevi kaydedilmedi: puan sayı, tarih ise geçerli bir tarih olmalıdır.",
            "%(name)s — die Kursarbeit wurde nicht gespeichert: Die Punktzahl muss eine Zahl und das Datum gültig sein.",
        ),
        "Tələbə seçilməyib — heç nə yazılmadı.": (
            "No student selected — nothing was saved.",
            "Студент не выбран — ничего не записано.",
            "Öğrenci seçilmedi — hiçbir şey kaydedilmedi.",
            "Keine Person ausgewählt — es wurde nichts gespeichert.",
        ),
    },
    "registrar.journal_room": {
        "Dərsin hazırkı otağı": (
            "Current room of the lesson",
            "Текущая аудитория занятия",
            "Dersin mevcut salonu",
            "Aktueller Raum der Stunde",
        ),
    },
    "registrar.lesson_edit": {
        "%(n)s (passiv)": ("%(n)s (passive)", "%(n)s (пассивное)", "%(n)s (pasif)", "%(n)s (Passivstunde)"),
        "Dərs elə indi başqa vərəqdə dəyişdirildi — yenidən açıb təkrar yoxlayın.": (
            "The lesson has just been changed in another tab — open it again and check.",
            "Занятие только что изменили в другой вкладке — откройте его заново и проверьте.",
            "Ders az önce başka bir sekmede değiştirildi — yeniden açıp kontrol edin.",
            "Die Stunde wurde soeben in einem anderen Tab geändert — öffnen Sie sie erneut und prüfen Sie sie.",
        ),
        "Dərs yenilənmədi: siz pəncərəni açandan sonra bu sahə başqa vərəqdə dəyişdirilib. İndi: %(fields)s. "
        "Dərsi yenidən açıb yoxlayın, lazım olsa dəyişikliyi təkrar edin.": (
            "The lesson was not updated: after you opened the window, this field was changed in another tab. "
            "Now: %(fields)s. Open the lesson again, check it and repeat your change if needed.",
            "Занятие не обновлено: после того как вы открыли окно, это поле изменили в другой вкладке. "
            "Сейчас: %(fields)s. Откройте занятие заново, проверьте и при необходимости повторите изменение.",
            "Ders güncellenmedi: pencereyi açtıktan sonra bu alan başka bir sekmede değiştirildi. "
            "Şu an: %(fields)s. Dersi yeniden açıp kontrol edin, gerekirse değişikliği tekrarlayın.",
            "Die Stunde wurde nicht aktualisiert: Nachdem Sie das Fenster geöffnet hatten, wurde dieses Feld in einem "
            "anderen Tab geändert. Jetzt: %(fields)s. Öffnen Sie die Stunde erneut, prüfen Sie sie und wiederholen "
            "Sie die Änderung bei Bedarf.",
        ),
        "mövzu": ("topic", "тема", "konu", "Thema"),
        "tarix": ("date", "дата", "tarih", "Datum"),
        "dərs saatı": ("lesson time", "время занятия", "ders saati", "Unterrichtszeit"),
        "dərsin növü": ("lesson type", "вид занятия", "ders türü", "Unterrichtsart"),
        "saat": ("hours", "часы", "saat sayısı", "Stunden"),
        "müəllim": ("teacher", "преподаватель", "öğretim elemanı", "Lehrkraft"),
        "otaq": ("room", "аудитория", "salon", "Raum"),
        "laboratoriya qrupu": ("laboratory group", "лабораторная группа", "laboratuvar grubu", "Laborgruppe"),
        "seminar alt qrupu": ("seminar subgroup", "семинарская подгруппа", "seminer alt grubu", "Seminaruntergruppe"),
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
                    flag = "#, python-format\n" if "%(" in msgid else ""
                    quoted = [json.dumps(item, ensure_ascii=False) for item in (ctx, msgid, text)]
                    handle.write("\n{}msgctxt {}\nmsgid {}\nmsgstr {}\n".format(flag, *quoted))


if __name__ == "__main__":
    main()
