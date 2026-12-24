#!/usr/bin/env python3
"""25 % balına güzəşt və proqramlaşdırma imtahanında canlı əlavə vaxt (2026-12-24) — tərcümələr."""

import i18n_fill_exam_score_checks_2026_12_24 as writer

ENTRIES = {
    "exams.time_extension": {
        "Sizə %%(minutes)s dəqiqə əlavə vaxt verildi.": (
            "You have been given %%(minutes)s extra minutes.",
            "Вам добавили %%(minutes)s мин. дополнительного времени.",
            "Size %%(minutes)s dakika ek süre verildi.",
            "Sie haben %%(minutes)s Minuten Zusatzzeit erhalten.",
        ),
    },
    "registrar.exam_score_entry": {
        "Tələbənin 25% təkrar imtahan balı qüvvədədir — güzəşti 25% balının yanındakı düymə ilə verin.": (
            "The student's 25% retake score is the one that counts — give the concession with the button next to the 25% score.",
            "Действует балл пересдачи 25% — дайте льготу кнопкой рядом с баллом 25%.",
            "Öğrencinin %25 tekrar sınavı puanı geçerlidir — ek puanı %25 puanının yanındaki düğmeyle verin.",
            "Es gilt das Ergebnis der 25%-Wiederholungsprüfung — vergeben Sie den Zuschlag über die Schaltfläche neben dem 25%-Ergebnis.",
        ),
    },
    "registrar.exam_score_retake": {
        "Güzəşt": ("Concession", "Льгота", "Tolerans", "Zuschlag"),
    },
    "registrar.retake": {
        "Güzəşt yalnız nəticəsi yazılmış 25% təkrar imtahanına verilir.": (
            "A concession can only be given on a 25% retake whose result has been entered.",
            "Льгота даётся только на пересдачу 25%, результат которой уже внесён.",
            "Ek puan yalnızca sonucu girilmiş %25 tekrar sınavına verilir.",
            "Ein Zuschlag ist nur für eine 25%-Wiederholungsprüfung mit eingetragenem Ergebnis möglich.",
        ),
    },
}

if __name__ == "__main__":
    writer.ENTRIES = ENTRIES
    writer.main()
