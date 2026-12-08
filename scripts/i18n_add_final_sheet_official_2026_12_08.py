#!/usr/bin/env python3
"""EMSArena i18n — 2026-12-08: «Yekun bal vərəqi» rəsmi forması (başlıq, sütunlar, altlıq).

``django`` kataloquna (``registrar.final_sheet``) beş dildə əlavə edir; AZ msgstr = msgid. İdempotent.
Fəaliyyət sütununun adları, «Kollokvium orta balı», Qeyd mətnləri və «Yekun bal vərəqi» mövcud msgid-lərdir.
Polib işlədilmir (bütün faylı yenidən sarır) — mətn kimi sona əlavə olunur.
İstifadə:  python scripts/i18n_add_final_sheet_official_2026_12_08.py
"""

import os
import subprocess

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ("az", "en", "ru", "tr", "de")
CTX = "registrar.final_sheet"

#: (domen, kontekst, msgid) → (en, ru, tr, de)
STRINGS = {
    ("django", CTX, "Tələbələrin biliyinin çoxballı sistemlə qiymətləndirilməsi cədvəli"): (
        "Students' knowledge assessment sheet (multi-point system)",
        "Ведомость оценки знаний студентов по многобалльной системе",
        "Öğrencilerin bilgisinin çok puanlı sistemle değerlendirme çizelgesi",
        "Bewertungsbogen der Studierenden (Mehrpunktesystem)",
    ),
    ("django", CTX, "Müəllim"): ("Teacher", "Преподаватель", "Öğretim elemanı", "Lehrkraft"),
    ("django", CTX, "Fənn"): ("Subject", "Дисциплина", "Ders", "Fach"),
    ("django", CTX, "Qrup"): ("Group", "Группа", "Grup", "Gruppe"),
    ("django", CTX, "Semestr"): ("Semester", "Семестр", "Dönem", "Semester"),
    ("django", CTX, "İmza"): ("Signature", "Подпись", "İmza", "Unterschrift"),
    ("django", CTX, "Tələbənin soyadı, adı, ata adı"): (
        "Student's surname, name, patronymic",
        "Фамилия, имя, отчество студента",
        "Öğrencinin soyadı, adı, baba adı",
        "Nachname, Vorname, Vatersname",
    ),
    ("django", CTX, "Davamiyyət"): ("Attendance", "Посещаемость", "Devam", "Anwesenheit"),
    ("django", CTX, "Midterm"): ("Midterm", "Midterm", "Ara sınav", "Zwischenprüfung"),
    ("django", CTX, "Giriş balı"): ("Entry score", "Входной балл", "Giriş puanı", "Zulassungspunkte"),
    ("django", CTX, "İmtahan"): ("Exam", "Экзамен", "Sınav", "Prüfung"),
    ("django", CTX, "İmtahan apellyasiyası"): (
        "Exam appeal",
        "Апелляция экзамена",
        "Sınav itirazı",
        "Prüfungseinspruch",
    ),
    ("django", CTX, "Güzəşt"): ("Concession", "Льгота", "Tolerans", "Kulanz"),
    ("django", CTX, "giriş / imtahan"): ("entry / exam", "вход / экзамен", "giriş / sınav", "Zulassung / Prüfung"),
    ("django", CTX, "Yekun bal"): ("Final score", "Итоговый балл", "Final puanı", "Endpunktzahl"),
    ("django", CTX, "Təkrar imtahan (25%)"): (
        "Resit exam (25%)",
        "Пересдача (25%)",
        "Bütünleme sınavı (25%)",
        "Wiederholungsprüfung (25%)",
    ),
    ("django", CTX, "Təkrar imtahan apellyasiyası"): (
        "Resit exam appeal",
        "Апелляция пересдачи",
        "Bütünleme sınavı itirazı",
        "Einspruch zur Wiederholungsprüfung",
    ),
    ("django", CTX, "Təkrar imtahandan sonra yekun"): (
        "Final after resit",
        "Итог после пересдачи",
        "Bütünleme sonrası final",
        "Endergebnis nach Wiederholung",
    ),
    ("django", CTX, "Qiymət"): ("Grade", "Оценка", "Not", "Note"),
    ("django", CTX, "Qeyd"): ("Note", "Примечание", "Not", "Anmerkung"),
    ("django", CTX, "Laboratoriya işi var"): (
        "Laboratory work: yes",
        "Лабораторные работы: есть",
        "Laboratuvar çalışması: var",
        "Laborarbeit: ja",
    ),
    ("django", CTX, "Laboratoriya işi yoxdur"): (
        "Laboratory work: none",
        "Лабораторные работы: нет",
        "Laboratuvar çalışması: yok",
        "Laborarbeit: keine",
    ),
    ("django", CTX, "Seçilmiş dərs saatı: %(hours)s"): (
        "Selected teaching hours: %(hours)s",
        "Выбранные учебные часы: %(hours)s",
        "Seçilen ders saati: %(hours)s",
        "Gewählte Unterrichtsstunden: %(hours)s",
    ),
    ("django", CTX, "Bal vərəqinin kodu: %(code)s"): (
        "Score sheet code: %(code)s",
        "Код ведомости: %(code)s",
        "Puan çizelgesi kodu: %(code)s",
        "Code des Bewertungsbogens: %(code)s",
    ),
    ("django", CTX, "Çap edən şəxs: %(name)s"): (
        "Printed by: %(name)s",
        "Распечатал(а): %(name)s",
        "Yazdıran: %(name)s",
        "Gedruckt von: %(name)s",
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
