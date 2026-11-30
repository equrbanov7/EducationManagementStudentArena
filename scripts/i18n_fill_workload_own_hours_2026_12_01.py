#!/usr/bin/env python3
"""«Yük bölgüsü» fənn kartı (sahib 2026-12-01): fənnin öz saatı + «Patok» nişanı — yalnız yeni msgid-lər.

Kartın başlığında «Yük: 60 saat» yanında «Fənn: 45 s · 30 mühazirə · 15 seminar», patok kartında «Patok», plan
sətrində «Patok · 2 qrup birlikdə». Mövcud tərcümələrə toxunmur; təkrar işlətmək təhlükəsizdir.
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
    "djangojs": {
        "": {
            "%(hours)s mühazirə": t(
                "%(hours)s h lecture", "%(hours)s лекция", "%(hours)s teorik", "%(hours)s Vorlesung"
            ),
            "%(hours)s seminar": t(
                "%(hours)s h seminar", "%(hours)s семинар", "%(hours)s seminer", "%(hours)s Seminar"
            ),
            "%(hours)s laboratoriya": t(
                "%(hours)s h laboratory", "%(hours)s лабораторная", "%(hours)s laboratuvar", "%(hours)s Labor"
            ),
            "Fənn: %(hours)s": t("Subject: %(hours)s", "Предмет: %(hours)s", "Ders: %(hours)s", "Fach: %(hours)s"),
            "Fənn (%(form)s): %(hours)s": t(
                "Subject (%(form)s): %(hours)s",
                "Предмет (%(form)s): %(hours)s",
                "Ders (%(form)s): %(hours)s",
                "Fach (%(form)s): %(hours)s",
            ),
            "Fənnin öz saatı — bir qrup üçün sillabus yükü (plan sətrindən).": t(
                "The subject's own hours — the syllabus load for one group (from the plan row).",
                "Собственные часы предмета — нагрузка по силлабусу для одной группы (из строки плана).",
                "Dersin kendi saati — bir grup için müfredat yükü (plan satırından).",
                "Eigene Stunden des Fachs — Syllabus-Last für eine Gruppe (aus der Planzeile).",
            ),
            "Mühazirəni bir neçə qrup birlikdə dinləyir: saat müəllimin yükünə 1 dəfə yazılır, jurnal hər qrupda açılır.": t(
                "Several groups attend the lecture together: the hours count towards the teacher's load once, a journal is opened for every group.",
                "Лекцию слушают вместе несколько групп: часы засчитываются в нагрузку преподавателя один раз, журнал открывается для каждой группы.",
                "Dersi birkaç grup birlikte dinliyor: saat öğretim elemanının yüküne 1 kez yazılır, defter her grupta açılır.",
                "Mehrere Gruppen hören die Vorlesung gemeinsam: Die Stunden zählen einmal zur Lehrlast, das Journal wird für jede Gruppe geöffnet.",
            ),
            "Patok": t("Joint lecture", "Поток", "Ortak ders", "Gemeinsame Vorlesung"),
            "Patok · %(n)s qrup birlikdə": t(
                "Joint lecture · %(n)s groups together",
                "Поток · %(n)s группы вместе",
                "Ortak ders · %(n)s grup birlikte",
                "Gemeinsame Vorlesung · %(n)s Gruppen zusammen",
            ),
            "Yeni plan sətri": t("New plan row", "Новая строка плана", "Yeni plan satırı", "Neue Planzeile"),
            "Bu fənn üzrə yeni plan sətri: fənn, semestr və kredit hazır gəlir — qrupu və saatları yazın.": t(
                "New plan row for this subject: the subject, semester and credits are filled in — add the group and hours.",
                "Новая строка плана по этому предмету: предмет, семестр и кредиты уже заполнены — укажите группу и часы.",
                "Bu ders için yeni plan satırı: ders, dönem ve kredi hazır gelir — grubu ve saatleri yazın.",
                "Neue Planzeile für dieses Fach: Fach, Semester und Credits sind ausgefüllt — Gruppe und Stunden eintragen.",
            ),
            "Yük: %(hours)s saat": t(
                "Load: %(hours)s hours", "Нагрузка: %(hours)s ч", "İş yükü: %(hours)s saat", "Last: %(hours)s Std."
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
