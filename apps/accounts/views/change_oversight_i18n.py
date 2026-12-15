"""«Dəyişikliklərə nəzarət» — ətraflı izah modalının JS mətnləri (sahib 2026-12-15).

Xarici JS Django şablonundan keçmir: mətnlər burada ``pgettext`` ilə tərcümə olunur və şablona ``json_script``
bloku kimi qoyulur (``change_oversight.js`` oxuyur). Yer tutucular ``{name}`` formasındadır — JS doldurur.
"""

from __future__ import annotations

from django.utils.translation import pgettext

CTX = "accounts.change_oversight"


def detail_i18n() -> dict:
    return {
        "loading": pgettext(CTX, "Dəyişikliklər yüklənir…"),
        "error": pgettext(CTX, "Məlumat yüklənmədi. Yenidən cəhd edin."),
        "empty": pgettext(CTX, "Bu sətrə uyğun xana tapılmadı."),
        "summary": pgettext(CTX, "Cəmi {total} xana · {journals} jurnal"),
        "truncated": pgettext(
            CTX,
            "Hər jurnaldan ilk xanalar göstərilir: {shown} / {total}. Qalanına jurnalın «Dəyişiklik tarixçəsi»ndə baxın.",
        ),
        "journal_count": pgettext(CTX, "{shown} / {total} xana"),
        "real_actor": pgettext(CTX, "Əslində:"),
        "col_time": pgettext(CTX, "Vaxt"),
        "col_student": pgettext(CTX, "Tələbə"),
        "col_item": pgettext(CTX, "Dərs / sütun"),
        "col_change": pgettext(CTX, "Əvvəl → sonra"),
        "col_note": pgettext(CTX, "Qeyd"),
    }


__all__ = ["detail_i18n"]
