#!/usr/bin/env python3
"""Jurnal: köhnə vərəq daha yeni dəyəri silməsin (sahib 2026-12-02) — yalnız yeni msgid-lər.
Mövcud tərcümələrə toxunmur; yeni sətirlər faylın SONUNA əlavə olunur; təkrar işlətmək təhlükəsizdir.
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
        "registrar.journal_autosave": {
            "Diqqət: {n} xana başqa vərəqdə və ya cihazda artıq dəyişdirilib — üzərinə yazılmadı. Səhifəni yeniləyib həmin xanaları yoxlayın.": t(
                "Note: {n} cell(s) were already changed in another tab or device — not overwritten. Reload the page and check those cells.",
                "Внимание: {n} ячеек уже изменены в другой вкладке или на другом устройстве — не перезаписаны. Обновите страницу и проверьте эти ячейки.",
                "Dikkat: {n} hücre başka bir sekmede veya cihazda zaten değiştirildi — üzerine yazılmadı. Sayfayı yenileyip bu hücreleri kontrol edin.",
                "Achtung: {n} Zellen wurden bereits in einem anderen Tab oder Gerät geändert — nicht überschrieben. Laden Sie die Seite neu und prüfen Sie diese Zellen.",
            ),
        },
        "": {
            (
                "%(n)s xana başqa vərəqdə və ya cihazda artıq dəyişdirilib — köhnə dəyər üzərinə yazılmadı. "
                "Jurnal yenidən açıldı, xanaları yoxlayın."
            ): t(
                "%(n)s cell(s) were already changed in another tab or device — the old value was not written over them. The journal was reloaded; please check those cells.",
                "%(n)s ячеек уже изменены в другой вкладке или на другом устройстве — старое значение не записано поверх. Журнал открыт заново, проверьте ячейки.",
                "%(n)s hücre başka bir sekmede veya cihazda zaten değiştirildi — eski değer üzerine yazılmadı. Yoklama yeniden açıldı, hücreleri kontrol edin.",
                "%(n)s Zellen wurden bereits in einem anderen Tab oder Gerät geändert — der alte Wert wurde nicht darübergeschrieben. Das Journal wurde neu geladen, bitte prüfen Sie die Zellen.",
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
