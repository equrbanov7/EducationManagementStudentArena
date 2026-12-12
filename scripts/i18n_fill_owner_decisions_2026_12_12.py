#!/usr/bin/env python3
"""Təhlükəsizlik auditi 2026-12-12, sahib qərarları (EXAMS-02, EXAMSCORE-02, PLAT-05): yalnız yeni msgid-lər.

Mövcud tərcümələrə toxunmur; təkrar işlətmək təhlükəsizdir. Yazma məntiqi
``i18n_fill_security_audit_2026_12_12.fill`` ilə eynidir.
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
        "accounts.change_oversight": {
            "%(seconds)s san.": t("%(seconds)s s", "%(seconds)s с", "%(seconds)s sn", "%(seconds)s s"),
            "25% təkrar imtahanın apellyasiya balı": t(
                "Appeal score of the 25% retake exam",
                "Апелляционный балл пересдачи 25%",
                "%25 tekrar sınavının itiraz puanı",
                "Einspruchspunktzahl der 25%-Wiederholungsprüfung",
            ),
            "Açıq cəhd vaxtdan sonra bağlandı": t(
                "Open attempt closed after the time limit",
                "Открытая попытка закрыта после истечения времени",
                "Açık deneme süre bittikten sonra kapatıldı",
                "Offener Versuch nach Ablauf der Zeit geschlossen",
            ),
            "Bağlanmış cəhdə tətbiq olundu": t(
                "Applied to a closed attempt",
                "Применено к закрытой попытке",
                "Kapatılmış denemeye uygulandı",
                "Auf einen geschlossenen Versuch angewendet",
            ),
            "Gecikmə": t("Delay", "Задержка", "Gecikme", "Verspätung"),
            "Müraciət": t("Application", "Заявление", "Başvuru", "Antrag"),
            "Səbəb": t("Reason", "Причина", "Neden", "Grund"),
            "Təkrar imtahan nəticəsinin apellyasiya ilə dəyişməsi — səbəb və sənəd göstərilir.": t(
                "A retake result changed through an appeal — the reason and document are shown.",
                "Изменение результата пересдачи по апелляции — указаны причина и документ.",
                "Tekrar sınav sonucunun itirazla değişmesi — neden ve belge gösterilir.",
                "Änderung eines Wiederholungsergebnisses durch Einspruch — Grund und Dokument werden angezeigt.",
            ),
            "Tələbənin brauzeri «oflayn idim» bildirib və cavablar imtahan vaxtı bitəndən sonra %(minutes)s dəqiqə ərzində qəbul olunub. Bayraq brauzerdən gəlir — nəzarətçi ilə yoxlayın.": t(
                "The student's browser reported being offline and the answers were accepted within %(minutes)s minutes after the exam time ended. The flag comes from the browser — check with the proctor.",
                "Браузер студента сообщил, что был офлайн, и ответы приняты в течение %(minutes)s минут после окончания времени экзамена. Признак приходит из браузера — проверьте у наблюдателя.",
                "Öğrencinin tarayıcısı çevrimdışı olduğunu bildirdi ve cevaplar sınav süresi bittikten sonra %(minutes)s dakika içinde kabul edildi. İşaret tarayıcıdan gelir — gözetmenle kontrol edin.",
                "Der Browser des Studierenden meldete, offline gewesen zu sein, und die Antworten wurden innerhalb von %(minutes)s Minuten nach Ende der Prüfungszeit angenommen. Das Kennzeichen kommt vom Browser — prüfen Sie es mit der Aufsicht.",
            ),
            "Vaxt bitəndən sonra qəbul olunan cavablar": t(
                "Answers accepted after the time ended",
                "Ответы, принятые после окончания времени",
                "Süre bittikten sonra kabul edilen cevaplar",
                "Nach Zeitablauf angenommene Antworten",
            ),
            "İmtahan": t("Exam", "Экзамен", "Sınav", "Prüfung"),
        },
        "accounts.privileged_otp": {
            "1–2 dəqiqə gözləyin və «Spam» qovluğuna baxın.": t(
                "Wait 1–2 minutes and check the Spam folder.",
                "Подождите 1–2 минуты и проверьте папку «Спам».",
                "1–2 dakika bekleyin ve «Spam» klasörüne bakın.",
                "Warten Sie 1–2 Minuten und prüfen Sie den Spam-Ordner.",
            ),
            "Giriş təsdiqi": t("Sign-in confirmation", "Подтверждение входа", "Giriş onayı", "Anmeldebestätigung"),
            "Göndərilir…": t("Sending…", "Отправка…", "Gönderiliyor…", "Wird gesendet…"),
            "Kod %(minutes)s dəqiqə etibarlıdır — %(time)s-ə qədər.": t(
                "The code is valid for %(minutes)s minutes — until %(time)s.",
                "Код действителен %(minutes)s минут — до %(time)s.",
                "Kod %(minutes)s dakika geçerlidir — %(time)s'e kadar.",
                "Der Code ist %(minutes)s Minuten gültig — bis %(time)s.",
            ),
            "Kod göndərilə bilmədi. Bir az sonra yenidən cəhd edin.": t(
                "The code could not be sent. Try again a little later.",
                "Не удалось отправить код. Повторите попытку чуть позже.",
                "Kod gönderilemedi. Biraz sonra tekrar deneyin.",
                "Der Code konnte nicht gesendet werden. Versuchen Sie es etwas später erneut.",
            ),
            "Kod gəlmir?": t("No code?", "Код не приходит?", "Kod gelmiyor mu?", "Kein Code erhalten?"),
            "Kodu yenidən göndər": t(
                "Resend code", "Отправить код повторно", "Kodu tekrar gönder", "Code erneut senden"
            ),
            "Kodu yenidən göndər ({s} san.)": t(
                "Resend code ({s} s)",
                "Отправить код повторно ({s} с)",
                "Kodu tekrar gönder ({s} sn)",
                "Code erneut senden ({s} s)",
            ),
            "Kodun vaxtı keçib": t(
                "The code has expired", "Срок действия кода истёк", "Kodun süresi doldu", "Der Code ist abgelaufen"
            ),
            "Qalan vaxt:": t("Time left:", "Осталось:", "Kalan süre:", "Verbleibende Zeit:"),
            "Təsdiq kodu (6 rəqəm)": t(
                "Confirmation code (6 digits)",
                "Код подтверждения (6 цифр)",
                "Onay kodu (6 hane)",
                "Bestätigungscode (6 Ziffern)",
            ),
            "Təsdiq kodu e-poçt ünvanınıza göndərildi.": t(
                "A confirmation code was sent to your e-mail address.",
                "Код подтверждения отправлен на ваш адрес электронной почты.",
                "Onay kodu e-posta adresinize gönderildi.",
                "Ein Bestätigungscode wurde an Ihre E-Mail-Adresse gesendet.",
            ),
            "Təsdiqlə və davam et": t(
                "Confirm and continue", "Подтвердить и продолжить", "Onayla ve devam et", "Bestätigen und fortfahren"
            ),
            "Universitet daxilindən girişdə kod soruşulmur.": t(
                "No code is asked when you sign in from inside the university.",
                "При входе изнутри университета код не запрашивается.",
                "Üniversite içinden girişte kod istenmez.",
                "Bei der Anmeldung innerhalb der Universität wird kein Code verlangt.",
            ),
            "Universitet şəbəkəsindən kənardan daxil olursunuz, amma hesabınızda e-poçt ünvanı yoxdur. Universitet daxilindən daxil olun və ya RİM mərkəzinə müraciət edin.": t(
                "You are signing in from outside the university network, but your account has no e-mail address. Sign in from inside the university or contact the Digital Development Centre.",
                "Вы входите извне сети университета, но в вашей учётной записи нет адреса электронной почты. Войдите изнутри университета или обратитесь в Центр цифрового развития.",
                "Üniversite ağının dışından giriş yapıyorsunuz, ancak hesabınızda e-posta adresi yok. Üniversite içinden giriş yapın veya Dijital Gelişim Merkezi'ne başvurun.",
                "Sie melden sich von außerhalb des Universitätsnetzes an, aber Ihr Konto hat keine E-Mail-Adresse. Melden Sie sich innerhalb der Universität an oder wenden Sie sich an das Zentrum für digitale Entwicklung.",
            ),
            "Universitet şəbəkəsindən kənardan daxil olursunuz. Hesabınızın qorunması üçün %(email)s ünvanına göndərilən 6 rəqəmli kodu daxil edin.": t(
                "You are signing in from outside the university network. To protect your account, enter the 6-digit code sent to %(email)s.",
                "Вы входите извне сети университета. Для защиты учётной записи введите 6-значный код, отправленный на %(email)s.",
                "Üniversite ağının dışından giriş yapıyorsunuz. Hesabınızın korunması için %(email)s adresine gönderilen 6 haneli kodu girin.",
                "Sie melden sich von außerhalb des Universitätsnetzes an. Geben Sie zum Schutz Ihres Kontos den 6-stelligen Code ein, der an %(email)s gesendet wurde.",
            ),
            "Yoxlanılır…": t("Checking…", "Проверка…", "Kontrol ediliyor…", "Wird geprüft…"),
            "Çıxış": t("Sign out", "Выход", "Çıkış", "Abmelden"),
        },
        "registrar.exam_score_entry": {
            "Apellyasiya ilə dəyişiklik üçün «Qeyd»də səbəbi yazın.": t(
                "For a change by appeal, write the reason in the Note field.",
                "Для изменения по апелляции укажите причину в поле «Примечание».",
                "İtirazla değişiklik için «Not» alanına nedeni yazın.",
                "Für eine Änderung durch Einspruch geben Sie den Grund im Feld „Notiz“ an.",
            ),
            "Apellyasiya ilə dəyişiklik — «Qeyd»də səbəb və apellyasiya sənədi (qərar / ərizə) MƏCBURİDİR. Dəyişiklik «apellyasiya» kimi işarələnir: kim, köhnə → yeni bal, nə vaxt, səbəb — tarixçədə və «Dəyişikliklərə nəzarət»də görünür.": t(
                "Change by appeal — the reason in the Note field and the appeal document (decision / application) are MANDATORY. The change is marked as an appeal: who, old → new score, when, reason — shown in the history and in Change oversight.",
                "Изменение по апелляции — причина в поле «Примечание» и документ апелляции (решение / заявление) ОБЯЗАТЕЛЬНЫ. Изменение помечается как апелляция: кто, старый → новый балл, когда, причина — видно в истории и в «Контроле изменений».",
                "İtirazla değişiklik — «Not» alanında neden ve itiraz belgesi (karar / dilekçe) ZORUNLUDUR. Değişiklik «itiraz» olarak işaretlenir: kim, eski → yeni puan, ne zaman, neden — geçmişte ve «Değişiklik denetimi»nde görünür.",
                "Änderung durch Einspruch — Grund im Feld „Notiz“ und Einspruchsdokument (Beschluss / Antrag) sind PFLICHT. Die Änderung wird als Einspruch markiert: wer, alte → neue Punktzahl, wann, Grund — sichtbar im Verlauf und in der Änderungsaufsicht.",
            ),
            "Apellyasiya ilə dəyişiklik — «Qeyd»də səbəbi yazın (məcburi), sənəd (qərar / ərizə) istəyə bağlıdır. Dəyişiklik «apellyasiya» kimi işarələnir: kim, köhnə → yeni bal, nə vaxt, səbəb — tarixçədə və «Dəyişikliklərə nəzarət»də görünür.": t(
                "Change by appeal — write the reason in the Note field (mandatory); the document (decision / application) is optional. The change is marked as an appeal: who, old → new score, when, reason — shown in the history and in Change oversight.",
                "Изменение по апелляции — укажите причину в поле «Примечание» (обязательно), документ (решение / заявление) — по желанию. Изменение помечается как апелляция: кто, старый → новый балл, когда, причина — видно в истории и в «Контроле изменений».",
                "İtirazla değişiklik — «Not» alanına nedeni yazın (zorunlu); belge (karar / dilekçe) isteğe bağlıdır. Değişiklik «itiraz» olarak işaretlenir: kim, eski → yeni puan, ne zaman, neden — geçmişte ve «Değişiklik denetimi»nde görünür.",
                "Änderung durch Einspruch — Grund im Feld „Notiz“ angeben (Pflicht); das Dokument (Beschluss / Antrag) ist optional. Die Änderung wird als Einspruch markiert: wer, alte → neue Punktzahl, wann, Grund — sichtbar im Verlauf und in der Änderungsaufsicht.",
            ),
            "Apellyasiya rejimi: «Yekun» ballar açıldı. Yadda saxlayanda «Qeyd»də səbəb və apellyasiya sənədi məcburidir.": t(
                "Appeal mode: final scores are unlocked. When saving, the reason in the Note field and the appeal document are mandatory.",
                "Режим апелляции: итоговые баллы открыты. При сохранении причина в поле «Примечание» и документ апелляции обязательны.",
                "İtiraz modu: «Final» puanları açıldı. Kaydederken «Not» alanında neden ve itiraz belgesi zorunludur.",
                "Einspruchsmodus: Endpunktzahlen sind freigegeben. Beim Speichern sind der Grund im Feld „Notiz“ und das Einspruchsdokument Pflicht.",
            ),
            "Apellyasiya rejimi: «Yekun» ballar açıldı. Yadda saxlayanda «Qeyd»də səbəbi yazın; sənəd istəyə bağlıdır.": t(
                "Appeal mode: final scores are unlocked. When saving, write the reason in the Note field; the document is optional.",
                "Режим апелляции: итоговые баллы открыты. При сохранении укажите причину в поле «Примечание»; документ — по желанию.",
                "İtiraz modu: «Final» puanları açıldı. Kaydederken «Not» alanına nedeni yazın; belge isteğe bağlıdır.",
                "Einspruchsmodus: Endpunktzahlen sind freigegeben. Geben Sie beim Speichern den Grund im Feld „Notiz“ an; das Dokument ist optional.",
            ),
        },
        "registrar.retake": {
            "(«Apellyasiya balı» üçün məcburi — səbəbi yazın)": t(
                "(mandatory for an appeal score — write the reason)",
                "(обязательно для апелляционного балла — укажите причину)",
                "(itiraz puanı için zorunlu — nedeni yazın)",
                "(Pflicht für eine Einspruchspunktzahl — Grund angeben)",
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
