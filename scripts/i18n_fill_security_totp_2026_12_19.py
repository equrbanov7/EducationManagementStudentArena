#!/usr/bin/env python3
"""Sərtləşdirmə 2026-12-19 (Agent A): kənardan giriş üçün Authenticator (TOTP) — yalnız yeni msgid-lər.

Kontekst ``accounts.outside_totp`` (totp_verify.html, totp_enroll.html, profil kartı, views/auth/totp*.py).
Mövcud tərcümələrə toxunmur; təkrar işlətmək təhlükəsizdir. Yazma məntiqi
``i18n_fill_owner_decisions_2026_12_12.fill`` ilə eynidir.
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
        "accounts.outside_totp": {
            "İki addımlı təsdiq": t(
                "Two-step verification",
                "Двухэтапная проверка",
                "İki adımlı doğrulama",
                "Zwei-Schritt-Bestätigung",
            ),
            "İki addımlı təsdiq qoşulmayıb. Universitet şəbəkəsindən daxil olub kabinetdə qoşun.": t(
                "Two-step verification is not set up. Sign in from the university network and set it up in your account.",
                "Двухэтапная проверка не подключена. Войдите из сети университета и подключите её в кабинете.",
                "İki adımlı doğrulama etkin değil. Üniversite ağından giriş yapıp hesabınızda etkinleştirin.",
                "Die Zwei-Schritt-Bestätigung ist nicht eingerichtet. Melden Sie sich im Universitätsnetz an und richten Sie sie im Konto ein.",
            ),
            "Giriş səhifəsinə qayıt": t(
                "Back to sign-in",
                "Вернуться ко входу",
                "Giriş sayfasına dön",
                "Zurück zur Anmeldung",
            ),
            "Çox sayda yanlış kod daxil edildi. Bir neçə dəqiqə sonra yenidən cəhd edin.": t(
                "Too many wrong codes were entered. Try again in a few minutes.",
                "Введено слишком много неверных кодов. Повторите попытку через несколько минут.",
                "Çok fazla yanlış kod girildi. Birkaç dakika sonra tekrar deneyin.",
                "Zu viele falsche Codes eingegeben. Versuchen Sie es in einigen Minuten erneut.",
            ),
            "Universitet şəbəkəsindən kənardan daxil olursunuz. Authenticator tətbiqindəki (Google və ya Microsoft Authenticator) 6 rəqəmli kodu daxil edin.": t(
                "You are signing in from outside the university network. Enter the 6-digit code from your Authenticator app (Google or Microsoft Authenticator).",
                "Вы входите извне сети университета. Введите 6-значный код из приложения Authenticator (Google или Microsoft Authenticator).",
                "Üniversite ağı dışından giriş yapıyorsunuz. Authenticator uygulamasındaki (Google veya Microsoft Authenticator) 6 haneli kodu girin.",
                "Sie melden sich außerhalb des Universitätsnetzes an. Geben Sie den 6-stelligen Code aus Ihrer Authenticator-App (Google oder Microsoft Authenticator) ein.",
            ),
            "Yoxlanılır…": t(
                "Checking…",
                "Проверка…",
                "Kontrol ediliyor…",
                "Wird geprüft…",
            ),
            "Authenticator kodu (6 rəqəm)": t(
                "Authenticator code (6 digits)",
                "Код Authenticator (6 цифр)",
                "Authenticator kodu (6 hane)",
                "Authenticator-Code (6 Ziffern)",
            ),
            "Təsdiqlə və davam et": t(
                "Verify and continue",
                "Подтвердить и продолжить",
                "Doğrula ve devam et",
                "Bestätigen und fortfahren",
            ),
            "Telefonunuz yanınızda deyil?": t(
                "Don't have your phone with you?",
                "Нет телефона под рукой?",
                "Telefonunuz yanınızda değil mi?",
                "Haben Sie Ihr Telefon nicht dabei?",
            ),
            "Universitet daxilindən girişdə kod soruşulmur.": t(
                "No code is asked when signing in from inside the university.",
                "При входе изнутри университета код не запрашивается.",
                "Üniversite içinden girişte kod sorulmaz.",
                "Bei der Anmeldung innerhalb der Universität wird kein Code abgefragt.",
            ),
            "Telefonu itirmisinizsə, RİM mərkəzinə müraciət edin.": t(
                "If you have lost your phone, contact the RIM centre.",
                "Если вы потеряли телефон, обратитесь в центр RİM.",
                "Telefonunuzu kaybettiyseniz RİM merkezine başvurun.",
                "Wenn Sie Ihr Telefon verloren haben, wenden Sie sich an das RİM-Zentrum.",
            ),
            "Çıxış": t(
                "Sign out",
                "Выход",
                "Çıkış",
                "Abmelden",
            ),
            "İki addımlı təsdiqi qoşmaq": t(
                "Set up two-step verification",
                "Подключение двухэтапной проверки",
                "İki adımlı doğrulamayı etkinleştirme",
                "Zwei-Schritt-Bestätigung einrichten",
            ),
            "Kənardan ilk dəfə qoşulursunuz. Əvvəlcə %(email)s ünvanına göndərilən 6 rəqəmli kodu daxil edin.": t(
                "You are setting this up from outside for the first time. First enter the 6-digit code sent to %(email)s.",
                "Вы подключаете это извне впервые. Сначала введите 6-значный код, отправленный на %(email)s.",
                "Dışarıdan ilk kez etkinleştiriyorsunuz. Önce %(email)s adresine gönderilen 6 haneli kodu girin.",
                "Sie richten dies zum ersten Mal von außerhalb ein. Geben Sie zuerst den an %(email)s gesendeten 6-stelligen Code ein.",
            ),
            "Kodun vaxtı keçib": t(
                "The code has expired",
                "Срок действия кода истёк",
                "Kodun süresi doldu",
                "Der Code ist abgelaufen",
            ),
            "Kod %(minutes)s dəqiqə etibarlıdır — %(time)s-ə qədər.": t(
                "The code is valid for %(minutes)s minutes — until %(time)s.",
                "Код действителен %(minutes)s минут — до %(time)s.",
                "Kod %(minutes)s dakika geçerlidir — %(time)s saatine kadar.",
                "Der Code ist %(minutes)s Minuten gültig — bis %(time)s.",
            ),
            "Qalan vaxt:": t(
                "Time left:",
                "Осталось:",
                "Kalan süre:",
                "Verbleibende Zeit:",
            ),
            "E-poçt kodu (6 rəqəm)": t(
                "Email code (6 digits)",
                "Код из письма (6 цифр)",
                "E-posta kodu (6 hane)",
                "E-Mail-Code (6 Ziffern)",
            ),
            "Davam et": t(
                "Continue",
                "Продолжить",
                "Devam et",
                "Weiter",
            ),
            "Göndərilir…": t(
                "Sending…",
                "Отправка…",
                "Gönderiliyor…",
                "Wird gesendet…",
            ),
            "Kodu yenidən göndər ({s} san.)": t(
                "Resend code ({s} s)",
                "Отправить код повторно ({s} с)",
                "Kodu yeniden gönder ({s} sn)",
                "Code erneut senden ({s} s)",
            ),
            "Kodu yenidən göndər": t(
                "Resend code",
                "Отправить код повторно",
                "Kodu yeniden gönder",
                "Code erneut senden",
            ),
            "Hesabınızda e-poçt ünvanı yoxdur. İki addımlı təsdiqi universitet şəbəkəsindən kabinetdə qoşun və ya RİM mərkəzinə müraciət edin.": t(
                "Your account has no email address. Set up two-step verification in your account from the university network or contact the RIM centre.",
                "В вашей учётной записи нет адреса эл. почты. Подключите двухэтапную проверку в кабинете из сети университета или обратитесь в центр RİM.",
                "Hesabınızda e-posta adresi yok. İki adımlı doğrulamayı üniversite ağından hesabınızda etkinleştirin veya RİM merkezine başvurun.",
                "Ihr Konto hat keine E-Mail-Adresse. Richten Sie die Zwei-Schritt-Bestätigung im Universitätsnetz im Konto ein oder wenden Sie sich an das RİM-Zentrum.",
            ),
            "İki addımlı təsdiq artıq qoşulub. Yeni telefona keçmək üçün əvvəlcə hazırkı Authenticator kodunu daxil edin.": t(
                "Two-step verification is already set up. To move to a new phone, first enter the current Authenticator code.",
                "Двухэтапная проверка уже подключена. Чтобы перейти на новый телефон, сначала введите текущий код Authenticator.",
                "İki adımlı doğrulama zaten etkin. Yeni telefona geçmek için önce mevcut Authenticator kodunu girin.",
                "Die Zwei-Schritt-Bestätigung ist bereits eingerichtet. Um auf ein neues Telefon zu wechseln, geben Sie zuerst den aktuellen Authenticator-Code ein.",
            ),
            "Hazırkı Authenticator kodu": t(
                "Current Authenticator code",
                "Текущий код Authenticator",
                "Mevcut Authenticator kodu",
                "Aktueller Authenticator-Code",
            ),
            "Telefonda Google Authenticator və ya Microsoft Authenticator tətbiqini açın.": t(
                "Open the Google Authenticator or Microsoft Authenticator app on your phone.",
                "Откройте на телефоне приложение Google Authenticator или Microsoft Authenticator.",
                "Telefonda Google Authenticator veya Microsoft Authenticator uygulamasını açın.",
                "Öffnen Sie auf dem Telefon die App Google Authenticator oder Microsoft Authenticator.",
            ),
            "«Hesab əlavə et» seçib aşağıdakı QR kodu skan edin.": t(
                "Choose “Add account” and scan the QR code below.",
                "Выберите «Добавить аккаунт» и отсканируйте QR-код ниже.",
                "«Hesap ekle»yi seçip aşağıdaki QR kodu tarayın.",
                "Wählen Sie „Konto hinzufügen“ und scannen Sie den QR-Code unten.",
            ),
            "Tətbiqdə görünən 6 rəqəmli kodu daxil edib təsdiqləyin.": t(
                "Enter the 6-digit code shown in the app and confirm.",
                "Введите 6-значный код из приложения и подтвердите.",
                "Uygulamada görünen 6 haneli kodu girip onaylayın.",
                "Geben Sie den in der App angezeigten 6-stelligen Code ein und bestätigen Sie.",
            ),
            "Authenticator üçün QR kod": t(
                "QR code for Authenticator",
                "QR-код для Authenticator",
                "Authenticator için QR kod",
                "QR-Code für Authenticator",
            ),
            "QR skan olunmursa, açarı əl ilə daxil edin:": t(
                "If the QR code does not scan, enter the key manually:",
                "Если QR-код не сканируется, введите ключ вручную:",
                "QR kod taranmıyorsa anahtarı elle girin:",
                "Wenn der QR-Code nicht gescannt wird, geben Sie den Schlüssel manuell ein:",
            ),
            "Kopyalandı": t(
                "Copied",
                "Скопировано",
                "Kopyalandı",
                "Kopiert",
            ),
            "Kopyala": t(
                "Copy",
                "Копировать",
                "Kopyala",
                "Kopieren",
            ),
            "Tətbiqdəki kod (6 rəqəm)": t(
                "Code from the app (6 digits)",
                "Код из приложения (6 цифр)",
                "Uygulamadaki kod (6 hane)",
                "Code aus der App (6 Ziffern)",
            ),
            "Təsdiqlə və qoş": t(
                "Confirm and set up",
                "Подтвердить и подключить",
                "Onayla ve etkinleştir",
                "Bestätigen und einrichten",
            ),
            "Kabinetə qayıt": t(
                "Back to my account",
                "Вернуться в кабинет",
                "Hesabıma dön",
                "Zurück zum Konto",
            ),
            "İki addımlı təsdiq (Authenticator)": t(
                "Two-step verification (Authenticator)",
                "Двухэтапная проверка (Authenticator)",
                "İki adımlı doğrulama (Authenticator)",
                "Zwei-Schritt-Bestätigung (Authenticator)",
            ),
            "Qoşulub (%(date)s). Universitet şəbəkəsindən kənardan girişdə tətbiqdəki kod soruşulur.": t(
                "Set up (%(date)s). When signing in from outside the university network, the code from the app is requested.",
                "Подключено (%(date)s). При входе извне сети университета запрашивается код из приложения.",
                "Etkin (%(date)s). Üniversite ağı dışından girişte uygulamadaki kod sorulur.",
                "Eingerichtet (%(date)s). Bei der Anmeldung außerhalb des Universitätsnetzes wird der Code aus der App abgefragt.",
            ),
            "Qoşulmayıb. Universitet şəbəkəsindən kənardan giriş üçün Google və ya Microsoft Authenticator tətbiqini qoşun.": t(
                "Not set up. To sign in from outside the university network, set up the Google or Microsoft Authenticator app.",
                "Не подключено. Для входа извне сети университета подключите приложение Google или Microsoft Authenticator.",
                "Etkin değil. Üniversite ağı dışından giriş için Google veya Microsoft Authenticator uygulamasını etkinleştirin.",
                "Nicht eingerichtet. Um sich außerhalb des Universitätsnetzes anzumelden, richten Sie die App Google oder Microsoft Authenticator ein.",
            ),
            "Yeni telefona keçir": t(
                "Move to a new phone",
                "Перейти на новый телефон",
                "Yeni telefona geç",
                "Auf neues Telefon wechseln",
            ),
            "Qoş": t(
                "Set up",
                "Подключить",
                "Etkinleştir",
                "Einrichten",
            ),
            "Kod yanlışdır və ya vaxtı keçib. Tətbiqdəki təzə kodu daxil edin.": t(
                "The code is wrong or has expired. Enter the current code from the app.",
                "Код неверный или устарел. Введите свежий код из приложения.",
                "Kod yanlış veya süresi dolmuş. Uygulamadaki yeni kodu girin.",
                "Der Code ist falsch oder abgelaufen. Geben Sie den aktuellen Code aus der App ein.",
            ),
            "İki addımlı təsdiq qoşuldu.": t(
                "Two-step verification is set up.",
                "Двухэтапная проверка подключена.",
                "İki adımlı doğrulama etkinleştirildi.",
                "Die Zwei-Schritt-Bestätigung ist eingerichtet.",
            ),
            "Kod göndərilə bilmədi. Bir az sonra yenidən cəhd edin.": t(
                "The code could not be sent. Try again a little later.",
                "Не удалось отправить код. Повторите попытку чуть позже.",
                "Kod gönderilemedi. Biraz sonra tekrar deneyin.",
                "Der Code konnte nicht gesendet werden. Versuchen Sie es etwas später erneut.",
            ),
            "Təsdiq kodu e-poçt ünvanınıza göndərildi.": t(
                "A verification code was sent to your email address.",
                "Код подтверждения отправлен на ваш адрес эл. почты.",
                "Doğrulama kodu e-posta adresinize gönderildi.",
                "Ein Bestätigungscode wurde an Ihre E-Mail-Adresse gesendet.",
            ),
            "Authenticator-u dəyişmək yalnız universitet şəbəkəsindən mümkündür.": t(
                "The Authenticator can only be changed from the university network.",
                "Сменить Authenticator можно только из сети университета.",
                "Authenticator yalnızca üniversite ağından değiştirilebilir.",
                "Der Authenticator kann nur im Universitätsnetz geändert werden.",
            ),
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
                        lines.append("#, python-format")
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
