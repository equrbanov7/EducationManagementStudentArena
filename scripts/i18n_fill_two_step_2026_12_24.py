#!/usr/bin/env python3
"""Könüllü iki addımlı giriş və 25% şansının yeni pəncərələri (2026-12-24) — tərcümələr (en, ru, tr, de).

Kataloqa yazan məntiq ``i18n_fill_exam_score_checks_2026_12_24.main``-dədir; təkrar işlətmək təhlükəsizdir.
"""

import i18n_fill_exam_score_checks_2026_12_24 as writer

ENTRIES = {
    "accounts.exam_chance": {
        "Başqa səbəblə şans ver": (
            "Grant for another reason",
            "Дать шанс по другой причине",
            "Başka nedenle hak ver",
            "Aus anderem Grund gewähren",
        ),
        "Bütün qrupu seç": ("Select the whole group", "Выбрать всю группу", "Tüm grubu seç", "Ganze Gruppe auswählen"),
        "Seçilənlərə 25%% şansı ver": (
            "Grant the 25%% chance to selected",
            "Дать выбранным шанс 25%%",
            "Seçilenlere %%25 hakkı ver",
            "Ausgewählten die 25%%-Chance geben",
        ),
        "Səbəbi yazmaq məcburidir (ən azı __N__ simvol).": (
            "A written reason is required (at least __N__ characters).",
            "Причину указать обязательно (не менее __N__ символов).",
            "Nedeni yazmak zorunludur (en az __N__ karakter).",
            "Eine Begründung ist erforderlich (mindestens __N__ Zeichen).",
        ),
    },
    "exams.retake_exam": {
        "25%% şansı ver": ("Grant the 25%% chance", "Дать шанс 25%%", "%%25 hakkı ver", "25%%-Chance geben"),
        "25%% şansı verildi.": (
            "The 25%% chance has been granted.",
            "Шанс 25%% предоставлен.",
            "%%25 hakkı verildi.",
            "Die 25%%-Chance wurde gewährt.",
        ),
        "Səbəb": ("Reason", "Причина", "Neden", "Grund"),
        "Səbəb və sənəd yalnız audit jurnalında saxlanılır.": (
            "The reason and the document are kept only in the audit log.",
            "Причина и документ хранятся только в журнале аудита.",
            "Neden ve belge yalnızca denetim kaydında saklanır.",
            "Grund und Dokument werden nur im Prüfprotokoll gespeichert.",
        ),
        "Səbəbi yazıb şansı elə burada verin və ya «İcazə ver» ilə «Yenidən imtahan cəhdi» bölməsinə keçin.": (
            "Write the reason and grant the chance right here, or use “Give permission” to open the “Retake attempt” section.",
            "Укажите причину и дайте шанс прямо здесь или перейдите в раздел «Повторная попытка» кнопкой «Дать разрешение».",
            "Nedeni yazıp hakkı burada verin veya «İzin ver» ile «Yeniden sınav hakkı» bölümüne geçin.",
            "Geben Sie den Grund an und gewähren Sie die Chance gleich hier, oder öffnen Sie mit „Erlauben“ den Bereich „Wiederholungsversuch“.",
        ),
        "Səbəbi yazın — ən azı 10 simvol.": (
            "Write the reason — at least 10 characters.",
            "Укажите причину — не менее 10 символов.",
            "Nedeni yazın — en az 10 karakter.",
            "Geben Sie den Grund an — mindestens 10 Zeichen.",
        ),
        "Sənəd (istəyə bağlı)": (
            "Document (optional)",
            "Документ (необязательно)",
            "Belge (isteğe bağlı)",
            "Dokument (optional)",
        ),
        "Şans verilmədi. İnterneti yoxlayıb yenidən cəhd edin.": (
            "The chance was not granted. Check your connection and try again.",
            "Шанс не предоставлен. Проверьте интернет и попробуйте снова.",
            "Hak verilmedi. İnternetinizi kontrol edip yeniden deneyin.",
            "Die Chance wurde nicht gewährt. Prüfen Sie die Verbindung und versuchen Sie es erneut.",
        ),
        "Şansın niyə verildiyini yazın…": (
            "Write why the chance is granted…",
            "Напишите, почему даётся шанс…",
            "Hakkın neden verildiğini yazın…",
            "Schreiben Sie, warum die Chance gewährt wird…",
        ),
    },
    "accounts.rim.modal": {
        "Authenticator": ("Authenticator", "Authenticator", "Authenticator", "Authenticator"),
        "e-poçt kodu": ("e-mail code", "код по эл. почте", "e-posta kodu", "E-Mail-Code"),
        "Könüllü qoşub: %(methods)s. Universitet şəbəkəsindən kənardan girişdə kod soruşulur.": (
            "Enabled voluntarily: %(methods)s. A code is requested when signing in from outside the university network.",
            "Подключено добровольно: %(methods)s. Код запрашивается при входе не из сети университета.",
            "Gönüllü olarak açılmış: %(methods)s. Üniversite ağı dışından girişte kod istenir.",
            "Freiwillig aktiviert: %(methods)s. Bei Anmeldung von außerhalb des Universitätsnetzes wird ein Code verlangt.",
        ),
    },
    "accounts.two_step": {
        "%(email)s ünvanına göndərilən 6 rəqəmli kodu daxil edin.": (
            "Enter the 6-digit code sent to %(email)s.",
            "Введите 6-значный код, отправленный на %(email)s.",
            "%(email)s adresine gönderilen 6 haneli kodu girin.",
            "Geben Sie den an %(email)s gesendeten 6-stelligen Code ein.",
        ),
        "Authenticator kodu ilə təsdiqlə": (
            "Confirm with an Authenticator code",
            "Подтвердить кодом Authenticator",
            "Authenticator koduyla onayla",
            "Mit Authenticator-Code bestätigen",
        ),
        "Authenticator tətbiqi": (
            "Authenticator app",
            "Приложение Authenticator",
            "Authenticator uygulaması",
            "Authenticator-App",
        ),
        "Authenticator tətbiqindəki 6 rəqəmli kodu daxil edin.": (
            "Enter the 6-digit code from your Authenticator app.",
            "Введите 6-значный код из приложения Authenticator.",
            "Authenticator uygulamasındaki 6 haneli kodu girin.",
            "Geben Sie den 6-stelligen Code aus der Authenticator-App ein.",
        ),
        "Authenticator-u qoş və ya dəyiş": (
            "Set up or change Authenticator",
            "Подключить или сменить Authenticator",
            "Authenticator'ı kur veya değiştir",
            "Authenticator einrichten oder ändern",
        ),
        "Birini və ya hər ikisini qoşa bilərsiniz. Kod yalnız universitet şəbəkəsindən kənardan girişdə soruşulur.": (
            "You can enable one or both. A code is requested only when you sign in from outside the university network.",
            "Можно включить один или оба способа. Код запрашивается только при входе не из сети университета.",
            "Birini veya ikisini de açabilirsiniz. Kod yalnızca üniversite ağı dışından girişte istenir.",
            "Sie können eine oder beide Methoden aktivieren. Der Code wird nur bei Anmeldung von außerhalb des Universitätsnetzes verlangt.",
        ),
        "Bu ehtiyat kodlarını indi yazıb saxlayın — bir daha göstərilməyəcək. Telefonunuz yanınızda olmayanda hər kod bir dəfə işləyir.": (
            "Save these backup codes now — they will not be shown again. Each code works once when you do not have your phone.",
            "Сохраните эти резервные коды сейчас — больше они не покажутся. Каждый код срабатывает один раз, если телефона нет под рукой.",
            "Bu yedek kodları şimdi kaydedin — bir daha gösterilmeyecek. Telefonunuz yanınızda değilken her kod bir kez çalışır.",
            "Bewahren Sie diese Ersatzcodes jetzt auf — sie werden nicht erneut angezeigt. Jeder Code funktioniert einmal, wenn Sie Ihr Telefon nicht dabeihaben.",
        ),
        "Davam et": ("Continue", "Продолжить", "Devam et", "Weiter"),
        "Davam etmək üçün hazırkı parolunuzu yazın": (
            "Enter your current password to continue",
            "Чтобы продолжить, введите текущий пароль",
            "Devam etmek için mevcut şifrenizi yazın",
            "Geben Sie zum Fortfahren Ihr aktuelles Passwort ein",
        ),
        "E-poçt kodu": ("E-mail code", "Код по эл. почте", "E-posta kodu", "E-Mail-Code"),
        "E-poçta kod göndər": (
            "Send a code by e-mail",
            "Отправить код на эл. почту",
            "E-postaya kod gönder",
            "Code per E-Mail senden",
        ),
        "Ehtiyat kodları": ("Backup codes", "Резервные коды", "Yedek kodlar", "Ersatzcodes"),
        "Ehtiyat kodu": ("Backup code", "Резервный код", "Yedek kod", "Ersatzcode"),
        "Ehtiyat kodu ilə daxil ol": (
            "Sign in with a backup code",
            "Войти по резервному коду",
            "Yedek kodla giriş yap",
            "Mit Ersatzcode anmelden",
        ),
        "Geri": ("Back", "Назад", "Geri", "Zurück"),
        "Google və ya Microsoft Authenticator. Ən etibarlı üsuldur.": (
            "Google or Microsoft Authenticator. The most secure method.",
            "Google или Microsoft Authenticator. Самый надёжный способ.",
            "Google veya Microsoft Authenticator. En güvenli yöntem.",
            "Google oder Microsoft Authenticator. Die sicherste Methode.",
        ),
        "Göndərilir…": ("Sending…", "Отправка…", "Gönderiliyor…", "Wird gesendet…"),
        "Hesabınızda e-poçt ünvanı yoxdur.": (
            "Your account has no e-mail address.",
            "В вашем аккаунте нет адреса эл. почты.",
            "Hesabınızda e-posta adresi yok.",
            "Ihr Konto hat keine E-Mail-Adresse.",
        ),
        "Hesabınızın rolu üçün Authenticator onsuz da məcburidir: universitet şəbəkəsindən kənardan girişdə tətbiqin kodu soruşulur.": (
            "Authenticator is already mandatory for your role: the app code is requested when you sign in from outside the university network.",
            "Для вашей роли Authenticator уже обязателен: код приложения запрашивается при входе не из сети университета.",
            "Rolünüz için Authenticator zaten zorunludur: üniversite ağı dışından girişte uygulama kodu istenir.",
            "Für Ihre Rolle ist der Authenticator bereits Pflicht: Bei Anmeldung von außerhalb des Universitätsnetzes wird der App-Code verlangt.",
        ),
        "Kabinetə qayıt": ("Back to the cabinet", "Вернуться в кабинет", "Panele dön", "Zurück zum Kabinett"),
        "Kod %(email)s ünvanına göndərilir.": (
            "The code is sent to %(email)s.",
            "Код отправляется на %(email)s.",
            "Kod %(email)s adresine gönderilir.",
            "Der Code wird an %(email)s gesendet.",
        ),
        "Kod (6 rəqəm)": ("Code (6 digits)", "Код (6 цифр)", "Kod (6 hane)", "Code (6 Ziffern)"),
        "Kod göndərilə bilmədi. Bir az sonra yenidən cəhd edin.": (
            "The code could not be sent. Try again a little later.",
            "Не удалось отправить код. Попробуйте чуть позже.",
            "Kod gönderilemedi. Biraz sonra yeniden deneyin.",
            "Der Code konnte nicht gesendet werden. Versuchen Sie es später erneut.",
        ),
        "Kod yanlışdır və ya vaxtı keçib.": (
            "The code is wrong or has expired.",
            "Код неверен или истёк.",
            "Kod yanlış veya süresi dolmuş.",
            "Der Code ist falsch oder abgelaufen.",
        ),
        "Kodu ala bilmirsiniz?": (
            "Can't get the code?",
            "Не получается получить код?",
            "Kodu alamıyor musunuz?",
            "Kein Code verfügbar?",
        ),
        "Kodu yenidən göndər": (
            "Resend the code",
            "Отправить код ещё раз",
            "Kodu yeniden gönder",
            "Code erneut senden",
        ),
        "Kodu yenidən göndər ({s} san.)": (
            "Resend the code ({s} s)",
            "Отправить код ещё раз ({s} с)",
            "Kodu yeniden gönder ({s} sn.)",
            "Code erneut senden ({s} Sek.)",
        ),
        "Könüllüdür: istəsəniz, universitet şəbəkəsindən kənardan girişdə paroldan sonra əlavə kod da soruşulsun. Parolunuzu bilən kənar şəxs hesabınıza girə bilməyəcək.": (
            "This is optional: if you wish, an extra code is requested after your password when you sign in from outside the university network. Someone who knows your password will not be able to get in.",
            "Это добровольно: при входе не из сети университета после пароля будет запрашиваться дополнительный код. Посторонний, узнавший пароль, не сможет войти.",
            "Gönüllüdür: isterseniz üniversite ağı dışından girişte şifreden sonra ek bir kod da istenir. Şifrenizi bilen bir yabancı hesabınıza giremez.",
            "Freiwillig: Auf Wunsch wird bei Anmeldung von außerhalb des Universitätsnetzes nach dem Passwort ein zusätzlicher Code verlangt. Wer nur Ihr Passwort kennt, kommt nicht hinein.",
        ),
        "Parol yanlışdır.": ("The password is wrong.", "Неверный пароль.", "Şifre yanlış.", "Das Passwort ist falsch."),
        "Qalan kod: %(n)s": (
            "Codes left: %(n)s",
            "Осталось кодов: %(n)s",
            "Kalan kod: %(n)s",
            "Verbleibende Codes: %(n)s",
        ),
        "Qoş": ("Enable", "Включить", "Aç", "Aktivieren"),
        "Qoşulub": ("Enabled", "Включено", "Açık", "Aktiviert"),
        "Saxladığınız ehtiyat kodlarından birini daxil edin.": (
            "Enter one of your saved backup codes.",
            "Введите один из сохранённых резервных кодов.",
            "Kaydettiğiniz yedek kodlardan birini girin.",
            "Geben Sie einen Ihrer gespeicherten Ersatzcodes ein.",
        ),
        "Söndür": ("Turn off", "Выключить", "Kapat", "Deaktivieren"),
        "Telefonu itirmisinizsə, RİM mərkəzinə müraciət edin.": (
            "If you have lost your phone, contact the RİM centre.",
            "Если вы потеряли телефон, обратитесь в центр RİM.",
            "Telefonunuzu kaybettiyseniz RİM merkezine başvurun.",
            "Wenn Sie Ihr Telefon verloren haben, wenden Sie sich an das RİM-Zentrum.",
        ),
        "Təsdiq kodu e-poçt ünvanınıza göndərildi.": (
            "A confirmation code was sent to your e-mail.",
            "Код подтверждения отправлен на вашу эл. почту.",
            "Onay kodu e-posta adresinize gönderildi.",
            "Ein Bestätigungscode wurde an Ihre E-Mail gesendet.",
        ),
        "Təsdiqlə və davam et": (
            "Confirm and continue",
            "Подтвердить и продолжить",
            "Onayla ve devam et",
            "Bestätigen und fortfahren",
        ),
        "Təsdiqlə və qoş": (
            "Confirm and enable",
            "Подтвердить и включить",
            "Onayla ve aç",
            "Bestätigen und aktivieren",
        ),
        "Universitet daxilindən girişdə kod soruşulmur.": (
            "No code is requested when signing in inside the university.",
            "При входе из университета код не запрашивается.",
            "Üniversite içinden girişte kod istenmez.",
            "Bei Anmeldung innerhalb der Universität wird kein Code verlangt.",
        ),
        "Yazıb saxladım": ("I have saved them", "Я сохранил(а) коды", "Kaydettim", "Ich habe sie gespeichert"),
        "Yenilə": ("Renew", "Обновить", "Yenile", "Erneuern"),
        "Yoxlanılır…": ("Checking…", "Проверка…", "Kontrol ediliyor…", "Wird geprüft…"),
        "Çıxış": ("Sign out", "Выйти", "Çıkış", "Abmelden"),
        "Üsul söndürüldü.": (
            "The method has been turned off.",
            "Способ выключен.",
            "Yöntem kapatıldı.",
            "Die Methode wurde deaktiviert.",
        ),
        "İki addımlı giriş": (
            "Two-step sign-in",
            "Двухэтапный вход",
            "İki adımlı giriş",
            "Anmeldung in zwei Schritten",
        ),
        "İki addımlı giriş aktivləşdi.": (
            "Two-step sign-in is on.",
            "Двухэтапный вход включён.",
            "İki adımlı giriş etkinleşti.",
            "Die Anmeldung in zwei Schritten ist aktiv.",
        ),
        "Əvvəlcə kabinetdə «Şifrəni dəyiş» bölməsindən parol təyin edin.": (
            "First set a password in the “Change password” section of the cabinet.",
            "Сначала задайте пароль в разделе «Сменить пароль» в кабинете.",
            "Önce panelde «Şifre değiştir» bölümünden şifre belirleyin.",
            "Legen Sie zuerst im Bereich „Passwort ändern“ ein Passwort fest.",
        ),
    },
}

if __name__ == "__main__":
    writer.ENTRIES = ENTRIES
    writer.main()
