#!/usr/bin/env python3
"""RİM kartı (sahib 2026-12-19): «Bərpa et», akademik qeydin səbəbli redaktəsi — yalnız yeni msgid-lər.

Mövcud tərcümələrə toxunmur; təkrar işlətmək təhlükəsizdir.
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
        "accounts.rim.graduation": {
            "Tələbə artıq məzun olub. Səhvdirsə, «Bərpa et» ilə geri qaytarılır.": t(
                "The student has already graduated. If this is a mistake, use «Reinstate».",
                "Студент уже выпускник. Если это ошибка, верните через «Восстановить».",
                "Öğrenci zaten mezun oldu. Hataysa «Geri al» ile geri alınır.",
                "Der Studierende hat bereits abgeschlossen. Falls falsch, mit «Wiederaufnehmen» zurückholen.",
            ),
        },
        "accounts.rim.modal": {
            "Akademik qeyd yeniləndi. Dəyişiklik tarixçəyə yazıldı.": t(
                "Academic record updated. The change was logged.",
                "Академическая запись обновлена. Изменение записано в историю.",
                "Akademik kayıt güncellendi. Değişiklik geçmişe yazıldı.",
                "Studienakte aktualisiert. Die Änderung wurde protokolliert.",
            ),
            "Tələbə bərpa olundu — «Oxuyur», qrup: %(group)s; giriş açıldı.": t(
                "Student reinstated — «Studying», group: %(group)s; login reopened.",
                "Студент восстановлен — «Обучается», группа: %(group)s; вход открыт.",
                "Öğrenci geri alındı — «Okuyor», grup: %(group)s; giriş açıldı.",
                "Studierende wiederaufgenommen — «Studiert», Gruppe: %(group)s; Anmeldung geöffnet.",
            ),
        },
        "accounts.rim.student_record": {
            "Akademik qeyd": t("Academic record", "Академическая запись", "Akademik kayıt", "Studienakte"),
            "Akademik qeyd tapılmadı.": t(
                "Academic record not found.",
                "Академическая запись не найдена.",
                "Akademik kayıt bulunamadı.",
                "Studienakte nicht gefunden.",
            ),
            "Akademik qeyd «Oxuyur» statusuna qayıdır, tələbə seçilən qrupa yerləşir, girişi açılır və rolu «Tələbə» olur. Əvvəlki qiymət və jurnal tarixçəsi qalır.": t(
                "The academic record returns to «Studying», the student is placed in the chosen group, login is reopened and the role becomes «Student». Previous grades and journal history are kept.",
                "Запись возвращается в статус «Обучается», студент зачисляется в выбранную группу, вход открывается, роль становится «Студент». Прежние оценки и журнал сохраняются.",
                "Akademik kayıt «Okuyor» durumuna döner, öğrenci seçilen gruba yerleşir, girişi açılır ve rolü «Öğrenci» olur. Önceki notlar ve defter geçmişi kalır.",
                "Die Studienakte kehrt zu «Studiert» zurück, der Studierende kommt in die gewählte Gruppe, die Anmeldung wird geöffnet und die Rolle wird «Studierende». Frühere Noten und Journalverlauf bleiben erhalten.",
            ),
            "Akademik qeydi dəyişmək üçün icazəniz yoxdur.": t(
                "You are not allowed to change the academic record.",
                "У вас нет права изменять академическую запись.",
                "Akademik kaydı değiştirme yetkiniz yok.",
                "Sie dürfen die Studienakte nicht ändern.",
            ),
            "Bilinmir": t("Unknown", "Неизвестно", "Bilinmiyor", "Unbekannt"),
            "Bərpa et": t("Reinstate", "Восстановить", "Geri al", "Wiederaufnehmen"),
            "Bərpa olunacağı qrup": t(
                "Group to reinstate into",
                "Группа восстановления",
                "Geri alınacağı grup",
                "Gruppe für die Wiederaufnahme",
            ),
            "Bərpa olunacağı qrupu seçin.": t(
                "Choose the group to reinstate into.",
                "Выберите группу восстановления.",
                "Geri alınacağı grubu seçin.",
                "Wählen Sie die Gruppe für die Wiederaufnahme.",
            ),
            "Dəyişikliyin səbəbini yazın.": t(
                "Write the reason for the change.",
                "Укажите причину изменения.",
                "Değişikliğin nedenini yazın.",
                "Geben Sie den Grund der Änderung an.",
            ),
            "Məzun, xaric və ya dondurulmuş tələbəni seçilən qrupa «Oxuyur» kimi qaytarır, girişi açır.": t(
                "Returns a graduated, expelled or suspended student to the chosen group as «Studying» and reopens login.",
                "Возвращает выпускника, отчисленного или взявшего отпуск студента в выбранную группу как «Обучается» и открывает вход.",
                "Mezun, kaydı silinmiş veya dondurulmuş öğrenciyi seçilen gruba «Okuyor» olarak döndürür, girişi açar.",
                "Holt einen abgeschlossenen, exmatrikulierten oder beurlaubten Studierenden als «Studiert» in die gewählte Gruppe zurück und öffnet die Anmeldung.",
            ),
            "Niyə dəyişir? Məs.: köçürmədə səhv düşüb, əmr № …": t(
                "Why is it changing? E.g. migrated wrongly, order No …",
                "Почему меняется? Напр.: ошибка при переносе, приказ № …",
                "Neden değişiyor? Örn.: aktarımda hatalı geldi, karar No …",
                "Warum ändert es sich? Z. B. falsch übernommen, Beschluss Nr. …",
            ),
            "Qrup seçin": t("Choose a group", "Выберите группу", "Grup seçin", "Gruppe wählen"),
            "Qəbul ili": t("Admission year", "Год поступления", "Giriş yılı", "Aufnahmejahr"),
            "Qəbul ili 2000–2100 aralığında olmalıdır.": t(
                "Admission year must be between 2000 and 2100.",
                "Год поступления должен быть в диапазоне 2000–2100.",
                "Giriş yılı 2000–2100 arasında olmalıdır.",
                "Das Aufnahmejahr muss zwischen 2000 und 2100 liegen.",
            ),
            "Qəbul kanalı": t("Admission channel", "Канал поступления", "Kabul kanalı", "Zulassungsweg"),
            "Qəbul statusu": t("Admission status", "Статус поступления", "Kabul durumu", "Zulassungsstatus"),
            "Qəbul turu": t("Admission round", "Тур поступления", "Kabul turu", "Zulassungsrunde"),
            "Redaktə et": t("Edit", "Редактировать", "Düzenle", "Bearbeiten"),
            "Səbəb (məcburi)": t("Reason (required)", "Причина (обязательно)", "Neden (zorunlu)", "Grund (Pflicht)"),
            "Tədris dili": t("Language of instruction", "Язык обучения", "Eğitim dili", "Unterrichtssprache"),
            "Təhsil forması": t("Form of study", "Форма обучения", "Öğrenim şekli", "Studienform"),
            "Təhsil haqqı": t("Tuition", "Оплата обучения", "Öğrenim ücreti", "Studiengebühr"),
            "Tələbənin bərpa olunacaq (məzun, xaric və ya dondurulmuş) akademik qeydi yoxdur.": t(
                "The student has no graduated, expelled or suspended record to reinstate.",
                "У студента нет записи (выпуск, отчисление или отпуск) для восстановления.",
                "Öğrencinin geri alınacak (mezun, kaydı silinmiş veya dondurulmuş) kaydı yok.",
                "Der Studierende hat keine abgeschlossene, exmatrikulierte oder beurlaubte Akte zur Wiederaufnahme.",
            ),
            "«%(field)s» üçün yanlış dəyər.": t(
                "Invalid value for «%(field)s».",
                "Неверное значение для «%(field)s».",
                "«%(field)s» için geçersiz değer.",
                "Ungültiger Wert für «%(field)s».",
            ),
            "Əmr nömrəsi": t("Order number", "Номер приказа", "Karar numarası", "Beschlussnummer"),
            "Əmrin tarixi": t("Order date", "Дата приказа", "Karar tarihi", "Beschlussdatum"),
        },
        "profile.publish_notification": {
            "Bildiriş %%d nəfərə gedəcək": t(
                "The notification will reach %%d people",
                "Уведомление получат %%d чел.",
                "Bildirim %%d kişiye gidecek",
                "Die Benachrichtigung erreicht %%d Personen",
            ),
            "Alıcılar sayılır…": t(
                "Counting recipients…", "Считаем получателей…", "Alıcılar sayılıyor…", "Empfänger werden gezählt…"
            ),
        },
        "accounts.move_path": {
            "Əvvəlki qrup": t("Previous group", "Прежняя группа", "Önceki grup", "Bisherige Gruppe"),
            "Yeni qrup": t("New group", "Новая группа", "Yeni grup", "Neue Gruppe"),
            "Seçilməyib": t("Not chosen", "Не выбрано", "Seçilmedi", "Nicht gewählt"),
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
