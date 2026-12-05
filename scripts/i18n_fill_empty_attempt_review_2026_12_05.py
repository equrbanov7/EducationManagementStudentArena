#!/usr/bin/env python3
"""Cavabsız cəhdin yoxlamasını bitirmək (sahib 2026-12-05) — yalnız yeni msgid-lər.

Müəllimin yoxlama səhifəsində «Yoxlamanı bitir» paneli və mesajları (yoxlanılacaq cavabı qalmayan yazılı /
praktiki cəhd «Yoxlama gözləyənlər»-də ilişib qalmasın). Mövcud tərcümələrə toxunmur; təkrar işlətmək
təhlükəsizdir (artıq olan ``(context, msgid)`` ötürülür).
"""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")
CTX = "exams.teacher.grading"


def t(en, ru, tr, de):
    return dict(zip(LANGS[1:], (en, ru, tr, de)))


def quote(text):
    return json.dumps(text, ensure_ascii=False)


ENTRIES = {
    "django": {
        CTX: {
            "Bu cəhdin yoxlaması artıq bitib.": t(
                "Grading of this attempt is already finished.",
                "Проверка этой попытки уже завершена.",
                "Bu denemenin değerlendirmesi zaten tamamlandı.",
                "Die Bewertung dieses Versuchs ist bereits abgeschlossen.",
            ),
            "Tələbənin internetsiz yazdığı cavablar hələ gələ bilər — yoxlamanı bir az sonra bitirin.": t(
                "Answers the student wrote offline may still arrive — finish grading a little later.",
                "Ответы, написанные студентом без интернета, ещё могут прийти — завершите проверку чуть позже.",
                "Öğrencinin çevrimdışı yazdığı cevaplar hâlâ gelebilir — değerlendirmeyi biraz sonra bitirin.",
                "Offline geschriebene Antworten des Studenten können noch eintreffen — schließen Sie die Bewertung "
                "etwas später ab.",
            ),
            "Cavabı olan bütün suallara bal qoyun, sonra yoxlamanı bitirin.": t(
                "Score every answered question, then finish grading.",
                "Оцените все вопросы с ответами, затем завершите проверку.",
                "Cevaplanan tüm sorulara puan verin, sonra değerlendirmeyi bitirin.",
                "Bewerten Sie alle beantworteten Fragen und schließen Sie dann die Bewertung ab.",
            ),
            "Yoxlama bitdi — cəhd yoxlanılmış kimi qeyd olundu.": t(
                "Grading finished — the attempt is marked as graded.",
                "Проверка завершена — попытка отмечена как проверенная.",
                "Değerlendirme bitti — deneme değerlendirilmiş olarak işaretlendi.",
                "Bewertung abgeschlossen — der Versuch ist als bewertet markiert.",
            ),
            "Yoxlanılacaq cavab qalmayıb": t(
                "No answers left to grade",
                "Не осталось ответов для проверки",
                "Değerlendirilecek cevap kalmadı",
                "Keine Antworten mehr zu bewerten",
            ),
            "Tələbənin internetsiz yazdığı cavablar %(time)s-a qədər gələ bilər. Bu vaxtdan sonra cəhd avtomatik "
            "bağlanacaq və ya yoxlamanı özünüz bitirə bilərsiniz.": t(
                "Answers the student wrote offline may arrive until %(time)s. After that the attempt closes "
                "automatically, or you can finish grading yourself.",
                "Ответы, написанные студентом без интернета, могут прийти до %(time)s. После этого попытка закроется "
                "автоматически, или вы сможете завершить проверку сами.",
                "Öğrencinin çevrimdışı yazdığı cevaplar %(time)s saatine kadar gelebilir. Bundan sonra deneme "
                "otomatik kapanır veya değerlendirmeyi kendiniz bitirebilirsiniz.",
                "Offline geschriebene Antworten des Studenten können bis %(time)s eintreffen. Danach wird der Versuch "
                "automatisch geschlossen, oder Sie schließen die Bewertung selbst ab.",
            ),
            "Tələbə yoxlanılacaq cavab yazmayıb (boş cavab 0 bal sayılır). Yoxlamanı bitirin — cəhd «Yoxlama "
            "gözləyənlər» siyahısından çıxacaq.": t(
                "The student wrote no answer to grade (an empty answer counts as 0 points). Finish grading — the "
                "attempt will leave the «Pending review» list.",
                "Студент не написал ответов для проверки (пустой ответ — 0 баллов). Завершите проверку — попытка "
                "исчезнет из списка «Ожидают проверки».",
                "Öğrenci değerlendirilecek cevap yazmadı (boş cevap 0 puan sayılır). Değerlendirmeyi bitirin — "
                "deneme «Değerlendirme bekleyenler» listesinden çıkacak.",
                "Der Student hat keine zu bewertende Antwort geschrieben (eine leere Antwort zählt 0 Punkte). "
                "Schließen Sie die Bewertung ab — der Versuch verschwindet aus der Liste «Ausstehende Bewertung».",
            ),
            "Yoxlamanı bitir": t(
                "Finish grading", "Завершить проверку", "Değerlendirmeyi bitir", "Bewertung abschließen"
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
