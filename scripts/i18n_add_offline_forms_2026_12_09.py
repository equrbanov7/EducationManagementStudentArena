#!/usr/bin/env python3
"""EMSArena i18n — 2026-12-09: internet kəsiləndə formalar — göndərişin dayandırılması və brauzer qaralaması.

``django`` kataloquna (``core.offline``) beş dildə əlavə edir; AZ msgstr = msgid. İdempotent.
Polib işlədilmir (bütün faylı yenidən sarır) — mətn kimi sona əlavə olunur.
İstifadə:  python scripts/i18n_add_offline_forms_2026_12_09.py
"""

import os
import subprocess

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ("az", "en", "ru", "tr", "de")

#: (domen, kontekst, msgid) → (en, ru, tr, de)
STRINGS = {
    ("django", "core.offline", "Saxlanılmamış qaralama bərpa olundu"): (
        "An unsaved draft has been restored",
        "Восстановлен несохранённый черновик",
        "Kaydedilmemiş taslak geri yüklendi",
        "Ein nicht gespeicherter Entwurf wurde wiederhergestellt",
    ),
    ("django", "core.offline", "Ləğv et"): (
        "Discard",
        "Отменить",
        "Vazgeç",
        "Verwerfen",
    ),
    (
        "django",
        "core.offline",
        "İnternet bağlantısı yoxdur — məlumat göndərilmədi. Yazdıqlarınız səhifədə qalıb; bağlantı bərpa olunanda "
        "düyməni yenidən basın.",
    ): (
        "No internet connection — nothing was sent. What you entered is still on the page; press the button again "
        "once the connection is back.",
        "Нет подключения к интернету — данные не отправлены. Введённое осталось на странице; когда соединение "
        "восстановится, нажмите кнопку ещё раз.",
        "İnternet bağlantısı yok — bilgiler gönderilmedi. Yazdıklarınız sayfada duruyor; bağlantı geri geldiğinde "
        "düğmeye yeniden basın.",
        "Keine Internetverbindung — es wurde nichts gesendet. Ihre Eingaben sind noch auf der Seite; drücken Sie die "
        "Schaltfläche erneut, sobald die Verbindung wieder besteht.",
    ),
    (
        "django",
        "core.offline",
        "İnternet bağlantısı yoxdur — məlumat göndərilmədi. Yazdıqlarınız bu cihazda saxlanılıb; bağlantı bərpa "
        "olunanda yenidən cəhd edin.",
    ): (
        "No internet connection — nothing was sent. What you entered is kept on this device; try again once the "
        "connection is back.",
        "Нет подключения к интернету — данные не отправлены. Введённое сохранено на этом устройстве; попробуйте "
        "снова, когда соединение восстановится.",
        "İnternet bağlantısı yok — bilgiler gönderilmedi. Yazdıklarınız bu cihazda saklandı; bağlantı geri "
        "geldiğinde yeniden deneyin.",
        "Keine Internetverbindung — es wurde nichts gesendet. Ihre Eingaben sind auf diesem Gerät gesichert; "
        "versuchen Sie es erneut, sobald die Verbindung wieder besteht.",
    ),
}


def _quote(text: str) -> str:
    return '"' + text.replace("\\", "\\\\").replace('"', '\\"') + '"'


def main():
    """Kataloqun sonuna mətn kimi əlavə edir (polib bütün faylı yenidən sardığı üçün işlədilmir)."""
    for domain in ("django",):
        for index, lang in enumerate(LOCALES):
            path = os.path.join(BASE, "locale", lang, "LC_MESSAGES", f"{domain}.po")
            with open(path, encoding="utf-8") as handle:
                text = handle.read()
            chunks = []
            for (dom, ctx, msgid), translations in STRINGS.items():
                head = f"msgctxt {_quote(ctx)}\nmsgid {_quote(msgid)}\n"
                if dom != domain or head in text:
                    continue
                msgstr = msgid if lang == "az" else translations[index - 1]
                chunks.append(f"\n{head}msgstr {_quote(msgstr)}\n")
            if not text.endswith("\n"):
                text += "\n"
            with open(path, "w", encoding="utf-8") as handle:
                handle.write(text + "".join(chunks))
            subprocess.check_call(["msgfmt", "--check-format", "-o", path[:-3] + ".mo", path])
            print(f"{domain}/{lang}: +{len(chunks)}")


if __name__ == "__main__":
    main()
