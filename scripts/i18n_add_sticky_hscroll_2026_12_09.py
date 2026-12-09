#!/usr/bin/env python3
"""EMSArena i18n — 2026-12-09: enli cədvəllərin yapışqan üfüqi zolağı (``static/js/core/sticky_hscroll.js``).

Sahib: «sağa sürüşdürmək üçün cədvəlin ən aşağısına enmək lazım gəlir». Zolağın ◀ / ▶ düymələrinin
etiketləri JS kataloquna (``djangojs``, kontekst ``core.sticky_hscroll``) beş dildə əlavə olunur;
AZ msgstr = msgid. İdempotent.
İstifadə:  python scripts/i18n_add_sticky_hscroll_2026_12_09.py
"""

import os
import subprocess

import polib

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ("az", "en", "ru", "tr", "de")
_C = "core.sticky_hscroll"

#: (domen, kontekst, msgid) → (en, ru, tr, de)
STRINGS = {
    ("djangojs", _C, "Sola sürüşdür"): ("Scroll left", "Прокрутить влево", "Sola kaydır", "Nach links scrollen"),
    ("djangojs", _C, "Sağa sürüşdür"): ("Scroll right", "Прокрутить вправо", "Sağa kaydır", "Nach rechts scrollen"),
}


def _quote(text):
    return '"' + text.replace("\\", "\\\\").replace('"', '\\"') + '"'


def main():
    """Yazılar faylın SONUNA mətn kimi əlavə olunur — polib bütün faylı yenidən sarmasın (kiçik diff)."""
    for domain in ("djangojs",):
        for lang in LOCALES:
            path = os.path.join(BASE, "locale", lang, "LC_MESSAGES", f"{domain}.po")
            existing = {(e.msgctxt, e.msgid) for e in polib.pofile(path)}
            chunks = []
            for (dom, ctx, msgid), (en, ru, tr, de) in STRINGS.items():
                if dom != domain or (ctx, msgid) in existing:
                    continue
                msgstr = {"az": msgid, "en": en, "ru": ru, "tr": tr, "de": de}[lang]
                chunks.append(f"\nmsgctxt {_quote(ctx)}\nmsgid {_quote(msgid)}\nmsgstr {_quote(msgstr)}\n")
            if chunks:
                with open(path, "a", encoding="utf-8") as fh:
                    fh.write("".join(chunks))
            subprocess.check_call(["msgfmt", "-o", path[:-3] + ".mo", path])
            print(f"{domain}/{lang}: +{len(chunks)}")


if __name__ == "__main__":
    main()
