#!/usr/bin/env python3
"""EMSArena i18n — 2026-12-09: sillabus redaktoru və sorğu forması internet kəsiləndə — yazılanlar cihazda qalır.

``django`` kataloquna (``accounts.syllabus`` + ``surveys.respond``) beş dildə əlavə edir; AZ msgstr = msgid.
İdempotent. Polib işlədilmir (bütün faylı yenidən sarır) — mətn kimi sona əlavə olunur.
İstifadə:  python scripts/i18n_add_offline_syllabus_survey_2026_12_09.py
"""

import os
import subprocess

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ("az", "en", "ru", "tr", "de")

_SYL = "accounts.syllabus"
_SVR = "surveys.respond"

#: (domen, kontekst, msgid) → (en, ru, tr, de)
STRINGS = {
    ("django", _SYL, "Bu cihazda saxlanmış son dəyişiklikləriniz sistemə yazıldı."): (
        "Your latest changes kept on this device have been saved to the system.",
        "Последние изменения, сохранённые на этом устройстве, записаны в систему.",
        "Bu cihazda saklanan son değişiklikleriniz sisteme kaydedildi.",
        "Ihre auf diesem Gerät gespeicherten letzten Änderungen wurden ins System übernommen.",
    ),
    (
        "django",
        _SYL,
        "Bu cihazda saxlanmış bəzi dəyişikliklər tətbiq olunmadı: həmin bölmə sonradan başqa yerdə "
        "dəyişdirilib. Ekrandakı məzmunu yoxlayın.",
    ): (
        "Some changes kept on this device were not applied: that part was changed elsewhere later. "
        "Please check what is shown on the screen.",
        "Некоторые изменения, сохранённые на этом устройстве, не применены: этот раздел позже был изменён "
        "в другом месте. Проверьте содержимое на экране.",
        "Bu cihazda saklanan bazı değişiklikler uygulanmadı: o bölüm daha sonra başka bir yerde değiştirildi. "
        "Ekrandaki içeriği kontrol edin.",
        "Einige auf diesem Gerät gespeicherte Änderungen wurden nicht übernommen: Dieser Abschnitt wurde "
        "später an anderer Stelle geändert. Bitte prüfen Sie den angezeigten Inhalt.",
    ),
    ("django", _SVR, "Bu cihazda saxlanıldı"): (
        "Saved on this device",
        "Сохранено на этом устройстве",
        "Bu cihazda kaydedildi",
        "Auf diesem Gerät gespeichert",
    ),
    ("django", _SVR, "İnternet bağlantısı yoxdur — yazdıqlarınız bu cihazda saxlanılır."): (
        "No internet connection — what you have written is kept on this device.",
        "Нет подключения к интернету — написанное вами сохраняется на этом устройстве.",
        "İnternet bağlantısı yok — yazdıklarınız bu cihazda saklanıyor.",
        "Keine Internetverbindung — Ihre Eingaben werden auf diesem Gerät gespeichert.",
    ),
    ("django", _SVR, "Bu cihazda saxlanmış cavablarınız bərpa olundu."): (
        "Your answers kept on this device have been restored.",
        "Ваши ответы, сохранённые на этом устройстве, восстановлены.",
        "Bu cihazda saklanan yanıtlarınız geri yüklendi.",
        "Ihre auf diesem Gerät gespeicherten Antworten wurden wiederhergestellt.",
    ),
    (
        "django",
        _SVR,
        "İnternet bağlantısı yoxdur — cavablar göndərilmədi. Yazdıqlarınız bu səhifədə və bu cihazda qalır; "
        "bağlantı bərpa olunanda yenidən göndərin.",
    ): (
        "No internet connection — the answers were not sent. What you have written stays on this page and on "
        "this device; send again once the connection is back.",
        "Нет подключения к интернету — ответы не отправлены. Написанное остаётся на этой странице и на этом "
        "устройстве; отправьте снова, когда соединение восстановится.",
        "İnternet bağlantısı yok — yanıtlar gönderilmedi. Yazdıklarınız bu sayfada ve bu cihazda kalıyor; "
        "bağlantı geri geldiğinde yeniden gönderin.",
        "Keine Internetverbindung — die Antworten wurden nicht gesendet. Ihre Eingaben bleiben auf dieser Seite "
        "und auf diesem Gerät; senden Sie erneut, sobald die Verbindung wieder besteht.",
    ),
    (
        "django",
        _SVR,
        "Cavabınız adınızla saxlanılmır: yalnız «doldurdu» qeydi qalır, nəticələr ən azı k cavab yığılanda və "
        "sorğu bağlandıqdan sonra ümumiləşdirilmiş şəkildə görünür. Yarımçıq cavablar yalnız bu cihazda "
        "saxlanılır və göndərdikdən sonra silinir.",
    ): (
        "Your answer is not stored with your name: only a “completed” mark remains, and results are shown in "
        "aggregate once at least k answers are collected and the survey is closed. Unfinished answers are kept "
        "only on this device and are deleted after you send them.",
        "Ваш ответ не хранится с вашим именем: остаётся лишь отметка «заполнено», а результаты показываются "
        "обобщённо, когда собрано не менее k ответов и опрос закрыт. Незавершённые ответы хранятся только на "
        "этом устройстве и удаляются после отправки.",
        "Yanıtınız adınızla saklanmaz: yalnızca “doldurdu” kaydı kalır; sonuçlar en az k yanıt toplandığında ve "
        "anket kapandıktan sonra toplu olarak görünür. Yarım kalan yanıtlar yalnızca bu cihazda saklanır ve "
        "gönderdikten sonra silinir.",
        "Ihre Antwort wird nicht mit Ihrem Namen gespeichert: Es bleibt nur ein Vermerk „ausgefüllt“, und die "
        "Ergebnisse werden zusammengefasst angezeigt, sobald mindestens k Antworten vorliegen und die Umfrage "
        "geschlossen ist. Unvollständige Antworten werden nur auf diesem Gerät gespeichert und nach dem Senden "
        "gelöscht.",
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
