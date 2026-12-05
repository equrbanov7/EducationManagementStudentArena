#!/usr/bin/env python3
"""Kurs redaktəsində fənn + «Dəyərləndirilmiş nəticələr»də «Növ» / «Mərhələ» ayrılığı (2026-12-05).

Yalnız yeni msgid-ləri əlavə edir; mövcud tərcümələrə toxunmur; təkrar işlədiləndə heç nə dəyişmir.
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
        "courses.create_page": {
            "Kursu fənlə əlaqələndirin və ya «Fənnə aid deyil» seçib əlaqəni silin. Kursun üzvləri dəyişmir — qrupları «Üzvlər» bölməsindən idarə edin.": t(
                "Link the course to a subject, or choose “Not tied to a subject” to remove the link. Course members do not change — manage groups in the “Members” section.",
                "Свяжите курс с дисциплиной или выберите «Не относится к дисциплине», чтобы убрать связь. Участники курса не меняются — группами управляйте в разделе «Участники».",
                "Kursu bir dersle ilişkilendirin veya bağlantıyı kaldırmak için «Derse bağlı değil» seçin. Kursun üyeleri değişmez — grupları «Üyeler» bölümünden yönetin.",
                "Verknüpfen Sie den Kurs mit einem Fach oder wählen Sie „Keinem Fach zugeordnet“, um die Verknüpfung zu entfernen. Die Kursmitglieder ändern sich nicht – Gruppen verwalten Sie im Bereich „Mitglieder“.",
            ),
        },
        "accounts.review_results": {
            "Test": t("Test", "Тест", "Test", "Test"),
            "Yazılı": t("Written", "Письменный", "Yazılı", "Schriftlich"),
            "Praktiki": t("Practical", "Практический", "Pratik", "Praktisch"),
            "Mərhələ": t("Stage", "Этап", "Aşama", "Phase"),
            "Bütün mərhələlər": t("All stages", "Все этапы", "Tüm aşamalar", "Alle Phasen"),
            "Sınaq": t("Quiz", "Контрольный опрос", "Quiz", "Quiz"),
            "Midterm": t("Midterm", "Мидтерм", "Vize", "Zwischenprüfung"),
            "Final": t("Final", "Итоговый", "Final", "Abschlussprüfung"),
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
                    lines = ["#, python-format"] if "%s" in msgid else []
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
