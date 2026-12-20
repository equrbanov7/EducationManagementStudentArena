#!/usr/bin/env python3
"""«Test + Yazılı» imtahan — yoxlama rəyindən sonrakı yeni mesajlar (2026-12-20).

Yalnız yeni msgid-ləri əlavə edir, mövcud tərcümələrə toxunmur.
"""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

#: {kontekst: {msgid (AZ): (en, ru, tr, de)}}
RAW = {
    "exams.teacher.grading": {
        "Ballar yadda saxlanıldı, amma yoxlama hələ bitməyib. Bal gözləyən cavab sayı: {count}.": (
            "The scores were saved, but the review is not finished yet. Answers still waiting for a score: {count}.",
            "Баллы сохранены, но проверка ещё не завершена. Ответов без балла: {count}.",
            "Puanlar kaydedildi, ancak değerlendirme henüz bitmedi. Puan bekleyen cevap sayısı: {count}.",
            "Die Punkte wurden gespeichert, aber die Korrektur ist noch nicht abgeschlossen. "
            "Antworten ohne Punkte: {count}.",
        ),
    },
    "exams.service.mixed_split": {
        "Bu imtahanı artıq tələbələr yazıb (cəhd sayı: {count}) — növünü «Test + Yazılı» ilə başqa növ arasında "
        "dəyişmək olmaz. Yeni imtahan yaradın.": (
            "Students have already taken this exam (attempts: {count}) — its type cannot be switched between "
            "“Test + Written” and another type. Create a new exam.",
            "Студенты уже сдавали этот экзамен (попыток: {count}) — его тип нельзя менять между "
            "«Тест + Письменный» и другим типом. Создайте новый экзамен.",
            "Öğrenciler bu sınava zaten girdi (deneme sayısı: {count}) — türü «Test + Yazılı sınav» ile başka bir "
            "tür arasında değiştirilemez. Yeni bir sınav oluşturun.",
            "Studierende haben diese Prüfung bereits geschrieben (Versuche: {count}) — der Typ kann nicht zwischen "
            "„Test + Schriftlich“ und einem anderen Typ gewechselt werden. Erstellen Sie eine neue Prüfung.",
        ),
        "«Test + Yazılı» imtahan üçün aktiv sual çatmır. Test: {choice} (lazımdır: {choice_needed}), "
        "yazılı: {written} (lazımdır: {written_needed}).": (
            "There are not enough active questions for a “Test + Written” exam. Test: {choice} (needed: "
            "{choice_needed}), written: {written} (needed: {written_needed}).",
            "Для экзамена «Тест + Письменный» не хватает активных вопросов. Тестовых: {choice} (нужно: "
            "{choice_needed}), письменных: {written} (нужно: {written_needed}).",
            "«Test + Yazılı sınav» için yeterli aktif soru yok. Test: {choice} (gereken: {choice_needed}), "
            "yazılı: {written} (gereken: {written_needed}).",
            "Für eine Prüfung „Test + Schriftlich“ fehlen aktive Fragen. Test: {choice} (benötigt: "
            "{choice_needed}), schriftlich: {written} (benötigt: {written_needed}).",
        ),
    },
}

ENTRIES = {
    context: {msgid: dict(zip(LANGS, (msgid, *texts))) for msgid, texts in messages.items()}
    for context, messages in RAW.items()
}


def quote(text):
    return json.dumps(text, ensure_ascii=False)


def fill():
    counts = {}
    for lang in LANGS:
        path = BASE / "locale" / lang / "LC_MESSAGES" / "django.po"
        existing = {(e.msgctxt or "", e.msgid) for e in polib.pofile(path) if not e.obsolete}
        blocks = []
        for context, messages in ENTRIES.items():
            for msgid, translations in messages.items():
                if (context, msgid) in existing:
                    continue
                lines = ["msgctxt " + quote(context), "msgid " + quote(msgid), "msgstr " + quote(translations[lang])]
                blocks.append("\n".join(lines) + "\n")
        if blocks:
            with path.open("a", encoding="utf-8") as handle:
                handle.write("\n" + "\n".join(blocks))
        counts[lang] = len(blocks)
    print(json.dumps(counts, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    fill()
