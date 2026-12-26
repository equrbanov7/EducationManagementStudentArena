#!/usr/bin/env python3
"""Jurnalın brauzer yoxlaması (QA 2026-12-26): yazılmayan seçimin adlı izahı, telefonda «Səbəbə bax», köhnə səhifə mətni.

Kataloqa yazan məntiq ``i18n_fill_exam_score_checks_2026_12_24.main``-dədir; təkrar işlətmək təhlükəsizdir.
"""

import i18n_fill_exam_score_checks_2026_12_24 as writer

ENTRIES = {
    "registrar.journal_autosave": {
        "Yazılmış qeydi «—» ilə silmək olmaz — xananı q/b, i/e və ya bala dəyişin.": (
            "A saved entry cannot be erased with “—” — change the cell to q/b, i/e or a score.",
            "Записанную отметку нельзя удалить через «—» — измените ячейку на q/b, i/e или балл.",
            "Kaydedilmiş not «—» ile silinemez — hücreyi q/b, i/e veya puan olarak değiştirin.",
            "Ein gespeicherter Eintrag kann nicht mit „—“ gelöscht werden — ändern Sie die Zelle auf q/b, i/e oder eine Punktzahl.",
        ),
        "Səbəbə bax": ("See the reason", "Показать причину", "Nedenine bak", "Grund anzeigen"),
        "{student}: jurnalda «{current}» qalır, yazdığınız «{rejected}» yazılmadı — bu xana başqa yerdə dəyişdirilib.": (
            "{student}: the journal keeps “{current}”, your “{rejected}” was not saved — this cell was changed elsewhere.",
            "{student}: в журнале остаётся «{current}», ваша отметка «{rejected}» не записана — эту ячейку изменили в другом месте.",
            "{student}: defterde «{current}» kalıyor, yazdığınız «{rejected}» kaydedilmedi — bu hücre başka bir yerde değiştirildi.",
            "{student}: Im Journal bleibt „{current}“, Ihr Eintrag „{rejected}“ wurde nicht gespeichert — diese Zelle wurde an anderer Stelle geändert.",
        ),
        "{student}: i/e yazılmadı, xanada artıq {current} balı var.": (
            "{student}: i/e was not saved, the cell already has the score {current}.",
            "{student}: i/e не записано, в ячейке уже стоит балл {current}.",
            "{student}: i/e kaydedilmedi, hücrede zaten {current} puanı var.",
            "{student}: i/e wurde nicht gespeichert, die Zelle enthält bereits die Punktzahl {current}.",
        ),
        "{n} xanada i/e yazılmadı: orada artıq bal var.": (
            "i/e was not saved in {n} cells: they already have a score.",
            "i/e не записано в ячейках ({n}): там уже стоит балл.",
            "{n} hücrede i/e kaydedilmedi: orada zaten puan var.",
            "i/e wurde in {n} Zellen nicht gespeichert: Dort steht bereits eine Punktzahl.",
        ),
    },
    "registrar.journal_sheet": {
        "Jurnal başqa yerdə (başqa kompüter, telefon və ya brauzerdə) açılıb və orada yazılıb. Bu səhifə köhnədir — yeniləyin. Yazdığınız qeydlər itmir: səhifə yenilənəndə göndərilir. Eyni xana orada da dəyişdirilibsə, oradakı qeyd qala bilər — yazılmayan qeydiniz jurnalda qırmızı xana ilə göstərilir.": (
            "The journal was opened and edited elsewhere (another computer, phone or browser). This page is out of date — reload it. Your entries are not lost: they are sent when the page reloads. If the same cell was also changed there, that entry may stay — your entry that was not saved is shown in the journal as a red cell.",
            "Журнал открыт и заполнен в другом месте (на другом компьютере, телефоне или в другом браузере). Эта страница устарела — обновите её. Ваши отметки не потеряются: они отправятся после обновления страницы. Если ту же ячейку изменили и там, может остаться та отметка — ваша незаписанная отметка показывается в журнале красной ячейкой.",
            "Defter başka bir yerde (başka bilgisayar, telefon veya tarayıcıda) açılıp orada yazıldı. Bu sayfa eski — yenileyin. Yazdıklarınız kaybolmaz: sayfa yenilenince gönderilir. Aynı hücre orada da değiştirildiyse oradaki not kalabilir — kaydedilmeyen notunuz defterde kırmızı hücreyle gösterilir.",
            "Das Journal wurde an anderer Stelle (anderer Computer, Telefon oder Browser) geöffnet und bearbeitet. Diese Seite ist veraltet — laden Sie sie neu. Ihre Einträge gehen nicht verloren: Sie werden beim Neuladen gesendet. Wurde dieselbe Zelle auch dort geändert, kann der dortige Eintrag bleiben — Ihr nicht gespeicherter Eintrag wird im Journal als rote Zelle angezeigt.",
        ),
    },
}


if __name__ == "__main__":
    writer.ENTRIES = ENTRIES
    writer.main()
