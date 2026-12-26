"""Yüklənmiş PDF-dəki elektron möhürün publik nəticəsi (``digital_signatures.inspect_pdf`` üzərində).

Fayl yaddaşdadır və yalnız ``upload.compare`` onu PDF kimi qəbul edəndən sonra oxunur (ölçü həddi, magic bytes).
Möhürləmə söndürülübsə və ya təşkilatın imza mərkəzi yoxdursa fayl ÜMUMİYYƏTLƏ açılmır.
Səhifəyə yad faylın mətni ÇIXARILMIR: imzalayanın adı yalnız BİZİM bazadakı sertifikatdan gəlir.
"""

from __future__ import annotations

import datetime as dt
from dataclasses import dataclass

from django.conf import settings
from django.utils.translation import pgettext_lazy

from apps.digital_signatures.public import Pool, Verdict, has_certificate_centre, inspect_pdf

from . import upload

_CTX = "verification.public"
_INSPECTED = frozenset({upload.RESULT_MATCH, upload.RESULT_MISMATCH})

#: nəticə → (görünüş tonu, başlıq, izah)
_TEXTS = {
    Verdict.VALID: (
        "ok",
        pgettext_lazy(_CTX, "Universitetin elektron möhürü həqiqidir"),
        pgettext_lazy(_CTX, "Fayl möhürləndikdən sonra dəyişdirilməyib."),
    ),
    Verdict.MODIFIED: (
        "bad",
        pgettext_lazy(_CTX, "Fayl möhürləndikdən sonra dəyişdirilib"),
        pgettext_lazy(_CTX, "Bu nüsxəyə etibar etməyin."),
    ),
    Verdict.REVOKED: (
        "bad",
        pgettext_lazy(_CTX, "Fayldakı elektron möhür ləğv edilib"),
        pgettext_lazy(_CTX, "Sənədin yeni nüsxəsini universitetdən istəyin."),
    ),
    Verdict.EXPIRED: (
        "warn",
        pgettext_lazy(_CTX, "Möhürün tarixi onun qüvvədə olduğu müddətə uyğun gəlmir"),
        pgettext_lazy(_CTX, "Sənədin yeni nüsxəsini universitetdən istəyin."),
    ),
    Verdict.UNKNOWN_SIGNER: (
        "bad",
        pgettext_lazy(_CTX, "Faylda universitetə aid olmayan imza var"),
        pgettext_lazy(_CTX, "Bu imzanı universitet verməyib."),
    ),
    Verdict.NO_SIGNATURE: (
        "neutral",
        pgettext_lazy(_CTX, "Faylda elektron möhür yoxdur"),
        pgettext_lazy(_CTX, "Bu, sənədin saxta olduğunu bildirmir: həqiqiliyi yuxarıdakı müqayisə göstərir."),
    ),
    Verdict.UNREADABLE: (
        "neutral",
        pgettext_lazy(_CTX, "Fayldakı elektron möhürü yoxlamaq mümkün olmadı"),
        pgettext_lazy(_CTX, "Fayl zədələnmiş və ya parolla qorunmuş ola bilər."),
    ),
    Verdict.BUSY: (
        "neutral",
        pgettext_lazy(_CTX, "Elektron möhür hazırda yoxlanılmadı"),
        pgettext_lazy(_CTX, "Eyni anda çox sayda fayl yoxlanılır. Bir az sonra yenidən cəhd edin."),
    ),
}


@dataclass(frozen=True)
class SealCheck:
    verdict: str
    tone: str
    title: str
    detail: str
    #: Yalnız möhür həqiqidirsə — möhürdə yazılmış vaxt.
    sealed_at: dt.datetime | None = None
    #: Möhür həqiqidir, amma fayl BU kodla verilmiş sənəd deyil.
    other_document: bool = False


def check(uploaded, *, organization, compare_result: str) -> SealCheck | None:
    """``None`` — fayl yoxdur / PDF deyil / çox böyükdür (yoxlanacaq bir şey yoxdur) və ya
    universitet möhür işlətmir (yad fayl səbəbsiz açılmasın)."""
    if uploaded is None or compare_result not in _INSPECTED:
        return None
    if not getattr(settings, "ESD_PDF_SEAL_ENABLED", False) or not has_certificate_centre(organization):
        return None
    uploaded.seek(0)
    inspection = inspect_pdf(uploaded.read(), organization=organization, pool=Pool.PUBLIC)
    tone, title, detail = _TEXTS[inspection.verdict]
    other_document = inspection.is_valid and compare_result == upload.RESULT_MISMATCH
    return SealCheck(
        verdict=inspection.verdict.value,
        tone="warn" if other_document else tone,
        title=title,
        detail=detail,
        sealed_at=inspection.signatures[-1].claimed_time if inspection.is_valid else None,
        other_document=other_document,
    )


__all__ = ["SealCheck", "check"]
