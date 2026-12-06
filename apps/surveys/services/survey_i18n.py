"""Çoxdilli sorğu (sahib 2026-12-07): «eyni sualları bir neçə dildə yaradaq; səhifənin dili en-dirsə
sorğu en-cə görünsün».

Müqavilə:

* **az əsas dildir** — həmişə var, struktur (sual, seçim/meyar açarları) yalnız az mətnlə qurulur.
  Əlavə dillər ``Survey.languages``-dədir (``SURVEY_EXTRA_LANGUAGES`` alt-çoxluğu).
* Tərcümələr ayrıca JSON-dadır (``Survey/SurveyPage/SurveyQuestion.translations``); seçim və meyar
  tərcümələri az AÇARLARINA bağlanır — respondent hansı dildə görsə də cavab eyni açara yazılır,
  nəticə / bölgü / XLSX hesabatı dəyişmir və az mətnlə qalır.
* Göstəriş: respondentin aktiv dili (``get_language()``) sorğunun dillərindəndirsə tərcümə, yoxdursa
  (və ya tərcümə sahəsi boşdursa) az mətn (``display_text`` — defolt dəstin kataloq tərcüməsi qalır).
* Tərcümə STRUKTUR DEYİL: dərc olunmuş / cavab gəlmiş (kilidli) sorğuda da düzəldilə bilər.
"""

from __future__ import annotations

from django.conf import settings
from django.utils.translation import get_language, pgettext

from ..constants import (
    DESCRIPTION_MAX_LENGTH,
    HELP_TEXT_MAX_LENGTH,
    OPTION_MAX_LENGTH,
    QUESTION_TEXT_MAX_LENGTH,
    SURVEY_EXTRA_LANGUAGES,
    TITLE_MAX_LENGTH,
    QuestionKind,
)
from .survey_builder import BuilderError

_CTX = "surveys.builder"
PAGE_DESCRIPTION_MAX_LENGTH = 1000


# ── Dil seçimi ──────────────────────────────────────────────────────────────


def clean_languages(raw) -> list:
    """Əlavə dillər — tanınan, təkrarsız, sabit sırada (az burada saxlanılmır, həmişə var)."""
    picked = {str(item or "").strip().lower() for item in (raw or [])}
    return [code for code in SURVEY_EXTRA_LANGUAGES if code in picked]


def survey_languages(survey) -> list:
    return clean_languages(getattr(survey, "languages", None) if survey is not None else None)


def active_language() -> str:
    return (get_language() or "").split("-")[0].lower()


def respond_language(languages) -> str:
    """Respondentin dili sorğunun əlavə dillərindəndirsə həmin kod, əks halda ``""`` (az)."""
    lang = active_language()
    return lang if lang in clean_languages(languages) else ""


def language_label(code) -> str:
    """Dilin ÖZ adı (``settings.LANGUAGES`` — giriş səhifəsinin seçicisi kimi)."""
    return str(dict(settings.LANGUAGES).get(code, code))


def _bucket(translations, lang) -> dict:
    value = (translations or {}).get(lang) if isinstance(translations, dict) else None
    return value if isinstance(value, dict) else {}


# ── Göstəriş (respondent) ───────────────────────────────────────────────────


def survey_text(survey, field) -> str:
    lang = respond_language(getattr(survey, "languages", None))
    value = _bucket(survey.translations, lang).get(field) if lang else ""
    return value or getattr(survey, field, "") or ""


def page_text(page, field, lang) -> str:
    if page is None:
        return ""
    value = _bucket(page.translations, lang).get(field) if lang else ""
    return value or getattr(page, field, "") or ""


def question_text(question, lang) -> dict:
    """``{"text", "help", "choices": {key: label}, "rows": {key: label}}`` — boş tərcümə az-a düşür."""
    options = question.options if isinstance(question.options, dict) else {}
    tr = _bucket(question.translations, lang) if lang else {}

    def labels(name):
        mapped = tr.get(name) if isinstance(tr.get(name), dict) else {}
        return {
            item.get("key"): (mapped.get(item.get("key")) or item.get("label", ""))
            for item in options.get(name) or []
            if isinstance(item, dict)
        }

    return {
        "text": tr.get("text") or question.display_text,
        "help": tr.get("help") or question.display_help_text,
        "choices": labels("choices"),
        "rows": labels("rows"),
    }


# ── Qurucu: təmizləmə ───────────────────────────────────────────────────────


def _clip(value, limit, label) -> str:
    value = (value or "").strip()
    if len(value) > limit:
        raise BuilderError(
            pgettext(_CTX, "«%(field)s» %(limit)s simvoldan uzun ola bilməz.") % {"field": label, "limit": limit}
        )
    return value


def _merge(current, lang, values) -> dict:
    """Bir dilin sahələrini yenilə; boş dəyərlər silinir (az-a düşür), boş dil açarı qalmır."""
    merged = {key: dict(bucket) for key, bucket in (current or {}).items() if isinstance(bucket, dict)}
    bucket = merged.get(lang, {})
    for key, value in values.items():
        if value:
            bucket[key] = value
        else:
            bucket.pop(key, None)
    if bucket:
        merged[lang] = bucket
    else:
        merged.pop(lang, None)
    return merged


def clean_meta(data, current, languages, *, description_limit=DESCRIPTION_MAX_LENGTH) -> dict:
    """Sorğu / bölmə adı + təsviri: ``tr_<dil>_title`` / ``tr_<dil>_description`` sahələri.

    Formada OLMAYAN dilin mövcud tərcüməsi toxunulmaz qalır (köhnə forma tərcüməni silmir).
    """
    result = current if isinstance(current, dict) else {}
    for lang in clean_languages(languages):
        if f"tr_{lang}_title" not in data and f"tr_{lang}_description" not in data:
            continue
        values = {
            "title": _clip(data.get(f"tr_{lang}_title"), TITLE_MAX_LENGTH, pgettext(_CTX, "Ad")),
            "description": _clip(data.get(f"tr_{lang}_description"), description_limit, pgettext(_CTX, "İzah")),
        }
        result = _merge(result, lang, values)
    return result


def _lines(raw, items, label) -> dict:
    """Hər sətir az siyahısının eyni mövqeyindəki açarın tərcüməsidir; boş sətir — az mətn."""
    lines = [line.strip() for line in str(raw or "").splitlines()]
    while lines and not lines[-1]:
        lines.pop()
    if len(lines) > len(items):
        raise BuilderError(
            pgettext(_CTX, "«%(field)s» tərcüməsində sətir sayı az mətndəkindən (%(n)s) çox ola bilməz.")
            % {"field": label, "n": len(items)}
        )
    if any(len(line) > OPTION_MAX_LENGTH for line in lines):
        raise BuilderError(pgettext(_CTX, "Seçim %(n)s simvoldan uzun ola bilməz.") % {"n": OPTION_MAX_LENGTH})
    return {item["key"]: line for item, line in zip(items, lines, strict=False) if line and item.get("key")}


def clean_question(data, current, languages, kind, options) -> dict:
    """Sualın tərcümələri: ``tr_<dil>_text``, ``tr_<dil>_help``, ``tr_<dil>_choices``, ``tr_<dil>_rows``.

    Seçim / meyar tərcüməsi az açarlarına (``options``-un YENİ halına) bağlanır.
    """
    result = current if isinstance(current, dict) else {}
    options = options if isinstance(options, dict) else {}
    for lang in clean_languages(languages):
        if f"tr_{lang}_text" not in data:
            continue
        values = {
            "text": _clip(data.get(f"tr_{lang}_text"), QUESTION_TEXT_MAX_LENGTH, pgettext(_CTX, "Sual")),
            "help": _clip(data.get(f"tr_{lang}_help"), HELP_TEXT_MAX_LENGTH, pgettext(_CTX, "İzah")),
            "choices": {},
            "rows": {},
        }
        if kind in (QuestionKind.SINGLE, QuestionKind.MULTI):
            values["choices"] = _lines(
                data.get(f"tr_{lang}_choices"), options.get("choices") or [], pgettext(_CTX, "Variantlar")
            )
        elif kind == QuestionKind.MATRIX:
            values["rows"] = _lines(data.get(f"tr_{lang}_rows"), options.get("rows") or [], pgettext(_CTX, "Meyarlar"))
        result = _merge(result, lang, values)
    return result


def prune_question(translations, options) -> dict:
    """Növ / seçim dəyişəndə artıq olmayan açarların tərcümələrini at."""
    if not isinstance(translations, dict):
        return {}
    options = options if isinstance(options, dict) else {}
    keys = {name: {item.get("key") for item in options.get(name) or []} for name in ("choices", "rows")}
    result = {}
    for lang, bucket in translations.items():
        if not isinstance(bucket, dict):
            continue
        clean = dict(bucket)
        for name, allowed in keys.items():
            mapped = {key: label for key, label in (clean.get(name) or {}).items() if key in allowed}
            if mapped:
                clean[name] = mapped
            else:
                clean.pop(name, None)
        if clean:
            result[lang] = clean
    return result


# ── Qurucu: redaktor konteksti ──────────────────────────────────────────────


def settings_rows(survey) -> list:
    """«Ayarlar»: hər əlavə dil — seçilib, ad/təsvir tərcüməsi (az mətn placeholder kimi)."""
    chosen = survey_languages(survey)
    return [
        {
            "code": code,
            "label": language_label(code),
            "checked": code in chosen,
            "title": _bucket(survey.translations, code).get("title", ""),
            "description": _bucket(survey.translations, code).get("description", ""),
        }
        for code in SURVEY_EXTRA_LANGUAGES
    ]


def page_rows(page, languages) -> list:
    return [
        {
            "code": code,
            "label": language_label(code),
            "title": _bucket(page.translations, code).get("title", ""),
            "description": _bucket(page.translations, code).get("description", ""),
        }
        for code in clean_languages(languages)
    ]


def question_rows(question, languages) -> list:
    options = question.options if isinstance(question.options, dict) else {}

    def lines(bucket, name):
        mapped = bucket.get(name) if isinstance(bucket.get(name), dict) else {}
        return "\n".join(mapped.get(item.get("key"), "") for item in options.get(name) or []).rstrip("\n")

    rows = []
    for code in clean_languages(languages):
        bucket = _bucket(question.translations, code)
        rows.append(
            {
                "code": code,
                "label": language_label(code),
                "text": bucket.get("text", ""),
                "help": bucket.get("help", ""),
                "choices_text": lines(bucket, "choices"),
                "rows_text": lines(bucket, "rows"),
                "filled": bool(bucket.get("text")),
            }
        )
    return rows
