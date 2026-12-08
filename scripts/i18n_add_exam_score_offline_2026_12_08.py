#!/usr/bin/env python3
"""EMSArena i18n — 2026-12-08: imtahan balı ekranında internet kəsiləndə — qaralama cihazda, təsdiqdən əvvəl yoxlama.

``django`` kataloquna (``registrar.exam_score_entry``) beş dildə əlavə edir; AZ msgstr = msgid. İdempotent.
Polib işlədilmir (bütün faylı yenidən sarır) — mətn kimi sona əlavə olunur.
İstifadə:  python scripts/i18n_add_exam_score_offline_2026_12_08.py
"""

import os
import subprocess

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ("az", "en", "ru", "tr", "de")

#: (domen, kontekst, msgid) → (en, ru, tr, de)
STRINGS = {
    ("django", "registrar.exam_score_entry", "Bağlantı yoxdur — qaralama bu cihazda saxlanıldı"): (
        "No connection — draft saved on this device",
        "Нет соединения — черновик сохранён на этом устройстве",
        "Bağlantı yok — taslak bu cihazda kaydedildi",
        "Keine Verbindung — Entwurf auf diesem Gerät gespeichert",
    ),
    (
        "django",
        "registrar.exam_score_entry",
        "İnternet bağlantısı yoxdur — ballar sistemə yazılmadı. Daxil etdikləriniz bu cihazda qaralama kimi "
        "saxlanılıb; bağlantı bərpa olunanda «Təsdiq et» düyməsini yenidən basın. Səhifəni bağlamayın.",
    ): (
        "No internet connection — the scores were not saved. What you entered is kept on this device as a draft; "
        "press «Confirm» again once the connection is back. Do not close the page.",
        "Нет подключения к интернету — баллы не записаны. Введённое сохранено на этом устройстве как черновик; "
        "когда соединение восстановится, снова нажмите «Подтвердить». Не закрывайте страницу.",
        "İnternet bağlantısı yok — puanlar sisteme yazılmadı. Girdikleriniz bu cihazda taslak olarak saklandı; "
        "bağlantı geri geldiğinde «Onayla» düğmesine yeniden basın. Sayfayı kapatmayın.",
        "Keine Internetverbindung — die Punkte wurden nicht gespeichert. Ihre Eingaben sind auf diesem Gerät als "
        "Entwurf gesichert; drücken Sie erneut «Bestätigen», sobald die Verbindung wieder besteht. Seite nicht schließen.",
    ),
    (
        "django",
        "registrar.exam_score_entry",
        "Sessiya başa çatıb — ballar sistemə yazılmadı. Daxil etdikləriniz qaralama kimi saxlanılıb; yeni vərəqdə "
        "yenidən daxil olun, sonra bu səhifəni yeniləyib «Təsdiq et» düyməsini basın.",
    ): (
        "Your session has expired — the scores were not saved. What you entered is kept as a draft; sign in again "
        "in a new tab, then reload this page and press «Confirm».",
        "Сеанс завершён — баллы не записаны. Введённое сохранено как черновик; войдите снова в новой вкладке, "
        "затем обновите эту страницу и нажмите «Подтвердить».",
        "Oturum sona erdi — puanlar sisteme yazılmadı. Girdikleriniz taslak olarak saklandı; yeni sekmede yeniden "
        "giriş yapın, sonra bu sayfayı yenileyip «Onayla» düğmesine basın.",
        "Die Sitzung ist abgelaufen — die Punkte wurden nicht gespeichert. Ihre Eingaben sind als Entwurf gesichert; "
        "melden Sie sich in einem neuen Tab erneut an, laden Sie dann diese Seite neu und drücken Sie «Bestätigen».",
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
