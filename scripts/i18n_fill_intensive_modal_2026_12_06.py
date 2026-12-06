#!/usr/bin/env python3
"""«İntensiv kurs» dialoqunun yeni üslubu + fənnin adi saatı + passiv avto-doldurma (sahib 2026-12-06) — yeni msgid-lər.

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


CTX = "accounts.workload_intensive"

ENTRIES = {
    "django": {
        CTX: {
            "Fənnin adi saatı: %%(total)s saat · %%(lecture)s mühazirə · %%(seminar)s seminar": t(
                "Subject's regular hours: %(total)s h · %(lecture)s lecture · %(seminar)s seminar",
                "Обычные часы предмета: %(total)s ч · %(lecture)s лекция · %(seminar)s семинар",
                "Dersin normal saati: %(total)s saat · %(lecture)s teori · %(seminar)s seminer",
                "Reguläre Stunden des Fachs: %(total)s Std. · %(lecture)s Vorlesung · %(seminar)s Seminar",
            ),
            "(%%(lab)s saat laboratoriya seminara daxildir)": t(
                "(%(lab)s h of laboratory included in seminar)",
                "(%(lab)s ч лабораторных включены в семинар)",
                "(%(lab)s saat laboratuvar seminere dahildir)",
                "(%(lab)s Std. Labor sind im Seminar enthalten)",
            ),
            "Bu fənnin adi saatı sistemdə tapılmadı — 3-cü bölmədə əl ilə yazın.": t(
                "The subject's regular hours were not found — enter them in section 3.",
                "Обычные часы предмета не найдены — укажите их вручную в разделе 3.",
                "Dersin normal saati bulunamadı — 3. bölümde elle girin.",
                "Die regulären Stunden des Fachs wurden nicht gefunden — tragen Sie sie in Abschnitt 3 ein.",
            ),
            "Fənnin saatı yüklənir…": t(
                "Loading the subject's hours…",
                "Загрузка часов предмета…",
                "Dersin saati yükleniyor…",
                "Stunden des Fachs werden geladen…",
            ),
            "Fənn seçiləndə onun adi (rəsmi) saatı burada görünəcək.": t(
                "Once a subject is selected, its regular (official) hours appear here.",
                "После выбора предмета здесь появятся его обычные (официальные) часы.",
                "Ders seçildiğinde normal (resmi) saati burada görünür.",
                "Nach Auswahl des Fachs erscheinen hier seine regulären (offiziellen) Stunden.",
            ),
            "Müəllim və tələbələr": t(
                "Teacher and students",
                "Преподаватель и студенты",
                "Öğretmen ve öğrenciler",
                "Lehrkraft und Studierende",
            ),
            "Saatlar": t("Hours", "Часы", "Saatler", "Stunden"),
            "Fənnin adi saatı — bir qrup üçün tədris planındakı saat (fənn seçiləndə dolur, lazım olsa dəyişin). İntensivdə — müəllimin bu kursda keçəcəyi və yükünə düşən saat.": t(
                "Subject's regular hours — the curriculum hours for one group (filled when the subject is selected; change if needed). In the intensive course — the hours the teacher teaches in this course and that count toward their workload.",
                "Обычные часы предмета — часы учебного плана для одной группы (заполняются при выборе предмета, при необходимости измените). В интенсиве — часы, которые преподаватель проведёт в этом курсе и которые войдут в его нагрузку.",
                "Dersin normal saati — bir grup için öğretim planındaki saat (ders seçildiğinde dolar, gerekirse değiştirin). Yoğun kursta — öğretmenin bu kursta vereceği ve yüküne yazılan saat.",
                "Reguläre Stunden — die Lehrplanstunden für eine Gruppe (werden bei Auswahl des Fachs ausgefüllt, bei Bedarf ändern). Im Intensivkurs — die Stunden, die die Lehrkraft in diesem Kurs unterrichtet und die ihrer Lehrbelastung angerechnet werden.",
            ),
            "Növ": t("Type", "Вид", "Tür", "Art"),
            "Fənnin adi saatı": t(
                "Subject's regular hours", "Обычные часы предмета", "Dersin normal saati", "Reguläre Stunden des Fachs"
            ),
            "İntensivdə": t("In the intensive course", "В интенсиве", "Yoğun kursta", "Im Intensivkurs"),
            "Passiv (avtomatik)": t(
                "Passive (automatic)", "Пассив (автоматически)", "Pasif (otomatik)", "Passiv (automatisch)"
            ),
            "Mühazirə": t("Lecture", "Лекция", "Ders (teori)", "Vorlesung"),
            "Seminar": t("Seminars", "Семинар", "Seminer", "Seminarstunden"),
            "Mühazirə — fənnin adi saatı": t(
                "Lecture — subject's regular hours",
                "Лекция — обычные часы предмета",
                "Teori — dersin normal saati",
                "Vorlesung — reguläre Stunden",
            ),
            "Mühazirə — intensivdə": t(
                "Lecture — in the intensive course",
                "Лекция — в интенсиве",
                "Teori — yoğun kursta",
                "Vorlesung — im Intensivkurs",
            ),
            "Seminar — fənnin adi saatı": t(
                "Seminar — subject's regular hours",
                "Семинар — обычные часы предмета",
                "Seminer — dersin normal saati",
                "Seminar — reguläre Stunden",
            ),
            "Seminar — intensivdə": t(
                "Seminar — in the intensive course",
                "Семинар — в интенсиве",
                "Seminer — yoğun kursta",
                "Seminar — im Intensivkurs",
            ),
            "Cəmi": t("Total", "Итого", "Toplam", "Gesamt"),
            "Müəllim intensivin %%(teacher)s saatını jurnalda yazıb bitirəndən sonra qalan %%(passive)s saat «Passiv» kimi avtomatik doldurulur — semestrin əvvəlindən son dərs gününə qədər, bayrama düşməyən və müəllimin, tələbənin cədvəli ilə toqquşmayan günlərə.": t(
                "Once the teacher has recorded the %(teacher)s intensive hours in the journal, the remaining %(passive)s hours are filled automatically as «Passive» — from the start of the semester to the last lesson day, on days that are not holidays and do not clash with the teacher's or the student's timetable.",
                "После того как преподаватель запишет в журнал %(teacher)s ч интенсива, оставшиеся %(passive)s ч автоматически заполняются как «Пассив» — с начала семестра до последнего дня занятий, в дни без праздников и без пересечений с расписанием преподавателя и студента.",
                "Öğretmen yoğun kursun %(teacher)s saatini deftere yazıp bitirdikten sonra kalan %(passive)s saat otomatik olarak «Pasif» doldurulur — dönem başından son ders gününe kadar, tatile denk gelmeyen ve öğretmenin, öğrencinin ders programıyla çakışmayan günlere.",
                "Sobald die Lehrkraft die %(teacher)s Intensivstunden im Journal eingetragen hat, werden die restlichen %(passive)s Std. automatisch als «Passiv» ergänzt — vom Semesterbeginn bis zum letzten Unterrichtstag, an Tagen ohne Feiertag und ohne Überschneidung mit dem Stundenplan der Lehrkraft und der Studierenden.",
            ),
            "Passiv saat qalmır — intensivin saatı fənnin adi saatına bərabərdir.": t(
                "No passive hours remain — the intensive hours equal the subject's regular hours.",
                "Пассивных часов не остаётся — часы интенсива равны обычным часам предмета.",
                "Pasif saat kalmıyor — yoğun kursun saati dersin normal saatine eşit.",
                "Es bleiben keine Passivstunden — die Intensivstunden entsprechen den regulären Stunden.",
            ),
            "Fənnin adi saatını yazın — qalan (passiv) saat bununla hesablanır.": t(
                "Enter the subject's regular hours — the remaining (passive) hours are calculated from them.",
                "Укажите обычные часы предмета — по ним рассчитываются оставшиеся (пассивные) часы.",
                "Dersin normal saatini girin — kalan (pasif) saat buna göre hesaplanır.",
                "Geben Sie die regulären Stunden ein — daraus werden die restlichen (passiven) Stunden berechnet.",
            ),
            "%%(kind)s: intensivin saatı fənnin adi saatından çoxdur.": t(
                "%(kind)s: the intensive hours exceed the subject's regular hours.",
                "%(kind)s: часы интенсива превышают обычные часы предмета.",
                "%(kind)s: yoğun kursun saati dersin normal saatinden fazla.",
                "%(kind)s: Die Intensivstunden übersteigen die regulären Stunden.",
            ),
            "Tarix və səbəb": t("Dates and reason", "Даты и причина", "Tarihler ve neden", "Daten und Grund"),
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
                    if "%%(" in msgid and "%%(" not in value:
                        value = value.replace("%(", "%%(")  # şablon mətni (bax yuxarıdakı qeyd)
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
