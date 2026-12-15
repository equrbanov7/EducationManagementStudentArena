#!/usr/bin/env python3
"""Sahib 2026-12-15: apellyasiyanı edən müəllim tarixçədə, midterm sənəd mətni, jurnal başlığının iki saat hesabı.

Yalnız yeni msgid-lər; təkrar işlətmək təhlükəsizdir (``i18n_fill_owner_decisions_2026_12_12.fill``).
"""

import i18n_fill_owner_decisions_2026_12_12 as base

t = base.t

base.ENTRIES = {
    "django": {
        "registrar.exam_score_entry": {
            "müəllim": t("teacher", "преподаватель", "öğretmen", "Lehrkraft"),
            "Apellyasiya sənədi (qərar / ərizə) məcburidir. Dəyişiklik tarixçədə görünür: kim, köhnə → yeni bal, nə vaxt.": t(
                "An appeal document (decision / request) is required. The change is shown in the history: who, old → new score, when.",
                "Документ апелляции (решение / заявление) обязателен. Изменение видно в истории: кто, старый → новый балл, когда.",
                "İtiraz belgesi (karar / dilekçe) zorunludur. Değişiklik geçmişte görünür: kim, eski → yeni puan, ne zaman.",
                "Ein Einspruchsdokument (Entscheidung / Antrag) ist erforderlich. Die Änderung erscheint im Verlauf: wer, alte → neue Punktzahl, wann.",
            ),
        },
        "registrar.journal": {
            "Bir tələbə üçün": t("Per student", "На одного студента", "Bir öğrenci için", "Pro Studierende/n"),
            "Bütün qruplar üzrə": t("Across all groups", "По всем группам", "Tüm gruplar için", "Über alle Gruppen"),
        },
    },
}

if __name__ == "__main__":
    base.fill()
