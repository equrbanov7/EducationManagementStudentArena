#!/usr/bin/env python3
"""EMSArena i18n — 2026-12-07: sorğu qurucusunda çoxdilli sorğu (dillər, sual tərcümələri).

Sahib: «sorğu yaradarkən bir neçə dil seçimi də olsun — eyni sualları bir neçə dildə yarada bilək».
``django`` kataloquna (``surveys.builder``) beş dildə əlavə edir; AZ msgstr = msgid. İdempotent.
İstifadə:  python scripts/i18n_add_survey_multilang_2026_12_07.py
"""

import os
import subprocess

import polib

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ("az", "en", "ru", "tr", "de")
_B = "surveys.builder"

#: (domen, kontekst, msgid) → (en, ru, tr, de)
STRINGS = {
    ("django", _B, "Sorğunun dilləri"): ("Survey languages", "Языки опроса", "Anket dilleri", "Sprachen der Umfrage"),
    (
        "django",
        _B,
        "Azərbaycan dili əsasdır. Əlavə dil seçsəniz, sualların tərcüməsini «Suallar» tab-ında hər sualın redaktə "
        "formasında yazırsınız. Respondentin səhifə dili sorğunun dillərindəndirsə suallar o dildə, deyilsə və ya "
        "tərcümə boşdursa Azərbaycan dilində göstərilir. Nəticələr həmişə Azərbaycan dilindədir.",
    ): (
        "Azerbaijani is the main language. If you add a language, write the question translations in each "
        "question's edit form on the «Questions» tab. If the respondent's page language is one of the survey's "
        "languages, the questions are shown in it; otherwise, or if a translation is empty, they are shown in "
        "Azerbaijani. Results are always in Azerbaijani.",
        "Азербайджанский — основной язык. Если вы добавите язык, переводы вопросов пишутся в форме "
        "редактирования каждого вопроса на вкладке «Вопросы». Если язык страницы респондента входит в языки "
        "опроса, вопросы показываются на нём; иначе или при пустом переводе — на азербайджанском. Результаты "
        "всегда на азербайджанском.",
        "Azerbaycan dili ana dildir. Ek dil seçerseniz, soruların çevirilerini «Sorular» sekmesinde her sorunun "
        "düzenleme formunda yazarsınız. Katılımcının sayfa dili anketin dillerinden biriyse sorular o dilde, "
        "değilse veya çeviri boşsa Azerbaycan dilinde gösterilir. Sonuçlar her zaman Azerbaycan dilindedir.",
        "Aserbaidschanisch ist die Hauptsprache. Wenn Sie eine Sprache hinzufügen, schreiben Sie die "
        "Übersetzungen im Bearbeitungsformular jeder Frage auf dem Tab «Fragen». Ist die Seitensprache der "
        "befragten Person eine der Umfragesprachen, werden die Fragen darin angezeigt; sonst oder bei leerer "
        "Übersetzung auf Aserbaidschanisch. Ergebnisse sind immer auf Aserbaidschanisch.",
    ),
    ("django", _B, "Tərcümələr"): ("Translations", "Переводы", "Çeviriler", "Übersetzungen"),
    ("django", _B, "boş sahə Azərbaycan dilindəki mətnlə göstərilir."): (
        "an empty field is shown with the Azerbaijani text.",
        "пустое поле показывается текстом на азербайджанском.",
        "boş alan Azerbaycanca metinle gösterilir.",
        "ein leeres Feld wird mit dem aserbaidschanischen Text angezeigt.",
    ),
    ("django", _B, "Variantların tərcüməsi — Azərbaycan dilindəki sıra ilə, hər sətirdə bir"): (
        "Option translations — in the Azerbaijani order, one per line",
        "Перевод вариантов — в порядке азербайджанского текста, по одному в строке",
        "Seçeneklerin çevirisi — Azerbaycanca sırayla, her satırda bir",
        "Übersetzung der Optionen — in der aserbaidschanischen Reihenfolge, eine pro Zeile",
    ),
    ("django", _B, "Meyarların tərcüməsi — Azərbaycan dilindəki sıra ilə, hər sətirdə bir"): (
        "Criteria translations — in the Azerbaijani order, one per line",
        "Перевод критериев — в порядке азербайджанского текста, по одному в строке",
        "Ölçütlerin çevirisi — Azerbaycanca sırayla, her satırda bir",
        "Übersetzung der Kriterien — in der aserbaidschanischen Reihenfolge, eines pro Zeile",
    ),
    ("django", _B, "«%(field)s» tərcüməsində sətir sayı az mətndəkindən (%(n)s) çox ola bilməz."): (
        "The «%(field)s» translation cannot have more lines than the Azerbaijani text (%(n)s).",
        "В переводе «%(field)s» не может быть больше строк, чем в азербайджанском тексте (%(n)s).",
        "«%(field)s» çevirisinde satır sayı Azerbaycanca metindekinden (%(n)s) fazla olamaz.",
        "Die Übersetzung «%(field)s» darf nicht mehr Zeilen haben als der aserbaidschanische Text (%(n)s).",
    ),
    ("django", _B, "Variantlar"): ("Options", "Варианты", "Seçenekler", "Optionen"),
    ("django", _B, "Meyarlar"): ("Criteria", "Критерии", "Ölçütler", "Kriterien"),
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
