#!/usr/bin/env python3
"""Köhnə dərsə qeyd: səbəb əvvəl soruşulur (2026-12-24) — tərcümələr."""

import i18n_fill_exam_score_checks_2026_12_24 as writer

ENTRIES = {
    "registrar.journal_full_edit": {
        "Köhnə dərslərə qeyd yalnız səbəb yazıldıqdan sonra qəbul olunur. Səbəb yazılmasa, qeyd jurnala yazılmır.": (
            "Entries for past lessons are accepted only after a reason is written. Without a reason nothing is saved to the journal.",
            "Записи за прошедшие занятия принимаются только после указания причины. Без причины запись в журнал не вносится.",
            "Geçmiş derslere kayıt yalnızca neden yazıldıktan sonra kabul edilir. Neden yazılmazsa kayıt deftere işlenmez.",
            "Einträge für vergangene Stunden werden erst nach Angabe eines Grundes angenommen. Ohne Grund wird nichts ins Journal eingetragen.",
        ),
        "Səbəb yazmaq məcburidir. Səbəb yazılmasa, bu qeyd jurnala yazılmayacaq.": (
            "A reason is required. Without a reason this entry will not be saved to the journal.",
            "Указать причину обязательно. Без причины эта запись не попадёт в журнал.",
            "Neden yazmak zorunludur. Neden yazılmazsa bu kayıt deftere işlenmeyecek.",
            "Ein Grund ist erforderlich. Ohne Grund wird dieser Eintrag nicht ins Journal übernommen.",
        ),
        "Səbəb yazılmadı — {n} qeyd jurnala yazılmadı.": (
            "No reason was given — {n} entries were not saved to the journal.",
            "Причина не указана — записей не внесено в журнал: {n}.",
            "Neden yazılmadı — {n} kayıt deftere işlenmedi.",
            "Kein Grund angegeben — {n} Einträge wurden nicht ins Journal übernommen.",
        ),
    },
}

if __name__ == "__main__":
    writer.ENTRIES = ENTRIES
    writer.main()
