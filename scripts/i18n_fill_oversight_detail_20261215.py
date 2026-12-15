#!/usr/bin/env python3
"""EMSArena i18n — «Dəyişikliklərə nəzarət»: sətrin ətraflı izahı modalı (sahib, 2026-12-15: «üzərinə klik edəndə
modal açılsın, izah kimi — əvvəl belə idi, sonra belə oldu»).

Əlavə olunan mətnlər (`accounts.change_oversight`):
  * şablon — «Ətraflı bax» düyməsi, dialoq başlığı;
  * `apps/accounts/views/change_oversight_i18n.py` — JS mətnləri (`{name}` yer tutucuları JS-də doldurulur);
  * `apps/registrar/oversight_cells.py` — rədd edilən cəhdin növ etiketi, «Akademik qeyd».

msgid AZ cümlədir → az msgstr = msgid. LOCALES-ə `de` daxildir.

⚠️ `makemessages` İŞLƏDİLMİR — skript yalnız çatışmayan blokları əlavə edir (mövcudluq `polib` ilə yoxlanır),
idempotentdir. Sonra: `python manage.py compilemessages -i .claude -i venv`.

İstifadə:  python scripts/i18n_fill_oversight_detail_20261215.py
"""

import os

import polib

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ["az", "en", "ru", "tr", "de"]

OVERSIGHT = "accounts.change_oversight"

# ctx → msgid → {lang: msgstr}. "az" verilməyibsə az msgstr = msgid (AZ cümlə).
ENTRIES = {
    OVERSIGHT: {
        "Ətraflı bax": {
            "en": "View details",
            "ru": "Подробнее",
            "tr": "Ayrıntılar",
            "de": "Details anzeigen",
        },
        "Dəyişikliklərin izahı": {
            "en": "Change details",
            "ru": "Подробности изменений",
            "tr": "Değişikliklerin ayrıntıları",
            "de": "Details der Änderungen",
        },
        "Dəyişikliklər yüklənir…": {
            "en": "Loading changes…",
            "ru": "Загрузка изменений…",
            "tr": "Değişiklikler yükleniyor…",
            "de": "Änderungen werden geladen…",
        },
        "Məlumat yüklənmədi. Yenidən cəhd edin.": {
            "en": "The data could not be loaded. Please try again.",
            "ru": "Не удалось загрузить данные. Попробуйте ещё раз.",
            "tr": "Veriler yüklenemedi. Lütfen tekrar deneyin.",
            "de": "Die Daten konnten nicht geladen werden. Bitte versuchen Sie es erneut.",
        },
        "Bu sətrə uyğun xana tapılmadı.": {
            "en": "No cells were found for this row.",
            "ru": "Для этой строки ячейки не найдены.",
            "tr": "Bu satır için hücre bulunamadı.",
            "de": "Für diese Zeile wurden keine Felder gefunden.",
        },
        "Cəmi {total} xana · {journals} jurnal": {
            "en": "{total} cells in total · {journals} journals",
            "ru": "Всего ячеек: {total} · журналов: {journals}",
            "tr": "Toplam {total} hücre · {journals} defter",
            "de": "Insgesamt {total} Felder · {journals} Journale",
        },
        (
            "Hər jurnaldan ilk xanalar göstərilir: {shown} / {total}. "
            "Qalanına jurnalın «Dəyişiklik tarixçəsi»ndə baxın."
        ): {
            "en": (
                "The first cells of each journal are shown: {shown} / {total}. "
                "See the rest in the journal's “Change history”."
            ),
            "ru": (
                "Показаны первые ячейки каждого журнала: {shown} / {total}. "
                "Остальные — в «Истории изменений» журнала."
            ),
            "tr": (
                "Her defterin ilk hücreleri gösteriliyor: {shown} / {total}. "
                "Kalanlar için defterin «Değişiklik geçmişi»ne bakın."
            ),
            "de": (
                "Angezeigt werden die ersten Felder jedes Journals: {shown} / {total}. "
                "Den Rest finden Sie im „Änderungsverlauf“ des Journals."
            ),
        },
        "{shown} / {total} xana": {
            "en": "{shown} / {total} cells",
            "ru": "{shown} / {total} ячеек",
            "tr": "{shown} / {total} hücre",
            "de": "{shown} / {total} Felder",
        },
        "Dərs / sütun": {
            "en": "Lesson / column",
            "ru": "Занятие / столбец",
            "tr": "Ders / sütun",
            "de": "Lehrveranstaltung / Spalte",
        },
        "Rədd edilən cəhd (xana kilidli)": {
            "en": "Rejected attempt (cell locked)",
            "ru": "Отклонённая попытка (ячейка заблокирована)",
            "tr": "Reddedilen deneme (hücre kilitli)",
            "de": "Abgelehnter Versuch (Feld gesperrt)",
        },
        "Akademik qeyd": {
            "en": "Academic record",
            "ru": "Академическая запись",
            "tr": "Akademik kayıt",
            "de": "Akademischer Datensatz",
        },
    },
}


def po_path(lang):
    return os.path.join(BASE, "locale", lang, "LC_MESSAGES", "django.po")


def esc(value):
    return value.replace("\\", "\\\\").replace('"', '\\"')


def fill(lang):
    path = po_path(lang)
    existing = {(entry.msgctxt or "", entry.msgid) for entry in polib.pofile(path) if not entry.obsolete}
    with open(path, encoding="utf-8") as handle:
        text = handle.read()

    blocks, added = [], 0
    for ctx, messages in ENTRIES.items():
        for msgid, translations in messages.items():
            if (ctx, msgid) in existing:
                continue
            if lang == "az":
                msgstr = translations.get("az", msgid)
            else:
                msgstr = translations.get(lang) or translations.get("az", msgid)
            blocks.append(f'msgctxt "{esc(ctx)}"\nmsgid "{esc(msgid)}"\nmsgstr "{esc(msgstr)}"\n')
            added += 1

    if blocks:
        text = text.rstrip("\n") + "\n\n" + "\n".join(blocks)
        with open(path, "w", encoding="utf-8") as handle:
            handle.write(text)
    print(f"{lang}: +{added} entry")


if __name__ == "__main__":
    for locale in LOCALES:
        fill(locale)
