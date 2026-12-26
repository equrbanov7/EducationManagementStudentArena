#!/usr/bin/env python3
"""Jurnal qaralaması və ortaq kompüter mətnləri (2026-12-26) — tərcümələr (en, ru, tr, de).

Kataloqa yazan məntiq ``i18n_fill_exam_score_checks_2026_12_24.main``-dədir; təkrar işlətmək təhlükəsizdir.
"""

import i18n_fill_exam_score_checks_2026_12_24 as writer

ENTRIES = {
    "accounts.session": {
        "Başqa hesaba daxil olunub": (
            "Another account is signed in",
            "Выполнен вход в другую учётную запись",
            "Başka bir hesaba giriş yapılmış",
            "Ein anderes Konto ist angemeldet",
        ),
        "Səhifəni yenilə": ("Reload the page", "Обновить страницу", "Sayfayı yenile", "Seite neu laden"),
        "Bu brauzerdə başqa hesaba daxil olunub, ona görə məlumat göndərilmədi — davam etmək üçün öz hesabınızla yenidən daxil olun.": (
            "Another account is signed in on this browser, so nothing was sent — sign in with your own account again to continue.",
            "В этом браузере выполнен вход в другую учётную запись, поэтому данные не отправлены — чтобы продолжить, снова войдите в свою.",
            "Bu tarayıcıda başka bir hesaba giriş yapıldığı için bilgi gönderilmedi — devam etmek için kendi hesabınızla yeniden giriş yapın.",
            "In diesem Browser ist ein anderes Konto angemeldet, daher wurde nichts gesendet — melden Sie sich wieder mit Ihrem eigenen Konto an, um fortzufahren.",
        ),
    },
    "core.offline": {
        "Bu qeyd jurnalda artıq dəyişib, ona görə yazdığınız bərpa olunmadı: {text}": (
            "This record has already changed in the journal, so what you typed was not restored: {text}",
            "Эта запись в журнале уже изменилась, поэтому введённое вами не восстановлено: {text}",
            "Bu kayıt defterde zaten değişti, bu yüzden yazdığınız geri yüklenmedi: {text}",
            "Dieser Eintrag wurde im Journal bereits geändert, daher wurde Ihre Eingabe nicht wiederhergestellt: {text}",
        ),
        "Yazdığınız ballar bərpa olundu, amma hələ jurnala yazılmayıb — «Yadda saxla» düyməsini basın.": (
            "The scores you typed were restored but are not in the journal yet — press “Save”.",
            "Введённые вами баллы восстановлены, но ещё не записаны в журнал — нажмите «Сохранить».",
            "Yazdığınız puanlar geri yüklendi ama henüz deftere yazılmadı — «Kaydet» düğmesine basın.",
            "Ihre eingegebenen Punkte wurden wiederhergestellt, stehen aber noch nicht im Journal — klicken Sie auf „Speichern“.",
        ),
    },
}

if __name__ == "__main__":
    writer.ENTRIES = ENTRIES
    writer.main()
