"""Sertifikatın redaktə olunan mətnləri (sahib 2026-12-05: «sertifikatın üzərini yazmaq, redaktə etmək üçün yer
yoxdur — hazırla; WCU yaz»).

* Saxlanma: ``Organization.settings[SETTINGS_KEY]`` — yalnız DEFOLTDAN FƏRQLİ sahələr (miqrasiya lazım deyil).
* Redaktə: ``course_certificate.manage`` açarı olan əməkdaş (bu gün RİM) — ``template_views.certificate_texts``.
* Verilmə anında həll olunmuş mətnlər ``CourseCertificate.texts``-ə SNAPSHOT edilir: sonradan mətn dəyişəndə
  verilmiş sertifikatın HTML görünüşü və ehtiyat PDF-i (fayl itsə) möhürlənmiş nüsxə ilə eyni qalır.
* Sənəd həmişə dövlət dilindədir (``issue.DOCUMENT_LANGUAGE``) — defoltlar Azərbaycan dilində düz mətndir.

Mətndə yalnız iki yer tutucu var: ``{course}`` və ``{score}`` — başqa ``{…}`` olduğu kimi qalır (format injection yox).
"""

from __future__ import annotations

from dataclasses import dataclass

SETTINGS_KEY = "course_certificate_texts"
PLACEHOLDERS = ("{course}", "{score}")


@dataclass(frozen=True)
class Field:
    key: str
    default: str
    max_length: int
    multiline: bool = False


#: Sahələrin sırası redaktor formasının sırasıdır.
FIELDS: tuple[Field, ...] = (
    Field("brand", "WCU", 12),
    Field("org_line", "", 140),
    Field("title", "SERTİFİKAT", 40),
    Field("subtitle", "UĞURLU TAMAMLAMA HAQQINDA", 80),
    Field("lead", "Bu sertifikat təsdiq edir ki,", 120),
    Field(
        "body",
        "«{course}» kursunu uğurla başa vurmuş və yekun sertifikat imtahanından {score} nəticə göstərmişdir.",
        400,
        multiline=True,
    ),
    Field("credential_label", "İXTİSAS", 40),
    Field("date_label", "Verilmə tarixi", 60),
    Field("teacher_label", "Kurs müəllimi", 60),
    Field("signer_name", "WCU E-Universitet", 80),
    Field("signer_label", "Elektron möhürlə təsdiqlənib", 60),
    Field("seal_text", "TƏSDİQ", 16),
    Field("verify_label", "Həqiqiliyini yoxlayın", 60),
)
_BY_KEY = {field.key: field for field in FIELDS}
DEFAULTS = {field.key: field.default for field in FIELDS}


def _clean(field: Field, value) -> str:
    # Sertifikatda sətir sonu yoxdur — çox sətirli sahə də tək boşluqla birləşir.
    return " ".join(str(value or "").split())[: field.max_length].strip()


def overrides_for(organization) -> dict:
    """Təşkilatın saxlanmış (defoltdan fərqli) mətnləri — yalnız tanınan açarlar."""
    raw = (getattr(organization, "settings", None) or {}).get(SETTINGS_KEY) or {}
    if not isinstance(raw, dict):
        return {}
    return {key: _clean(_BY_KEY[key], value) for key, value in raw.items() if key in _BY_KEY}


def resolve(organization, *, snapshot: dict | None = None) -> dict:
    """Sertifikatda istifadə olunan tam mətn dəsti.

    ``snapshot`` (verilmiş sertifikatın ``texts``-i) varsa O əsasdır — təşkilatın sonrakı dəyişikliyi təsir etmir.
    Boş ``org_line`` təşkilatın adı ilə dolur.
    """
    texts = dict(DEFAULTS)
    if snapshot:
        texts.update({key: str(value) for key, value in snapshot.items() if key in _BY_KEY})
    else:
        texts.update({key: value for key, value in overrides_for(organization).items() if value})
    if not texts.get("org_line"):
        texts["org_line"] = getattr(organization, "name", "") or ""
    return texts


def fill_body(texts: dict, *, course: str, score: str) -> str:
    """``{course}`` / ``{score}`` yer tutucularını doldurur (``str.format`` YOX — istifadəçi mətnidir)."""
    return str(texts.get("body") or "").replace("{course}", course).replace("{score}", score)


def clean_submission(data) -> tuple[dict, dict]:
    """Forma → (``overrides``, ``errors``). Defolta bərabər / boş sahə saxlanmır (defolt işləyir)."""
    overrides, errors = {}, {}
    for field in FIELDS:
        raw = str(data.get(field.key, "") or "")
        if len(" ".join(raw.split())) > field.max_length:
            errors[field.key] = field.max_length
            continue
        value = _clean(field, raw)
        if value and value != field.default:
            overrides[field.key] = value
    return overrides, errors


def save_overrides(organization, overrides: dict) -> None:
    from apps.organizations.models import Organization

    with_lock = Organization.objects.select_for_update().only("pk", "settings").get(pk=organization.pk)
    settings = dict(with_lock.settings or {})
    if overrides:
        settings[SETTINGS_KEY] = overrides
    else:
        settings.pop(SETTINGS_KEY, None)
    Organization.objects.filter(pk=organization.pk).update(settings=settings)
    organization.settings = settings


__all__ = [
    "DEFAULTS",
    "FIELDS",
    "PLACEHOLDERS",
    "SETTINGS_KEY",
    "clean_submission",
    "fill_body",
    "overrides_for",
    "resolve",
    "save_overrides",
]
