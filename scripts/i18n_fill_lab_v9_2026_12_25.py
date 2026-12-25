#!/usr/bin/env python3
"""Laboratoriya v9 (2026-12-25): İT otağının yeni ssenari kartları; yalnız yeni msgid-lər."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

# kontekst -> {msgid: (en, ru, tr, de)}
CONTEXTS = {
    "labs.science_room": {
        "Ehtiyat xətlər: dövrə, STP və qəza sınağı": (
            "Redundant links: loop, STP and failover drill",
            "Резервные линии: петля, STP и проверка отказа",
            "Yedek hatlar: döngü, STP ve arıza tatbikatı",
            "Redundante Verbindungen: Schleife, STP und Ausfalltest",
        ),
        "Yayım fırtınasını kabeli çıxarmadan dayandırın, filialın ehtiyat xəttini qurun, sonra əsas xətti kəsib şəbəkənin işlədiyini sübut edin.": (
            "Stop a broadcast storm without unplugging the cable, set up the branch backup link, then cut the main one and prove the network still works.",
            "Остановите широковещательный шторм, не вынимая кабель, настройте резервную линию филиала, затем отключите основную и докажите, что сеть работает.",
            "Kabloyu çıkarmadan yayın fırtınasını durdurun, şubenin yedek hattını kurun, sonra ana hattı kesip ağın çalıştığını kanıtlayın.",
            "Stoppen Sie einen Broadcast-Sturm, ohne das Kabel zu ziehen, richten Sie die Reserveleitung der Filiale ein, trennen Sie dann die Hauptleitung und weisen Sie nach, dass das Netz läuft.",
        ),
        "Təhlükəsizlik insidenti: jurnaldan hesabata": (
            "Security incident: from log to report",
            "Инцидент безопасности: от журнала до отчёта",
            "Güvenlik olayı: kayıttan rapora",
            "Sicherheitsvorfall: vom Protokoll zum Bericht",
        ),
        "Gecə serverə kim girib? Jurnalda izi tapın, yolu bağlayın, yad hesabı silin, saytı təmiz nüsxədən bərpa edin və hesabat yazın.": (
            "Who got into the server overnight? Find the trace in the log, close the way in, remove the rogue account, restore the site from a clean backup and write a report.",
            "Кто ночью вошёл на сервер? Найдите след в журнале, закройте доступ, удалите чужую учётную запись, восстановите сайт из чистой копии и напишите отчёт.",
            "Gece sunucuya kim girdi? Kayıtlarda izi bulun, girişi kapatın, yabancı hesabı silin, siteyi temiz yedekten geri yükleyin ve rapor yazın.",
            "Wer war nachts auf dem Server? Finden Sie die Spur im Protokoll, schließen Sie den Zugang, löschen Sie das fremde Konto, stellen Sie die Website aus einer sauberen Sicherung wieder her und schreiben Sie einen Bericht.",
        ),
        "Ünvan planı: VLSM ilə bölgü": (
            "Address plan: splitting with VLSM",
            "План адресов: деление по VLSM",
            "Adres planı: VLSM ile bölme",
            "Adressplan: Aufteilung mit VLSM",
        ),
        "Bir ünvan blokunu şəbəkələrə ehtiyaca görə bölün, iki binada qurun və köhnə planı pozmadan yeni kabinetə yer tapın.": (
            "Split one address block into networks by need, set them up in two buildings and find room for a new office without disturbing the old plan.",
            "Разделите один блок адресов на сети по потребностям, настройте их в двух зданиях и найдите место для нового кабинета, не нарушая прежний план.",
            "Bir adres bloğunu ihtiyaca göre ağlara bölün, iki binada kurun ve eski planı bozmadan yeni ofise yer bulun.",
            "Teilen Sie einen Adressblock bedarfsgerecht in Netze auf, richten Sie diese in zwei Gebäuden ein und finden Sie Platz für ein neues Büro, ohne den alten Plan zu stören.",
        ),
        "Ehtiyat nüsxə: 3-2-1 qaydası və bərpa təlimi": (
            "Backup: the 3-2-1 rule and a restore drill",
            "Резервная копия: правило 3-2-1 и учебное восстановление",
            "Yedekleme: 3-2-1 kuralı ve geri yükleme tatbikatı",
            "Datensicherung: 3-2-1-Regel und Wiederherstellungsübung",
        ),
        "Xarab diski dəyişin, pozulmuş faylı qaytarın, arxivi iki ayrı yerə köçürün və bərpanı sınaqdan keçirin.": (
            "Replace the failed disk, bring back a damaged file, copy the archive to two separate places and test the restore.",
            "Замените неисправный диск, верните повреждённый файл, скопируйте архив в два разных места и проверьте восстановление.",
            "Arızalı diski değiştirin, bozulan dosyayı geri getirin, arşivi iki ayrı yere kopyalayın ve geri yüklemeyi sınayın.",
            "Tauschen Sie die defekte Festplatte, holen Sie eine beschädigte Datei zurück, kopieren Sie das Archiv an zwei getrennte Orte und testen Sie die Wiederherstellung.",
        ),
    },
}


def quote(text):
    return json.dumps(text, ensure_ascii=False)


def fill():
    counts = {}
    for i, lang in enumerate(LANGS):
        path = BASE / "locale" / lang / "LC_MESSAGES" / "django.po"
        existing = {(e.msgctxt or "", e.msgid) for e in polib.pofile(str(path)) if not e.obsolete}
        blocks = []
        for ctx, table in CONTEXTS.items():
            for msgid, tr in table.items():
                if (ctx, msgid) in existing:
                    continue
                value = msgid if lang == "az" else tr[i - 1]
                blocks.append(f"msgctxt {quote(ctx)}\nmsgid {quote(msgid)}\nmsgstr {quote(value)}\n")
        if blocks:
            with path.open("a", encoding="utf-8") as handle:
                handle.write("\n" + "\n".join(blocks))
        counts[lang] = len(blocks)
    print(json.dumps(counts, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    fill()
