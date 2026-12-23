#!/usr/bin/env python3
"""«IP blokları» → «İcazəli IP-lər» (sahib 2026-12-23): siyahı, forma, «İzlə» pəncərəsi, server cavabları.

Yeni msgid-lər 5 kataloqa (az/en/ru/tr/de) əlavə olunur; təkrar işlətmək təhlükəsizdir.
"""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

ENTRIES = {
    "monitoring.ipallow": {
        "İcazəli IP-lər": ("Allowed IPs", "Разрешённые IP", "İzinli IP'ler", "Erlaubte IPs"),
        "İcazəli IP": ("Allowed IP", "Разрешённый IP", "İzinli IP", "Erlaubte IP"),
        "Sistemi sizin razılığınızla yoxlayan mütəxəssislərin ünvanları. Hücum qalxanı bu ünvanları bloklamır, amma "
        "etdikləri hər şey qeydə alınır. Giriş kilidi, sorğu limitləri və icazələr dəyişmir.": (
            "Addresses of specialists who test the system with your consent. The attack shield does not block these "
            "addresses, but everything they do is recorded. Login lockouts, request limits and permissions stay the same.",
            "Адреса специалистов, проверяющих систему с вашего согласия. Щит от атак не блокирует эти адреса, но всё, "
            "что они делают, записывается. Блокировка входа, лимиты запросов и права не меняются.",
            "Sistemi sizin onayınızla test eden uzmanların adresleri. Saldırı kalkanı bu adresleri engellemez, ancak "
            "yaptıkları her şey kaydedilir. Giriş kilidi, istek sınırları ve yetkiler değişmez.",
            "Adressen von Fachleuten, die das System mit Ihrer Zustimmung prüfen. Der Angriffsschutz sperrt diese "
            "Adressen nicht, aber alles, was sie tun, wird aufgezeichnet. Anmeldesperren, Anfragelimits und Rechte "
            "bleiben unverändert.",
        ),
        "Kim və nə üçün": ("Who and why", "Кто и зачем", "Kim ve ne için", "Wer und wofür"),
        "Məs.: şirkətin adı, təhlükəsizlik yoxlaması": (
            "E.g. company name, security test",
            "Напр.: название компании, проверка безопасности",
            "Örn.: şirket adı, güvenlik testi",
            "Z. B. Firmenname, Sicherheitsprüfung",
        ),
        "Siyahıya əlavə et": ("Add to list", "Добавить в список", "Listeye ekle", "Zur Liste hinzufügen"),
        "Siyahıdan çıxar": ("Remove from list", "Убрать из списка", "Listeden çıkar", "Von der Liste entfernen"),
        "İzlə": ("Watch", "Наблюдать", "İzle", "Beobachten"),
        "Yenilə": ("Refresh", "Обновить", "Yenile", "Aktualisieren"),
        "Əvvəlki icazələr": (
            "Previous permissions",
            "Прежние разрешения",
            "Önceki izinler",
            "Frühere Freigaben",
        ),
        "Əlavə edib": ("Added by", "Добавил(а)", "Ekleyen", "Hinzugefügt von"),
        "Son təhlükəsizlik hadisəsi": (
            "Last security event",
            "Последнее событие безопасности",
            "Son güvenlik olayı",
            "Letztes Sicherheitsereignis",
        ),
        "Çıxarılıb: {who}, {when}": (
            "Removed: {who}, {when}",
            "Убран: {who}, {when}",
            "Çıkarıldı: {who}, {when}",
            "Entfernt: {who}, {when}",
        ),
        "İcazəli ünvan yoxdur.": (
            "There are no allowed addresses.",
            "Разрешённых адресов нет.",
            "İzinli adres yok.",
            "Es gibt keine erlaubten Adressen.",
        ),
        "Ünvan icazəli siyahıya əlavə edildi.": (
            "The address was added to the allowed list.",
            "Адрес добавлен в список разрешённых.",
            "Adres izinli listeye eklendi.",
            "Die Adresse wurde zur Liste der erlaubten IPs hinzugefügt.",
        ),
        "Ünvan siyahıdan çıxarıldı.": (
            "The address was removed from the list.",
            "Адрес убран из списка.",
            "Adres listeden çıkarıldı.",
            "Die Adresse wurde von der Liste entfernt.",
        ),
        "Ünvan siyahıdan çıxarılsın?": (
            "Remove the address from the list?",
            "Убрать адрес из списка?",
            "Adres listeden çıkarılsın mı?",
            "Adresse von der Liste entfernen?",
        ),
        "{target} üçün hücum qalxanı yenidən adi qaydada işləyəcək və şübhəli sorğularda onu bloklayacaq.": (
            "The attack shield will treat {target} as usual again and will block it for suspicious requests.",
            "Щит от атак снова будет работать для {target} как обычно и заблокирует его при подозрительных запросах.",
            "Saldırı kalkanı {target} için yeniden normal çalışacak ve şüpheli isteklerde onu engelleyecek.",
            "Der Angriffsschutz behandelt {target} wieder wie üblich und sperrt die Adresse bei verdächtigen Anfragen.",
        ),
        "İcazəli ünvanın fəaliyyəti": (
            "Activity of the allowed address",
            "Активность разрешённого адреса",
            "İzinli adresin etkinliği",
            "Aktivität der erlaubten Adresse",
        ),
        "{ip} ünvanının fəaliyyəti": (
            "Activity of {ip}",
            "Активность адреса {ip}",
            "{ip} adresinin etkinliği",
            "Aktivität von {ip}",
        ),
        "Sorğular": ("Requests", "Запросы", "İstekler", "Anfragen"),
        "Cəmi {total} sorğu, onlardan {errors} xəta cavabı (4xx/5xx) alıb.": (
            "{total} requests in total, {errors} of them got an error response (4xx/5xx).",
            "Всего запросов: {total}, из них с ответом об ошибке (4xx/5xx): {errors}.",
            "Toplam {total} istek, bunların {errors} tanesi hata yanıtı (4xx/5xx) aldı.",
            "Insgesamt {total} Anfragen, davon {errors} mit Fehlerantwort (4xx/5xx).",
        ),
        "Bu dövrün ümumi sorğu sayı hesablanmadı.": (
            "The total number of requests for this period could not be calculated.",
            "Общее число запросов за этот период посчитать не удалось.",
            "Bu dönemin toplam istek sayısı hesaplanamadı.",
            "Die Gesamtzahl der Anfragen in diesem Zeitraum konnte nicht berechnet werden.",
        ),
        "Son {count} sorğu göstərilir.": (
            "The last {count} requests are shown.",
            "Показаны последние запросы: {count}.",
            "Son {count} istek gösteriliyor.",
            "Es werden die letzten {count} Anfragen angezeigt.",
        ),
        "Bu dövrdə sorğu yoxdur.": (
            "There are no requests in this period.",
            "За этот период запросов нет.",
            "Bu dönemde istek yok.",
            "In diesem Zeitraum gibt es keine Anfragen.",
        ),
        "Log xidməti hazırda əlçatan deyil — sorğuların siyahısı göstərilə bilmir.": (
            "The log service is currently unavailable — the list of requests cannot be shown.",
            "Служба журналов сейчас недоступна — список запросов показать нельзя.",
            "Günlük hizmetine şu anda ulaşılamıyor — istek listesi gösterilemiyor.",
            "Der Protokolldienst ist derzeit nicht erreichbar — die Anfragenliste kann nicht angezeigt werden.",
        ),
        "Metod": ("Method", "Метод", "Yöntem", "Methode"),
        "Yol": ("Path", "Путь", "Adres", "Pfad"),
        "Cavab": ("Response", "Ответ", "Yanıt", "Antwort"),
        "Təfərrüat": ("Details", "Подробности", "Ayrıntı", "Details"),
        "Say": ("Count", "Количество", "Sayı", "Anzahl"),
        "Bu dövrdə təhlükəsizlik hadisəsi yoxdur.": (
            "There are no security events in this period.",
            "За этот период событий безопасности нет.",
            "Bu dönemde güvenlik olayı yok.",
            "In diesem Zeitraum gibt es keine Sicherheitsereignisse.",
        ),
        "Bu dövrdə bu ünvandan heç bir hesab daxil olmayıb.": (
            "No account signed in from this address in this period.",
            "За этот период с этого адреса никто не входил.",
            "Bu dönemde bu adresten hiçbir hesap giriş yapmadı.",
            "In diesem Zeitraum hat sich von dieser Adresse kein Konto angemeldet.",
        ),
        # Server cavabları (shield/allow.py, views_shield_allow.py).
        "Yanlış IP ünvanı və ya şəbəkə.": (
            "Invalid IP address or network.",
            "Неверный IP-адрес или сеть.",
            "Geçersiz IP adresi veya ağ.",
            "Ungültige IP-Adresse oder ungültiges Netz.",
        ),
        "Şəbəkə çox genişdir: IPv%(version)s üçün ən geniş /%(prefix)s olar.": (
            "The network is too wide: for IPv%(version)s the widest allowed is /%(prefix)s.",
            "Сеть слишком широкая: для IPv%(version)s допускается не шире /%(prefix)s.",
            "Ağ çok geniş: IPv%(version)s için en geniş /%(prefix)s olabilir.",
            "Das Netz ist zu groß: Für IPv%(version)s ist höchstens /%(prefix)s erlaubt.",
        ),
        "Bu ünvan serverin daxili xidmətlərinə aiddir və ya istifadə olunmur — əlavə olunmur.": (
            "This address belongs to the server's internal services or is not in use — it cannot be added.",
            "Этот адрес относится к внутренним службам сервера или не используется — добавить его нельзя.",
            "Bu adres sunucunun iç hizmetlerine ait veya kullanılmıyor — eklenemez.",
            "Diese Adresse gehört zu internen Diensten des Servers oder wird nicht verwendet — sie kann nicht "
            "hinzugefügt werden.",
        ),
        "Müddəti seçin.": ("Choose a duration.", "Выберите срок.", "Süreyi seçin.", "Wählen Sie eine Dauer."),
        "Kimin üçün və nə məqsədlə olduğunu yazın (ən azı 3 simvol).": (
            "Write who it is for and why (at least 3 characters).",
            "Напишите, для кого и с какой целью (не менее 3 символов).",
            "Kimin için ve ne amaçla olduğunu yazın (en az 3 karakter).",
            "Geben Sie an, für wen und wozu (mindestens 3 Zeichen).",
        ),
        "Bu ünvan artıq icazəli siyahıdadır.": (
            "This address is already on the allowed list.",
            "Этот адрес уже в списке разрешённых.",
            "Bu adres zaten izinli listede.",
            "Diese Adresse steht bereits auf der Liste der erlaubten IPs.",
        ),
        "Aktiv icazə tapılmadı.": (
            "No active permission was found.",
            "Действующее разрешение не найдено.",
            "Etkin izin bulunamadı.",
            "Es wurde keine aktive Freigabe gefunden.",
        ),
        "İcazə tapılmadı.": (
            "The permission was not found.",
            "Разрешение не найдено.",
            "İzin bulunamadı.",
            "Die Freigabe wurde nicht gefunden.",
        ),
        "%(target)s icazəli IP-lər siyahısındadır (%(label)s). Bloklamaq üçün əvvəlcə onu siyahıdan çıxarın.": (
            "%(target)s is on the allowed IPs list (%(label)s). To block it, remove it from the list first.",
            "%(target)s находится в списке разрешённых IP (%(label)s). Чтобы заблокировать, сначала уберите его из списка.",
            "%(target)s izinli IP listesinde (%(label)s). Engellemek için önce listeden çıkarın.",
            "%(target)s steht auf der Liste der erlaubten IPs (%(label)s). Entfernen Sie die Adresse zuerst von der "
            "Liste, um sie zu sperren.",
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
