#!/usr/bin/env python3
"""Yeni cihazdan giriş bildirişi + bal rolları üçün kənardan iki addımlı təsdiq (sahib 2026-12-22) — yalnız yeni msgid-lər.

Kontekstlər: «core.runtime_settings» (açarlar), «accounts.new_device» (bildiriş), «accounts.outside_totp» (qoşulma
səhifəsinin izahı), «accounts.rim.modal» (RİM kartı). Mövcud tərcümələrə toxunmur; təkrar işlətmək təhlükəsizdir.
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
        "core.runtime_settings": {
            "Kənardan girişdə iki addımlı təsdiq": t(
                "Two-step verification for off-campus sign-in",
                "Двухэтапная проверка при входе извне",
                "Dışarıdan girişte iki adımlı doğrulama",
                "Zweistufige Bestätigung bei Anmeldung von außerhalb",
            ),
            "İmtahan mərkəzi": t("Examination centre", "Экзаменационный центр", "Sınav merkezi", "Prüfungszentrum"),
            "Yandırılıbsa bu rolda olan şəxs universitet şəbəkəsindən kənardan girəndə parolla yanaşı telefonundakı Authenticator tətbiqinin kodunu da daxil edir. İlk dəfə kənardan girəndə e-poçt kodu ilə tətbiqi qoşur. Universitet daxilində heç nə dəyişmir.": t(
                "When on, a person with this role who signs in from outside the university network enters the code from the Authenticator app on their phone in addition to the password. On the first off-campus sign-in they connect the app using an email code. Nothing changes inside the university.",
                "Если включено, человек с этой ролью при входе извне сети университета вводит, помимо пароля, код из приложения Authenticator на телефоне. При первом входе извне он подключает приложение с помощью кода из e-mail. Внутри университета ничего не меняется.",
                "Açıksa bu roldeki kişi üniversite ağı dışından girişte şifrenin yanında telefonundaki Authenticator uygulamasının kodunu da girer. Dışarıdan ilk girişte uygulamayı e-posta koduyla bağlar. Üniversite içinde hiçbir şey değişmez.",
                "Wenn aktiviert, gibt eine Person mit dieser Rolle bei der Anmeldung außerhalb des Universitätsnetzes zusätzlich zum Passwort den Code aus der Authenticator-App auf ihrem Telefon ein. Bei der ersten Anmeldung von außerhalb verbindet sie die App mit einem E-Mail-Code. Innerhalb der Universität ändert sich nichts.",
            ),
            "Yeni cihazdan giriş bildirişi — tələbələr": t(
                "New device sign-in notice — students",
                "Уведомление о входе с нового устройства — студенты",
                "Yeni cihazdan giriş bildirimi — öğrenciler",
                "Hinweis auf Anmeldung von neuem Gerät — Studierende",
            ),
            "Yandırılıbsa tələbə hesabına əvvəl görünməmiş cihazdan və ya yerdən giriş olanda tələbəyə sistem bildirişi gedir (tarix, brauzer, şəbəkə). Hər hesabın funksiya işə düşəndən sonrakı ilk girişi yalnız yadda saxlanır, bildiriş getmir.": t(
                "When on, a student receives a system notification (date, browser, network) when their account is signed in from a device or place not seen before. The first sign-in of each account after the feature starts is only remembered, no notification is sent.",
                "Если включено, студент получает системное уведомление (дата, браузер, сеть), когда в его аккаунт входят с ранее не встречавшегося устройства или места. Первый вход каждого аккаунта после включения функции только запоминается, уведомление не отправляется.",
                "Açıksa öğrenci hesabına daha önce görülmemiş bir cihazdan veya yerden giriş yapıldığında öğrenciye sistem bildirimi gider (tarih, tarayıcı, ağ). Özellik başladıktan sonra her hesabın ilk girişi yalnızca kaydedilir, bildirim gitmez.",
                "Wenn aktiviert, erhalten Studierende eine Systembenachrichtigung (Datum, Browser, Netzwerk), wenn ihr Konto von einem bisher unbekannten Gerät oder Ort angemeldet wird. Die erste Anmeldung jedes Kontos nach dem Start der Funktion wird nur gespeichert, ohne Benachrichtigung.",
            ),
            "Yeni cihazdan giriş bildirişi — müəllim və əməkdaşlar": t(
                "New device sign-in notice — teachers and staff",
                "Уведомление о входе с нового устройства — преподаватели и сотрудники",
                "Yeni cihazdan giriş bildirimi — öğretim üyeleri ve personel",
                "Hinweis auf Anmeldung von neuem Gerät — Lehrende und Mitarbeitende",
            ),
            "Yandırılıbsa müəllim və əməkdaş hesabına əvvəl görünməmiş cihazdan və ya yerdən giriş olanda hesab sahibinə sistem bildirişi gedir. Hər hesabın funksiya işə düşəndən sonrakı ilk girişi yalnız yadda saxlanır, bildiriş getmir.": t(
                "When on, the account holder receives a system notification when a teacher or staff account is signed in from a device or place not seen before. The first sign-in of each account after the feature starts is only remembered, no notification is sent.",
                "Если включено, владелец аккаунта преподавателя или сотрудника получает системное уведомление при входе с ранее не встречавшегося устройства или места. Первый вход каждого аккаунта после включения функции только запоминается, уведомление не отправляется.",
                "Açıksa öğretim üyesi ve personel hesabına daha önce görülmemiş bir cihazdan veya yerden giriş yapıldığında hesap sahibine sistem bildirimi gider. Özellik başladıktan sonra her hesabın ilk girişi yalnızca kaydedilir, bildirim gitmez.",
                "Wenn aktiviert, erhält die kontoinhabende Person eine Systembenachrichtigung, wenn ein Lehrenden- oder Mitarbeiterkonto von einem bisher unbekannten Gerät oder Ort angemeldet wird. Die erste Anmeldung jedes Kontos nach dem Start der Funktion wird nur gespeichert, ohne Benachrichtigung.",
            ),
            "Bal dəyişmə səlahiyyəti olan digər rollar": t(
                "Other roles that can change scores",
                "Другие роли с правом изменять баллы",
                "Not değiştirme yetkisi olan diğer roller",
                "Weitere Rollen, die Punkte ändern dürfen",
            ),
            "Yandırılıbsa yuxarıdakı siyahıda olmayan, amma jurnalda düzəliş, imtahan balının daxil edilməsi, apellyasiya qərarı və ya başqa müəllimin jurnalında birbaşa redaktə səlahiyyəti olan rollara da eyni qayda tətbiq olunur. Müəllim və tələbə rollarına aid deyil.": t(
                "When on, the same rule also applies to roles not in the list above that may correct journals, enter exam scores, decide appeals or edit another teacher's journal directly. Does not apply to teacher and student roles.",
                "Если включено, то же правило применяется и к ролям, которых нет в списке выше, но которые могут исправлять журнал, вносить экзаменационные баллы, решать апелляции или напрямую редактировать журнал другого преподавателя. Не относится к ролям преподавателя и студента.",
                "Açıksa aynı kural yukarıdaki listede olmayan ancak yoklama defterinde düzeltme, sınav notu girişi, itiraz kararı veya başka öğretim üyesinin defterinde doğrudan düzenleme yetkisi olan rollere de uygulanır. Öğretim üyesi ve öğrenci rollerini kapsamaz.",
                "Wenn aktiviert, gilt dieselbe Regel auch für Rollen, die nicht in der Liste oben stehen, aber Journale korrigieren, Prüfungspunkte eintragen, über Einsprüche entscheiden oder das Journal anderer Lehrender direkt bearbeiten dürfen. Gilt nicht für Lehrenden- und Studierendenrollen.",
            ),
        },
        "accounts.new_device": {
            "Hesabınıza yeni cihazdan giriş edildi": t(
                "Your account was signed in from a new device",
                "В ваш аккаунт выполнен вход с нового устройства",
                "Hesabınıza yeni bir cihazdan giriş yapıldı",
                "Ihr Konto wurde von einem neuen Gerät angemeldet",
            ),
            "Tarix: %(when)s. Cihaz: %(device)s. Şəbəkə: %(network)s (%(ip)s). Bu siz deyilsinizsə, dərhal parolunuzu dəyişin və Rəqəmsal İnkişaf Mərkəzinə müraciət edin.": t(
                "Date: %(when)s. Device: %(device)s. Network: %(network)s (%(ip)s). If this was not you, change your password immediately and contact the Digital Development Centre.",
                "Дата: %(when)s. Устройство: %(device)s. Сеть: %(network)s (%(ip)s). Если это были не вы, немедленно смените пароль и обратитесь в Центр цифрового развития.",
                "Tarih: %(when)s. Cihaz: %(device)s. Ağ: %(network)s (%(ip)s). Bu siz değilseniz hemen şifrenizi değiştirin ve Dijital Gelişim Merkezine başvurun.",
                "Datum: %(when)s. Gerät: %(device)s. Netzwerk: %(network)s (%(ip)s). Wenn Sie das nicht waren, ändern Sie sofort Ihr Passwort und wenden Sie sich an das Zentrum für digitale Entwicklung.",
            ),
            "universitet şəbəkəsi": t("university network", "сеть университета", "üniversite ağı", "Universitätsnetz"),
            "kənar şəbəkə": t("outside network", "внешняя сеть", "dış ağ", "externes Netzwerk"),
            "Parolu dəyiş": t("Change password", "Сменить пароль", "Şifreyi değiştir", "Passwort ändern"),
        },
        "accounts.outside_totp": {
            "Hesabınızla qiymət və imtahan balları dəyişdirilə bilər. Bal dəyişikliklərini qorumaq üçün universitet şəbəkəsindən kənardan girəndə parolla yanaşı telefonunuzdakı tətbiqin kodu da soruşulur. Universitet daxilində heç nə dəyişmir.": t(
                "Grades and exam scores can be changed with your account. To protect score changes, signing in from outside the university network also asks for the code from the app on your phone in addition to the password. Nothing changes inside the university.",
                "С вашего аккаунта можно изменять оценки и экзаменационные баллы. Чтобы защитить изменения баллов, при входе извне сети университета помимо пароля запрашивается код из приложения на вашем телефоне. Внутри университета ничего не меняется.",
                "Hesabınızla notlar ve sınav puanları değiştirilebilir. Not değişikliklerini korumak için üniversite ağı dışından girişte şifrenin yanında telefonunuzdaki uygulamanın kodu da istenir. Üniversite içinde hiçbir şey değişmez.",
                "Mit Ihrem Konto können Noten und Prüfungspunkte geändert werden. Zum Schutz von Punkteänderungen wird bei der Anmeldung außerhalb des Universitätsnetzes zusätzlich zum Passwort der Code aus der App auf Ihrem Telefon abgefragt. Innerhalb der Universität ändert sich nichts.",
            ),
        },
        "accounts.rim.modal": {
            "İki addımlı giriş": t("Two-step sign-in", "Двухэтапный вход", "İki adımlı giriş", "Zweistufige Anmeldung"),
            "Sıfırla": t("Reset", "Сбросить", "Sıfırla", "Zurücksetzen"),
            "Telefondakı tətbiqin qoşulması silinəcək və bu hesabın bütün açıq sessiyaları bağlanacaq. Şəxs universitet şəbəkəsindən kənardan növbəti girişdə tətbiqi yenidən qoşacaq. Telefon itəndə və ya dəyişəndə istifadə edin.": t(
                "The connection of the phone app will be removed and all open sessions of this account will be closed. The person will connect the app again at the next sign-in from outside the university network. Use this when the phone is lost or replaced.",
                "Подключение приложения на телефоне будет удалено, а все открытые сеансы этого аккаунта закрыты. Человек снова подключит приложение при следующем входе извне сети университета. Используйте, если телефон утерян или заменён.",
                "Telefondaki uygulamanın bağlantısı silinecek ve bu hesabın tüm açık oturumları kapatılacak. Kişi üniversite ağı dışından bir sonraki girişte uygulamayı yeniden bağlayacak. Telefon kaybolduğunda veya değiştiğinde kullanın.",
                "Die Verbindung der Telefon-App wird entfernt und alle offenen Sitzungen dieses Kontos werden beendet. Die Person verbindet die App bei der nächsten Anmeldung außerhalb des Universitätsnetzes erneut. Verwenden, wenn das Telefon verloren oder ersetzt wurde.",
            ),
            "Qoşulub (%(date)s). Universitet şəbəkəsindən kənardan girişdə telefondakı tətbiqin kodu soruşulur.": t(
                "Connected (%(date)s). The code from the phone app is asked when signing in from outside the university network.",
                "Подключено (%(date)s). При входе извне сети университета запрашивается код из приложения на телефоне.",
                "Bağlı (%(date)s). Üniversite ağı dışından girişte telefondaki uygulamanın kodu istenir.",
                "Verbunden (%(date)s). Bei der Anmeldung außerhalb des Universitätsnetzes wird der Code aus der Telefon-App abgefragt.",
            ),
            "Qoşulub, amma bu hesabın hazırkı rolları üçün artıq tələb olunmur.": t(
                "Connected, but no longer required for this account's current roles.",
                "Подключено, но для текущих ролей этого аккаунта больше не требуется.",
                "Bağlı, ancak bu hesabın mevcut rolleri için artık gerekli değil.",
                "Verbunden, aber für die aktuellen Rollen dieses Kontos nicht mehr erforderlich.",
            ),
            "Hələ qoşulmayıb. Şəxs universitet şəbəkəsindən kənardan ilk dəfə girəndə e-poçt kodu ilə qoşacaq.": t(
                "Not connected yet. The person will connect it with an email code at the first sign-in from outside the university network.",
                "Ещё не подключено. Человек подключит его с кодом из e-mail при первом входе извне сети университета.",
                "Henüz bağlanmadı. Kişi üniversite ağı dışından ilk girişte e-posta koduyla bağlayacak.",
                "Noch nicht verbunden. Die Person verbindet es bei der ersten Anmeldung außerhalb des Universitätsnetzes mit einem E-Mail-Code.",
            ),
            "Bu hesabda iki addımlı giriş qoşulmayıb — sıfırlanacaq heç nə yoxdur.": t(
                "Two-step sign-in is not connected for this account — there is nothing to reset.",
                "Для этого аккаунта двухэтапный вход не подключён — сбрасывать нечего.",
                "Bu hesapta iki adımlı giriş bağlı değil — sıfırlanacak bir şey yok.",
                "Für dieses Konto ist die zweistufige Anmeldung nicht verbunden — es gibt nichts zurückzusetzen.",
            ),
            "İki addımlı giriş sıfırlandı. Şəxs növbəti kənardan girişdə telefondakı tətbiqi yenidən qoşacaq.": t(
                "Two-step sign-in was reset. The person will connect the phone app again at the next off-campus sign-in.",
                "Двухэтапный вход сброшен. Человек снова подключит приложение на телефоне при следующем входе извне.",
                "İki adımlı giriş sıfırlandı. Kişi dışarıdan bir sonraki girişte telefondaki uygulamayı yeniden bağlayacak.",
                "Die zweistufige Anmeldung wurde zurückgesetzt. Die Person verbindet die Telefon-App bei der nächsten Anmeldung von außerhalb erneut.",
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
