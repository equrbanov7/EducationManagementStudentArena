#!/usr/bin/env python3
"""Jurnal qeydləri yoxlaması (QA 2026-12-26): RİM düzəlişi olan xana, həddən kənar bal, silinən bal, Excel əfsanəsi.

Kataloqa yazan məntiq ``i18n_fill_exam_score_checks_2026_12_24.main``-dədir; təkrar işlətmək təhlükəsizdir.
"""

import i18n_fill_exam_score_checks_2026_12_24 as writer

ENTRIES = {
    "registrar.correction": {
        "Bu xanada kəsr bal var (%(score)s). Əvvəlcə balı tam ədədə düzəldin, sonra davamiyyəti dəyişin.": (
            "This cell has a fractional score (%(score)s). First correct the score to a whole number, then change the "
            "attendance.",
            "В этой ячейке дробный балл (%(score)s). Сначала исправьте балл на целое число, затем измените "
            "посещаемость.",
            "Bu hücrede kesirli puan var (%(score)s). Önce puanı tam sayıya düzeltin, sonra devam durumunu değiştirin.",
            "Diese Zelle enthält eine gebrochene Punktzahl (%(score)s). Korrigieren Sie zuerst die Punktzahl auf eine "
            "ganze Zahl und ändern Sie dann die Anwesenheit.",
        ),
    },
    "registrar.cell_save": {
        "%(name)s (yazdığınız: %(value)s)": (
            "%(name)s (you entered: %(value)s)",
            "%(name)s (вы ввели: %(value)s)",
            "%(name)s (yazdığınız: %(value)s)",
            "%(name)s (Ihre Eingabe: %(value)s)",
        ),
        "%(n)s xana dəyişdirilmədi — bu bala RİM rəsmi düzəliş edib: %(names)s. "
        "Dəyişiklik lazımdırsa, RİM-ə müraciət edin.": (
            "%(n)s cells were not changed — RİM has made an official correction to this score: %(names)s. "
            "If a change is needed, contact RİM.",
            "Не изменено ячеек: %(n)s — RİM официально исправил этот балл: %(names)s. "
            "Если нужно изменение, обратитесь в RİM.",
            "%(n)s hücre değiştirilmedi — bu puana RİM resmi düzeltme yaptı: %(names)s. "
            "Değişiklik gerekiyorsa RİM'e başvurun.",
            "%(n)s Zellen wurden nicht geändert – RİM hat diese Punktzahl offiziell korrigiert: %(names)s. "
            "Wenden Sie sich bei Änderungsbedarf an RİM.",
        ),
        "Silinən bal: %(n)s.": (
            "Scores deleted: %(n)s.",
            "Удалено баллов: %(n)s.",
            "Silinen puan: %(n)s.",
            "Gelöschte Punktzahlen: %(n)s.",
        ),
    },
    "registrar.journal_finals": {
        "%(n)s xana yazılmadı — bal icazə verilən hədd daxilində rəqəm olmalıdır; mövcud bal dəyişdirilmədi.": (
            "%(n)s cells were not saved — the score must be a number within the allowed range; the existing score was "
            "not changed.",
            "Не сохранено ячеек: %(n)s — балл должен быть числом в допустимых пределах; существующий балл не изменён.",
            "%(n)s hücre kaydedilmedi — puan izin verilen aralıkta bir sayı olmalıdır; mevcut puan değiştirilmedi.",
            "%(n)s Zellen wurden nicht gespeichert – die Punktzahl muss eine Zahl im zulässigen Bereich sein; die "
            "vorhandene Punktzahl blieb unverändert.",
        ),
    },
    "registrar.coursework": {
        "%(name)s — kurs işi dəyişdirilmədi: bu qeydə RİM rəsmi düzəliş edib. İndi: %(current)s. "
        "Dəyişiklik lazımdırsa, RİM-ə müraciət edin.": (
            "%(name)s — the course work was not changed: RİM has officially corrected this record. Now: %(current)s. "
            "If a change is needed, contact RİM.",
            "%(name)s — курсовая работа не изменена: RİM официально исправил эту запись. Сейчас: %(current)s. "
            "Если нужно изменение, обратитесь в RİM.",
            "%(name)s — dönem ödevi değiştirilmedi: bu kayda RİM resmi düzeltme yaptı. Şu an: %(current)s. "
            "Değişiklik gerekiyorsa RİM'e başvurun.",
            "%(name)s – die Kursarbeit wurde nicht geändert: RİM hat diesen Eintrag offiziell korrigiert. "
            "Aktuell: %(current)s. Wenden Sie sich bei Änderungsbedarf an RİM.",
        ),
        "%(name)s — kurs işi yazılmadı: bal 0–100 arasında rəqəm, tarix isə düzgün tarix olmalıdır.": (
            "%(name)s — the course work was not saved: the score must be a number from 0 to 100 and the date must be "
            "valid.",
            "%(name)s — курсовая работа не сохранена: балл должен быть числом от 0 до 100, а дата — корректной.",
            "%(name)s — dönem ödevi kaydedilmedi: puan 0–100 arasında bir sayı, tarih ise geçerli olmalıdır.",
            "%(name)s – die Kursarbeit wurde nicht gespeichert: Die Punktzahl muss zwischen 0 und 100 liegen und das "
            "Datum gültig sein.",
        ),
    },
    "registrar.journal_export": {
        "Əfsanə:  i/e — iştirak edib   ·   q/b — qayıb   ·   üq — üzrlü qayıb   ·   Qayıb sütunu q/b sayını göstərir": (
            "Legend:  i/e — present   ·   q/b — absent   ·   üq — excused absence   ·   "
            "The Absence column shows the q/b count",
            "Легенда:  i/e — присутствовал   ·   q/b — пропуск   ·   üq — уважительный пропуск   ·   "
            "Столбец «Пропуски» показывает количество q/b",
            "Açıklama:  i/e — katıldı   ·   q/b — devamsız   ·   üq — mazeretli devamsızlık   ·   "
            "Devamsızlık sütunu q/b sayısını gösterir",
            "Legende:  i/e – anwesend   ·   q/b – abwesend   ·   üq – entschuldigt   ·   "
            "Die Spalte „Fehlzeit“ zeigt die Anzahl q/b",
        ),
    },
}


if __name__ == "__main__":
    writer.ENTRIES = ENTRIES
    writer.main()
