#!/usr/bin/env python3
"""EMSArena i18n — 2026-12-08: «Fənn qovluqları» siyahısı — fakültə / kafedra / müəllim süzgəcləri.

``django`` kataloquna (``subject_folder.ui``) beş dildə əlavə edir; AZ msgstr = msgid. İdempotent.
İstifadə:  python scripts/i18n_add_subject_folder_unit_filters_2026_12_08.py
"""

import os
import subprocess

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ("az", "en", "ru", "tr", "de")
_C = "subject_folder.ui"

#: (domen, kontekst, msgid) → (en, ru, tr, de)
STRINGS = {
    ("django", _C, "Fakültə"): ("Faculty", "Факультет", "Fakülte", "Fakultät"),
    ("django", _C, "Bütün fakültələr"): ("All faculties", "Все факультеты", "Tüm fakülteler", "Alle Fakultäten"),
    ("django", _C, "Kafedra"): ("Department", "Кафедра", "Bölüm", "Lehrstuhl"),
    ("django", _C, "Bütün kafedralar"): ("All departments", "Все кафедры", "Tüm bölümler", "Alle Lehrstühle"),
    ("django", _C, "Müəllim"): ("Teacher", "Преподаватель", "Öğretim üyesi", "Lehrkraft"),
    ("django", _C, "Bütün müəllimlər"): ("All teachers", "Все преподаватели", "Tüm öğretim üyeleri", "Alle Lehrkräfte"),
    ("django", _C, "Material"): ("Materials", "Материалы", "Materyal", "Material"),
    ("django", _C, "Hamısı"): ("All", "Все", "Tümü", "Alle"),
    ("django", _C, "Materialı olanlar"): ("With materials", "С материалами", "Materyali olanlar", "Mit Material"),
    ("django", _C, "Boş qovluqlar"): ("Empty folders", "Пустые папки", "Boş klasörler", "Leere Ordner"),
    ("django", _C, "Sıralama"): ("Sort", "Сортировка", "Sıralama ölçütü", "Sortierung"),
    ("django", _C, "Semestr, fənn"): ("Semester, subject", "Семестр, предмет", "Dönem, ders", "Semester, Fach"),
    ("django", _C, "Ən çox material"): (
        "Most materials",
        "Больше всего материалов",
        "En çok materyal",
        "Meiste Materialien",
    ),
    ("django", _C, "Ən az material"): (
        "Fewest materials",
        "Меньше всего материалов",
        "En az materyal",
        "Wenigste Materialien",
    ),
    ("django", _C, "Müəllim (A–Z)"): ("Teacher (A–Z)", "Преподаватель (А–Я)", "Öğretim üyesi (A–Z)", "Lehrkraft (A–Z)"),
    ("django", _C, "Fənn (A–Z)"): ("Subject (A–Z)", "Предмет (А–Я)", "Ders (A–Z)", "Fach (A–Z)"),
    ("django", _C, "BOŞ QOVLUQ"): ("EMPTY FOLDERS", "ПУСТЫЕ ПАПКИ", "BOŞ KLASÖR", "LEERE ORDNER"),
    ("django", _C, "dərc edilmiş materialı yoxdur"): (
        "no published materials",
        "нет опубликованных материалов",
        "yayınlanmış materyal yok",
        "keine veröffentlichten Materialien",
    ),
    ("django", _C, "MÜƏLLİM"): ("TEACHERS", "ПРЕПОДАВАТЕЛИ", "ÖĞRETİM ÜYESİ", "LEHRKRÄFTE"),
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
