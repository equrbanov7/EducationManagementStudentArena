#!/usr/bin/env python3
"""EMSArena i18n — 2026-12-09: «Yekun imtahan nəticələri» — yüklənmə vəziyyətləri və tələbənin bal vərəqi.

``django`` kataloquna beş dildə (az/en/ru/tr/de) əlavə edir. İdempotent: artıq olan (kontekst, msgid) toxunulmur.
AZ msgstr = msgid. Polib işlədilmir (bütün faylı yenidən sarır) — mətn kimi sona əlavə olunur, sonra
``msgfmt --check-format``.
İstifadə:  python scripts/i18n_add_exam_results_loading_2026_12_09.py
"""

import os
import subprocess

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ("az", "en", "ru", "tr", "de")
_CTX = "exams.final_results"

#: (domen, kontekst, msgid) → (az, en, ru, tr, de); az=None → msgid
STRINGS = {
    ("django", _CTX, "Böyük semestrdə ilk hesablama bir az çəkə bilər — səhifəni bağlamayın."): (
        None,
        "The first calculation of a large semester may take a moment — please keep the page open.",
        "Первый расчёт большого семестра может занять некоторое время — не закрывайте страницу.",
        "Büyük bir dönemin ilk hesaplaması biraz sürebilir — sayfayı kapatmayın.",
        "Die erste Berechnung eines großen Semesters kann etwas dauern — bitte die Seite geöffnet lassen.",
    ),
    ("django", _CTX, "Yenidən cəhd et"): (None, "Try again", "Повторить", "Tekrar dene", "Erneut versuchen"),
    ("django", _CTX, "İnternet bağlantısı yoxdur. Bağlantı bərpa olunanda yenidən cəhd edin."): (
        None,
        "No internet connection. Try again once the connection is back.",
        "Нет подключения к интернету. Повторите попытку, когда соединение восстановится.",
        "İnternet bağlantısı yok. Bağlantı geri geldiğinde tekrar deneyin.",
        "Keine Internetverbindung. Versuchen Sie es erneut, sobald die Verbindung wieder besteht.",
    ),
    ("django", _CTX, "Xülasə və ÜMG reytinqi yüklənmədi."): (
        None,
        "The summary and the GPA ranking could not be loaded.",
        "Не удалось загрузить сводку и рейтинг среднего балла.",
        "Özet ve not ortalaması sıralaması yüklenemedi.",
        "Übersicht und Notendurchschnitt-Rangliste konnten nicht geladen werden.",
    ),
    ("django", _CTX, "arxa planda yenilənir"): (
        None,
        "updating in the background",
        "обновляется в фоне",
        "arka planda güncelleniyor",
        "wird im Hintergrund aktualisiert",
    ),
    ("django", _CTX, "Tələbənin yekun bal vərəqi"): (
        None,
        "Student's final score sheet",
        "Итоговая ведомость баллов студента",
        "Öğrencinin final puan çizelgesi",
        "Abschlussnotenblatt des Studierenden",
    ),
    ("django", _CTX, "Qrupun yekun bal vərəqi"): (
        None,
        "Group's final score sheet",
        "Итоговая ведомость баллов группы",
        "Grubun final puan çizelgesi",
        "Abschlussnotenblatt der Gruppe",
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
                msgstr = translations[index] or msgid
                chunks.append(f"\n{head}msgstr {_quote(msgstr)}\n")
            if not text.endswith("\n"):
                text += "\n"
            with open(path, "w", encoding="utf-8") as handle:
                handle.write(text + "".join(chunks))
            subprocess.check_call(["msgfmt", "--check-format", "-o", path[:-3] + ".mo", path])
            print(f"{domain}/{lang}: +{len(chunks)}")


if __name__ == "__main__":
    main()
