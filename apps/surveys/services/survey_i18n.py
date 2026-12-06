"""Çoxdilli sorğu (sahib 2026-12-07): «eyni sualları bir neçə dildə yaradaq; səhifənin dili en-dirsə
sorğu en-cə görünsün».

Müqavilə:

* **az əsas dildir** — həmişə var, struktur (sual, seçim/meyar açarları) yalnız az mətnlə qurulur.
  Əlavə dillər ``Survey.languages``-dədir (``SURVEY_EXTRA_LANGUAGES`` alt-çoxluğu).
* Tərcümələr ayrıca JSON-dadır (``Survey/SurveyPage/SurveyQuestion.translations``); seçim və meyar
  tərcümələri az AÇARLARINA bağlanır — respondent hansı dildə görsə də cavab eyni açara yazılır,
  nəticə / bölgü / XLSX hesabatı dəyişmir və az mətnlə qalır. Sual: ``text``, ``help``,
  ``choices`` / ``rows`` (``{key: label}``), ``labels`` (Likert 1–5), ``anchors`` (NPS 0 / 10).
* Göstəriş: respondentin aktiv dili (``get_language()``) sorğunun dillərindəndirsə tərcümə, yoxdursa
  (və ya tərcümə sahəsi boşdursa) az mətn (``display_text`` — defolt dəstin kataloq tərcüməsi qalır).
  Şkala etiketi: tərcümə → az xüsusi etiket → standart etiket (kataloqdan, aktiv dildə).
* Tərcümə STRUKTUR DEYİL: dərc olunmuş / cavab gəlmiş (kilidli) sorğuda da düzəldilə bilər.
* Qurucu forması (sahib 2026-12-07, 2-ci dövrə): hər dil ayrıca açılıb-bağlanan paneldir, hər sahə
  «az mənbə | tərcümə» cütüdür; sahə adları ``tr_<dil>_<sahə>`` (``choice_<açar>``, ``row_<açar>``,
  ``label_<i>``, ``anchor_<i>``). Formada OLMAYAN sahə köhnə tərcüməni saxlayır.
"""

from __future__ import annotations

from django.conf import settings
from django.utils import translation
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
from ..defaults import LIKERT_LABELS
from .survey_builder import BuilderError

_CTX = "surveys.builder"
PAGE_DESCRIPTION_MAX_LENGTH = 1000
SCALE_LABEL_MAX_LENGTH = 80
_ANCHOR_DEFAULTS = ("Ən aşağı", "Ən yüksək")  # ``surveys.respond`` konteksti (views/respond.py)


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


def _options(question) -> dict:
    return question.options if isinstance(question.options, dict) else {}


def _nth(values, index) -> str:
    return values[index] if isinstance(values, list) and index < len(values) and values[index] else ""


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


def scale_labels(question, lang) -> list:
    """Likert 1–5 etiketləri: tərcümə → az xüsusi etiket → standart (aktiv dildə, kataloqdan)."""
    tr = _bucket(question.translations, lang).get("labels") if lang else None
    custom = _options(question).get("labels")
    return [
        _nth(tr, index) or _nth(custom, index) or pgettext("surveys.scale", label)
        for index, (_score, label) in enumerate(LIKERT_LABELS)
    ]


def nps_anchors(question, lang) -> list:
    tr = _bucket(question.translations, lang).get("anchors") if lang else None
    custom = _options(question).get("anchors")
    return [
        _nth(tr, index) or _nth(custom, index) or pgettext("surveys.respond", default)
        for index, default in enumerate(_ANCHOR_DEFAULTS)
    ]


def question_text(question, lang) -> dict:
    """``{"text", "help", "choices": {key: label}, "rows": {key: label}}`` — boş tərcümə az-a düşür."""
    options = _options(question)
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


def _keyed(data, lang, prefix, items, old) -> dict:
    """Seçim / meyar tərcüməsi: hər az açarı üçün ``tr_<dil>_<prefix>_<açar>``; formada yoxdursa köhnəsi."""
    old = old if isinstance(old, dict) else {}
    result = {}
    for item in items or []:
        key = item.get("key") if isinstance(item, dict) else None
        if not key:
            continue
        name = f"tr_{lang}_{prefix}_{key}"
        value = _clip(data.get(name), OPTION_MAX_LENGTH, pgettext(_CTX, "Variantlar")) if name in data else old.get(key)
        if value:
            result[key] = value
    return result


def _listed(data, lang, prefix, count, old) -> list:
    values = []
    for index in range(count):
        name = f"tr_{lang}_{prefix}_{index}"
        value = data.get(name) if name in data else _nth(old, index)
        values.append(_clip(value, SCALE_LABEL_MAX_LENGTH, pgettext(_CTX, "Etiket")))
    return values if any(values) else []


def clean_question(data, current, languages, kind, options) -> dict:
    """Sualın tərcümələri (bax modul sənədi). Seçim / meyar tərcüməsi ``options``-un YENİ halına bağlanır."""
    result = current if isinstance(current, dict) else {}
    options = options if isinstance(options, dict) else {}
    for lang in clean_languages(languages):
        if f"tr_{lang}_text" not in data:
            continue
        old = _bucket(result, lang)
        values = {
            "text": _clip(data.get(f"tr_{lang}_text"), QUESTION_TEXT_MAX_LENGTH, pgettext(_CTX, "Sual")),
            "help": _clip(data.get(f"tr_{lang}_help"), HELP_TEXT_MAX_LENGTH, pgettext(_CTX, "İzah")),
            "choices": _keyed(data, lang, "choice", options.get("choices"), old.get("choices")),
            "rows": _keyed(data, lang, "row", options.get("rows"), old.get("rows")),
            "labels": _listed(data, lang, "label", 5, old.get("labels")) if kind == QuestionKind.LIKERT5 else [],
            "anchors": _listed(data, lang, "anchor", 2, old.get("anchors")) if kind == QuestionKind.NPS else [],
        }
        result = _merge(result, lang, values)
    return result


def prune_question(translations, options, kind=None) -> dict:
    """Növ / seçim dəyişəndə artıq olmayan açarların (və növə aid olmayan etiketlərin) tərcümələrini at."""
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
        if kind is not None and kind != QuestionKind.LIKERT5:
            clean.pop("labels", None)
        if kind is not None and kind != QuestionKind.NPS:
            clean.pop("anchors", None)
        if clean:
            result[lang] = clean
    return result


# ── Qurucu: redaktor konteksti (dil panelləri) ──────────────────────────────


def _item(
    scope,
    lang,
    name,
    label,
    source,
    value,
    *,
    placeholder="",
    multiline=False,
    maxlength=OPTION_MAX_LENGTH,
    required=None,
):
    """Bir «az mənbə | tərcümə» cütü. ``required`` — sayğaca düşür (defolt: az mənbəsi varsa)."""
    return {
        "required": bool(source) if required is None else bool(required),
        "id": f"svt-{scope}-{lang}-{name}",
        "name": f"tr_{lang}_{name}",
        "label": label,
        "source": source,
        "value": value or "",
        "placeholder": placeholder or source,
        "multiline": multiline,
        "maxlength": maxlength,
    }


def _panel(code, groups) -> dict:
    # Az mənbəsi boş olan (məs. izahsız sual) və standart şkala etiketi (kataloqdan özü tərcümə olunur)
    # saya düşmür — tərcüməsi tələb olunmur.
    items = [item for group in groups for item in group["items"] if item["required"] or item["value"]]
    filled = sum(1 for item in items if item["value"])
    return {
        "code": code,
        "label": language_label(code),
        "groups": groups,
        "filled": filled,
        "total": len(items),
        "state": "done" if items and filled == len(items) else ("partial" if filled else "empty"),
    }


def _meta_groups(code, obj, bucket, description_limit) -> list:
    return [
        {
            "title": pgettext(_CTX, "Ad"),
            "kinds": "",
            "items": [_item(obj.pk, code, "title", "", obj.title, bucket.get("title"), maxlength=TITLE_MAX_LENGTH)],
        },
        {
            "title": pgettext(_CTX, "İzah"),
            "kinds": "",
            "items": [
                _item(
                    obj.pk,
                    code,
                    "description",
                    "",
                    obj.description,
                    bucket.get("description"),
                    multiline=True,
                    maxlength=description_limit,
                )
            ],
        },
    ]


def settings_rows(survey) -> list:
    """«Ayarlar»: hər əlavə dil — seçilib, ad/təsvir paneli (az mənbə | tərcümə)."""
    chosen = survey_languages(survey)
    rows = []
    for code in SURVEY_EXTRA_LANGUAGES:
        bucket = _bucket(survey.translations, code)
        panel = _panel(code, _meta_groups(code, survey, bucket, DESCRIPTION_MAX_LENGTH))
        rows.append({**panel, "checked": code in chosen})
    return rows


def page_rows(page, languages) -> list:
    rows = []
    for code in clean_languages(languages):
        bucket = _bucket(page.translations, code)
        rows.append(_panel(code, _meta_groups(code, page, bucket, PAGE_DESCRIPTION_MAX_LENGTH)))
    return rows


def _scale_texts(custom, context, defaults, code) -> tuple:
    """Şkala etiketi: ``(az mənbə, hədəf dildə respondentin görəcəyi)`` — xüsusi az etiket və ya standart."""

    def texts(lang):
        with translation.override(lang):
            return [_nth(custom, index) or pgettext(context, label) for index, label in enumerate(defaults)]

    return texts("az"), texts(code)


def _question_groups(question, code, bucket) -> list:
    options = _options(question)
    qid = question.pk
    groups = [
        {
            "title": pgettext(_CTX, "Sual"),
            "kinds": "",
            "items": [
                _item(
                    qid,
                    code,
                    "text",
                    "",
                    question.text,
                    bucket.get("text"),
                    multiline=True,
                    maxlength=QUESTION_TEXT_MAX_LENGTH,
                )
            ],
        },
        {
            "title": pgettext(_CTX, "İzah"),
            "kinds": "",
            "items": [
                _item(qid, code, "help", "", question.help_text, bucket.get("help"), maxlength=HELP_TEXT_MAX_LENGTH)
            ],
        },
    ]
    for name, prefix, kinds, title in (
        ("choices", "choice", "single multi", pgettext(_CTX, "Variantlar")),
        ("rows", "row", "matrix", pgettext(_CTX, "Meyarlar")),
    ):
        mapped = bucket.get(name) if isinstance(bucket.get(name), dict) else {}
        items = [
            _item(qid, code, f"{prefix}_{entry['key']}", str(index), entry.get("label", ""), mapped.get(entry["key"]))
            for index, entry in enumerate(options.get(name) or [], start=1)
            if isinstance(entry, dict) and entry.get("key")
        ]
        if items:
            groups.append({"title": title, "kinds": kinds, "items": items})
    if question.kind == QuestionKind.LIKERT5:
        defaults = [label for _score, label in LIKERT_LABELS]
        az, shown = _scale_texts(options.get("labels"), "surveys.scale", defaults, code)
        groups.append(
            {
                "title": pgettext(_CTX, "Şkala etiketləri"),
                "kinds": "likert5",
                "items": [
                    _item(
                        qid,
                        code,
                        f"label_{index}",
                        str(index + 1),
                        az[index],
                        _nth(bucket.get("labels"), index),
                        placeholder=shown[index],
                        maxlength=SCALE_LABEL_MAX_LENGTH,
                        required=_nth(options.get("labels"), index),
                    )
                    for index in range(5)
                ],
            }
        )
    if question.kind == QuestionKind.NPS:
        az, shown = _scale_texts(options.get("anchors"), "surveys.respond", _ANCHOR_DEFAULTS, code)
        groups.append(
            {
                "title": pgettext(_CTX, "Şkalanın uc etiketləri"),
                "kinds": "nps",
                "items": [
                    _item(
                        qid,
                        code,
                        f"anchor_{index}",
                        ("0", "10")[index],
                        az[index],
                        _nth(bucket.get("anchors"), index),
                        placeholder=shown[index],
                        maxlength=SCALE_LABEL_MAX_LENGTH,
                        required=_nth(options.get("anchors"), index),
                    )
                    for index in range(2)
                ],
            }
        )
    return groups


def question_rows(question, languages) -> list:
    return [
        _panel(code, _question_groups(question, code, _bucket(question.translations, code)))
        for code in clean_languages(languages)
    ]
