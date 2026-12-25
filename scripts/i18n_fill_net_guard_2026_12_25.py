#!/usr/bin/env python3
"""«İnternet kəsilib» zolağının mətnləri (2026-12-25) — yalnız yeni msgid-ləri əlavə edir."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

# kontekst -> {msgid: (en, ru, tr, de)}
CONTEXTS = {
    "core.net_guard": {
        "İnternet kəsilib": (
            "No internet connection",
            "Нет интернета",
            "İnternet kesildi",
            "Keine Internetverbindung",
        ),
        "İnternet qayıtdı": (
            "Internet is back",
            "Интернет восстановлен",
            "İnternet geri geldi",
            "Internet ist wieder da",
        ),
        "Heç nə sistemə yazılmır. Səhifəni bağlamayın və yeniləməyin, internet qayıdanda davam edin.": (
            "Nothing is being saved. Do not close or reload the page; continue when the internet is back.",
            "Ничего не сохраняется. Не закрывайте и не обновляйте страницу, продолжите, когда интернет вернётся.",
            "Hiçbir şey kaydedilmiyor. Sayfayı kapatmayın ve yenilemeyin, internet gelince devam edin.",
            "Es wird nichts gespeichert. Seite nicht schließen oder neu laden; fahren Sie fort, sobald das Internet wieder da ist.",
        ),
        "Qaldığınız yerdən davam edin.": (
            "Continue where you left off.",
            "Продолжайте с того же места.",
            "Kaldığınız yerden devam edin.",
            "Machen Sie dort weiter, wo Sie aufgehört haben.",
        ),
        "Yazdıqlarınız yerindədir, amma hələ yadda saxlanılmayıb: düyməni yenidən basın.": (
            "What you typed is still here but not saved yet: press the button again.",
            "Введённое на месте, но ещё не сохранено: нажмите кнопку ещё раз.",
            "Yazdıklarınız duruyor ama henüz kaydedilmedi: düğmeye yeniden basın.",
            "Ihre Eingaben sind noch da, aber nicht gespeichert: Drücken Sie die Schaltfläche erneut.",
        ),
        "Bal hələ düzəldilməyib. Pəncərəni bağlamayın, internet qayıdanda «Yadda saxla» düyməsini basın.": (
            "The score has not been corrected yet. Keep this window open and press “Save” when the internet is back.",
            "Балл ещё не исправлен. Не закрывайте окно и нажмите «Сохранить», когда интернет вернётся.",
            "Puan henüz düzeltilmedi. Pencereyi kapatmayın, internet gelince «Kaydet» düğmesine basın.",
            "Die Punktzahl ist noch nicht korrigiert. Fenster offen lassen und „Speichern“ drücken, sobald das Internet wieder da ist.",
        ),
        "Verdiyiniz ballar və rəylər hələ yazılmayıb. Səhifəni bağlamayın, internet qayıdanda yadda saxlayın.": (
            "Your scores and comments are not saved yet. Do not close the page; save when the internet is back.",
            "Ваши баллы и отзывы ещё не сохранены. Не закрывайте страницу, сохраните, когда интернет вернётся.",
            "Verdiğiniz puanlar ve yorumlar henüz kaydedilmedi. Sayfayı kapatmayın, internet gelince kaydedin.",
            "Ihre Punkte und Kommentare sind noch nicht gespeichert. Seite nicht schließen; speichern Sie, sobald das Internet wieder da ist.",
        ),
        "Sual və cavablar hələ yazılmayıb. Səhifəni bağlamayın, internet qayıdanda yadda saxlayın.": (
            "Questions and answers are not saved yet. Do not close the page; save when the internet is back.",
            "Вопросы и ответы ещё не сохранены. Не закрывайте страницу, сохраните, когда интернет вернётся.",
            "Soru ve cevaplar henüz kaydedilmedi. Sayfayı kapatmayın, internet gelince kaydedin.",
            "Fragen und Antworten sind noch nicht gespeichert. Seite nicht schließen; speichern Sie, sobald das Internet wieder da ist.",
        ),
        "Apellyasiya hələ göndərilməyib. Səhifəni bağlamayın, internet qayıdanda göndərin.": (
            "The appeal has not been sent yet. Do not close the page; send it when the internet is back.",
            "Апелляция ещё не отправлена. Не закрывайте страницу, отправьте, когда интернет вернётся.",
            "İtiraz henüz gönderilmedi. Sayfayı kapatmayın, internet gelince gönderin.",
            "Der Einspruch wurde noch nicht gesendet. Seite nicht schließen; senden Sie ihn, sobald das Internet wieder da ist.",
        ),
        "Müraciət və cavablar göndərilmir. Pəncərəni bağlamayın, internet qayıdanda göndərin.": (
            "Applications and replies are not being sent. Keep the window open and send when the internet is back.",
            "Обращения и ответы не отправляются. Не закрывайте окно, отправьте, когда интернет вернётся.",
            "Başvurular ve yanıtlar gönderilmiyor. Pencereyi kapatmayın, internet gelince gönderin.",
            "Anträge und Antworten werden nicht gesendet. Fenster offen lassen und senden, sobald das Internet wieder da ist.",
        ),
        "Yük bölgüsü yazılmır. Səhifəni bağlamayın, internet qayıdanda dəyişikliyi yenidən yadda saxlayın.": (
            "The workload is not being saved. Do not close the page; save the change again when the internet is back.",
            "Распределение нагрузки не сохраняется. Не закрывайте страницу, сохраните изменение снова, когда интернет вернётся.",
            "Ders yükü dağılımı kaydedilmiyor. Sayfayı kapatmayın, internet gelince değişikliği yeniden kaydedin.",
            "Die Lehrverteilung wird nicht gespeichert. Seite nicht schließen; speichern Sie die Änderung erneut, sobald das Internet wieder da ist.",
        ),
        "Cədvəl dəyişikliyi yazılmır. Səhifəni bağlamayın, internet qayıdanda yenidən yadda saxlayın.": (
            "Timetable changes are not being saved. Do not close the page; save again when the internet is back.",
            "Изменения расписания не сохраняются. Не закрывайте страницу, сохраните снова, когда интернет вернётся.",
            "Program değişikliği kaydedilmiyor. Sayfayı kapatmayın, internet gelince yeniden kaydedin.",
            "Stundenplanänderungen werden nicht gespeichert. Seite nicht schließen; speichern Sie erneut, sobald das Internet wieder da ist.",
        ),
        "Təkrar imtahan şansı və qərarlar yazılmır. Səhifəni bağlamayın, internet qayıdanda yenidən təsdiqləyin.": (
            "Retake chances and decisions are not being saved. Do not close the page; confirm again when the internet is back.",
            "Шансы на пересдачу и решения не сохраняются. Не закрывайте страницу, подтвердите снова, когда интернет вернётся.",
            "Tekrar sınav hakkı ve kararlar kaydedilmiyor. Sayfayı kapatmayın, internet gelince yeniden onaylayın.",
            "Wiederholungschancen und Entscheidungen werden nicht gespeichert. Seite nicht schließen; bestätigen Sie erneut, sobald das Internet wieder da ist.",
        ),
        "İmtahan zalında gördüyünüz vəziyyət köhnələ bilər, əmrlər (vaxt, başlat, dayandır) göndərilmir. İnternet qayıdanda yoxlayın.": (
            "The exam room view may be out of date and commands (time, start, stop) are not being sent. Check when the internet is back.",
            "Данные экзаменационного зала могут устареть, команды (время, старт, стоп) не отправляются. Проверьте, когда интернет вернётся.",
            "Sınav salonu görünümü eski olabilir, komutlar (süre, başlat, durdur) gönderilmiyor. İnternet gelince kontrol edin.",
            "Die Ansicht des Prüfungsraums kann veraltet sein, Befehle (Zeit, Start, Stopp) werden nicht gesendet. Prüfen Sie, sobald das Internet wieder da ist.",
        ),
        "Tapşırıq hələ göndərilməyib. Səhifəni bağlamayın, internet qayıdanda göndərin.": (
            "The assignment has not been sent yet. Do not close the page; send it when the internet is back.",
            "Задание ещё не отправлено. Не закрывайте страницу, отправьте, когда интернет вернётся.",
            "Ödev henüz gönderilmedi. Sayfayı kapatmayın, internet gelince gönderin.",
            "Die Aufgabe wurde noch nicht gesendet. Seite nicht schließen; senden Sie sie, sobald das Internet wieder da ist.",
        ),
        "Mətn hələ göndərilməyib. Səhifəni bağlamayın, internet qayıdanda göndərin.": (
            "The text has not been sent yet. Do not close the page; send it when the internet is back.",
            "Текст ещё не отправлен. Не закрывайте страницу, отправьте, когда интернет вернётся.",
            "Metin henüz gönderilmedi. Sayfayı kapatmayın, internet gelince gönderin.",
            "Der Text wurde noch nicht gesendet. Seite nicht schließen; senden Sie ihn, sobald das Internet wieder da ist.",
        ),
        "Tələbə və qrup dəyişiklikləri yazılmır. Səhifəni bağlamayın, internet qayıdanda yenidən yadda saxlayın.": (
            "Student and group changes are not being saved. Do not close the page; save again when the internet is back.",
            "Изменения по студентам и группам не сохраняются. Не закрывайте страницу, сохраните снова, когда интернет вернётся.",
            "Öğrenci ve grup değişiklikleri kaydedilmiyor. Sayfayı kapatmayın, internet gelince yeniden kaydedin.",
            "Änderungen an Studierenden und Gruppen werden nicht gespeichert. Seite nicht schließen; speichern Sie erneut, sobald das Internet wieder da ist.",
        ),
        "Tənzimləmə dəyişmir. İnternet qayıdanda açarı yenidən seçin.": (
            "The setting is not being changed. Set the switch again when the internet is back.",
            "Настройка не меняется. Переключите снова, когда интернет вернётся.",
            "Ayar değişmiyor. İnternet gelince anahtarı yeniden seçin.",
            "Die Einstellung wird nicht geändert. Schalten Sie erneut um, sobald das Internet wieder da ist.",
        ),
        "Sorğu cavabları hələ göndərilməyib. Səhifəni bağlamayın, internet qayıdanda davam edin.": (
            "Survey answers have not been sent yet. Do not close the page; continue when the internet is back.",
            "Ответы на опрос ещё не отправлены. Не закрывайте страницу, продолжите, когда интернет вернётся.",
            "Anket cevapları henüz gönderilmedi. Sayfayı kapatmayın, internet gelince devam edin.",
            "Umfrageantworten wurden noch nicht gesendet. Seite nicht schließen; fahren Sie fort, sobald das Internet wieder da ist.",
        ),
        "Fayl və sənədlər yüklənmir. Səhifəni bağlamayın, internet qayıdanda yenidən yükləyin.": (
            "Files and documents are not being uploaded. Do not close the page; upload again when the internet is back.",
            "Файлы и документы не загружаются. Не закрывайте страницу, загрузите снова, когда интернет вернётся.",
            "Dosya ve belgeler yüklenmiyor. Sayfayı kapatmayın, internet gelince yeniden yükleyin.",
            "Dateien und Dokumente werden nicht hochgeladen. Seite nicht schließen; laden Sie sie erneut hoch, sobald das Internet wieder da ist.",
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
