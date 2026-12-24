#!/usr/bin/env python3
"""İmtahandan çıxarılan tələbəyə 0 bal bildirişi və jurnalda tələbə axtarışı (2026-12-24)."""

import i18n_fill_exam_score_checks_2026_12_24 as writer

ENTRIES = {
    "exams.zero_result": {
        "Səbəb: {reason}": ("Reason: {reason}", "Причина: {reason}", "Sebep: {reason}", "Grund: {reason}"),
        "Tələbə imtahandan çıxarılıb — rəsmi nəticəsi 0 bal qalır.": (
            "The student was removed from the exam — the official result stays 0.",
            "Студент удалён с экзамена — официальный результат остаётся 0 баллов.",
            "Öğrenci sınavdan çıkarıldı — resmî sonucu 0 puan kalıyor.",
            "Die Person wurde von der Prüfung ausgeschlossen — das offizielle Ergebnis bleibt 0 Punkte.",
        ),
        "«{exam}» imtahanında nəzarətçi sizi imtahandan çıxardığı üçün balınız 0-dır.": (
            "The invigilator removed you from the exam «{exam}», so your score is 0.",
            "Наблюдатель удалил вас с экзамена «{exam}», поэтому ваш балл — 0.",
            "Gözetmen sizi «{exam}» sınavından çıkardığı için puanınız 0.",
            "Die Aufsicht hat Sie von der Prüfung «{exam}» ausgeschlossen, daher haben Sie 0 Punkte.",
        ),
        "«{exam}» imtahanının nəticəsi ləğv olunduğu üçün balınız 0-dır.": (
            "The result of the exam «{exam}» was annulled, so your score is 0.",
            "Результат экзамена «{exam}» аннулирован, поэтому ваш балл — 0.",
            "«{exam}» sınavının sonucu iptal edildiği için puanınız 0.",
            "Das Ergebnis der Prüfung «{exam}» wurde annulliert, daher haben Sie 0 Punkte.",
        ),
        "İmtahan nəticəniz ləğv edildi — 0 bal": (
            "Your exam result was annulled — 0 points",
            "Результат вашего экзамена аннулирован — 0 баллов",
            "Sınav sonucunuz iptal edildi — 0 puan",
            "Ihr Prüfungsergebnis wurde annulliert — 0 Punkte",
        ),
        "İmtahandan çıxarıldınız — nəticəniz 0 bal": (
            "You were removed from the exam — your result is 0",
            "Вы удалены с экзамена — ваш результат 0 баллов",
            "Sınavdan çıkarıldınız — sonucunuz 0 puan",
            "Sie wurden von der Prüfung ausgeschlossen — Ergebnis: 0 Punkte",
        ),
        "İmtahanınız dayandırıldı — nəticəniz 0 bal": (
            "Your exam was stopped — your result is 0",
            "Ваш экзамен остановлен — результат 0 баллов",
            "Sınavınız durduruldu — sonucunuz 0 puan",
            "Ihre Prüfung wurde beendet — Ergebnis: 0 Punkte",
        ),
        "«{exam}» imtahanı qayda pozuntularına görə kilidləndi və davam icazəsi verilmədən bağlandı, "
        "ona görə balınız 0-dır.": (
            "The exam «{exam}» was locked for rule violations and closed without permission to continue, "
            "so your score is 0.",
            "Экзамен «{exam}» был заблокирован из-за нарушений и закрыт без разрешения продолжить, поэтому ваш балл — 0.",
            "«{exam}» sınavı kural ihlalleri nedeniyle kilitlendi ve devam izni verilmeden kapatıldı, "
            "bu yüzden puanınız 0.",
            "Die Prüfung «{exam}» wurde wegen Regelverstößen gesperrt und ohne Erlaubnis zur Fortsetzung beendet, "
            "daher haben Sie 0 Punkte.",
        ),
        "İmtahandan çıxarılıb — 0 bal": (
            "Removed from the exam — 0 points",
            "Удалён с экзамена — 0 баллов",
            "Sınavdan çıkarıldı — 0 puan",
            "Von der Prüfung ausgeschlossen — 0 Punkte",
        ),
    },
    "registrar.journal": {
        "TƏLƏBƏ": ("STUDENT", "СТУДЕНТ", "ÖĞRENCİ", "STUDENT/IN"),
        "tələbə axtar…": ("search student…", "найти студента…", "öğrenci ara…", "Studierende suchen…"),
    },
}

if __name__ == "__main__":
    writer.ENTRIES = ENTRIES
    writer.main()
