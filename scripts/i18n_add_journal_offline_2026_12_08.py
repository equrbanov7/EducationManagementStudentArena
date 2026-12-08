#!/usr/bin/env python3
"""EMSArena i18n — 2026-12-08: jurnalın avtomatik yadda saxlanması — «İnternet bağlantısı yoxdur» mətni.

``django`` kataloquna (``registrar.journal_autosave``) beş dildə əlavə edir; AZ msgstr = msgid. İdempotent.
Polib işlədilmir (bütün faylı yenidən sarır) — mətn kimi sona əlavə olunur.
İstifadə:  python scripts/i18n_add_journal_offline_2026_12_08.py
"""

import os
import subprocess

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ("az", "en", "ru", "tr", "de")
_JA = "registrar.journal_autosave"

#: (domen, kontekst, msgid) → (en, ru, tr, de)
STRINGS = {
    (
        "django",
        _JA,
        "İnternet bağlantısı yoxdur — yazdıqlarınız bu cihazda saxlanılır və bağlantı bərpa olunan kimi avtomatik "
        "göndəriləcək. Səhifəni bağlamayın.",
    ): (
        "No internet connection — your entries are kept on this device and will be sent automatically as soon as "
        "the connection is back. Do not close the page.",
        "Нет подключения к интернету — введённые данные сохраняются на этом устройстве и будут отправлены "
        "автоматически, как только связь восстановится. Не закрывайте страницу.",
        "İnternet bağlantısı yok — girdikleriniz bu cihazda saklanıyor ve bağlantı geri gelir gelmez otomatik "
        "olarak gönderilecek. Sayfayı kapatmayın.",
        "Keine Internetverbindung — Ihre Eingaben werden auf diesem Gerät gespeichert und automatisch gesendet, "
        "sobald die Verbindung wieder besteht. Schließen Sie die Seite nicht.",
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
                flag = "#, python-format\n" if "%(" in msgid else ""
                chunks.append(f"\n{flag}{head}msgstr {_quote(msgstr)}\n")
            if not text.endswith("\n"):
                text += "\n"
            with open(path, "w", encoding="utf-8") as handle:
                handle.write(text + "".join(chunks))
            subprocess.check_call(["msgfmt", "--check-format", "-o", path[:-3] + ".mo", path])
            print(f"{domain}/{lang}: +{len(chunks)}")


if __name__ == "__main__":
    main()
