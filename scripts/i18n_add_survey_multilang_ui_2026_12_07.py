#!/usr/bin/env python3
"""EMSArena i18n — 2026-12-07 (2-ci dövrə): çoxdilli sorğu — dil panelləri, şkala etiketlərinin tərcüməsi.

Sahib: «sorğu yaradarkən bir neçə dil seçimi də olsun — eyni sualları bir neçə dildə yarada bilək».
``django`` kataloquna (``surveys.builder``) beş dildə əlavə edir; AZ msgstr = msgid. İdempotent.
İstifadə:  python scripts/i18n_add_survey_multilang_ui_2026_12_07.py
"""

import os
import subprocess

import polib

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ("az", "en", "ru", "tr", "de")
_B = "surveys.builder"

#: (domen, kontekst, msgid) → (en, ru, tr, de)
STRINGS = {
    ("django", _B, "tərcümə olunub"): ("translated", "переведено", "çevrildi", "übersetzt"),
    ("django", _B, "əsas"): ("main", "основной", "ana", "Hauptsprache"),
    ("django", _B, "Əsas dil"): ("Main language", "Основной язык", "Ana dil", "Hauptsprache"),
    ("django", _B, "Şkala etiketləri"): ("Scale labels", "Метки шкалы", "Ölçek etiketleri", "Skalenbeschriftungen"),
    ("django", _B, "Şkalanın uc etiketləri"): (
        "Scale end labels",
        "Крайние метки шкалы",
        "Ölçeğin uç etiketleri",
        "Beschriftungen der Skalenenden",
    ),
    (
        "django",
        _B,
        "Hər dili ayrıca açıb yazın. Boş xana respondentə Azərbaycan dilində göstərilir; cavablar və nəticələr "
        "dildən asılı deyil.",
    ): (
        "Open each language and write its translation. An empty field is shown to respondents in Azerbaijani; "
        "answers and results do not depend on the language.",
        "Откройте каждый язык и впишите перевод. Пустое поле показывается респонденту на азербайджанском; "
        "ответы и результаты не зависят от языка.",
        "Her dili ayrı açıp yazın. Boş alan katılımcıya Azerbaycanca gösterilir; cevaplar ve sonuçlar dile "
        "bağlı değildir.",
        "Öffnen Sie jede Sprache einzeln und schreiben Sie die Übersetzung. Ein leeres Feld wird auf "
        "Aserbaidschanisch angezeigt; Antworten und Ergebnisse hängen nicht von der Sprache ab.",
    ),
}


def main():
    for domain in ("django",):
        for lang in LOCALES:
            path = os.path.join(BASE, "locale", lang, "LC_MESSAGES", f"{domain}.po")
            po = polib.pofile(path)
            existing = {(e.msgctxt, e.msgid) for e in po}
            chunks = []
            for (dom, ctx, msgid), (en, ru, tr, de) in STRINGS.items():
                if dom != domain or (ctx, msgid) in existing:
                    continue
                msgstr = {"az": msgid, "en": en, "ru": ru, "tr": tr, "de": de}[lang]
                entry = polib.POEntry(msgctxt=ctx, msgid=msgid, msgstr=msgstr)
                if "%(" in msgid:
                    entry.flags.append("python-format")
                chunks.append(entry.__unicode__(wrapwidth=0))
            added = len(chunks)
            if chunks:
                # Faylı polib ilə YENİDƏN yazmırıq (bütün kataloqu yenidən sarar) — yalnız sona əlavə.
                with open(path, "a", encoding="utf-8") as handle:
                    handle.write("\n" + "\n".join(chunks))
            subprocess.check_call(["msgfmt", "-o", path[:-3] + ".mo", path])
            print(f"{domain}/{lang}: +{added}")


if __name__ == "__main__":
    main()
