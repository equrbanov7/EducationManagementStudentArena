#!/usr/bin/env python3
"""«IP blokları» → filtrlər, «Riskli hesablar», bir nəfərə xəbərdarlıq; xəbərdarlıqdan sonra avtomatik dayandırma
(sahib 2026-12-22). Yeni msgid-lər 5 kataloqa (az/en/ru/tr/de) əlavə olunur; təkrar işlətmək təhlükəsizdir.
"""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

ENTRIES = {
    "monitoring.ipblocks": {
        "+{count} daha": ("+{count} more", "ещё {count}", "+{count} daha", "+{count} weitere"),
        "24 saat": ("24 hours", "24 часа", "24 saat", "24 Stunden"),
        "Aktiv": ("Active", "Активен", "Aktif", "Aktiv"),
        "Alıcı: {person}": ("Recipient: {person}", "Получатель: {person}", "Alıcı: {person}", "Empfänger: {person}"),
        "Avtomatik": ("Automatic", "Автоматически", "Otomatik", "Automatisch"),
        "Avtomatik blokları yalnız bir hesabla əlaqələndirilən bağlantılar sayılır: universitet şəbəkəsi və bir neçə "
        "hesabın istifadə etdiyi ünvanlar sayılmır.": (
            "Only automatic blocks on connections linked to a single account are counted: the university network and "
            "addresses used by several accounts are not counted.",
            "Учитываются только автоматические блокировки подключений, связанных с одной учётной записью: "
            "сеть университета и адреса, которыми пользуются несколько учётных записей, не учитываются.",
            "Yalnızca tek bir hesapla ilişkilendirilen bağlantıların otomatik engelleri sayılır: üniversite ağı ve "
            "birden fazla hesabın kullandığı adresler sayılmaz.",
            "Gezählt werden nur automatische Sperren von Verbindungen, die einem einzigen Konto zugeordnet sind: "
            "Das Universitätsnetz und von mehreren Konten genutzte Adressen zählen nicht.",
        ),
        "Avtomatik dayandırılıb": (
            "Suspended automatically",
            "Приостановлен автоматически",
            "Otomatik olarak askıya alındı",
            "Automatisch gesperrt",
        ),
        "Avtomatik göndərilib · {when}": (
            "Sent automatically · {when}",
            "Отправлено автоматически · {when}",
            "Otomatik gönderildi · {when}",
            "Automatisch gesendet · {when}",
        ),
        "Axtarış": ("Search", "Поиск", "Arama", "Suche"),
        "Axtarış və filtrlər": ("Search and filters", "Поиск и фильтры", "Arama ve filtreler", "Suche und Filter"),
        "Başlıq": ("Title", "Заголовок", "Başlık", "Titel"),
        "Bir hesabla əlaqələndirilməyib": (
            "Not linked to a single account",
            "Не связано с одной учётной записью",
            "Tek bir hesapla ilişkilendirilmedi",
            "Keinem einzelnen Konto zugeordnet",
        ),
        "Blok": ("Blocks", "Блокировки", "Engel", "Sperren"),
        "Bloklar": ("Blocks", "Блокировки", "Engeller", "Sperren"),
        "Bütün qruplar": ("All groups", "Все группы", "Tüm gruplar", "Alle Gruppen"),
        "Cəmi: {total}": ("Total: {total}", "Всего: {total}", "Toplam: {total}", "Gesamt: {total}"),
        "Dövr": ("Period", "Период", "Dönem", "Zeitraum"),
        "Göndərilib · {when}": ("Sent · {when}", "Отправлено · {when}", "Gönderildi · {when}", "Gesendet · {when}"),
        "Göndərilməyib": ("Not sent", "Не отправлено", "Gönderilmedi", "Nicht gesendet"),
        "Hamısı": ("All", "Все", "Tümü", "Alle"),
        "Hesab kartını RİM mərkəzində açır": (
            "Opens the account card in the Digital Development Centre",
            "Открывает карточку учётной записи в Центре цифрового развития",
            "Hesap kartını Dijital Gelişim Merkezi'nde açar",
            "Öffnet die Kontokarte im Zentrum für digitale Entwicklung",
        ),
        "Hesab vəziyyəti": ("Account status", "Состояние учётной записи", "Hesap durumu", "Kontostatus"),
        "Hesabı dayandır": ("Suspend account", "Приостановить учётную запись", "Hesabı askıya al", "Konto sperren"),
        "IP ünvanı, ad soyad və ya istifadəçi adı": (
            "IP address, full name or username",
            "IP-адрес, имя и фамилия или логин",
            "IP adresi, ad soyad veya kullanıcı adı",
            "IP-Adresse, Name oder Benutzername",
        ),
        "IP-lər": ("IP addresses", "IP-адреса", "IP adresleri", "IP-Adressen"),
        "Mətn": ("Text", "Текст", "Metin", "Text"),
        "Qrup": ("Group", "Группа", "Grup", "Gruppe"),
        "Qrup tapılmadı": ("No group found", "Группа не найдена", "Grup bulunamadı", "Keine Gruppe gefunden"),
        "Qrupun adını yazın…": (
            "Type the group name…",
            "Введите название группы…",
            "Grup adını yazın…",
            "Gruppennamen eingeben…",
        ),
        "Riskli hesablar": ("Risky accounts", "Рискованные учётные записи", "Riskli hesaplar", "Riskante Konten"),
        "Seçilmiş dövrdə bir hesabla əlaqələndirilən avtomatik blok yoxdur.": (
            "No automatic blocks linked to a single account in the selected period.",
            "За выбранный период нет автоматических блокировок, связанных с одной учётной записью.",
            "Seçilen dönemde tek bir hesapla ilişkilendirilen otomatik engel yok.",
            "Im gewählten Zeitraum gibt es keine automatischen Sperren, die einem einzelnen Konto zugeordnet sind.",
        ),
        "Seçilmiş filtrlərə uyğun blok yoxdur.": (
            "No blocks match the selected filters.",
            "Нет блокировок, соответствующих выбранным фильтрам.",
            "Seçilen filtrelere uygun engel yok.",
            "Keine Sperren entsprechen den gewählten Filtern.",
        ),
        "Son blok": ("Last block", "Последняя блокировка", "Son engel", "Letzte Sperre"),
        "Sıfırla": ("Reset", "Сбросить", "Sıfırla", "Zurücksetzen"),
        "Xəbərdarlıq": ("Warning", "Предупреждение", "Uyarı", "Warnung"),
        "Xəbərdarlıq göndər": ("Send warning", "Отправить предупреждение", "Uyarı gönder", "Warnung senden"),
        "Xəbərdarlıq göndərildi.": (
            "Warning sent.",
            "Предупреждение отправлено.",
            "Uyarı gönderildi.",
            "Warnung gesendet.",
        ),
        "Xəbərdarlıq göndərilsin?": (
            "Send the warning?",
            "Отправить предупреждение?",
            "Uyarı gönderilsin mi?",
            "Warnung senden?",
        ),
        "Xəbərdarlıq həddindədir": (
            "Warning threshold reached",
            "Достигнут порог предупреждения",
            "Uyarı eşiğine ulaşıldı",
            "Warnschwelle erreicht",
        ),
        "Yalnız xəbərdarlıq göndərilənlər": (
            "Only warned accounts",
            "Только получившие предупреждение",
            "Yalnızca uyarı gönderilenler",
            "Nur verwarnte Konten",
        ),
        "{person} xəbərdarlıq bildirişi alacaq. Göndəriş jurnala yazılır.": (
            "{person} will receive a warning notification. The sending is recorded in the log.",
            "{person} получит уведомление-предупреждение. Отправка записывается в журнал.",
            "{person} bir uyarı bildirimi alacak. Gönderim kayda geçirilir.",
            "{person} erhält eine Warnbenachrichtigung. Der Versand wird protokolliert.",
        ),
        "Əl ilə": ("Manual", "Вручную", "Elle", "Manuell"),
    },
    "core.runtime_settings": {
        "Xəbərdarlıqdan sonra hesabı avtomatik dayandır": (
            "Suspend the account automatically after the warning",
            "Автоматически приостанавливать учётную запись после предупреждения",
            "Uyarıdan sonra hesabı otomatik askıya al",
            "Konto nach der Warnung automatisch sperren",
        ),
        "Yandırılanda xəbərdarlıq almış istifadəçinin bağlantısı eyni müddət ərzində yenə göstərilən sayda avtomatik "
        "bloklanarsa hesabı avtomatik dayandırılır və açıq sessiyaları bağlanır. Hesabı yalnız Rəqəmsal İnkişaf "
        "Mərkəzi aça bilər. Rəhbərlik və Rəqəmsal İnkişaf Mərkəzi rəhbərinin hesabları dayandırılmır — yalnız "
        "bildiriş gedir.": (
            "When on, if a warned user's connection is automatically blocked the given number of times again within "
            "the same period, the account is suspended automatically and its open sessions are closed. Only the "
            "Digital Development Centre can reopen it. Leadership and Digital Development Centre head accounts are "
            "not suspended — only a notification is sent.",
            "Если включено и подключение получившего предупреждение пользователя в течение того же периода снова "
            "автоматически блокируется указанное число раз, учётная запись автоматически приостанавливается, а "
            "открытые сеансы закрываются. Открыть её может только Центр цифрового развития. Учётные записи "
            "руководства и руководителя Центра цифрового развития не приостанавливаются — отправляется только "
            "уведомление.",
            "Açıkken uyarı almış kullanıcının bağlantısı aynı süre içinde belirtilen sayıda yeniden otomatik "
            "engellenirse hesap otomatik olarak askıya alınır ve açık oturumları kapatılır. Hesabı yalnızca Dijital "
            "Gelişim Merkezi açabilir. Yönetim ve Dijital Gelişim Merkezi müdürünün hesapları askıya alınmaz — "
            "yalnızca bildirim gönderilir.",
            "Wenn aktiviert und die Verbindung eines verwarnten Nutzers im selben Zeitraum erneut so oft automatisch "
            "gesperrt wird, wird das Konto automatisch gesperrt und offene Sitzungen werden beendet. Nur das Zentrum "
            "für digitale Entwicklung kann es wieder freigeben. Konten der Leitung und der Leitung des Zentrums für "
            "digitale Entwicklung werden nicht gesperrt — es wird nur benachrichtigt.",
        ),
        "Xəbərdarlıqdan sonra dayandırma üçün blok sayı": (
            "Blocks after the warning before suspension",
            "Число блокировок после предупреждения до приостановки",
            "Uyarıdan sonra askıya alma için engel sayısı",
            "Sperren nach der Warnung bis zur Kontosperre",
        ),
        "Xəbərdarlıq göndəriləndən sonra hesabla əlaqəli bu qədər yeni avtomatik blok olanda hesab dayandırılır.": (
            "The account is suspended when this many new automatic blocks linked to it occur after the warning.",
            "Учётная запись приостанавливается, когда после предупреждения происходит столько новых автоматических "
            "блокировок, связанных с ней.",
            "Uyarı gönderildikten sonra hesapla ilişkili bu kadar yeni otomatik engel olduğunda hesap askıya alınır.",
            "Das Konto wird gesperrt, sobald nach der Warnung so viele neue automatische Sperren mit ihm verknüpft "
            "sind.",
        ),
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
