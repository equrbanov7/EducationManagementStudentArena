#!/usr/bin/env python3
"""İmtahan balı səhifəsi internet kəsiləndə bağlanır (2026-12-24)."""

import i18n_fill_exam_score_checks_2026_12_24 as writer

ENTRIES = {
    "registrar.exam_score_offline": {
        "Yazılmamış bal yoxdur.": (
            "There are no unsaved scores.",
            "Незаписанных баллов нет.",
            "Kaydedilmemiş not yok.",
            "Es gibt keine ungespeicherten Punkte.",
        ),
        "Yazdığınız ballar bu kompüterdə saxlanılıb, itməyəcək.": (
            "The scores you entered are kept on this computer and will not be lost.",
            "Введённые баллы сохранены на этом компьютере и не пропадут.",
            "Girdiğiniz notlar bu bilgisayarda saklandı, kaybolmayacak.",
            "Die eingegebenen Punkte sind auf diesem Computer gespeichert und gehen nicht verloren.",
        ),
        "Yazdığınız ballar yalnız bu səhifədədir. Səhifəni bağlamayın və yeniləməyin.": (
            "The scores you entered exist only on this page. Do not close or refresh it.",
            "Введённые баллы есть только на этой странице. Не закрывайте и не обновляйте её.",
            "Girdiğiniz notlar yalnızca bu sayfada. Sayfayı kapatmayın ve yenilemeyin.",
            "Die eingegebenen Punkte sind nur auf dieser Seite. Schließen oder aktualisieren Sie sie nicht.",
        ),
        "Siyahı yoxlanılır, yazdığınız ballar yerində qalır…": (
            "Checking the list; the scores you entered stay in place…",
            "Список проверяется, введённые баллы остаются на месте…",
            "Liste kontrol ediliyor, girdiğiniz notlar yerinde kalıyor…",
            "Die Liste wird geprüft, Ihre eingegebenen Punkte bleiben erhalten…",
        ),
        "İnternet qayıtdı, səhifə yeniləndi. Davam edə bilərsiniz.": (
            "The internet is back and the page was refreshed. You can continue.",
            "Интернет появился, страница обновлена. Можно продолжать.",
            "İnternet geri geldi, sayfa yenilendi. Devam edebilirsiniz.",
            "Das Internet ist wieder da, die Seite wurde aktualisiert. Sie können fortfahren.",
        ),
        "İnternet qayıtdı. Yazdığınız ballar yerindədir, amma hələ sistemə yazılmayıb: «Balları yadda saxla» düyməsini basın.": (
            "The internet is back. Your scores are in place but not saved to the system yet: press “Save scores”.",
            "Интернет появился. Ваши баллы на месте, но ещё не записаны в систему: нажмите «Сохранить баллы».",
            "İnternet geri geldi. Notlarınız yerinde ama henüz sisteme kaydedilmedi: «Puanları kaydet» düğmesine basın.",
            "Das Internet ist wieder da. Ihre Punkte sind noch da, aber nicht im System gespeichert: Klicken Sie auf „Punkte speichern“.",
        ),
        "İnternet qayıtdı. Siyahı sistemdəki ballarla yeniləndi, balları bir də yoxlayın.": (
            "The internet is back. The list now shows the scores in the system; please check them again.",
            "Интернет появился. Список обновлён баллами из системы, проверьте их ещё раз.",
            "İnternet geri geldi. Liste sistemdeki notlarla yenilendi, notları tekrar kontrol edin.",
            "Das Internet ist wieder da. Die Liste zeigt nun die Punkte aus dem System; bitte prüfen Sie sie noch einmal.",
        ),
        "İnternet qayıtdı. Yazdıqlarınız yerindədir, qaldığınız yerdən davam edin.": (
            "The internet is back. Everything you entered is in place; continue where you left off.",
            "Интернет появился. Всё введённое на месте, продолжайте с того же места.",
            "İnternet geri geldi. Yazdıklarınız yerinde, kaldığınız yerden devam edin.",
            "Das Internet ist wieder da. Ihre Eingaben sind erhalten; machen Sie dort weiter, wo Sie aufgehört haben.",
        ),
        "İnternet kəsilib": (
            "No internet connection",
            "Нет интернета",
            "İnternet kesildi",
            "Keine Internetverbindung",
        ),
        "Bal yazmaq müvəqqəti dayandırıldı. Səhifəni bağlamayın: internet qayıdan kimi özü açılacaq.": (
            "Score entry is paused. Do not close the page: it will open by itself as soon as the internet is back.",
            "Ввод баллов временно остановлен. Не закрывайте страницу: она откроется сама, когда появится интернет.",
            "Not girişi geçici olarak durduruldu. Sayfayı kapatmayın: internet gelince kendiliğinden açılacak.",
            "Die Punkteeingabe ist pausiert. Schließen Sie die Seite nicht: Sie öffnet sich von selbst, sobald das Internet wieder da ist.",
        ),
        "İnternet qayıtdı": (
            "The internet is back",
            "Интернет появился",
            "İnternet geri geldi",
            "Das Internet ist wieder da",
        ),
    },
}

if __name__ == "__main__":
    writer.ENTRIES = ENTRIES
    writer.main()
