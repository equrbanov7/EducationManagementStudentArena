#!/usr/bin/env python3
"""«Bildiriş göndər» → «Bir nəfərə» + «Xəbərdarlıq», təkrar avtomatik bloklarda hesaba xəbərdarlıq (sahib 2026-12-22).

Yeni msgid-lər 5 kataloqa (az/en/ru/tr/de) əlavə olunur; təkrar işlətmək təhlükəsizdir.
"""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

ENTRIES = {
    "profile.publish_notification": {
        "Bir nəfər seçilib": (
            "One person selected",
            "Выбран один человек",
            "Bir kişi seçildi",
            "Eine Person ausgewählt",
        ),
        "Bildirişin göndəriləcəyi şəxsi seçin": (
            "Choose the person to notify",
            "Выберите получателя уведомления",
            "Bildirimin gönderileceği kişiyi seçin",
            "Wählen Sie die Person, die benachrichtigt werden soll",
        ),
        "Kimə göndərilir": ("Send to", "Кому отправить", "Kime gönderilecek", "Empfänger"),
        "Qruplara": ("Groups", "Группам", "Gruplara", "An Gruppen"),
        "Bir nəfərə": ("One person", "Одному человеку", "Bir kişiye", "An eine Person"),
        "Şəxs": ("Person", "Получатель", "Kişi", "Person"),
        "Ad, soyad və ya istifadəçi adı…": (
            "First name, last name or username…",
            "Имя, фамилия или логин…",
            "Ad, soyad veya kullanıcı adı…",
            "Vorname, Nachname oder Benutzername…",
        ),
        "Uyğun şəxs tapılmadı": (
            "No matching person",
            "Никто не найден",
            "Uygun kişi bulunamadı",
            "Keine passende Person",
        ),
        "Şəxsi seçin": ("Choose a person", "Выберите человека", "Kişiyi seçin", "Person auswählen"),
        "Tələbənin və ya əməkdaşın adını yazıb seçin — bildirişi yalnız o görəcək. Siyahıda yalnız bildiriş göndərə bildiyiniz şəxslər var.": (
            "Type the student's or staff member's name and choose them — only they will see the notification. "
            "The list contains only people you are allowed to notify.",
            "Введите имя студента или сотрудника и выберите его — уведомление увидит только он. "
            "В списке только те, кому вы можете отправлять уведомления.",
            "Öğrencinin veya personelin adını yazıp seçin — bildirimi yalnızca o görecek. "
            "Listede yalnızca bildirim gönderebileceğiniz kişiler var.",
            "Geben Sie den Namen der Studierenden oder Mitarbeitenden ein und wählen Sie sie aus — nur sie sehen die "
            "Benachrichtigung. Die Liste enthält nur Personen, die Sie benachrichtigen dürfen.",
        ),
        "Xəbərdarlıq kimi göndər": (
            "Send as a warning",
            "Отправить как предупреждение",
            "Uyarı olarak gönder",
            "Als Warnung senden",
        ),
        "Bildiriş alıcıda xəbərdarlıq nişanı ilə görünəcək.": (
            "The recipient will see the notification marked as a warning.",
            "Получатель увидит уведомление с пометкой предупреждения.",
            "Alıcı bildirimi uyarı işaretiyle görecek.",
            "Die Benachrichtigung erscheint beim Empfänger mit einem Warnhinweis.",
        ),
    },
    "profile.notifications": {
        "Göndərən": ("From", "Отправитель", "Gönderen", "Absender"),
    },
    "monitoring.ipblocks": {
        "Xəbərdarlıq göndərilib: {user}": (
            "Warning sent: {user}",
            "Отправлено предупреждение: {user}",
            "Uyarı gönderildi: {user}",
            "Warnung gesendet: {user}",
        ),
    },
    "core.runtime_settings": {
        "Təkrar təhlükəsizlik bloklarında hesaba xəbərdarlıq": (
            "Warn the account after repeated security blocks",
            "Предупреждение учётной записи при повторных блокировках безопасности",
            "Tekrarlanan güvenlik engellerinde hesaba uyarı",
            "Konto bei wiederholten Sicherheitssperren warnen",
        ),
        "Yandırılanda hesabın istifadə olunduğu internet bağlantısı aşağıdakı müddət ərzində göstərilən sayda avtomatik bloklananda istifadəçiyə Rəqəmsal İnkişaf Mərkəzi adından xəbərdarlıq bildirişi gedir (müddət ərzində bir dəfə). Universitet şəbəkəsi və heç bir hesabla əlaqələndirilməyən bloklar sayılmır.": (
            "When on, if the internet connection the account is used from is automatically blocked the given number of "
            "times within the period below, the user receives a warning notification on behalf of the Digital "
            "Development Centre (once per period). The university network and blocks not linked to any account are "
            "not counted.",
            "Если включено, то когда интернет-подключение, с которого используется учётная запись, автоматически "
            "блокируется указанное число раз за период ниже, пользователь получает предупреждение от имени Центра "
            "цифрового развития (один раз за период). Сеть университета и блокировки, не связанные ни с одной "
            "учётной записью, не учитываются.",
            "Açıksa, hesabın kullanıldığı internet bağlantısı aşağıdaki süre içinde belirtilen sayıda otomatik "
            "engellendiğinde kullanıcıya Dijital Gelişim Merkezi adına uyarı bildirimi gider (süre içinde bir kez). "
            "Üniversite ağı ve hiçbir hesapla ilişkilendirilmeyen engeller sayılmaz.",
            "Wenn aktiviert, erhält die Person eine Warnung im Namen des Zentrums für digitale Entwicklung, sobald die "
            "Internetverbindung, über die das Konto genutzt wird, im unten genannten Zeitraum so oft automatisch "
            "gesperrt wurde (einmal pro Zeitraum). Das Universitätsnetz und Sperren ohne Bezug zu einem Konto zählen "
            "nicht.",
        ),
        "Xəbərdarlıq üçün blok sayı": (
            "Number of blocks before a warning",
            "Число блокировок до предупреждения",
            "Uyarı için engel sayısı",
            "Anzahl der Sperren bis zur Warnung",
        ),
        "Hesabla əlaqəli avtomatik blokların sayı bu həddə çatanda xəbərdarlıq göndərilir. Məsələn 3: birinci və ikinci blokda heç nə getmir, üçüncüdə xəbərdarlıq gedir.": (
            "A warning is sent when the number of automatic blocks linked to the account reaches this limit. For "
            "example 3: nothing is sent on the first and second block, the warning goes out on the third.",
            "Предупреждение отправляется, когда число автоматических блокировок, связанных с учётной записью, "
            "достигает этого порога. Например, 3: при первой и второй блокировке ничего не отправляется, при третьей "
            "— предупреждение.",
            "Hesapla ilişkili otomatik engellerin sayısı bu sınıra ulaştığında uyarı gönderilir. Örneğin 3: birinci "
            "ve ikinci engelde hiçbir şey gitmez, üçüncüde uyarı gider.",
            "Eine Warnung wird gesendet, sobald die Zahl der mit dem Konto verknüpften automatischen Sperren diese "
            "Grenze erreicht. Beispiel 3: bei der ersten und zweiten Sperre geschieht nichts, bei der dritten geht "
            "die Warnung raus.",
        ),
        "blok": ("blocks", "блок.", "engel", "Sperren"),
        "Blokların sayıldığı müddət": (
            "Period in which blocks are counted",
            "Период подсчёта блокировок",
            "Engellerin sayıldığı süre",
            "Zeitraum, in dem Sperren gezählt werden",
        ),
        "Bloklar son bu qədər gün üzrə sayılır; bir istifadəçiyə bu müddət ərzində ən çox bir xəbərdarlıq gedir.": (
            "Blocks are counted over this many recent days; a user receives at most one warning within this period.",
            "Блокировки считаются за указанное число последних дней; пользователь получает не более одного "
            "предупреждения за этот период.",
            "Engeller son bu kadar gün üzerinden sayılır; bir kullanıcıya bu süre içinde en fazla bir uyarı gider.",
            "Sperren werden über so viele zurückliegende Tage gezählt; eine Person erhält in diesem Zeitraum höchstens "
            "eine Warnung.",
        ),
        "gün": ("days", "дн.", "gün", "Tage"),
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
