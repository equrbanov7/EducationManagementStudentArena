"""Çoxdilli elan (sahib 2026-12-08: «elanı bir neçə dildə yükləmək mümkün olsun»).

Qayda (sorğu qurucusu ilə eyni — ``apps/surveys/services/survey_i18n``):

* az əsas dildir — elanın ``title`` / ``summary`` / ``body`` sahələri həmişə az-dır; axtarış, statistika, audit
  və menecer ekranları az mətnlə işləyir.
* ``languages`` — əlavə dillər (``EXTRA_LANGUAGES``); ``translations[<dil>]`` — həmin dilin mətnləri.
* İstifadəçi səthlərində (siyahı, detal, popup) səhifə dili elanın dillərindən biridirsə, DOLU tərcümə sahəsi
  az mətnin YERİNƏ göstərilir; boş sahə az mətnlə qalır (yarımçıq tərcümə boş görünmür).
"""

from __future__ import annotations

from django.utils import translation

from ..constants import EXTRA_LANGUAGES, TRANSLATED_FIELDS

#: Tərcümə sahələrinin uzunluq həddi (az sahələrinin həddi ilə eyni — ``constants``).
FIELD_LIMITS = {"title": 200, "summary": 300, "body": 20000}


def current_language() -> str:
    return (translation.get_language() or "az").split("-")[0].lower()


def clean_languages(values) -> list[str]:
    """Ağ siyahıdan keçən, təkrarsız, sabit sırada dillər."""
    chosen = {str(value).strip().lower() for value in values or []}
    return [code for code in EXTRA_LANGUAGES if code in chosen]


def clean_translations(languages, data) -> dict:
    """``{"en": {"title": …}}`` — yalnız seçilmiş dillər, yalnız tanınan sahələr, kəsilmiş və uzunluğu yoxlanmış."""
    result = {}
    source = data if isinstance(data, dict) else {}
    for code in languages:
        row = source.get(code) if isinstance(source.get(code), dict) else {}
        cleaned = {}
        for field in TRANSLATED_FIELDS:
            value = str(row.get(field) or "").strip()[: FIELD_LIMITS[field]]
            if value:
                cleaned[field] = value
        if cleaned:
            result[code] = cleaned
    return result


def localize(row, language: str | None = None) -> None:
    """Göstəriş üçün mətnləri səhifə dilinə çevirir (yalnız yaddaşda — obyekt yadda SAXLANMIR).

    ``row.display_language`` — göstərilən dil (az və ya tərcümə dili), ``row.base_title`` — az başlıq.
    """
    language = language or current_language()
    row.display_language = "az"
    row.base_title = row.title
    if language == "az" or language not in (row.languages or []):
        return
    values = (row.translations or {}).get(language) or {}
    applied = False
    for field in TRANSLATED_FIELDS:
        text = values.get(field)
        if text:
            setattr(row, field, text)
            applied = True
    if applied:
        row.display_language = language


def available_languages(row) -> list[str]:
    """Elanın oxuna biləcəyi dillər (az + tərcüməsi DOLU olan əlavə dillər)."""
    filled = [code for code in (row.languages or []) if (row.translations or {}).get(code, {}).get("title")]
    return ["az", *filled]


__all__ = ["available_languages", "clean_languages", "clean_translations", "current_language", "localize"]
