#!/usr/bin/env python3
"""Elan popup-unun əsas düyməsi (sahib 2026-12-02) — yalnız yeni msgid-lər («announcements.popup»).

Popup-da keçid / müraciət düyməsi, məcburi elanda «keçid = təsdiq» izahı, sənədlər başlığı və
«yeni pəncərədə açılır» qeydləri. Mövcud tərcümələrə toxunmur; təkrar işlətmək təhlükəsizdir.
"""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")


def t(en, ru, tr, de):
    return dict(zip(LANGS[1:], (en, ru, tr, de)))


def quote(text):
    return json.dumps(text, ensure_ascii=False)


ENTRIES = {
    "django": {
        "announcements.popup": {
            "Müraciət et": t("Apply", "Подать заявку", "Başvur", "Bewerben"),
            "Sənədlər": t("Documents", "Документы", "Belgeler", "Dokumente"),
            "Keçid yeni pəncərədə açılacaq.": t(
                "The link will open in a new window.",
                "Ссылка откроется в новом окне.",
                "Bağlantı yeni pencerede açılacak.",
                "Der Link wird in einem neuen Fenster geöffnet.",
            ),
            "(yeni pəncərədə açılır)": t(
                "(opens in a new window)",
                "(открывается в новом окне)",
                "(yeni pencerede açılır)",
                "(öffnet in einem neuen Fenster)",
            ),
            "Bu elan məcburidir: aşağıdakı düymə ilə keçid etdikdə və ya «Elanı oxudum və tanış oldum» qeyd edib təsdiqlədikdə tanışlığınız qeydə alınır.": t(
                "This announcement is mandatory: your acknowledgement is recorded when you follow the link with the button below, or when you tick «I have read and understood the announcement» and confirm.",
                "Это обязательное объявление: ознакомление фиксируется, когда вы переходите по ссылке кнопкой ниже или отмечаете «Я прочитал(а) объявление и ознакомлен(а)» и подтверждаете.",
                "Bu duyuru zorunludur: aşağıdaki düğmeyle bağlantıya geçtiğinizde veya «Duyuruyu okudum ve bilgi edindim» kutusunu işaretleyip onayladığınızda okuduğunuz kaydedilir.",
                "Diese Ankündigung ist verpflichtend: Ihre Kenntnisnahme wird erfasst, wenn Sie den Link über die Schaltfläche unten öffnen oder «Ich habe die Ankündigung gelesen und zur Kenntnis genommen» ankreuzen und bestätigen.",
            ),
        },
    },
}


def fill():
    counts = {}
    for domain, contexts in ENTRIES.items():
        for lang in LANGS:
            path = BASE / "locale" / lang / "LC_MESSAGES" / f"{domain}.po"
            existing = {(e.msgctxt or "", e.msgid) for e in polib.pofile(path) if not e.obsolete}
            blocks = []
            for context, messages in contexts.items():
                for msgid, translations in messages.items():
                    if (context, msgid) in existing:
                        continue
                    value = msgid if lang == "az" else translations[lang]
                    lines = []
                    if "%(" in msgid:
                        lines.append("#, javascript-format" if domain == "djangojs" else "#, python-format")
                    if context:
                        lines.append("msgctxt " + quote(context))
                    lines += ["msgid " + quote(msgid), "msgstr " + quote(value)]
                    blocks.append("\n".join(lines) + "\n")
            if blocks:
                with path.open("a", encoding="utf-8") as handle:
                    handle.write("\n" + "\n".join(blocks))
            counts[f"{domain}/{lang}"] = len(blocks)
    print(json.dumps(counts, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    fill()
