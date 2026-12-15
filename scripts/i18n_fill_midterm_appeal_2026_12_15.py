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
        "registrar.exam_score_retake": {
            "Digər — müəllim siyahıda yoxdur, adını, soyadını yazın": t(
                "Other — the teacher is not in the list, type their full name",
                "Другое — преподавателя нет в списке, введите имя и фамилию",
                "Diğer — öğretmen listede yok, adını ve soyadını yazın",
                "Andere — Lehrkraft nicht in der Liste, Vor- und Nachnamen eingeben",
            ),
            "Tapılmadı — aşağıdakı «Digər» ilə adını, soyadını yazın": t(
                "Not found — type the full name using “Other” below",
                "Не найдено — введите имя и фамилию через «Другое» ниже",
                "Bulunamadı — aşağıdaki «Diğer» ile adını ve soyadını yazın",
                "Nicht gefunden — Namen unten über „Andere“ eingeben",
            ),
            "Bal dəyişməyib — yazılmış baldan fərqli bal daxil edin.": t(
                "The score has not changed — enter a score different from the saved one.",
                "Балл не изменился — введите балл, отличный от сохранённого.",
                "Puan değişmedi — kayıtlı puandan farklı bir puan girin.",
                "Die Punktzahl ist unverändert — geben Sie eine andere als die gespeicherte ein.",
            ),
            "Apellyasiya düzəlişini edən müəllimi və balı yazın, səbəb istəyə bağlıdır. Yadda saxlayanda apellyasiya balı əsas götürülür.": t(
                "Enter the teacher who made the appeal correction and the score; the reason is optional. Once saved, the appeal score is used.",
                "Укажите преподавателя, внёсшего исправление по апелляции, и балл; причина необязательна. После сохранения используется балл апелляции.",
                "İtiraz düzeltmesini yapan öğretmeni ve puanı yazın, neden isteğe bağlıdır. Kaydedildiğinde itiraz puanı esas alınır.",
                "Geben Sie die Lehrkraft der Einspruchskorrektur und die Punktzahl ein; der Grund ist optional. Nach dem Speichern gilt die Einspruchspunktzahl.",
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
