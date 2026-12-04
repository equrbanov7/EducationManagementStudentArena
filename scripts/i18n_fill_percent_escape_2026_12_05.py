#!/usr/bin/env python3
"""Şablon ``{% trans %}`` mətnlərinin ``%%`` variantları (Sahib 2026-12-05, imtahan dalğası).

Django ``{% trans '… %(count)s …' %}`` axtarışında ``%``-i ``%%`` ilə qaçırır — kataloqda ``%%(count)s``
formalı msgid lazımdır. Bu dalğanın fill skriptləri ``%(count)s`` formasını yazıb; burada mənbədə (şablonda)
işlənən, kataloqda olmayan hər ``%%`` msgid-i üçün ``%`` variantının tərcüməsi kopyalanır. Təkrar təhlükəsizdir.
"""

import os
import sys
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")


def main():
    sys.path.insert(0, str(BASE))
    from django.conf import settings as dj_settings

    if not dj_settings.configured:
        dj_settings.configure(USE_I18N=True, INSTALLED_APPS=[], DATABASES={})
    import django

    django.setup()
    from scripts.i18n_source_scan import collect_source_msgids

    source = collect_source_msgids(str(BASE))
    counts = {}
    for domain, keys in source.items():
        for lang in LANGS:
            path = BASE / "locale" / lang / "LC_MESSAGES" / f"{domain}.po"
            if not os.path.exists(path):
                continue
            po = polib.pofile(str(path), wrapwidth=0)
            entries = {(e.msgctxt or "", e.msgid): e for e in po if not e.obsolete}
            added = 0
            for ctx, msgid in sorted(keys):
                if (ctx, msgid) in entries or "%%" not in msgid:
                    continue
                plain = entries.get((ctx, msgid.replace("%%", "%")))
                if plain is None:
                    continue
                po.append(
                    polib.POEntry(
                        msgctxt=ctx or None,
                        msgid=msgid,
                        msgstr=(plain.msgstr or plain.msgid).replace("%", "%%"),
                    )
                )
                added += 1
            if added:
                po.save(str(path))
            counts[f"{domain}/{lang}"] = added
    print(counts)


if __name__ == "__main__":
    main()
