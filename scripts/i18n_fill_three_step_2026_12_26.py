#!/usr/bin/env python3
"""Pilləli giriş: menyu göstəricisi və «Aktivləşdir» ekranı (2026-12-26) — tərcümələr (en, ru, tr, de).

Kataloqa yazan məntiq ``i18n_fill_exam_score_checks_2026_12_24.main``-dədir; təkrar işlətmək təhlükəsizdir.
"""

import i18n_fill_exam_score_checks_2026_12_24 as writer

ENTRIES = {
    "accounts.two_step": {
        "Sönülü": ("Off", "Выкл.", "Kapalı", "Aus"),
        "2 addım": ("2 steps", "2 шага", "2 adım", "2 Schritte"),
        "3 addım": ("3 steps", "3 шага", "3 adım", "3 Schritte"),
        "Söndürülüb": ("Turned off", "Выключено", "Kapalı", "Ausgeschaltet"),
        "Aktivləşdir": ("Turn on", "Включить", "Etkinleştir", "Aktivieren"),
        "Dəyiş": ("Change", "Изменить", "Değiştir", "Ändern"),
        "2 addımlı giriş": ("2-step sign-in", "Вход в 2 шага", "2 adımlı giriş", "Anmeldung in 2 Schritten"),
        "3 addımlı giriş": ("3-step sign-in", "Вход в 3 шага", "3 adımlı giriş", "Anmeldung in 3 Schritten"),
        "2 addımlı giriş aktivdir": (
            "2-step sign-in is on",
            "Вход в 2 шага включён",
            "2 adımlı giriş etkin",
            "Anmeldung in 2 Schritten ist aktiv",
        ),
        "3 addımlı giriş aktivdir": (
            "3-step sign-in is on",
            "Вход в 3 шага включён",
            "3 adımlı giriş etkin",
            "Anmeldung in 3 Schritten ist aktiv",
        ),
        "Üç addımlı giriş aktivləşdi.": (
            "Three-step sign-in is on.",
            "Вход в три шага включён.",
            "Üç adımlı giriş etkinleşti.",
            "Die Anmeldung in drei Schritten ist aktiv.",
        ),
        "Addım %(n)s / %(total)s": (
            "Step %(n)s of %(total)s",
            "Шаг %(n)s из %(total)s",
            "Adım %(n)s / %(total)s",
            "Schritt %(n)s von %(total)s",
        ),
        "Paroldan sonra e-poçtunuza gələn kod soruşulur.": (
            "After the password you enter a code sent to your e-mail.",
            "После пароля запрашивается код из письма на вашу эл. почту.",
            "Şifreden sonra e-postanıza gelen kod istenir.",
            "Nach dem Passwort wird ein Code aus Ihrer E-Mail abgefragt.",
        ),
        "E-poçt kodundan sonra telefondakı Authenticator tətbiqinin kodu da soruşulur.": (
            "After the e-mail code you also enter a code from the Authenticator app on your phone.",
            "После кода из письма запрашивается ещё и код приложения Authenticator на телефоне.",
            "E-posta kodundan sonra telefondaki Authenticator uygulamasının kodu da istenir.",
            "Nach dem E-Mail-Code wird auch der Code der Authenticator-App auf dem Telefon abgefragt.",
        ),
        "Qoşulub. Hesabınızın rolu üçün məcburidir.": (
            "On. Required for your account’s role.",
            "Включено. Обязательно для роли вашей учётной записи.",
            "Açık. Hesabınızın rolü için zorunludur.",
            "Aktiv. Für die Rolle Ihres Kontos vorgeschrieben.",
        ),
        "Üçüncü addımdır: əvvəlcə e-poçt kodunu qoşun.": (
            "This is the third step: turn on the e-mail code first.",
            "Это третий шаг: сначала включите код по эл. почте.",
            "Bu üçüncü adımdır: önce e-posta kodunu açın.",
            "Das ist der dritte Schritt: Aktivieren Sie zuerst den E-Mail-Code.",
        ),
        "Əlavə kod yalnız universitet şəbəkəsindən kənardan girəndə soruşulur. Parolunuzu bilən kənar şəxs hesabınıza girə bilməyəcək.": (
            "The extra code is asked only when you sign in from outside the university network. Someone who knows your password will not be able to get into your account.",
            "Дополнительный код запрашивается только при входе извне сети университета. Посторонний, знающий ваш пароль, не сможет войти в вашу учётную запись.",
            "Ek kod yalnızca üniversite ağı dışından girişte istenir. Şifrenizi bilen yabancı biri hesabınıza giremez.",
            "Der zusätzliche Code wird nur bei Anmeldung von außerhalb des Universitätsnetzes abgefragt. Wer nur Ihr Passwort kennt, kommt nicht in Ihr Konto.",
        ),
    },
}

if __name__ == "__main__":
    writer.ENTRIES = ENTRIES
    writer.main()
