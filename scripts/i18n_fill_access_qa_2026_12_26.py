#!/usr/bin/env python3
"""«Yazılmamış qeydlər»: dərsi silinmiş qeydin izahı (QA 2026-12-26) — tərcümələr (en, ru, tr, de).

Kataloqa yazan məntiq ``i18n_fill_exam_score_checks_2026_12_24.main``-dədir; təkrar işlətmək təhlükəsizdir.
"""

import i18n_fill_exam_score_checks_2026_12_24 as writer

ENTRIES = {
    "accounts.people.academic": {
        "Qayıb saatı yeni qrupun jurnalına keçir, giriş balı isə SIFIRDAN başlayır.": (
            "Absence hours move to the new group’s journal; the entry score starts from ZERO.",
            "Часы пропусков переходят в журнал новой группы, а входной балл начинается С НУЛЯ.",
            "Devamsızlık saati yeni grubun günlüğüne geçer, giriş puanı ise SIFIRDAN başlar.",
            "Die Fehlstunden gehen in das Journal der neuen Gruppe über, die Vorpunktzahl beginnt bei NULL.",
        ),
        "Tələbə qayıb limitinə görə imtahana buraxılmır. Qayıb saatı köçürmədə saxlanır — məhdudiyyət yeni qrupda da qala bilər.": (
            "The student is barred from the exam because of absences. Absence hours are kept on transfer, so the restriction may remain in the new group.",
            "Студент не допущен к экзамену из-за пропусков. Часы пропусков при переводе сохраняются, поэтому ограничение может остаться и в новой группе.",
            "Öğrenci devamsızlık sınırı nedeniyle sınava alınmıyor. Devamsızlık saati nakilde korunur; kısıtlama yeni grupta da sürebilir.",
            "Der Student ist wegen Fehlzeiten nicht zur Prüfung zugelassen. Die Fehlstunden bleiben beim Wechsel erhalten, die Sperre kann daher auch in der neuen Gruppe gelten.",
        ),
    },
    "registrar.journal_unwritten": {
        "Dərs silinib": ("The lesson was deleted", "Занятие удалено", "Ders silinmiş", "Die Stunde wurde gelöscht"),
        "Qeyd lazımdırsa, dərsi yenidən açıb qeydi orada yazın.": (
            "If the entry is needed, create the lesson again and enter it there.",
            "Если запись нужна, создайте занятие заново и внесите её там.",
            "Kayıt gerekiyorsa dersi yeniden açıp kaydı oraya yazın.",
            "Falls der Eintrag benötigt wird, legen Sie die Stunde neu an und tragen Sie ihn dort ein.",
        ),
        "%(n)s qeydin dərsi silinib — jurnala yazılmadı. Lazımdırsa, dərs yenidən açılıb qeyd orada yazılmalıdır.": (
            "%(n)s entries were not written: their lesson was deleted. If needed, create the lesson again and enter them there.",
            "Не записано: %(n)s — занятие удалено. При необходимости создайте занятие заново и внесите записи там.",
            "%(n)s kayıt yazılmadı: dersi silinmiş. Gerekiyorsa ders yeniden açılıp kayıt oraya yazılmalıdır.",
            "%(n)s Einträge wurden nicht geschrieben: Die Stunde wurde gelöscht. Legen Sie sie bei Bedarf neu an und tragen Sie die Einträge dort ein.",
        ),
    },
}

if __name__ == "__main__":
    writer.ENTRIES = ENTRIES
    writer.main()
