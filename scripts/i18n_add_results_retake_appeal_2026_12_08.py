#!/usr/bin/env python3
"""EMSArena i18n — 2026-12-08: «Yekun imtahan nəticələri»ndə güzəşt + 25 % təkrar imtahan sütunları / süzgəcləri /
Excel sütunları (``exams.final_results``) və təkrar imtahanın nəticə apellyasiyası (``registrar.retake``).

``django`` kataloquna beş dildə əlavə edir; AZ msgstr = msgid. İdempotent (mövcud kontekst + msgid atlanır).
Polib işlədilmir (bütün faylı yenidən sarır) — mətn kimi sona əlavə olunur.
İstifadə:  python scripts/i18n_add_results_retake_appeal_2026_12_08.py
"""

import os
import subprocess

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ("az", "en", "ru", "tr", "de")

_FR = "exams.final_results"
_RT = "registrar.retake"

#: (domen, kontekst, msgid) → (en, ru, tr, de)
STRINGS = {
    ("django", _RT, "Apellyasiya sənədi"): (
        "Appeal document",
        "Документ апелляции",
        "İtiraz belgesi",
        "Einspruchsdokument",
    ),
    ("django", _RT, "(yalnız «Apellyasiya balı» üçün)"): (
        "(only for «Appeal score»)",
        "(только для «Балл апелляции»)",
        "(yalnızca «İtiraz puanı» için)",
        "(nur für «Einspruchspunkte»)",
    ),
    # ── Cədvəl başlıqları (şablon) ──
    ("django", _FR, "Güzəşt"): ("Concession", "Льгота", "Muafiyet puanı", "Kulanzpunkte"),
    ("django", _FR, "giriş / imtahan"): ("entry / exam", "допуск / экзамен", "giriş / sınav", "Zulassung / Prüfung"),
    ("django", _FR, "Təkrar imtahan"): ("Retake exam", "Пересдача", "Bütünleme sınavı", "Wiederholungsprüfung"),
    # ── JS mətnləri (#efr-i18n) ──
    ("django", _FR, "güzəşt"): ("concession", "льгота", "muafiyet puanı", "Kulanzpunkte"),
    ("django", _FR, "təkrar imtahan balı"): (
        "retake score",
        "балл пересдачи",
        "bütünleme puanı",
        "Wiederholungspunkte",
    ),
    ("django", _FR, "apellyasiya ilə"): ("with appeal", "с апелляцией", "itiraz ile", "mit Einspruch"),
    ("django", _FR, "giriş"): ("entry", "допуск", "giriş", "Zulassung"),
    ("django", _FR, "imtahan"): ("exam", "экзамен", "sınav", "Prüfung"),
    ("django", _FR, "Güzəştlə giriş balı"): (
        "Entry score with concession",
        "Балл допуска с льготой",
        "Muafiyetle giriş puanı",
        "Zulassungspunkte mit Kulanz",
    ),
    ("django", _FR, "Təkrar imtahanın apellyasiyası"): (
        "Retake exam appeal",
        "Апелляция пересдачи",
        "Bütünleme sınavı itirazı",
        "Einspruch zur Wiederholungsprüfung",
    ),
    ("django", _FR, "Təkrar imtahandan əvvəl yekun"): (
        "Total before retake",
        "Итог до пересдачи",
        "Bütünlemeden önceki toplam",
        "Gesamt vor der Wiederholung",
    ),
    ("django", _FR, "təkrar imtahandan sonra"): (
        "after retake",
        "после пересдачи",
        "bütünlemeden sonra",
        "nach der Wiederholung",
    ),
    ("django", _FR, "Güzəşt verilənlər"): (
        "With concession",
        "С льготой",
        "Muafiyet puanı verilenler",
        "Mit Kulanzpunkten",
    ),
    ("django", _FR, "Təkrar imtahan apellyasiyası olanlar"): (
        "With retake appeal",
        "С апелляцией пересдачи",
        "Bütünleme itirazı olanlar",
        "Mit Einspruch zur Wiederholung",
    ),
    # ── Excel sütunları (apps/exams/views/exam_center/final_results.py) ──
    ("django", _FR, "Güzəşt (giriş)"): (
        "Concession (entry)",
        "Льгота (допуск)",
        "Muafiyet (giriş)",
        "Kulanz (Zulassung)",
    ),
    ("django", _FR, "Güzəşt (imtahan)"): (
        "Concession (exam)",
        "Льгота (экзамен)",
        "Muafiyet (sınav)",
        "Kulanz (Prüfung)",
    ),
    ("django", _FR, "Təkrar imtahan (25%)"): (
        "Retake exam (25%)",
        "Пересдача (25%)",
        "Bütünleme sınavı (%25)",
        "Wiederholungsprüfung (25 %)",
    ),
    # ── 25 % nəticə apellyasiyası (registrar.retake) ──
    ("django", _RT, "Apellyasiya balı"): ("Appeal score", "Балл апелляции", "İtiraz puanı", "Einspruchspunkte"),
    ("django", _RT, "Təkrar imtahanın apellyasiya balı yazıldı."): (
        "The retake exam appeal score has been recorded.",
        "Балл апелляции пересдачи записан.",
        "Bütünleme sınavının itiraz puanı kaydedildi.",
        "Die Einspruchspunkte der Wiederholungsprüfung wurden gespeichert.",
    ),
    ("django", _RT, "Apellyasiya balı yalnız nəticəsi yazılmış (tamamlanmış) 25% müraciətinə yazılır."): (
        "An appeal score can only be recorded for a completed 25% application that already has a result.",
        "Балл апелляции записывается только для завершённого заявления на 25% с записанным результатом.",
        "İtiraz puanı yalnızca sonucu kaydedilmiş (tamamlanmış) %25 başvurusuna yazılır.",
        "Einspruchspunkte können nur für einen abgeschlossenen 25-%-Antrag mit Ergebnis erfasst werden.",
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
                chunks.append(f"\n{head}msgstr {_quote(msgstr)}\n")
            if not text.endswith("\n"):
                text += "\n"
            with open(path, "w", encoding="utf-8") as handle:
                handle.write(text + "".join(chunks))
            subprocess.check_call(["msgfmt", "--check-format", "-o", path[:-3] + ".mo", path])
            print(f"{domain}/{lang}: +{len(chunks)}")


if __name__ == "__main__":
    main()
