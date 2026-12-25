#!/usr/bin/env python3
"""2026-12-25: səviyyəsiz işgüzar kommunikasiya 50 / 50 (RİM açarının izahı) və laboratoriyada «Ziyarət et»; yalnız yeni msgid-lər."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

# kontekst -> {msgid: (en, ru, tr, de)}
CONTEXTS = {
    "core.runtime_settings": {
        "«Xarici dildə işgüzar kommunikasiya» (səviyyəli): davamiyyət 10 + praktiki məşğələ 10 + midterm 10": (
            "“Business Communication in a Foreign Language” (with a level): attendance 10 + practical class 10 + midterm 10",
            "«Деловая коммуникация на иностранном языке» (с уровнем): посещаемость 10 + практическое занятие 10 + мидтерм 10",
            "«Yabancı dilde iş iletişimi» (seviyeli): devam 10 + uygulama dersi 10 + ara sınav 10",
            "„Geschäftskommunikation in einer Fremdsprache“ (mit Niveau): Anwesenheit 10 + praktischer Unterricht 10 + Midterm 10",
        ),
        "Adında səviyyə (Beginner, Elementary, Pre-intermediate, Intermediate) yazılan «Xarici dildə işgüzar (və akademik) kommunikasiya -1, -2, -3» fənlərinə aiddir: imtahana qədər 30 bal (davamiyyət 10 + praktiki məşğələ 10 + midterm 10), yekun imtahan 70. Yandırılıbsa müəllim midterm balını (0–10) jurnalda özü yaza bilər. Səviyyəsi yazılmayan fənn həmişə universitet standartı ilə hesablanır: imtahana qədər 50, imtahan 50.": (
            "Applies to “Business (and Academic) Communication in a Foreign Language -1, -2, -3” when the name includes a level (Beginner, Elementary, Pre-intermediate, Intermediate): 30 points before the exam (attendance 10 + practical class 10 + midterm 10) and 70 for the final exam. When on, the teacher can enter the midterm score (0–10) in the journal. A subject without a level always follows the university standard: 50 before the exam, 50 for the exam.",
            "Относится к предметам «Деловая (и академическая) коммуникация на иностранном языке -1, -2, -3», в названии которых указан уровень (Beginner, Elementary, Pre-intermediate, Intermediate): до экзамена 30 баллов (посещаемость 10 + практическое занятие 10 + мидтерм 10), итоговый экзамен 70. Если включено, преподаватель сам вносит балл мидтерма (0–10) в журнал. Предмет без уровня всегда считается по стандарту университета: до экзамена 50, экзамен 50.",
            "Adında seviye (Beginner, Elementary, Pre-intermediate, Intermediate) yazan «Yabancı dilde iş (ve akademik) iletişimi -1, -2, -3» derslerine uygulanır: sınava kadar 30 puan (devam 10 + uygulama dersi 10 + ara sınav 10), final sınavı 70. Açıksa öğretim elemanı ara sınav puanını (0–10) günlüğe kendisi girebilir. Seviyesi yazılmayan ders her zaman üniversite standardıyla hesaplanır: sınava kadar 50, sınav 50.",
            "Gilt für „Geschäftliche (und akademische) Kommunikation in einer Fremdsprache -1, -2, -3“, wenn der Name ein Niveau enthält (Beginner, Elementary, Pre-intermediate, Intermediate): 30 Punkte vor der Prüfung (Anwesenheit 10 + praktischer Unterricht 10 + Midterm 10) und 70 für die Abschlussprüfung. Ist es eingeschaltet, trägt die Lehrkraft die Midterm-Punkte (0–10) selbst ins Journal ein. Ein Fach ohne Niveau folgt immer dem Universitätsstandard: 50 vor der Prüfung, 50 für die Prüfung.",
        ),
    },
    "labs.science_room": {
        "Şəhidlərimizin xatirəsini ziyarət edin": (
            "Visit the memorial to our martyrs",
            "Почтите память наших шехидов",
            "Şehitlerimizin anısını ziyaret edin",
            "Besuchen Sie die Gedenkstätte für unsere Märtyrer",
        ),
        "Ziyarət et": ("Visit", "Посетить", "Ziyaret et", "Besuchen"),
    },
}


def quote(text):
    return json.dumps(text, ensure_ascii=False)


def fill():
    counts = {}
    for i, lang in enumerate(LANGS):
        path = BASE / "locale" / lang / "LC_MESSAGES" / "django.po"
        existing = {(e.msgctxt or "", e.msgid) for e in polib.pofile(str(path)) if not e.obsolete}
        blocks = []
        for ctx, table in CONTEXTS.items():
            for msgid, tr in table.items():
                if (ctx, msgid) in existing:
                    continue
                value = msgid if lang == "az" else tr[i - 1]
                blocks.append(f"msgctxt {quote(ctx)}\nmsgid {quote(msgid)}\nmsgstr {quote(value)}\n")
        if blocks:
            with path.open("a", encoding="utf-8") as handle:
                handle.write("\n" + "\n".join(blocks))
        counts[lang] = len(blocks)
    print(json.dumps(counts, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    fill()
