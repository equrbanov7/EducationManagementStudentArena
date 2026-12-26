#!/usr/bin/env python3
"""Sənəd dövriyyəsində şəxsi elektron imza, imzalanmış nüsxə və universitetin möhürü (2026-12-27) — en, ru, tr, de.

Kataloqa yazan məntiq ``i18n_fill_exam_score_checks_2026_12_24.main``-dədir; təkrar işlətmək təhlükəsizdir.
"""

import i18n_fill_exam_score_checks_2026_12_24 as writer

_PERSONAL = (
    "Personal electronic signature",
    "Личная электронная подпись",
    "Kişisel elektronik imza",
    "Persönliche elektronische Signatur",
)
_SEAL = ("University seal", "Печать университета", "Üniversite mührü", "Siegel der Universität")

ENTRIES = {
    "esd.check": {
        "Bu universitetin imzası deyil": (
            "Not a signature of this university",
            "Не является подписью этого университета",
            "Bu üniversitenin imzası değil",
            "Keine Signatur dieser Universität",
        ),
        "Etibarlıdır": ("Valid", "Действительна", "Geçerli", "Gültig"),
        "Fayl oxunmur": (
            "The file cannot be read",
            "Файл не читается",
            "Dosya okunamıyor",
            "Die Datei ist nicht lesbar",
        ),
        "Faylda imza yoxdur": (
            "The file has no signature",
            "В файле нет подписи",
            "Dosyada imza yok",
            "Die Datei enthält keine Signatur",
        ),
        "İmza ləğv edilib": (
            "The signature has been revoked",
            "Подпись отозвана",
            "İmza iptal edilmiş",
            "Die Signatur wurde widerrufen",
        ),
        "İmza müddətindən kənarda atılıb": (
            "Signed outside the validity period",
            "Подписано вне срока действия",
            "Geçerlilik süresi dışında imzalanmış",
            "Außerhalb der Gültigkeitsdauer signiert",
        ),
        "İmzadan sonra dəyişdirilib": (
            "Changed after signing",
            "Изменено после подписания",
            "İmzadan sonra değiştirilmiş",
            "Nach der Signatur geändert",
        ),
    },
    "esd.copy": {"Universitetin möhürü": _SEAL, "Şəxsi elektron imza": _PERSONAL},
    "esd.error": {
        "Bu sənədə möhür vurulmur.": (
            "This document is not sealed.",
            "На этот документ печать не ставится.",
            "Bu belge mühürlenmez.",
            "Dieses Dokument wird nicht gesiegelt.",
        ),
        "Bu versiyada elektron imza yoxdur.": (
            "This version has no electronic signature.",
            "В этой версии нет электронной подписи.",
            "Bu sürümde elektronik imza yok.",
            "Diese Version enthält keine elektronische Signatur.",
        ),
        "Faylın içindəki əvvəlki imza təsdiqlənmədi — üstünə möhür vurmaq olmaz.": (
            "An earlier signature in the file could not be confirmed, so the file cannot be sealed.",
            "Прежняя подпись в файле не подтвердилась — ставить поверх неё печать нельзя.",
            "Dosyadaki önceki imza doğrulanamadı; üzerine mühür basılamaz.",
            "Eine frühere Signatur in der Datei wurde nicht bestätigt, daher kann nicht gesiegelt werden.",
        ),
        "Hazırda çox sayda fayl yoxlanılır. Bir az sonra yenidən cəhd edin.": (
            "Many files are being checked right now. Please try again shortly.",
            "Сейчас проверяется много файлов. Повторите попытку чуть позже.",
            "Şu anda çok sayıda dosya kontrol ediliyor. Biraz sonra tekrar deneyin.",
            "Derzeit werden viele Dateien geprüft. Bitte versuchen Sie es in Kürze erneut.",
        ),
        "Hazırda çox sayda fayl yoxlanılır. Bir az sonra yenidən yoxlayın.": (
            "Many files are being checked right now. Please check again shortly.",
            "Сейчас проверяется много файлов. Проверьте ещё раз чуть позже.",
            "Şu anda çok sayıda dosya kontrol ediliyor. Biraz sonra yeniden kontrol edin.",
            "Derzeit werden viele Dateien geprüft. Bitte prüfen Sie in Kürze noch einmal.",
        ),
        "Möhür vurmaq alınmadı. Bir az sonra yenidən cəhd edin.": (
            "The document could not be sealed. Please try again shortly.",
            "Не удалось поставить печать. Повторите попытку чуть позже.",
            "Mühür basılamadı. Biraz sonra tekrar deneyin.",
            "Das Siegel konnte nicht angebracht werden. Bitte versuchen Sie es in Kürze erneut.",
        ),
        "Qüvvədə olan şəxsi elektron imzanız yoxdur. Səhifəni yeniləyib yenidən yoxlayın.": (
            "You have no valid personal electronic signature. Refresh the page and check again.",
            "У вас нет действующей личной электронной подписи. Обновите страницу и проверьте ещё раз.",
            "Geçerli bir kişisel elektronik imzanız yok. Sayfayı yenileyip tekrar kontrol edin.",
            "Sie haben keine gültige persönliche elektronische Signatur. Laden Sie die Seite neu und prüfen Sie erneut.",
        ),
        "Sənəd bu arada dəyişib. Yenidən cəhd edin.": (
            "The document has changed in the meantime. Please try again.",
            "Документ за это время изменился. Повторите попытку.",
            "Belge bu arada değişti. Tekrar deneyin.",
            "Das Dokument wurde inzwischen geändert. Bitte versuchen Sie es erneut.",
        ),
        "Sənədi bu arada başqa şəxs imzaladı, yenidən imzalayın.": (
            "Someone else has signed the document in the meantime. Please sign again.",
            "За это время документ подписал другой человек. Подпишите ещё раз.",
            "Bu arada belgeyi başka biri imzaladı, yeniden imzalayın.",
            "Inzwischen hat eine andere Person das Dokument signiert. Bitte signieren Sie erneut.",
        ),
        "Universitetin işlək elektron möhürü yoxdur. RİM-ə bildirin.": (
            "The university has no active electronic seal. Please inform the RIM.",
            "У университета нет действующей электронной печати. Сообщите в РИМ.",
            "Üniversitenin etkin bir elektronik mührü yok. RİM'e bildirin.",
            "Die Universität hat kein aktives elektronisches Siegel. Bitte informieren Sie das RIM.",
        ),
        "İmzaya gedən PDF {limit} MB-dan böyük olmamalıdır.": (
            "A PDF sent for signature must not be larger than {limit} MB.",
            "PDF, отправляемый на подпись, не должен превышать {limit} МБ.",
            "İmzaya gönderilen PDF {limit} MB'den büyük olmamalıdır.",
            "Eine zur Signatur gesendete PDF-Datei darf höchstens {limit} MB groß sein.",
        ),
        "Şəxsi elektron imzanız var — sənəd yalnız onunla imzalanır. Səhifəni yeniləyib davam edin.": (
            "You have a personal electronic signature, so the document can only be signed with it. "
            "Refresh the page and continue.",
            "У вас есть личная электронная подпись — документ подписывается только ею. "
            "Обновите страницу и продолжите.",
            "Kişisel elektronik imzanız var; belge yalnızca onunla imzalanır. Sayfayı yenileyip devam edin.",
            "Sie haben eine persönliche elektronische Signatur; das Dokument kann nur damit signiert werden. "
            "Laden Sie die Seite neu und fahren Sie fort.",
        ),
    },
    "esd.event": {
        "Universitetin möhürü vuruldu": (
            "University seal applied",
            "Поставлена печать университета",
            "Üniversite mührü basıldı",
            "Siegel der Universität angebracht",
        )
    },
    "esd.signature": {
        "Hesab təsdiqi ilə imza": (
            "Signed by account confirmation",
            "Подписано подтверждением учётной записи",
            "Hesap onayı ile imza",
            "Unterzeichnung per Kontobestätigung",
        ),
        "Şəxsi elektron imza": _PERSONAL,
    },
    "esd.ui": {
        "Bu brauzer elektron imzanı dəstəkləmir. Brauzeri yeniləyin və ya başqasını açın.": (
            "This browser does not support the electronic signature. Update it or use another one.",
            "Этот браузер не поддерживает электронную подпись. Обновите его или откройте другой.",
            "Bu tarayıcı elektronik imzayı desteklemiyor. Tarayıcıyı güncelleyin veya başka birini açın.",
            "Dieser Browser unterstützt die elektronische Signatur nicht. Aktualisieren Sie ihn oder verwenden Sie "
            "einen anderen.",
        ),
        "Elektron imza alanda özünüz qoyduğunuz parol. O, bu cihazdan kənara çıxmır.": (
            "The password you chose when you got your electronic signature. It never leaves this device.",
            "Пароль, который вы сами задали при получении электронной подписи. Он не покидает это устройство.",
            "Elektronik imza alırken kendiniz belirlediğiniz parola. Bu cihazın dışına çıkmaz.",
            "Das Passwort, das Sie beim Erhalt der elektronischen Signatur gewählt haben. Es verlässt dieses Gerät "
            "nicht.",
        ),
        "Faylın yekun nəticəsi": (
            "Overall result for the file",
            "Общий результат по файлу",
            "Dosyanın genel sonucu",
            "Gesamtergebnis für die Datei",
        ),
        "Hesab parolu və kod təsdiqləndi.": (
            "Account password and code confirmed.",
            "Пароль учётной записи и код подтверждены.",
            "Hesap parolası ve kod doğrulandı.",
            "Kontopasswort und Code wurden bestätigt.",
        ),
        "Hesab təsdiqi ilə imza: sistemdə sizin adınızdan, tarix və vaxtla yazılır və geri götürülmür.": (
            "Signing by account confirmation: it is recorded in the system in your name with the date and time "
            "and cannot be withdrawn.",
            "Подписание подтверждением учётной записи: записывается в системе от вашего имени с датой и временем "
            "и не отзывается.",
            "Hesap onayı ile imza: sistemde sizin adınıza, tarih ve saatle kaydedilir ve geri alınmaz.",
            "Unterzeichnung per Kontobestätigung: Sie wird im System in Ihrem Namen mit Datum und Uhrzeit "
            "gespeichert und kann nicht zurückgenommen werden.",
        ),
        "Hesabınızın parolunu yazın.": (
            "Enter your account password.",
            "Введите пароль своей учётной записи.",
            "Hesabınızın parolasını yazın.",
            "Geben Sie Ihr Kontopasswort ein.",
        ),
        "Möhür son imzalanmış nüsxəyə vurulur, reyestr nömrəsi dəyişmir.": (
            "The seal is applied to the latest signed copy; the registration number does not change.",
            "Печать ставится на последний подписанный экземпляр, регистрационный номер не меняется.",
            "Mühür son imzalı nüshaya basılır, kayıt numarası değişmez.",
            "Das Siegel wird auf der letzten signierten Fassung angebracht; die Registernummer ändert sich nicht.",
        ),
        "Möhür vuruldu.": (
            "The seal has been applied.",
            "Печать поставлена.",
            "Mühür basıldı.",
            "Das Siegel wurde angebracht.",
        ),
        "Möhür vurulmayıb. Sənəd qeydiyyata alınıb, nömrəsi qüvvədədir.": (
            "Not sealed. The document is registered and its number is valid.",
            "Печать не поставлена. Документ зарегистрирован, его номер действителен.",
            "Mühür basılmadı. Belge kayda alındı, numarası geçerlidir.",
            "Nicht gesiegelt. Das Dokument ist registriert, seine Nummer ist gültig.",
        ),
        "Möhürü vur": ("Apply the seal", "Поставить печать", "Mührü bas", "Siegel anbringen"),
        "Mənim elektron imzam": (
            "My electronic signature",
            "Моя электронная подпись",
            "Elektronik imzam",
            "Meine elektronische Signatur",
        ),
        "Sistemə girəndə yazdığınız parol.": (
            "The password you use to sign in to the system.",
            "Пароль, который вы вводите при входе в систему.",
            "Sisteme girerken yazdığınız parola.",
            "Das Passwort, mit dem Sie sich im System anmelden.",
        ),
        "Sənədi faylın özünə yazılan şəxsi elektron imza ilə imzalamaq istəyirsinizsə:": (
            "If you want to sign with a personal electronic signature that is written into the file itself:",
            "Если хотите подписывать личной электронной подписью, которая записывается в сам файл:",
            "Belgeyi, dosyanın kendisine yazılan kişisel elektronik imza ile imzalamak isterseniz:",
            "Wenn Sie mit einer persönlichen elektronischen Signatur unterzeichnen möchten, die in die Datei selbst "
            "geschrieben wird:",
        ),
        "Sənədə universitetin möhürü vurulsun?": (
            "Apply the university seal to the document?",
            "Поставить на документ печать университета?",
            "Belgeye üniversite mührü basılsın mı?",
            "Siegel der Universität auf dem Dokument anbringen?",
        ),
        "Telefonunuzdakı tətbiqin göstərdiyi 6 rəqəm.": (
            "The 6 digits shown by the app on your phone.",
            "6 цифр, которые показывает приложение на вашем телефоне.",
            "Telefonunuzdaki uygulamanın gösterdiği 6 rakam.",
            "Die 6 Ziffern, die die App auf Ihrem Telefon anzeigt.",
        ),
        "Yoxlanılır…": ("Checking…", "Проверяется…", "Kontrol ediliyor…", "Wird geprüft…"),
        "fayl yüklənəndə içində idi": (
            "already in the file when it was uploaded",
            "уже была в файле при загрузке",
            "dosya yüklendiğinde içindeydi",
            "beim Hochladen bereits in der Datei enthalten",
        ),
        "imzalanmış": ("signed", "подписанный", "imzalı", "signiert"),
        "İmza bu cihazda hazırlanır…": (
            "The signature is being prepared on this device…",
            "Подпись готовится на этом устройстве…",
            "İmza bu cihazda hazırlanıyor…",
            "Die Signatur wird auf diesem Gerät vorbereitet…",
        ),
        "İmza parolu yanlışdır. Yalnız onu yenidən yazın — hesab parolu və kod artıq təsdiqlənib.": (
            "The signature password is wrong. Enter only that again — the account password and code are already "
            "confirmed.",
            "Пароль подписи неверный. Введите заново только его — пароль учётной записи и код уже подтверждены.",
            "İmza parolası yanlış. Yalnızca onu yeniden yazın; hesap parolası ve kod zaten doğrulandı.",
            "Das Signaturpasswort ist falsch. Geben Sie nur dieses erneut ein – Kontopasswort und Code sind bereits "
            "bestätigt.",
        ),
        "İmza parolu yerinə hesab parolu yazılıb. Bu iki parol fərqlidir.": (
            "You entered the account password instead of the signature password. They are two different passwords.",
            "Вместо пароля подписи введён пароль учётной записи. Это два разных пароля.",
            "İmza parolası yerine hesap parolası yazıldı. Bu iki parola farklıdır.",
            "Statt des Signaturpassworts wurde das Kontopasswort eingegeben. Das sind zwei verschiedene Passwörter.",
        ),
        "İmza parolu": ("Signature password", "Пароль подписи", "İmza parolası", "Signaturpasswort"),
        "İmza parolunu yazın.": (
            "Enter the signature password.",
            "Введите пароль подписи.",
            "İmza parolasını yazın.",
            "Geben Sie das Signaturpasswort ein.",
        ),
        "İmza sənədə yazılır və yoxlanılır…": (
            "The signature is being written to the document and checked…",
            "Подпись записывается в документ и проверяется…",
            "İmza belgeye yazılıyor ve kontrol ediliyor…",
            "Die Signatur wird in das Dokument geschrieben und geprüft…",
        ),
        "İmza üçün ayrılan vaxt bitdi. Hesab parolunu və yeni kodu yazıb yenidən başlayın.": (
            "The time for signing has run out. Enter the account password and a new code to start again.",
            "Время на подписание истекло. Введите пароль учётной записи и новый код и начните заново.",
            "İmza için ayrılan süre doldu. Hesap parolasını ve yeni kodu yazıp yeniden başlayın.",
            "Die Zeit für die Signatur ist abgelaufen. Geben Sie Kontopasswort und einen neuen Code ein und beginnen "
            "Sie erneut.",
        ),
        "İmzalanmış nüsxə": ("Signed copy", "Подписанный экземпляр", "İmzalı nüsha", "Signierte Fassung"),
        "İmzaları yoxla": ("Check signatures", "Проверить подписи", "İmzaları kontrol et", "Signaturen prüfen"),
        "Şəxsi elektron imzanız faylın özünə yazılır və geri götürülmür.": (
            "Your personal electronic signature is written into the file itself and cannot be withdrawn.",
            "Ваша личная электронная подпись записывается в сам файл и не отзывается.",
            "Kişisel elektronik imzanız dosyanın kendisine yazılır ve geri alınmaz.",
            "Ihre persönliche elektronische Signatur wird in die Datei selbst geschrieben und kann nicht "
            "zurückgenommen werden.",
        ),
        "Şəxsi imza üçün əvvəlcə hesabınıza Authenticator tətbiqini qoşun.": (
            "To use a personal signature, first connect the Authenticator app to your account.",
            "Для личной подписи сначала подключите к своей учётной записи приложение Authenticator.",
            "Kişisel imza için önce hesabınıza Authenticator uygulamasını bağlayın.",
            "Verbinden Sie für die persönliche Signatur zuerst die Authenticator-App mit Ihrem Konto.",
        ),
        "Şəxsiyyətiniz təsdiqlənir…": (
            "Confirming your identity…",
            "Ваша личность подтверждается…",
            "Kimliğiniz doğrulanıyor…",
            "Ihre Identität wird bestätigt…",
        ),
        "Əsl fayl (imzasız)": (
            "Original file (without signatures)",
            "Исходный файл (без подписей)",
            "Asıl dosya (imzasız)",
            "Originaldatei (ohne Signaturen)",
        ),
    },
}

if __name__ == "__main__":
    writer.ENTRIES = ENTRIES
    writer.main()
