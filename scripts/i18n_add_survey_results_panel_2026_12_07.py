#!/usr/bin/env python3
"""EMSArena i18n — 2026-12-07: sorğu nəticələrinin «Filtrlər və bölgü» paneli (yenidən dizayn, tədris bölməsi filtri) və iştirak bölgüsü.

``django`` kataloquna beş dildə əlavə edir; AZ msgstr = msgid. İdempotent.
İstifadə:  python scripts/i18n_add_survey_results_panel_2026_12_07.py
"""

import os
import subprocess

import polib

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ("az", "en", "ru", "tr", "de")
_B = "surveys.breakdown"
_E = "surveys.export"
_U = "surveys.builder"

#: (kontekst, msgid) → (en, ru, tr, de)
STRINGS = {
    (_B, "Nəticəni kimlərin cavabına görə süzmək və hər sualın altında nəyə görə bölmək istədiyinizi seçin."): (
        "Choose whose answers to include and how to split the result under each question.",
        "Выберите, чьи ответы учитывать и как разбить результат под каждым вопросом.",
        "Kimlerin cevaplarının dahil edileceğini ve her sorunun altında sonucun neye göre bölüneceğini seçin.",
        "Wählen Sie, wessen Antworten zählen und wie das Ergebnis unter jeder Frage aufgeteilt wird.",
    ),
    (_B, "Filtrləri sıfırla"): ("Reset filters", "Сбросить фильтры", "Filtreleri sıfırla", "Filter zurücksetzen"),
    (_B, "Seçilmiş filtrlər"): ("Selected filters", "Выбранные фильтры", "Seçilen filtreler", "Gewählte Filter"),
    (_B, "Kimlərin cavabı"): ("Whose answers", "Чьи ответы", "Kimlerin cevabı", "Wessen Antworten"),
    (_B, "Nəticəni necə bölək"): (
        "How to split the result",
        "Как разбить результат",
        "Sonuç nasıl bölünsün",
        "Wie das Ergebnis aufgeteilt wird",
    ),
    (
        _B,
        "Hər sualın altında «%(by)s» üzrə cədvəl açılır: faiz və (RİM rəhbərinə) dəqiq say. Anonimlik həddindən az "
        "cavablı xana gizlədilir.",
    ): (
        "Under each question a table by “%(by)s” opens: percentages and (for the QA head) exact counts. Cells with "
        "fewer answers than the anonymity threshold are hidden.",
        "Под каждым вопросом открывается таблица по «%(by)s»: проценты и (для руководителя ОКО) точные числа. Ячейки "
        "с ответами меньше порога анонимности скрыты.",
        "Her sorunun altında «%(by)s» göre tablo açılır: yüzdeler ve (KGB başkanına) kesin sayılar. Anonimlik "
        "eşiğinden az cevaplı hücre gizlenir.",
        "Unter jeder Frage öffnet sich eine Tabelle nach „%(by)s“: Prozente und (für die QM-Leitung) genaue Anzahlen. "
        "Zellen mit weniger Antworten als die Anonymitätsschwelle sind verborgen.",
    ),
    (_B, "İştirak — %(dim)s üzrə"): (
        "Participation by %(dim)s",
        "Участие — по: %(dim)s",
        "Katılım — %(dim)s bazında",
        "Teilnahme nach %(dim)s",
    ),
}


def main():
    # Mövcud girişlər yenidən sarınmasın (paralel sessiyalarla konflikt olmasın) — yeni girişlər faylın SONUNA yazılır.
    for lang in LOCALES:
        path = os.path.join(BASE, "locale", lang, "LC_MESSAGES", "django.po")
        po = polib.pofile(path)
        existing = {(e.msgctxt, e.msgid) for e in po}
        chunks = []
        for (ctx, msgid), (en, ru, tr, de) in STRINGS.items():
            if (ctx, msgid) in existing:
                continue
            msgstr = {"az": msgid, "en": en, "ru": ru, "tr": tr, "de": de}[lang]
            entry = polib.POEntry(msgctxt=ctx, msgid=msgid, msgstr=msgstr)
            if "%(" in msgid:
                entry.flags.append("python-format")
            chunks.append(entry.__unicode__(wrapwidth=78))
        if chunks:
            with open(path, "a", encoding="utf-8") as handle:
                handle.write("\n" + "\n".join(chunks))
        subprocess.check_call(["msgfmt", "-o", path[:-3] + ".mo", path])
        print(f"django/{lang}: +{len(chunks)}")


if __name__ == "__main__":
    main()
