#!/usr/bin/env python3
"""Ümumi sorğu nəticələri ixtisas / kurs üzrə + Excel ixracı (sahib 2026-12-03) — yalnız yeni msgid-lər.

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


_PROGRAM = t("Specialty", "Специальность", "Bölüm", "Studiengang")
_YEAR = t("Year", "Курс", "Sınıf", "Studienjahr")
_ANSWER = t("Answers", "Ответы", "Yanıtlar", "Antworten")
_STAFF = t("Staff", "Сотрудники", "Personel", "Mitarbeitende")

ENTRIES = {
    "django": {
        "surveys.choice": {
            "Tələbə": t("Student", "Студент", "Öğrenci", "Studierende"),
            "Əməkdaş": _STAFF,
        },
        "surveys.breakdown": {
            "%(n)s cavab bölgüsüz (köhnə cavablar)": t(
                "%(n)s answers without breakdown (older answers)",
                "%(n)s ответов без разбивки (старые ответы)",
                "%(n)s yanıt dağılımsız (eski yanıtlar)",
                "%(n)s Antworten ohne Aufschlüsselung (ältere Antworten)",
            ),
            "%(roman)s kurs": t("Year %(roman)s", "%(roman)s курс", "%(roman)s. sınıf", "%(roman)s. Studienjahr"),
            "Bölgüsüz": t("Not broken down", "Без разбивки", "Dağılımsız", "Ohne Aufschlüsselung"),
            "Cavab": _ANSWER,
            "Excel (ümumi)": t("Excel (summary)", "Excel (сводный)", "Excel (özet)", "Excel (Übersicht)"),
            "Excel (ətraflı)": t("Excel (detailed)", "Excel (подробный)", "Excel (ayrıntılı)", "Excel (detailliert)"),
            "Fakültə": t("Faculty", "Факультет", "Fakülte", "Fakultät"),
            "Filtrlər və bölgü": t(
                "Filters and breakdown", "Фильтры и разбивка", "Filtreler ve dağılım", "Filter und Aufschlüsselung"
            ),
            "Hamısı": t("All", "Все", "Tümü", "Alle"),
            "Hər sualın altında nəticə ixtisas və kurs üzrə bölünür. Anonimlik həddindən (k) az cavablı xana «<k» kimi gizlidir.": t(
                "Under each question the result is broken down by specialty and year. Cells with fewer answers"
                " than the anonymity threshold (k) are hidden as «<k».",
                "Под каждым вопросом результат разбит по специальностям и курсам. Ячейки с числом ответов ниже"
                " порога анонимности (k) скрыты как «<k».",
                "Her sorunun altında sonuç bölüm ve sınıfa göre ayrılır. Anonimlik eşiğinin (k) altında yanıtı"
                " olan hücre «<k» olarak gizlenir.",
                "Unter jeder Frage wird das Ergebnis nach Studiengang und Studienjahr aufgeschlüsselt. Zellen mit"
                " weniger Antworten als die Anonymitätsschwelle (k) werden als «<k» ausgeblendet.",
            ),
            "Kurs": _YEAR,
            "Kurs üzrə bölgü": t("Breakdown by year", "Разбивка по курсам", "Sınıfa göre dağılım", "Nach Studienjahr"),
            "Naməlum ixtisas": t(
                "Unknown specialty", "Неизвестная специальность", "Bilinmeyen bölüm", "Unbekannter Studiengang"
            ),
            "Respondent": t("Respondent type", "Респондент", "Katılımcı", "Befragte Person"),
            "Seçilmiş filtr üzrə cavab sayı anonimlik həddindən (k) azdır və ya kiçik qrupu açar — nəticə gizlidir. Filtri genişləndirin.": t(
                "The number of answers for the selected filter is below the anonymity threshold (k) or would"
                " reveal a small group — the result is hidden. Widen the filter.",
                "Число ответов по выбранному фильтру ниже порога анонимности (k) или раскрыло бы малую группу —"
                " результат скрыт. Расширьте фильтр.",
                "Seçilen filtredeki yanıt sayısı anonimlik eşiğinin (k) altında veya küçük bir grubu açığa"
                " çıkarır — sonuç gizlendi. Filtreyi genişletin.",
                "Die Zahl der Antworten für den gewählten Filter liegt unter der Anonymitätsschwelle (k) oder"
                " würde eine kleine Gruppe offenlegen — das Ergebnis ist ausgeblendet. Erweitern Sie den Filter.",
            ),
            "ixtisas və kurs məlumatı yığılmağa başlamazdan əvvəl verilib: ümumi nəticədə sayılır, filtr seçiləndə nəzərə alınmır, bölgüdə «Bölgüsüz» sətrindədir.": t(
                "they were given before specialty and year data started being recorded: they count in the"
                " overall result, are ignored when a filter is selected and appear in the «Not broken down» row.",
                "они даны до начала сбора данных о специальности и курсе: учитываются в общем результате, при"
                " выборе фильтра не учитываются, в разбивке — строка «Без разбивки».",
                "bölüm ve sınıf bilgisi toplanmaya başlamadan önce verildi: genel sonuçta sayılır, filtre"
                " seçildiğinde dikkate alınmaz, dağılımda «Dağılımsız» satırındadır.",
                "sie wurden abgegeben, bevor Studiengang und Studienjahr erfasst wurden: sie zählen im"
                " Gesamtergebnis, werden bei gewähltem Filter nicht berücksichtigt und stehen in der Zeile"
                " «Ohne Aufschlüsselung».",
            ),
            "İxtisas": _PROGRAM,
            "İxtisas üzrə bölgü": t(
                "Breakdown by specialty", "Разбивка по специальностям", "Bölüme göre dağılım", "Nach Studiengang"
            ),
            "İştirak ixtisas üzrə": t(
                "Participation by specialty",
                "Участие по специальностям",
                "Bölüme göre katılım",
                "Beteiligung nach Studiengang",
            ),
            "İştirak kurs üzrə": t(
                "Participation by year", "Участие по курсам", "Sınıfa göre katılım", "Beteiligung nach Studienjahr"
            ),
            "Əməkdaş": _STAFF,
        },
        "surveys.export": {
            "Anonim sorğu: yalnız faizlər (5-ə yuvarlaq), saylar səbətlə; k-dan az cavablı xana «<k» kimi gizlidir.": t(
                "Anonymous survey: percentages only (rounded to 5), counts in bands; cells with fewer than k"
                " answers are hidden as «<k».",
                "Анонимный опрос: только проценты (округлены до 5), числа — диапазонами; ячейки с числом ответов"
                " меньше k скрыты как «<k».",
                "Anonim anket: yalnızca yüzdeler (5'e yuvarlanmış), sayılar aralık olarak; k'dan az yanıtlı"
                " hücreler «<k» olarak gizlidir.",
                "Anonyme Umfrage: nur Prozentwerte (auf 5 gerundet), Anzahlen in Stufen; Zellen mit weniger als"
                " k Antworten sind als «<k» ausgeblendet.",
            ),
            "Anonimlik həddi (k)": t(
                "Anonymity threshold (k)", "Порог анонимности (k)", "Anonimlik eşiği (k)", "Anonymitätsschwelle (k)"
            ),
            "Auditoriya": t("Audience", "Аудитория", "Hedef kitle", "Zielgruppe"),
            "Açıq cavablar": t("Open answers", "Открытые ответы", "Açık yanıtlar", "Offene Antworten"),
            "Bölgüsüz (köhnə) cavablar": t(
                "Answers without breakdown (older)",
                "Ответы без разбивки (старые)",
                "Dağılımsız (eski) yanıtlar",
                "Antworten ohne Aufschlüsselung (ältere)",
            ),
            "Cavab": t("Answer", "Ответ", "Yanıt", "Antwort"),
            "Cavab sayı k-həddindən azdır (və ya filtr kiçik qrup yaradır) — nəticələr gizlidir.": t(
                "The number of answers is below the k threshold (or the filter creates a small group) — results"
                " are hidden.",
                "Число ответов ниже порога k (или фильтр создаёт малую группу) — результаты скрыты.",
                "Yanıt sayısı k eşiğinin altında (veya filtre küçük bir grup oluşturuyor) — sonuçlar gizli.",
                "Die Zahl der Antworten liegt unter der Schwelle k (oder der Filter erzeugt eine kleine Gruppe) —"
                " die Ergebnisse sind ausgeblendet.",
            ),
            "Dolduran": t("Completed", "Заполнили", "Tamamlayan", "Ausgefüllt"),
            "Dəyər": t("Value", "Значение", "Değer", "Wert"),
            "Faiz (%)": t("Percent (%)", "Процент (%)", "Yüzde (%)", "Prozent (%)"),
            "Filtr yoxdur (bütün cavablar)": t(
                "No filter (all answers)",
                "Без фильтра (все ответы)",
                "Filtre yok (tüm yanıtlar)",
                "Kein Filter (alle Antworten)",
            ),
            "Filtrlər": t("Filters", "Фильтры", "Filtreler", "Filter"),
            "Hesabat": t("Report", "Отчёт", "Rapor", "Bericht"),
            "Kurs": _YEAR,
            "Kurs üzrə": t("By year", "По курсам", "Sınıfa göre", "Nach Studienjahr"),
            "Məlumat": t("Info", "Сведения", "Bilgi", "Info"),
            "Nəticələr": t("Results", "Результаты", "Sonuçlar", "Ergebnisse"),
            "Qeyd": t("Note", "Примечание", "Not", "Hinweis"),
            "Sahə": t("Field", "Поле", "Alan", "Feld"),
            "Say": t("Count", "Количество", "Sayı", "Anzahl"),
            "Sorğu": t("Survey", "Опрос", "Anket", "Umfrage"),
            "Tarix": t("Date", "Дата", "Tarih", "Datum"),
            "Ümumi": t("Summary", "Сводный", "Özet", "Übersicht"),
            "İxtisas": _PROGRAM,
            "İxtisas üzrə": t("By specialty", "По специальностям", "Bölüme göre", "Nach Studiengang"),
            "İştirak (%)": t("Participation (%)", "Участие (%)", "Katılım (%)", "Beteiligung (%)"),
            "İştirak — ixtisas üzrə": t(
                "Participation — specialty", "Участие — специальности", "Katılım — bölüm", "Beteiligung — Studiengang"
            ),
            "İştirak — kurs üzrə": t(
                "Participation — year", "Участие — курсы", "Katılım — sınıf", "Beteiligung — Studienjahr"
            ),
            "Ətraflı": t("Detailed", "Подробный", "Ayrıntılı", "Detailliert"),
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
