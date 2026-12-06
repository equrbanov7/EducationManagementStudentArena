#!/usr/bin/env python3
"""EMSArena i18n — 2026-12-06: sorğunun aralıq hesabatı (RİM), tədris bölməsi və ixtisas × kurs bölgüsü.

``django`` kataloquna beş dildə əlavə edir; AZ msgstr = msgid. İdempotent.
İstifadə:  python scripts/i18n_add_survey_interim_report_2026_12_06.py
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
    (_B, "Azərbaycan bölməsi"): (
        "Azerbaijani section",
        "Азербайджанский сектор",
        "Azerbaycan bölümü",
        "Aserbaidschanische Abteilung",
    ),
    (_B, "İngilis bölməsi"): ("English section", "Английский сектор", "İngilizce bölümü", "Englische Abteilung"),
    (_B, "Rus bölməsi"): ("Russian section", "Русский сектор", "Rusça bölümü", "Russische Abteilung"),
    (_B, "Bölmə təyin olunmayıb"): (
        "Section not set",
        "Сектор не указан",
        "Bölüm belirtilmemiş",
        "Abteilung nicht festgelegt",
    ),
    (_B, "Tədris bölməsi üzrə bölgü"): (
        "Breakdown by teaching section",
        "Разбивка по сектору обучения",
        "Öğretim bölümüne göre dağılım",
        "Aufschlüsselung nach Unterrichtsabteilung",
    ),
    (_B, "İxtisas və kurs üzrə bölgü"): (
        "Breakdown by programme and year",
        "Разбивка по специальности и курсу",
        "Program ve sınıfa göre dağılım",
        "Aufschlüsselung nach Studiengang und Jahr",
    ),
    (_B, "Tədris bölməsi"): ("Teaching section", "Сектор обучения", "Öğretim bölümü", "Unterrichtsabteilung"),
    (_B, "İxtisas və kurs"): ("Programme and year", "Специальность и курс", "Program ve sınıf", "Studiengang und Jahr"),
    (_E, "%(q)s — indeks"): ("%(q)s — index", "%(q)s — индекс", "%(q)s — endeks", "%(q)s — Index"),
    (_E, "Orta bal"): ("Average score", "Средний балл", "Ortalama puan", "Durchschnittswert"),
    (_E, "Hədəf"): ("Target", "Цель", "Hedef", "Zielgruppe"),
    (_E, "İştirak"): ("Participation", "Участие", "Katılım", "Teilnahme"),
    (_E, "Cəmi"): ("Total", "Итого", "Toplam", "Gesamt"),
    (_E, "Paylanma — %(dim)s"): (
        "Distribution — %(dim)s",
        "Распределение — %(dim)s",
        "Dağılım — %(dim)s",
        "Verteilung — %(dim)s",
    ),
    (_E, "Vəziyyət"): ("Status", "Статус", "Durum", "Status"),
    (_E, "ARALIQ HESABAT — sorğu davam edir, rəqəmlər dəyişə bilər (bağlanma: %(day)s)"): (
        "INTERIM REPORT — the survey is still running, figures may change (closes: %(day)s)",
        "ПРОМЕЖУТОЧНЫЙ ОТЧЁТ — опрос продолжается, цифры могут измениться (закрытие: %(day)s)",
        "ARA RAPOR — anket devam ediyor, rakamlar değişebilir (kapanış: %(day)s)",
        "ZWISCHENBERICHT — die Umfrage läuft noch, die Zahlen können sich ändern (Ende: %(day)s)",
    ),
    (_E, "Yekun nəticə"): ("Final result", "Итоговый результат", "Nihai sonuç", "Endergebnis"),
    (
        _U,
        "Ekranda yalnız bütün sorğu üzrə ümumi nəticə göstərilir. Fakültə, ixtisas, kurs, tədris bölməsi və ixtisas × "
        "kurs üzrə bölgü aralıq Excel hesabatındadır (anonimlik həddi ilə). Faizlər 5-ə yuvarlaqdır, açıq cavablar "
        "tarixsiz və qarışıq sıradadır.",
    ): (
        "Only the overall result for the whole survey is shown on screen. The breakdown by faculty, programme, year, "
        "teaching section and programme × year is in the interim Excel report (with the anonymity threshold). "
        "Percentages are rounded to 5, open answers are undated and shuffled.",
        "На экране показан только общий результат по всему опросу. Разбивка по факультету, специальности, курсу, "
        "сектору обучения и специальности × курсу — в промежуточном отчёте Excel (с порогом анонимности). Проценты "
        "округлены до 5, открытые ответы без дат и в случайном порядке.",
        "Ekranda yalnızca tüm anketin genel sonucu gösterilir. Fakülte, program, sınıf, öğretim bölümü ve program × "
        "sınıf dağılımı ara Excel raporundadır (anonimlik eşiğiyle). Yüzdeler 5'e yuvarlanır, açık cevaplar tarihsiz "
        "ve karışık sıradadır.",
        "Auf dem Bildschirm wird nur das Gesamtergebnis der Umfrage angezeigt. Die Aufschlüsselung nach Fakultät, "
        "Studiengang, Jahr, Unterrichtsabteilung und Studiengang × Jahr steht im Excel-Zwischenbericht (mit "
        "Anonymitätsschwelle). Prozente sind auf 5 gerundet, offene Antworten ohne Datum und gemischt.",
    ),
    (_U, "Aralıq hesabat (Excel)"): (
        "Interim report (Excel)",
        "Промежуточный отчёт (Excel)",
        "Ara rapor (Excel)",
        "Zwischenbericht (Excel)",
    ),
    (_U, "Aralıq hesabat — ətraflı paylanma"): (
        "Interim report — detailed distribution",
        "Промежуточный отчёт — подробное распределение",
        "Ara rapor — ayrıntılı dağılım",
        "Zwischenbericht — detaillierte Verteilung",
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
