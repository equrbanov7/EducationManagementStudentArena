#!/usr/bin/env python3
"""«Jurnal bir yerdən yazılır» (journal_sheet.py) — tərcümələr (2026-12-25). Təkrar işə salmaq təhlükəsizdir."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")
CTX = "registrar.journal_sheet"
# msgid: (en, ru, tr, de)
ENTRIES = {
    "Jurnal başqa yerdə açılıb": (
        "The journal was opened elsewhere",
        "Журнал открыт в другом месте",
        "Jurnal başka bir yerde açıldı",
        "Das Journal wurde an anderer Stelle geöffnet",
    ),
    "Jurnal başqa yerdə (başqa kompüter, telefon və ya brauzerdə) açılıb və orada yazılıb. Bu səhifə köhnədir — yeniləyin; yazdığınız qeydlər itmir, səhifə yenilənəndə özü göndəriləcək.": (
        "The journal was opened elsewhere (another computer, phone or browser) and written there. This page is out of date — reload it; the entries you made are not lost and will be sent automatically once the page reloads.",
        "Журнал открыт в другом месте (на другом компьютере, телефоне или в другом браузере), и там внесены записи. Эта страница устарела — обновите её; ваши отметки не потеряны и будут отправлены автоматически после обновления.",
        "Jurnal başka bir yerde (başka bilgisayar, telefon veya tarayıcıda) açıldı ve orada yazıldı. Bu sayfa eski — yenileyin; yazdığınız kayıtlar kaybolmaz, sayfa yenilenince kendiliğinden gönderilir.",
        "Das Journal wurde an anderer Stelle (anderer Computer, Telefon oder Browser) geöffnet und dort beschrieben. Diese Seite ist veraltet — laden Sie sie neu; Ihre Einträge gehen nicht verloren und werden nach dem Neuladen automatisch gesendet.",
    ),
    "Jurnal başqa yerdə (başqa kompüter, telefon və ya brauzerdə) açılıb və orada yazılıb, ona görə bu göndəriş yazılmadı. Səhifə yeniləndi: yazdığınız qeydlər formaya qaytarılır — yoxlayın və «Yadda saxla» düyməsini basın.": (
        "The journal was opened elsewhere (another computer, phone or browser) and written there, so this submission was not saved. The page has been reloaded: the entries you made are put back into the form — check them and press “Save”.",
        "Журнал открыт в другом месте (на другом компьютере, телефоне или в другом браузере), и там внесены записи, поэтому эта отправка не сохранена. Страница обновлена: ваши отметки возвращаются в форму — проверьте их и нажмите «Сохранить».",
        "Jurnal başka bir yerde (başka bilgisayar, telefon veya tarayıcıda) açıldı ve orada yazıldı; bu nedenle bu gönderim kaydedilmedi. Sayfa yenilendi: yazdığınız kayıtlar forma geri getirilir — kontrol edip «Kaydet» düğmesine basın.",
        "Das Journal wurde an anderer Stelle (anderer Computer, Telefon oder Browser) geöffnet und dort beschrieben, daher wurde diese Übermittlung nicht gespeichert. Die Seite wurde neu geladen: Ihre Einträge werden wieder ins Formular eingesetzt — prüfen Sie sie und klicken Sie auf „Speichern“.",
    ),
}


def main():
    for index, lang in enumerate(LANGS):
        path = BASE / "locale" / lang / "LC_MESSAGES" / "django.po"
        known = {(entry.msgctxt, entry.msgid) for entry in polib.pofile(str(path))}
        with path.open("a", encoding="utf-8") as handle:
            for msgid, values in ENTRIES.items():
                if (CTX, msgid) in known:
                    continue
                text = msgid if lang == "az" else values[index - 1]
                quoted = [json.dumps(item, ensure_ascii=False) for item in (CTX, msgid, text)]
                handle.write("\nmsgctxt {}\nmsgid {}\nmsgstr {}\n".format(*quoted))


if __name__ == "__main__":
    main()
