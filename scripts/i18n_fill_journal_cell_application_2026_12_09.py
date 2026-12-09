#!/usr/bin/env python3
"""Kilidli jurnal xanasından «RİM-ə müraciət yaz» — müraciətin mövzu + mətni (sahib 2026-12-09) — yalnız yeni msgid-lər.

Mövcud tərcümələrə toxunmur; təkrar işlətmək təhlükəsizdir.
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
        "registrar.journal_cell_application": {
            "boş (—)": t("empty (—)", "пусто (—)", "kayıt yok (—)", "leer (—)"),
            "üq (üzrlü qayıb)": t(
                "ea (excused absence)",
                "уп (уважительный пропуск)",
                "md (mazeretli devamsızlık)",
                "ef (entschuldigtes Fehlen)",
            ),
            "i/e, %(score)s bal": t(
                "present, %(score)s points",
                "присутствовал, %(score)s балла",
                "katıldı, %(score)s puan",
                "anwesend, %(score)s Punkte",
            ),
            "dərs xanası — davamiyyət və bal": t(
                "lesson cell — attendance and score",
                "ячейка занятия — посещаемость и балл",
                "ders hücresi — devam ve puan",
                "Unterrichtsfeld — Anwesenheit und Punkte",
            ),
            "dərs xanası — davamiyyət (q/b, i/e)": t(
                "lesson cell — attendance (absent, present)",
                "ячейка занятия — посещаемость (отсутствовал, присутствовал)",
                "ders hücresi — devam (yok, var)",
                "Unterrichtsfeld — Anwesenheit (abwesend, anwesend)",
            ),
            "Jurnal düzəlişi: %(student)s — %(subject)s, %(date)s": t(
                "Journal correction: %(student)s — %(subject)s, %(date)s",
                "Исправление журнала: %(student)s — %(subject)s, %(date)s",
                "Yoklama defteri düzeltmesi: %(student)s — %(subject)s, %(date)s",
                "Journalkorrektur: %(student)s — %(subject)s, %(date)s",
            ),
            "Jurnalda dəyişdirilə bilməyən xananın düzəldilməsini xahiş edirəm.": t(
                "I ask you to correct a journal cell that I can no longer change.",
                "Прошу исправить ячейку журнала, которую я уже не могу изменить.",
                "Artık değiştiremediğim defter hücresinin düzeltilmesini rica ederim.",
                "Ich bitte um die Korrektur eines Journalfeldes, das ich nicht mehr ändern kann.",
            ),
            "Tələbə: %(student)s": t(
                "Student: %(student)s", "Студент: %(student)s", "Öğrenci: %(student)s", "Studierende(r): %(student)s"
            ),
            "Tələbə kodu: %(code)s": t(
                "Student code: %(code)s",
                "Код студента: %(code)s",
                "Öğrenci kodu: %(code)s",
                "Studierendennummer: %(code)s",
            ),
            "Qrup: %(group)s": t("Group: %(group)s", "Группа: %(group)s", "Grup: %(group)s", "Gruppe: %(group)s"),
            "Jurnal: %(subject)s — %(group)s": t(
                "Journal: %(subject)s — %(group)s",
                "Журнал: %(subject)s — %(group)s",
                "Defter: %(subject)s — %(group)s",
                "Journal: %(subject)s — %(group)s",
            ),
            "Dərs: %(date)s, %(kind)s": t(
                "Lesson: %(date)s, %(kind)s",
                "Занятие: %(date)s, %(kind)s",
                "Ders: %(date)s, %(kind)s",
                "Unterricht: %(date)s, %(kind)s",
            ),
            "Xana: %(cell)s": t("Cell: %(cell)s", "Ячейка: %(cell)s", "Hücre: %(cell)s", "Feld: %(cell)s"),
            "Hazırkı qeyd: %(value)s": t(
                "Current entry: %(value)s",
                "Текущая запись: %(value)s",
                "Mevcut kayıt: %(value)s",
                "Aktueller Eintrag: %(value)s",
            ),
            "Düzgün qeyd: ": t("Correct entry: ", "Правильная запись: ", "Doğru kayıt: ", "Richtiger Eintrag: "),
            "Səbəb: ": t("Reason: ", "Причина: ", "Sebep: ", "Grund: "),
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
                        lines.append("#, python-format")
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
