#!/usr/bin/env python3
"""«Praktiki məşğələ» plan sətrində + sillabus fənnin rəsmi saatından (sahib 2026-12-05) — yalnız yeni msgid-lər.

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


PRACTICAL = t("Practical session", "Практическое занятие", "Uygulama dersi", "Praktische Übung")

ENTRIES = {
    "django": {
        "accounts.workload": {
            "Seminarın növü": t("Seminar type", "Вид семинара", "Seminer türü", "Art des Seminars"),
            "Praktiki məşğələ": PRACTICAL,
            "Yalnız ad dəyişir: jurnalda, cədvəldə və sillabusda «Seminar» əvəzinə «Praktiki məşğələ» yazılır. Saat, bal və bölgü eynidir.": t(
                "Only the name changes: the journal, timetable and syllabus show «Practical session» instead of «Seminar». Hours, grades and distribution stay the same.",
                "Меняется только название: в журнале, расписании и силлабусе вместо «Семинар» пишется «Практическое занятие». Часы, баллы и распределение те же.",
                "Yalnızca ad değişir: defterde, ders programında ve izlencede «Seminer» yerine «Uygulama dersi» yazılır. Saat, puan ve dağılım aynıdır.",
                "Nur die Bezeichnung ändert sich: Journal, Stundenplan und Syllabus zeigen «Praktische Übung» statt «Seminar». Stunden, Punkte und Verteilung bleiben gleich.",
            ),
            "Sillabusun həftəlik planı da bu saatla qurulur (1 dərs = 2 saat).": t(
                "The syllabus weekly plan is built from these hours too (1 class = 2 hours).",
                "Недельный план силлабуса тоже строится по этим часам (1 занятие = 2 часа).",
                "İzlencenin haftalık planı da bu saatlerle oluşturulur (1 ders = 2 saat).",
                "Auch der Wochenplan des Syllabus wird aus diesen Stunden erstellt (1 Einheit = 2 Stunden).",
            ),
        },
        "accounts.syllabus": {
            "Praktiki məşğələ": PRACTICAL,
            "Fənnin «Dərs yükü»ndəki rəsmi saatı fərqlidir: %(hours)s. Təsdiqlənmiş sillabus dəyişmir — yeni versiya açılanda həftəlik plan bu saatla qurulacaq.": t(
                "The subject's official hours in «Teaching load» differ: %(hours)s. The approved syllabus does not change — the weekly plan will use these hours when a new version is opened.",
                "Официальные часы предмета в «Учебной нагрузке» отличаются: %(hours)s. Утверждённый силлабус не меняется — при открытии новой версии недельный план будет построен по этим часам.",
                "Dersin «Ders yükü»ndeki resmi saati farklı: %(hours)s. Onaylanmış izlence değişmez — yeni sürüm açıldığında haftalık plan bu saatlerle oluşturulacak.",
                "Die offiziellen Stunden des Fachs in «Lehrdeputat» weichen ab: %(hours)s. Der genehmigte Syllabus ändert sich nicht — beim Öffnen einer neuen Version wird der Wochenplan mit diesen Stunden erstellt.",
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
