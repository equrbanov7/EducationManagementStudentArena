#!/usr/bin/env python3
"""Jurnal itkiləri, son dəstə (2026-12-24): vərəq xəbərdarlığı, ixrac qapısı, yazılmayan xanalar.

Yeni msgid-lər 5 kataloqa (az/en/ru/tr/de) əlavə olunur; təkrar işlətmək təhlükəsizdir.
"""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

ENTRIES = {
    "registrar.journal_tablock": {
        "O biri vərəqdə yadda saxlanmamış forma var (məsələn, açıq dərs pəncərəsi). Əvvəl onu orada yadda saxlayın. Burada davam etmək üçün düyməni bir də basın — onda həmin forma itəcək.": (
            "The other tab has an unsaved form (for example, an open lesson window). Save it there first. To continue here, press the button again — that form will then be lost.",
            "На другой вкладке есть несохранённая форма (например, открытое окно занятия). Сначала сохраните её там. Чтобы продолжить здесь, нажмите кнопку ещё раз — тогда эта форма будет потеряна.",
            "Diğer sekmede kaydedilmemiş bir form var (örneğin açık ders penceresi). Önce onu orada kaydedin. Burada devam etmek için düğmeye bir kez daha basın — o zaman bu form kaybolur.",
            "Im anderen Tab gibt es ein nicht gespeichertes Formular (z. B. ein geöffnetes Unterrichtsfenster). Speichern Sie es zuerst dort. Um hier fortzufahren, drücken Sie die Schaltfläche noch einmal — dann geht dieses Formular verloren.",
        ),
    },
    "registrar.journal_export": {
        "{n} qeyd hələ jurnala yazılmayıb — faylda olmayacaq. Yenə də yükləmək üçün düyməni bir də basın.": (
            "{n} entries have not been written to the journal yet — they will not be in the file. Press the button again to download anyway.",
            "{n} записей ещё не внесены в журнал — в файле их не будет. Чтобы всё равно скачать, нажмите кнопку ещё раз.",
            "{n} kayıt henüz deftere yazılmadı — dosyada olmayacak. Yine de indirmek için düğmeye bir kez daha basın.",
            "{n} Einträge sind noch nicht im Journal gespeichert — sie fehlen in der Datei. Drücken Sie die Schaltfläche noch einmal, um trotzdem herunterzuladen.",
        ),
    },
    "registrar.journal_save": {
        "%(n)s xana yazılmadı — dərs silinib / passivdir və ya tələbə siyahıdan çıxıb.": (
            "%(n)s cells were not saved — the lesson was deleted / is passive or the student has left the list.",
            "%(n)s ячеек не сохранено — занятие удалено / пассивно или студент исключён из списка.",
            "%(n)s hücre kaydedilmedi — ders silinmiş / pasif ya da öğrenci listeden çıkmış.",
            "%(n)s Zellen wurden nicht gespeichert — die Unterrichtsstunde wurde gelöscht / ist passiv oder die Person ist nicht mehr auf der Liste.",
        ),
    },
}


def main():
    for index, lang in enumerate(LANGS):
        path = BASE / "locale" / lang / "LC_MESSAGES" / "django.po"
        known = {(entry.msgctxt, entry.msgid) for entry in polib.pofile(str(path))}
        with path.open("a", encoding="utf-8") as handle:
            for ctx, entries in ENTRIES.items():
                for msgid, values in entries.items():
                    if (ctx, msgid) in known:
                        continue
                    text = msgid if lang == "az" else values[index - 1]
                    quoted = [json.dumps(item, ensure_ascii=False) for item in (ctx, msgid, text)]
                    handle.write("\nmsgctxt {}\nmsgid {}\nmsgstr {}\n".format(*quoted))


if __name__ == "__main__":
    main()
