#!/usr/bin/env python3
"""«Nəzarət» (jurnal nəzarəti) yenidən dizaynı 2026-11-29: yalnız yeni msgid-ləri əlavə edir.

Mövcud tərcümələrə toxunmur. `{% trans %}` mətnlərindəki faiz işarəsi kataloqda «%%» kimi saxlanılır.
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


WATCH = {
    "%%(email)s ünvanına heç bir bildiriş getməyəcək və o, bütün qaydalardan çıxarılacaq.": t(
        "No notifications will be sent to %%(email)s and it will be removed from every rule.",
        "На адрес %%(email)s больше не будут приходить уведомления, и он будет удалён из всех правил.",
        "%%(email)s adresine hiçbir bildirim gönderilmeyecek ve adres tüm kurallardan çıkarılacak.",
        "An %%(email)s werden keine Benachrichtigungen mehr gesendet und die Adresse wird aus allen Regeln entfernt.",
    ),
    "%%(name)s üzrə nəzarət dayanacaq və qayda silinəcək. Jurnaldakı köhnə qeydlər qalır.": t(
        "Monitoring of %%(name)s will stop and the rule will be deleted. Earlier log entries are kept.",
        "Наблюдение за %%(name)s прекратится, правило будет удалено. Прежние записи журнала сохранятся.",
        "%%(name)s için izleme duracak ve kural silinecek. Günlükteki eski kayıtlar korunur.",
        "Die Überwachung von %%(name)s endet und die Regel wird gelöscht. Frühere Protokolleinträge bleiben erhalten.",
    ),
    "%(active)s aktiv · cəmi %(total)s": t(
        "%(active)s active · %(total)s in total",
        "%(active)s активно · всего %(total)s",
        "%(active)s etkin · toplam %(total)s",
        "%(active)s aktiv · insgesamt %(total)s",
    ),
    "Ad, soyad və ya istifadəçi adını yazın": t(
        "Type a first name, last name or username",
        "Введите имя, фамилию или имя пользователя",
        "Ad, soyad veya kullanıcı adı yazın",
        "Vorname, Nachname oder Benutzername eingeben",
    ),
    "Bildiriş kimə getsin?": t(
        "Who should be notified?",
        "Кому отправлять уведомления?",
        "Bildirim kime gitsin?",
        "Wer soll benachrichtigt werden?",
    ),
    "Bildiriş ünvanları": t(
        "Notification addresses", "Адреса для уведомлений", "Bildirim adresleri", "Benachrichtigungsadressen"
    ),
    "Bərpa et": t("Resume", "Возобновить", "Devam ettir", "Fortsetzen"),
    "Dayandır": t("Pause", "Приостановить", "Duraklat", "Pausieren"),
    "Dayandırılıb": t("Paused", "Приостановлено", "Duraklatıldı", "Pausiert"),
    "Dəyişiklik": t("Change", "Изменение", "Değişiklik", "Änderung"),
    "Dəyişikliklər": t("Changes", "Изменения", "Değişiklikler", "Änderungen"),
    "Dəyişiklikləri saxla": t("Save changes", "Сохранить изменения", "Değişiklikleri kaydet", "Änderungen speichern"),
    "Fənn və dərs tarixi": t(
        "Subject and lesson date", "Предмет и дата занятия", "Ders ve ders tarihi", "Fach und Unterrichtsdatum"
    ),
    "Hadisə jurnalı": t("Event log", "Журнал событий", "Olay günlüğü", "Ereignisprotokoll"),
    "Hansı dəyişikliklər izlənsin?": t(
        "Which changes should be tracked?",
        "Какие изменения отслеживать?",
        "Hangi değişiklikler izlensin?",
        "Welche Änderungen sollen verfolgt werden?",
    ),
    "Hələ dəyişiklik yoxdur": t(
        "No changes yet", "Изменений пока нет", "Henüz değişiklik yok", "Noch keine Änderungen"
    ),
    "Hələ heç kim izlənmir": t(
        "No one is being monitored yet",
        "Пока никто не отслеживается",
        "Henüz kimse izlenmiyor",
        "Noch niemand wird überwacht",
    ),
    "Hələ təsdiqlənmiş ünvan yoxdur — «Bildiriş ünvanları»ndan əlavə edin. Ünvansız qayda dəyişiklikləri yalnız jurnalda göstərir.": t(
        "There is no confirmed address yet — add one under «Notification addresses». A rule without an address shows changes only in the log.",
        "Подтверждённых адресов пока нет — добавьте адрес в разделе «Адреса для уведомлений». Правило без адреса показывает изменения только в журнале.",
        "Henüz onaylanmış adres yok — «Bildirim adresleri» bölümünden ekleyin. Adressiz kural değişiklikleri yalnızca günlükte gösterir.",
        "Es gibt noch keine bestätigte Adresse — fügen Sie eine unter «Benachrichtigungsadressen» hinzu. Eine Regel ohne Adresse zeigt Änderungen nur im Protokoll.",
    ),
    "Hələ ünvan əlavə edilməyib.": t(
        "No address has been added yet.",
        "Адрес ещё не добавлен.",
        "Henüz adres eklenmedi.",
        "Es wurde noch keine Adresse hinzugefügt.",
    ),
    "Hər şəxs üçün ünvanı ayrıca seçin: məsələn, Aydının dəyişiklikləri sizə, Əsmərin dəyişiklikləri Kamrana getsin.": t(
        "Choose the address separately for each person: for example, Aydın's changes go to you and Əsmər's changes go to Kamran.",
        "Выбирайте адрес отдельно для каждого человека: например, изменения Айдына — вам, а изменения Асмар — Камрану.",
        "Her kişi için adresi ayrı seçin: örneğin Aydın'ın değişiklikleri size, Əsmər'in değişiklikleri Kamran'a gitsin.",
        "Wählen Sie die Adresse für jede Person einzeln: z. B. gehen Aydıns Änderungen an Sie und Əsmərs Änderungen an Kamran.",
    ),
    "Jurnalda qeydi yazan əməkdaşı və ya qeydi dəyişilən tələbəni seçin.": t(
        "Choose the staff member who writes the entry or the student whose entry changes.",
        "Выберите сотрудника, который вносит запись, или студента, чья запись изменяется.",
        "Kaydı yazan personeli veya kaydı değişen öğrenciyi seçin.",
        "Wählen Sie die Lehrkraft, die den Eintrag vornimmt, oder den Studierenden, dessen Eintrag geändert wird.",
    ),
    "Kimi izləyirsiniz?": t(
        "Whom are you monitoring?", "Кого вы отслеживаете?", "Kimi izliyorsunuz?", "Wen überwachen Sie?"
    ),
    "Kimin jurnalda nə dəyişdiyini izləyin və hər şəxs üçün bildirişin hansı ünvana gedəcəyini seçin.": t(
        "Track who changes what in the journal and choose which address receives the notifications for each person.",
        "Отслеживайте, кто что меняет в журнале, и выбирайте, на какой адрес приходят уведомления по каждому человеку.",
        "Defterde kimin neyi değiştirdiğini izleyin ve her kişi için bildirimin hangi adrese gideceğini seçin.",
        "Verfolgen Sie, wer was im Journal ändert, und wählen Sie für jede Person, an welche Adresse die Benachrichtigungen gehen.",
    ),
    "Kimə": t("To", "Кому", "Kime", "An"),
    "Ləğv et": t("Cancel", "Отмена", "İptal", "Abbrechen"),
    "Məktub yoxdur — yalnız jurnalda": t(
        "No e-mail — log only",
        "Без письма — только в журнале",
        "E-posta yok — yalnızca günlükte",
        "Keine E-Mail — nur im Protokoll",
    ),
    "Məktubda ad və bal yazılmır — təfərrüat yalnız bu səhifədəki jurnalda görünür.": t(
        "E-mails contain no names or grades — details are visible only in the log on this page.",
        "В письме нет имён и оценок — подробности видны только в журнале на этой странице.",
        "E-postada ad ve not yazılmaz — ayrıntılar yalnızca bu sayfadaki günlükte görünür.",
        "E-Mails enthalten keine Namen und Noten — Details sind nur im Protokoll auf dieser Seite sichtbar.",
    ),
    "Məktubu yenidən göndər": t(
        "Resend the e-mail", "Отправить письмо повторно", "E-postayı yeniden gönder", "E-Mail erneut senden"
    ),
    "Necə işləyir?": t("How does it work?", "Как это работает?", "Nasıl çalışır?", "Wie funktioniert das?"),
    "Nəzarət qaydası silinsin?": t(
        "Delete the monitoring rule?",
        "Удалить правило наблюдения?",
        "İzleme kuralı silinsin mi?",
        "Überwachungsregel löschen?",
    ),
    "Qaydanı redaktə et": t("Edit rule", "Изменить правило", "Kuralı düzenle", "Regel bearbeiten"),
    "Qaydanı yarat": t("Create rule", "Создать правило", "Kuralı oluştur", "Regel erstellen"),
    "Qeydi yazan": t("Entered by", "Кто внёс запись", "Kaydı yazan", "Eingetragen von"),
    "Redaktə et": t("Edit", "Изменить", "Düzenle", "Bearbeiten"),
    "Redaktədə şəxs dəyişmir. Başqa şəxs üçün yeni qayda yaradın.": t(
        "The person cannot be changed while editing. Create a new rule for another person.",
        "При редактировании человека изменить нельзя. Для другого человека создайте новое правило.",
        "Düzenlemede kişi değiştirilemez. Başka bir kişi için yeni kural oluşturun.",
        "Die Person kann beim Bearbeiten nicht geändert werden. Erstellen Sie für eine andere Person eine neue Regel.",
    ),
    "Seçilən hər ünvan bu şəxsin dəyişikliklərini ayrıca məktubla alır. Ünvan seçilməsə, dəyişikliklər yalnız aşağıdakı jurnalda görünür.": t(
        "Each selected address receives this person's changes in its own e-mail. If no address is selected, changes appear only in the log below.",
        "Каждый выбранный адрес получает изменения по этому человеку отдельным письмом. Если адрес не выбран, изменения видны только в журнале ниже.",
        "Seçilen her adres bu kişinin değişikliklerini ayrı bir e-postayla alır. Adres seçilmezse değişiklikler yalnızca aşağıdaki günlükte görünür.",
        "Jede ausgewählte Adresse erhält die Änderungen dieser Person in einer eigenen E-Mail. Ohne Adresse erscheinen Änderungen nur im Protokoll unten.",
    ),
    "Sil": t("Delete", "Удалить", "Kaldır", "Löschen"),
    "Tələbə": t("Student", "Студент", "Öğrenci", "Studierende(r)"),
    "Təsdiq gözlənilir": t(
        "Awaiting confirmation", "Ожидает подтверждения", "Onay bekleniyor", "Bestätigung ausstehend"
    ),
    "Təsdiqlənib · %(n)s qayda": t(
        "Confirmed · %(n)s rules", "Подтверждён · правил: %(n)s", "Onaylandı · %(n)s kural", "Bestätigt · %(n)s Regeln"
    ),
    "Uyğun şəxs tapılmadı.": t(
        "No matching person found.",
        "Подходящий человек не найден.",
        "Uygun kişi bulunamadı.",
        "Keine passende Person gefunden.",
    ),
    "Vaxt": t("Time", "Время", "Zaman", "Zeit"),
    "Yazdıqca axtarır; «e/ə», «i/ı» kimi hərf fərqləri nəzərə alınmır.": t(
        "Searches as you type; letter variants such as «e/ə» and «i/ı» are ignored.",
        "Поиск идёт по мере ввода; различия букв вроде «e/ə», «i/ı» не учитываются.",
        "Yazdıkça arar; «e/ə», «i/ı» gibi harf farkları dikkate alınmaz.",
        "Sucht während der Eingabe; Buchstabenvarianten wie «e/ə» und «i/ı» werden ignoriert.",
    ),
    "Yeni nəzarət qaydası": t(
        "New monitoring rule", "Новое правило наблюдения", "Yeni izleme kuralı", "Neue Überwachungsregel"
    ),
    "Yeni ünvan": t("New address", "Новый адрес", "Yeni adres", "Neue Adresse"),
    "Yeni ünvana təsdiq məktubu gedir (keçid 24 saat qüvvədədir). Təsdiqdən sonra ünvan qaydalarda seçilir.": t(
        "A confirmation e-mail is sent to a new address (the link is valid for 24 hours). After confirmation the address can be selected in rules.",
        "На новый адрес отправляется письмо с подтверждением (ссылка действует 24 часа). После подтверждения адрес можно выбрать в правилах.",
        "Yeni adrese onay e-postası gönderilir (bağlantı 24 saat geçerlidir). Onaydan sonra adres kurallarda seçilebilir.",
        "An eine neue Adresse wird eine Bestätigungs-E-Mail gesendet (der Link ist 24 Stunden gültig). Nach der Bestätigung kann die Adresse in Regeln gewählt werden.",
    ),
    "Yuxarıda şəxsi seçin, izlənəcək dəyişiklikləri və ünvanı qeyd edib qaydanı yaradın.": t(
        "Choose a person above, mark the changes to track and the address, then create the rule.",
        "Выберите человека выше, отметьте отслеживаемые изменения и адрес, затем создайте правило.",
        "Yukarıda kişiyi seçin, izlenecek değişiklikleri ve adresi işaretleyip kuralı oluşturun.",
        "Wählen Sie oben eine Person, markieren Sie die zu verfolgenden Änderungen und die Adresse und erstellen Sie die Regel.",
    ),
    "artıq izlənilir": t("already monitored", "уже отслеживается", "zaten izleniyor", "wird bereits überwacht"),
    "faktiki": t("actual", "фактически", "fiili", "tatsächlich"),
    "təsdiq gözlənilir": t(
        "awaiting confirmation", "ожидает подтверждения", "onay bekleniyor", "Bestätigung ausstehend"
    ),
    "«İştirak yazılması» hər «i/e» qeydində yaranır və çox ola bilər.": t(
        "«Attendance entry» is created for every «i/e» mark and can be frequent.",
        "«Отметка присутствия» создаётся при каждой отметке «i/e» и может быть частой.",
        "«Katılım kaydı» her «i/e» işaretinde oluşur ve sık olabilir.",
        "«Anwesenheitseintrag» entsteht bei jeder «i/e»-Markierung und kann häufig vorkommen.",
    ),
    "Çıxar": t("Remove", "Удалить", "Çıkar", "Entfernen"),
    "Öz ünvanım": t("My address", "Мой адрес", "Kendi adresim", "Meine Adresse"),
    "Ünvan çıxarılsın?": t("Remove the address?", "Удалить адрес?", "Adres çıkarılsın mı?", "Adresse entfernen?"),
    "Ünvanı çıxar": t("Remove address", "Удалить адрес", "Adresi çıkar", "Adresse entfernen"),
    "İlk dəyişiklik dərhal bildirilir. Sonrakı beş dəqiqədəki dəyişikliklər həmin ünvana bir məktubda toplanır.": t(
        "The first change is notified immediately. Changes in the next five minutes are collected into one e-mail for that address.",
        "О первом изменении сообщается сразу. Изменения за следующие пять минут собираются в одно письмо для этого адреса.",
        "İlk değişiklik hemen bildirilir. Sonraki beş dakikadaki değişiklikler o adres için tek bir e-postada toplanır.",
        "Die erste Änderung wird sofort gemeldet. Änderungen der nächsten fünf Minuten werden für diese Adresse in einer E-Mail gesammelt.",
    ),
    "İzlənən şəxslər": t("Monitored people", "Отслеживаемые люди", "İzlenen kişiler", "Überwachte Personen"),
    "İzlənən şəxslər jurnalda qeyd yazanda və ya dəyişəndə burada görünəcək.": t(
        "Entries appear here when monitored people write or change journal records.",
        "Записи появятся здесь, когда отслеживаемые люди внесут или изменят записи в журнале.",
        "İzlenen kişiler defterde kayıt yazdığında veya değiştirdiğinde burada görünecek.",
        "Einträge erscheinen hier, wenn überwachte Personen Journaleinträge vornehmen oder ändern.",
    ),
    "Şəxs": t("Person", "Человек", "Kişi", "Person"),
    "Əlavə et": t("Add", "Добавить", "Ekle", "Hinzufügen"),
    "Əməl alınmadı. Bir azdan yenidən cəhd edin.": t(
        "The action failed. Please try again shortly.",
        "Действие не выполнено. Повторите попытку чуть позже.",
        "İşlem başarısız oldu. Birazdan yeniden deneyin.",
        "Die Aktion ist fehlgeschlagen. Bitte versuchen Sie es gleich erneut.",
    ),
    "Ən azı bir dəyişiklik növü seçin.": t(
        "Select at least one type of change.",
        "Выберите хотя бы один тип изменения.",
        "En az bir değişiklik türü seçin.",
        "Wählen Sie mindestens eine Änderungsart.",
    ),
    "Əvvəlcə şəxsi seçin.": t(
        "Choose a person first.", "Сначала выберите человека.", "Önce kişiyi seçin.", "Wählen Sie zuerst eine Person."
    ),
}

PLAIN = {
    "Nəzarət bərpa olundu.": t(
        "Monitoring resumed.", "Наблюдение возобновлено.", "İzleme yeniden başlatıldı.", "Überwachung fortgesetzt."
    ),
    "Nəzarət dayandırıldı.": t(
        "Monitoring paused.", "Наблюдение приостановлено.", "İzleme duraklatıldı.", "Überwachung pausiert."
    ),
    "Təsdiq məktubu göndərildi. Ünvan məktubdakı keçidlə təsdiqlənəndən sonra seçilə bilər.": t(
        "A confirmation e-mail was sent. The address can be selected once it is confirmed via the link in the e-mail.",
        "Письмо с подтверждением отправлено. Адрес можно будет выбрать после подтверждения по ссылке из письма.",
        "Onay e-postası gönderildi. Adres, e-postadaki bağlantıyla onaylandıktan sonra seçilebilir.",
        "Eine Bestätigungs-E-Mail wurde gesendet. Die Adresse kann ausgewählt werden, sobald sie über den Link bestätigt wurde.",
    ),
    "Ünvan təsdiqləndi və qaydalarda seçilə bilər.": t(
        "The address is confirmed and can be selected in rules.",
        "Адрес подтверждён и может быть выбран в правилах.",
        "Adres onaylandı ve kurallarda seçilebilir.",
        "Die Adresse ist bestätigt und kann in Regeln ausgewählt werden.",
    ),
}

ENTRIES = {"django": {"journal.watch": WATCH, "": PLAIN}}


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
                    lines = ["#, python-format"] if "%(" in msgid.replace("%%(", "") else []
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
