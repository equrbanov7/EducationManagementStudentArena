#!/usr/bin/env python3
"""«IP blokları» bölməsi (SOC 2026-12-15): yalnız yeni msgid-ləri əlavə edir, mövcud tərcümələrə toxunmur."""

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
        "profile.sidebar": {"IP blokları": t("IP blocks", "Блокировки IP", "IP engelleri", "IP-Sperren")},
        "monitoring.ipblocks": {
            "1 gün": t("1 day", "1 день", "1 gün", "1 Tag"),
            "1 saat": t("1 hour", "1 час", "1 saat", "1 Stunde"),
            "30 gün": t("30 days", "30 дней", "30 gün", "30 Tage"),
            "6 saat": t("6 hours", "6 часов", "6 saat", "6 Stunden"),
            "7 gün": t("7 days", "7 дней", "7 gün", "7 Tage"),
            "Avtomatik bloklama söndürülüb — yalnız aşkarlama işləyir.": t(
                "Automatic blocking is turned off — only detection is running.",
                "Автоматическая блокировка отключена — работает только обнаружение.",
                "Otomatik engelleme kapalı — yalnızca tespit çalışıyor.",
                "Die automatische Sperre ist ausgeschaltet — nur die Erkennung läuft.",
            ),
            "Avtomatik bloklar (hücum qalxanı)": t(
                "Automatic blocks (attack shield)",
                "Автоматические блокировки (защита от атак)",
                "Otomatik engeller (saldırı kalkanı)",
                "Automatische Sperren (Angriffsschutz)",
            ),
            "Açılıb": t("Unblocked", "Разблокировано", "Engel kaldırıldı", "Entsperrt"),
            "Bitir": t("Ends", "Заканчивается", "Bitiş", "Endet"),
            "Blok açılsın?": t("Remove the block?", "Снять блокировку?", "Engel kaldırılsın mı?", "Sperre aufheben?"),
            "Blokla": t("Block", "Заблокировать", "Engelle", "Sperren"),
            "Bloklanıb": t("Blocked", "Заблокирован", "Engellendi", "Gesperrt"),
            "Bloku aç": t("Unblock", "Разблокировать", "Engeli kaldır", "Entsperren"),
            "Daimi": t("Permanent", "Бессрочно", "Kalıcı", "Dauerhaft"),
            "Dəfə": t("Times", "Раз", "Kez", "Mal"),
            "Hadisə": t("Events", "События", "Olay", "Ereignisse"),
            "Hücum qalxanı: {threshold} xal {minutes} dəqiqədə → avtomatik blok. Universitet şəbəkəsi avtomatik bloklanmır.": t(
                "Attack shield: {threshold} points within {minutes} minutes → automatic block. The university network is never blocked automatically.",
                "Защита от атак: {threshold} баллов за {minutes} минут → автоматическая блокировка. Сеть университета автоматически не блокируется.",
                "Saldırı kalkanı: {minutes} dakikada {threshold} puan → otomatik engel. Üniversite ağı otomatik olarak engellenmez.",
                "Angriffsschutz: {threshold} Punkte in {minutes} Minuten → automatische Sperre. Das Universitätsnetz wird nie automatisch gesperrt.",
            ),
            "IP / şəbəkə": t("IP / network", "IP / сеть", "IP / ağ", "IP / Netz"),
            "IP bloklansın?": t("Block this IP?", "Заблокировать IP?", "IP engellensin mi?", "Diese IP sperren?"),
            "IP ünvanı və ya şəbəkə": t(
                "IP address or network", "IP-адрес или сеть", "IP adresi veya ağ", "IP-Adresse oder Netz"
            ),
            "Kim": t("Who", "Кто", "Kim", "Wer"),
            "Log xidməti hazırda əlçatan deyil.": t(
                "The log service is not available right now.",
                "Служба журналов сейчас недоступна.",
                "Günlük hizmeti şu anda kullanılamıyor.",
                "Der Protokolldienst ist derzeit nicht erreichbar.",
            ),
            "Müddət": t("Duration", "Срок", "Süre", "Dauer"),
            "Müddəti bitib": t("Expired", "Срок истёк", "Süresi doldu", "Abgelaufen"),
            "Müəyyən IP ünvanından və ya şəbəkədən gələn bütün sorğuları saatlıq, günlük və ya daimi bağlayın. Sistem hücum skanlarını özü də müvəqqəti bloklayır.": t(
                "Block all requests from a specific IP address or network for hours, days or permanently. The system also blocks attack scans temporarily on its own.",
                "Заблокируйте все запросы с определённого IP-адреса или сети на часы, дни или навсегда. Система также сама временно блокирует сканирование атак.",
                "Belirli bir IP adresinden veya ağdan gelen tüm istekleri saatlik, günlük veya kalıcı olarak engelleyin. Sistem saldırı taramalarını da kendiliğinden geçici olarak engeller.",
                "Sperren Sie alle Anfragen einer bestimmten IP-Adresse oder eines Netzes für Stunden, Tage oder dauerhaft. Das System sperrt Angriffsscans auch selbst vorübergehend.",
            ),
            "Məlumat alınmadı. Yenidən cəhd edin.": t(
                "Could not load the data. Try again.",
                "Не удалось получить данные. Повторите попытку.",
                "Veriler alınamadı. Tekrar deneyin.",
                "Die Daten konnten nicht geladen werden. Versuchen Sie es erneut.",
            ),
            "Məs.: parol təxmini, skan, şübhəli trafik": t(
                "E.g.: password guessing, scanning, suspicious traffic",
                "Напр.: подбор пароля, сканирование, подозрительный трафик",
                "Örn.: parola tahmini, tarama, şüpheli trafik",
                "Z. B.: Passwortraten, Scan, verdächtiger Datenverkehr",
            ),
            "Növ": t("Type", "Тип", "Tür", "Art"),
            "Siyahı boşdur.": t("The list is empty.", "Список пуст.", "Liste boş.", "Die Liste ist leer."),
            "Sizin IP ünvanınız: {ip} — onu bloklamaq olmaz.": t(
                "Your IP address: {ip} — it cannot be blocked.",
                "Ваш IP-адрес: {ip} — его нельзя заблокировать.",
                "IP adresiniz: {ip} — engellenemez.",
                "Ihre IP-Adresse: {ip} — sie kann nicht gesperrt werden.",
            ),
            "Son 24 saatın hücum mənbələri": t(
                "Attack sources in the last 24 hours",
                "Источники атак за последние 24 часа",
                "Son 24 saatin saldırı kaynakları",
                "Angriffsquellen der letzten 24 Stunden",
            ),
            "Sorğu": t("Requests", "Запросы", "İstek", "Anfragen"),
            "Səbəb": t("Reason", "Причина", "Gerekçe", "Grund"),
            "Tarixçə (açılmış və bitmiş bloklar)": t(
                "History (removed and expired blocks)",
                "История (снятые и истёкшие блокировки)",
                "Geçmiş (kaldırılan ve süresi dolan engeller)",
                "Verlauf (aufgehobene und abgelaufene Sperren)",
            ),
            "Trafiki yüklə": t("Load traffic", "Загрузить трафик", "Trafiği yükle", "Datenverkehr laden"),
            "Universitet şəbəkəsi": t("University network", "Сеть университета", "Üniversite ağı", "Universitätsnetz"),
            "Vaxt": t("Time", "Время", "Zaman", "Zeit"),
            "Vəziyyət": t("Status", "Статус", "Durum", "Status"),
            "Xəta (4xx/5xx)": t("Errors (4xx/5xx)", "Ошибки (4xx/5xx)", "Hata (4xx/5xx)", "Fehler (4xx/5xx)"),
            "Yadda saxlanıldı.": t("Saved.", "Сохранено.", "Kaydedildi.", "Gespeichert."),
            "Yeni blok": t("New block", "Новая блокировка", "Yeni engel", "Neue Sperre"),
            "Yüklənir…": t("Loading…", "Загрузка…", "Yükleniyor…", "Wird geladen…"),
            "dəq-də": t("per min", "в мин", "dk başına", "pro Min."),
            "{minutes} dəq qalıb": t(
                "{minutes} min left", "осталось {minutes} мин", "{minutes} dk kaldı", "noch {minutes} Min."
            ),
            "{target} ünvanından gələn BÜTÜN sorğular bağlanacaq ({duration}). Bu ünvandan istifadə edən tələbə və əməkdaşlar da sistemə girə bilməyəcək.": t(
                "ALL requests from {target} will be blocked ({duration}). Students and staff using this address will not be able to access the system either.",
                "ВСЕ запросы с {target} будут заблокированы ({duration}). Студенты и сотрудники, использующие этот адрес, тоже не смогут войти в систему.",
                "{target} adresinden gelen TÜM istekler engellenecek ({duration}). Bu adresi kullanan öğrenciler ve çalışanlar da sisteme giremeyecek.",
                "ALLE Anfragen von {target} werden gesperrt ({duration}). Studierende und Mitarbeitende, die diese Adresse nutzen, können das System ebenfalls nicht erreichen.",
            ),
            "{target} ünvanından sorğular yenidən qəbul ediləcək.": t(
                "Requests from {target} will be accepted again.",
                "Запросы с {target} снова будут приниматься.",
                "{target} adresinden gelen istekler yeniden kabul edilecek.",
                "Anfragen von {target} werden wieder angenommen.",
            ),
            "Əl ilə bloklar (aktiv)": t(
                "Manual blocks (active)",
                "Ручные блокировки (активные)",
                "Elle eklenen engeller (etkin)",
                "Manuelle Sperren (aktiv)",
            ),
            "Ən çox sorğu göndərən IP-lər (son {minutes} dəq)": t(
                "IPs sending the most requests (last {minutes} min)",
                "IP с наибольшим числом запросов (последние {minutes} мин)",
                "En çok istek gönderen IP'ler (son {minutes} dk)",
                "IPs mit den meisten Anfragen (letzte {minutes} Min.)",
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
                    lines = ["msgctxt " + quote(context)] if context else []
                    lines += ["msgid " + quote(msgid), "msgstr " + quote(value)]
                    blocks.append("\n".join(lines) + "\n")
            if blocks:
                with path.open("a", encoding="utf-8") as handle:
                    handle.write("\n" + "\n".join(blocks))
            counts[f"{domain}/{lang}"] = len(blocks)
    print(json.dumps(counts, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    fill()
