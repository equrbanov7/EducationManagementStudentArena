#!/usr/bin/env python3
"""İmtahan və imtahan balı ekranının yoxlama düzəlişləri (2026-12-24) — tərcümələr.

Yeni msgid-lər 5 kataloqa (az/en/ru/tr/de) əlavə olunur; təkrar işlətmək təhlükəsizdir.
"""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

ENTRIES = {
    "exams.form.exam.error": {
        "Bu imtahanı artıq tələbələr yazıb — kateqoriyanı final, midterm və digər növlər arasında dəyişmək olmaz. Lazımdırsa, düzgün kateqoriya ilə yeni imtahan yaradın.": (
            "Students have already taken this exam — its category cannot be changed between final, midterm and other types. If needed, create a new exam with the correct category.",
            "Студенты уже сдавали этот экзамен — менять категорию между финалом, мидтермом и другими видами нельзя. При необходимости создайте новый экзамен с правильной категорией.",
            "Öğrenciler bu sınava zaten girdi — kategori final, ara sınav ve diğer türler arasında değiştirilemez. Gerekirse doğru kategoriyle yeni bir sınav oluşturun.",
            "Studierende haben diese Prüfung bereits abgelegt — die Kategorie kann nicht mehr zwischen Final, Midterm und anderen Arten geändert werden. Erstellen Sie bei Bedarf eine neue Prüfung mit der richtigen Kategorie.",
        ),
    },
    "exams.subject_change": {
        "%(count)d tələbənin balı əl ilə yazılıb, düzəldilib, apellyasiya ilə dəyişib və ya 25%% imtahanına aiddir — ona avtomatik toxunulmaya bilər, köhnə jurnalda özünüz yoxlayın.": (
            "The scores of %(count)d students were entered by hand, corrected, changed by appeal or belong to the 25%% exam — they may not be moved automatically, so check them in the old journal yourself.",
            "Баллы %(count)d студентов введены вручную, исправлены, изменены апелляцией или относятся к экзамену 25%% — автоматически они могут не измениться, проверьте их в старом журнале сами.",
            "%(count)d öğrencinin puanı elle girilmiş, düzeltilmiş, itirazla değiştirilmiş veya %%25 sınavına ait — otomatik olarak değişmeyebilir, eski defterde kendiniz kontrol edin.",
            "Die Punkte von %(count)d Studierenden wurden von Hand eingetragen, korrigiert, durch Einspruch geändert oder gehören zur 25%%-Prüfung — sie werden eventuell nicht automatisch angepasst, prüfen Sie sie selbst im alten Journal.",
        ),
        "Balına avtomatik toxunulmayan tələbə (əl ilə yazılmış, düzəldilmiş, apellyasiyalı və ya 25%% nəticə): %(n)s. Köhnə jurnalda yoxlayın:": (
            "Students whose score was not changed automatically (entered by hand, corrected, appealed or a 25%% result): %(n)s. Check them in the old journal:",
            "Студенты, чей балл не изменён автоматически (введён вручную, исправлен, после апелляции или результат 25%%): %(n)s. Проверьте в старом журнале:",
            "Puanı otomatik değiştirilmeyen öğrenci (elle girilmiş, düzeltilmiş, itirazlı veya %%25 sonucu): %(n)s. Eski defterde kontrol edin:",
            "Studierende, deren Punkte nicht automatisch geändert wurden (von Hand eingetragen, korrigiert, mit Einspruch oder 25%%-Ergebnis): %(n)s. Prüfen Sie im alten Journal:",
        ),
        "Nəticələr yeni jurnala köçürülür — yekun saylar imtahan səhifəsindəki tarixçədə görünəcək.": (
            "Results are being moved to the new journal — the final counts will appear in the history on the exam page.",
            "Результаты переносятся в новый журнал — итоговые числа появятся в истории на странице экзамена.",
            "Sonuçlar yeni deftere aktarılıyor — kesin sayılar sınav sayfasındaki geçmişte görünecek.",
            "Die Ergebnisse werden in das neue Journal übertragen — die endgültigen Zahlen erscheinen im Verlauf auf der Prüfungsseite.",
        ),
        "Əl ilə yazılmış, düzəldilmiş və ya apellyasiyalı ballara toxunulmur.": (
            "Scores entered by hand, corrected or changed by appeal are not touched.",
            "Баллы, введённые вручную, исправленные или изменённые апелляцией, не затрагиваются.",
            "Elle girilmiş, düzeltilmiş veya itirazla değişmiş puanlara dokunulmaz.",
            "Von Hand eingetragene, korrigierte oder durch Einspruch geänderte Punkte bleiben unverändert.",
        ),
    },
    "exams.template.take_exam": {
        "Bu sualın vaxtı bitib, amma vaxtı qalan suallar var. «Xeyr» seçsəniz, həmin suallara qayıdacaqsınız.": (
            "Time for this question is up, but other questions still have time left. If you choose “No”, you will return to them.",
            "Время на этот вопрос истекло, но на другие вопросы время ещё есть. Если выбрать «Нет», вы вернётесь к ним.",
            "Bu sorunun süresi doldu, ancak süresi kalan sorular var. «Hayır» seçerseniz o sorulara dönersiniz.",
            "Die Zeit für diese Frage ist abgelaufen, für andere Fragen ist aber noch Zeit. Mit „Nein“ kehren Sie zu ihnen zurück.",
        ),
        "İmtahana giriş bağlanıb və ya sessiya bitib — cavablarınız serverə yazılmır. Yazdıqlarınız bu səhifədə saxlanılır. Nəzarətçiyə müraciət edin, sonra səhifəni yeniləyin.": (
            "Access to the exam has been closed or your session has ended — your answers are not reaching the server. What you wrote is kept on this page. Contact the invigilator, then reload the page.",
            "Доступ к экзамену закрыт или сессия завершена — ответы не записываются на сервер. Написанное сохраняется на этой странице. Обратитесь к наблюдателю, затем обновите страницу.",
            "Sınava erişim kapatıldı veya oturum sona erdi — cevaplarınız sunucuya yazılmıyor. Yazdıklarınız bu sayfada saklanıyor. Gözetmene başvurun, ardından sayfayı yenileyin.",
            "Der Zugang zur Prüfung wurde geschlossen oder die Sitzung ist beendet — Ihre Antworten werden nicht auf dem Server gespeichert. Ihre Eingaben bleiben auf dieser Seite erhalten. Wenden Sie sich an die Aufsicht und laden Sie danach die Seite neu.",
        ),
    },
    "registrar.exam_score_entry": {
        "Siyahıda görünməyən %%(n)s tələbənin yazılmamış balı qaralamada qalır": (
            "Unsaved scores of %%(n)s students not shown in the list stay in the draft",
            "Несохранённые баллы %%(n)s студентов, не показанных в списке, остаются в черновике",
            "Listede görünmeyen %%(n)s öğrencinin kaydedilmemiş puanı taslakta kalıyor",
            "Nicht gespeicherte Punkte von %%(n)s nicht angezeigten Studierenden bleiben im Entwurf",
        ),
        "Tələbənin 25% təkrar imtahan balı qüvvədədir — əsas imtahana güzəşt yekunu dəyişmir.": (
            "The student's 25% retake score is the one that counts — a concession on the main exam does not change the total.",
            "Действует балл пересдачи 25% — уступка по основному экзамену не меняет итог.",
            "Öğrencinin %25 tekrar sınavı puanı geçerlidir — ana sınava verilen ek puan toplamı değiştirmez.",
            "Es gilt das Ergebnis der 25%-Wiederholungsprüfung — ein Zuschlag auf die Hauptprüfung ändert das Gesamtergebnis nicht.",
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
