"""«Niyə burada» — hər kateqoriya üçün sətrin ÖZ rəqəmləri ilə bir cümləlik izah.

Sahib (2026-12-22): «problemin nə olduğu aydın deyil». Kateqoriya adı («Bal
diapazondan kənardır») yalnız növü deyir; operatora isə konkret sual lazımdır:
«Köhnə sistemdə imtahan balı 17, indi 8 — fərqlidir».

⚠️ Bu modul QƏRAR VERMİR və kateqoriya HESABLAMIR — sətrin hansı kateqoriyada
olduğu bazadakı şərtlərdən gəlir (``legacy_grade_review_rows``). Burada yalnız
artıq uyğun gəlmiş kateqoriya üçün mətn qurulur; rəqəm tapılmasa ümumi izaha
(``CategorySpec.hint``) qayıdılır — heç vaxt boş və ya yanlış cümlə olmur.
Mətnlərdə texniki termin yoxdur (sahib qaydası).
"""

from __future__ import annotations

from decimal import Decimal, InvalidOperation

from django.utils.translation import pgettext

from .models import LegacyGradeMappingStatus

#: Xam bal sahələri: (sütun, mətn snapshot-u) — cümlədə hansı balın problemli olduğunu adlandırmaq üçün.
_FIELDS = (
    ("entry_score", "entry_score_text"),
    ("exam_score", "exam_score_text"),
    ("resit_score", "resit_score_text"),
    ("final_score", "final_score_text"),
)
_COMPONENT_MAX = Decimal("50")
_HARD_MAX = Decimal("100")


def _field_label(field: str) -> str:
    labels = {
        "entry_score": pgettext("registrar.legacy_grade_review", "giriş balı"),
        "exam_score": pgettext("registrar.legacy_grade_review", "imtahan balı"),
        "resit_score": pgettext("registrar.legacy_grade_review", "təkrar imtahan balı"),
        "final_score": pgettext("registrar.legacy_grade_review", "yekun bal"),
    }
    return labels[field]


def plain_number(value) -> str:
    """``Decimal('8.00')`` → ``"8"``, ``Decimal('8.50')`` → ``"8.5"`` (yalnız göstəriş üçün)."""
    if value is None or value == "":
        return ""
    try:
        number = Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError):
        return str(value)
    text = format(number, "f")
    return text.rstrip("0").rstrip(".") if "." in text else text


def _shown(fact, field, text_field) -> str:
    """Mənbənin öz mətni (clamp/round yoxdur); yoxdursa sütun dəyəri."""
    return getattr(fact, text_field, "") or plain_number(getattr(fact, field, None))


def _live_mismatch(fact):
    old = getattr(fact, "exam_score", None)
    live = getattr(fact, "live_exam_score", None)
    if old is None or live is None:
        return ""
    values = {"old": _shown(fact, "exam_score", "exam_score_text"), "live": plain_number(live)}
    if Decimal(old) != Decimal(live):
        return (
            pgettext(
                "registrar.legacy_grade_review",
                "Köhnə sistemdə imtahan balı %(old)s, indiki sistemdə %(live)s — fərqlidir.",
            )
            % values
        )
    # «Yapışqan» hal: fərq baxış zamanı düzəldilib, sətir öz kateqoriyasında qalıb.
    return (
        pgettext(
            "registrar.legacy_grade_review",
            "Köhnə və indiki sistemdə imtahan balı fərqli idi; baxış zamanı uyğunlaşdırılıb (indi %(live)s).",
        )
        % values
    )


def _first_over(fact, *, hard_only):
    """İlk problemli bal: əvvəl 0–100 sərhədini aşan, sonra (komponent üçün) 50-ni aşan."""
    for field, text_field in _FIELDS:
        value = getattr(fact, field, None)
        if value is not None and (value < 0 or value > _HARD_MAX):
            return field, _shown(fact, field, text_field), "0–100"
    if hard_only:
        return None
    for field, text_field in _FIELDS[:3]:
        value = getattr(fact, field, None)
        if value is not None and value > _COMPONENT_MAX:
            return field, _shown(fact, field, text_field), "0–50"
    return None


def _out_of_range(fact):
    found = _first_over(fact, hard_only=False)
    if found is None:
        return ""
    field, value, bounds = found
    return pgettext(
        "registrar.legacy_grade_review",
        "Köhnə sistemdə %(what)s %(value)s — icazə verilən %(bounds)s aralığından kənardır.",
    ) % {"what": _field_label(field), "value": value, "bounds": bounds}


def _scale_unknown(fact):
    for field, text_field in _FIELDS[:3]:
        value = getattr(fact, field, None)
        if value is not None and value > _COMPONENT_MAX:
            return pgettext(
                "registrar.legacy_grade_review",
                "Köhnə sistemdə %(what)s %(value)s — 50-dən yüksəkdir, amma bu fənnin 100 ballıq "
                "şkalada olub-olmadığı bilinmir.",
            ) % {"what": _field_label(field), "value": _shown(fact, field, text_field)}
    return ""


def _status_sentence(code):
    sentences = {
        LegacyGradeMappingStatus.CONFLICT: pgettext(
            "registrar.legacy_grade_review",
            "Köhnə sistemdə bu xana üçün bir-birinə zidd bir neçə dəyər var — kağız jurnalla tutuşdurun.",
        ),
        LegacyGradeMappingStatus.UNRESOLVED: pgettext(
            "registrar.legacy_grade_review",
            "Köhnə sətir heç bir indiki tələbə qeydiyyatına bağlanmayıb — indiki ballara təsir etmir.",
        ),
        LegacyGradeMappingStatus.GROUP_MISMATCH: pgettext(
            "registrar.legacy_grade_review",
            "Tələbənin köhnə jurnaldakı qrupu indiki qrupu ilə üst-üstə düşmür — indiki ballara təsir etmir.",
        ),
    }
    return sentences.get(code, "")


def explain(fact, spec) -> str:
    """Bir kateqoriya üçün sətrin öz rəqəmləri ilə izah; alınmasa kateqoriyanın ümumi izahı."""
    from .legacy_grade_review import (
        CATEGORY_LIVE_MISMATCH,
        CATEGORY_OUT_OF_RANGE,
        CATEGORY_SCALE_UNKNOWN,
    )

    builders = {
        CATEGORY_LIVE_MISMATCH: _live_mismatch,
        CATEGORY_OUT_OF_RANGE: _out_of_range,
        CATEGORY_SCALE_UNKNOWN: _scale_unknown,
    }
    builder = builders.get(spec.code)
    sentence = builder(fact) if builder else _status_sentence(spec.code)
    return sentence or str(spec.hint)


__all__ = ["explain", "plain_number"]
