#!/usr/bin/env python3
"""Cədvəl sualının ümumi zolağı (sahib 2026-12-17) — «N qiymət», cəmi qiymət + meyar sayı; bölgü ipucu
«faiz və dəqiq say» (PR #747-dən sonra) — yalnız yeni msgid-lər.

Mövcud tərcümələrə toxunmur; yeni sətirlər faylın SONUNA əlavə olunur; təkrar işlətmək təhlükəsizdir.
"""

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
        "surveys.builder": {
            "%(n)s qiymət": t("%(n)s ratings", "оценок: %(n)s", "%(n)s puan", "%(n)s Bewertungen"),
            "Bütün meyarlar üzrə cəmi %(total)s qiymət · %(criteria)s meyar": t(
                "%(total)s ratings in total across all criteria · %(criteria)s criteria",
                "Всего оценок по всем критериям: %(total)s · критериев: %(criteria)s",
                "Tüm ölçütlerde toplam %(total)s puan · %(criteria)s ölçüt",
                "Insgesamt %(total)s Bewertungen über alle Kriterien · %(criteria)s Kriterien",
            ),
            "Faiz bütün meyarlar üzrə verilən qiymətlərdən hesablanır · %(criteria)s meyar": t(
                "Percentages are calculated from the ratings given across all criteria · %(criteria)s criteria",
                "Проценты рассчитаны по оценкам по всем критериям · критериев: %(criteria)s",
                "Yüzdeler tüm ölçütlerde verilen puanlardan hesaplanır · %(criteria)s ölçüt",
                "Prozente werden aus den Bewertungen über alle Kriterien berechnet · %(criteria)s Kriterien",
            ),
            "«İstifadə etmirəm» faizə daxil deyil.": t(
                "“I don't use it” is not included in the percentages.",
                "«Не пользуюсь» в проценты не входит.",
                "«Kullanmıyorum» yüzdelere dahil değildir.",
                "„Nutze ich nicht“ ist in den Prozenten nicht enthalten.",
            ),
        },
        "surveys.breakdown": {
            "Hər sualın altında «%(by)s» üzrə cədvəl açılır: faiz və dəqiq say. Anonimlik həddindən az cavablı xana gizlədilir.": t(
                "Under each question a table by “%(by)s” opens: percentages and exact counts. Cells with fewer answers than the anonymity threshold are hidden.",
                "Под каждым вопросом открывается таблица по «%(by)s»: проценты и точные числа. Ячейки с ответами меньше порога анонимности скрыты.",
                "Her sorunun altında «%(by)s» göre tablo açılır: yüzdeler ve kesin sayılar. Anonimlik eşiğinden az cevaplı hücre gizlenir.",
                "Unter jeder Frage öffnet sich eine Tabelle nach „%(by)s“: Prozente und genaue Anzahlen. Zellen mit weniger Antworten als die Anonymitätsschwelle sind verborgen.",
            ),
        },
        "surveys.export": {
            "Bütün meyarlar — %(label)s": t(
                "All criteria — %(label)s",
                "Все критерии — %(label)s",
                "Tüm ölçütler — %(label)s",
                "Alle Kriterien — %(label)s",
            ),
            "Bütün meyarlar üzrə cəmi qiymət (%(n)s meyar)": t(
                "Total ratings across all criteria (%(n)s criteria)",
                "Всего оценок по всем критериям (критериев: %(n)s)",
                "Tüm ölçütlerde toplam puan (%(n)s ölçüt)",
                "Bewertungen insgesamt über alle Kriterien (%(n)s Kriterien)",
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
                    lines = []
                    if "%(" in msgid:
                        lines.append("#, javascript-format" if domain == "djangojs" else "#, python-format")
                    if context:
                        lines.append("msgctxt " + quote(context))
                    lines += ["msgid " + quote(msgid), "msgstr " + quote(value)]
                    blocks.append("\n".join(lines) + "\n")
            if blocks:
                with path.open("a", encoding="utf-8") as handle:
                    handle.write("\n" + "\n".join(blocks))
            counts[f"{domain}/{lang}"] = len(blocks)
    print(json.dumps(counts, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    fill()
