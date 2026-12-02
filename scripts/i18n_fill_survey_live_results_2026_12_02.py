#!/usr/bin/env python3
"""Anonim ümumi sorğunun canlı ümumi nəticəsi (sahib 2026-12-02) — yalnız yeni msgid-lər.

``surveys.builder`` (Nəticələr tab-ı) və ``surveys.results`` («Sorğu nəticələri» → qurucuya keçid).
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
            "Ən azı %(k)s cavab toplananda burada canlı ümumi nəticə görünəcək.": t(
                "Once at least %(k)s responses are collected, live overall results will appear here.",
                "Когда наберётся не менее %(k)s ответов, здесь появятся текущие общие результаты.",
                "En az %(k)s yanıt toplandığında burada canlı genel sonuçlar görünecek.",
                "Sobald mindestens %(k)s Antworten vorliegen, erscheinen hier die laufenden Gesamtergebnisse.",
            ),
            "Canlı ümumi nəticə — sorğu davam edir, rəqəmlər dəyişə bilər": t(
                "Live overall results — the survey is still open, figures may change",
                "Текущие общие результаты — опрос продолжается, цифры могут измениться",
                "Canlı genel sonuçlar — anket devam ediyor, rakamlar değişebilir",
                "Laufende Gesamtergebnisse — die Umfrage läuft noch, die Zahlen können sich ändern",
            ),
            "canlı nəticə həddi: %(k)s cavab": t(
                "live results threshold: %(k)s responses",
                "порог текущих результатов: %(k)s ответов",
                "canlı sonuç eşiği: %(k)s yanıt",
                "Schwelle für laufende Ergebnisse: %(k)s Antworten",
            ),
            (
                "Yalnız bütün sorğu üzrə ümumi nəticə göstərilir: fakültə/kafedra, qrup və auditoriya üzrə bölgü "
                "və CSV ixracı sorğu bağlanana qədər gizlidir. Faizlər 5-ə yuvarlaqdır, açıq cavablar tarixsiz "
                "və qarışıq sıradadır."
            ): t(
                "Only overall results for the whole survey are shown: breakdowns by faculty/department, group and "
                "audience, as well as CSV export, stay hidden until the survey closes. Percentages are rounded to 5; "
                "open answers are undated and shuffled.",
                "Показываются только общие результаты по всему опросу: разбивка по факультетам/кафедрам, группам и "
                "аудитории, а также экспорт CSV скрыты до закрытия опроса. Проценты округлены до 5, открытые ответы "
                "без дат и в перемешанном порядке.",
                "Yalnızca anketin tamamına ait genel sonuçlar gösterilir: fakülte/bölüm, grup ve hedef kitleye göre "
                "dağılım ile CSV dışa aktarımı anket kapanana kadar gizlidir. Yüzdeler 5'e yuvarlanır, açık uçlu "
                "yanıtlar tarihsiz ve karışık sıradadır.",
                "Es werden nur Gesamtergebnisse der ganzen Umfrage angezeigt: Aufschlüsselungen nach Fakultät/"
                "Lehrstuhl, Gruppe und Zielgruppe sowie der CSV-Export bleiben bis zum Ende der Umfrage verborgen. "
                "Prozente sind auf 5 gerundet, offene Antworten ohne Datum und in gemischter Reihenfolge.",
            ),
            "Bu sualın cavab sayı canlı nəticə həddindən (%(k)s) azdır — gizlidir.": t(
                "This question has fewer responses than the live results threshold (%(k)s) — hidden.",
                "У этого вопроса меньше ответов, чем порог текущих результатов (%(k)s), — скрыто.",
                "Bu sorunun yanıt sayısı canlı sonuç eşiğinin (%(k)s) altında — gizli.",
                "Diese Frage hat weniger Antworten als die Schwelle für laufende Ergebnisse (%(k)s) — ausgeblendet.",
            ),
            "və daha %(n)s cavab (sorğu bağlandıqdan sonra CSV ixracında)": t(
                "and %(n)s more responses (in the CSV export after the survey closes)",
                "и ещё %(n)s ответов (в экспорте CSV после закрытия опроса)",
                "ve %(n)s yanıt daha (anket kapandıktan sonra CSV dışa aktarımında)",
                "und %(n)s weitere Antworten (im CSV-Export nach Ende der Umfrage)",
            ),
        },
        "surveys.results": {
            "Ümumi sorğuların nəticələri → Sorğu qurucusu": t(
                "General survey results → Survey builder",
                "Результаты общих опросов → Конструктор опросов",
                "Genel anket sonuçları → Anket oluşturucu",
                "Ergebnisse allgemeiner Umfragen → Umfrage-Baukasten",
            ),
            (
                "Bu bölmə yalnız müəllim qiymətləndirməsini göstərir. Ümumi sorğuların (məs. sistemin "
                "qiymətləndirilməsi) nəticələri «Sorğu qurucusu»nda, sorğunun «Nəticələr» tab-ındadır."
            ): t(
                "This section covers teacher evaluation only. Results of general surveys (e.g. the system "
                "evaluation) are in the «Survey builder», on the survey's «Results» tab.",
                "Этот раздел показывает только оценку преподавателей. Результаты общих опросов (например, оценки "
                "системы) находятся в «Конструкторе опросов», на вкладке опроса «Результаты».",
                "Bu bölüm yalnızca öğretmen değerlendirmesini gösterir. Genel anketlerin (ör. sistem "
                "değerlendirmesi) sonuçları «Anket oluşturucu»da, anketin «Sonuçlar» sekmesindedir.",
                "Dieser Bereich zeigt nur die Lehrevaluation. Ergebnisse allgemeiner Umfragen (z. B. der "
                "Systembewertung) finden Sie im «Umfrage-Baukasten» auf dem Reiter «Ergebnisse» der Umfrage.",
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
