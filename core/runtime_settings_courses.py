"""«Kurslar» — «Sistem tənzimləmələri» qrupu: kurslarda sertifikat verilməsi (sahib 2026-12-09).

Sahib: «Kurslarımda sertifikat verilməsini dayandır. Sistem tənzimləmələrindən idarə olunsun. İndi söndür. Mövcud
olanlardan da götür». Açar söndürüləndə yeni sertifikat verilmir, «Sertifikat proqramına qoşul» və kurs
kartlarındakı / paneldəki bütün sertifikat elementləri hamıdan gizlənir; kursların sertifikat ayarları və artıq
verilmiş sertifikatlar SİLİNMİR (yandıranda hər şey geri qayıdır). Publik QR yoxlama səhifəsi işləməyə davam edir.

Oxu nöqtəsi YALNIZ :func:`apps.courses.certificates.switch.certificates_enabled` — çağıranlar açarı birbaşa oxumur.
Defolt ``settings.COURSE_CERTIFICATES_ENABLED`` (yoxdursa yanılı) — testlər runtime settings sönülü işləyir və
əvvəlki davranışı görür; prod-da ``accounts`` miqrasiyası söndürülmüş sətri yazır.
``Spec`` sinfi IMPORT EDİLMİR (dövri import olmasın) — ``runtime_settings`` onu :func:`register`-ə ötürür.
"""

from __future__ import annotations

from django.conf import settings
from django.utils.translation import pgettext_lazy

_CTX = "core.runtime_settings"

GROUP = ("courses", pgettext_lazy(_CTX, "Kurslar"))

KEY_CERTIFICATES_ENABLED = "courses.certificates_enabled"


def default_certificates_enabled() -> bool:
    return bool(getattr(settings, "COURSE_CERTIFICATES_ENABLED", True))


def build_specs(spec_cls) -> tuple:
    return (
        spec_cls(
            KEY_CERTIFICATES_ENABLED, GROUP[0], "bool", default_certificates_enabled,
            pgettext_lazy(_CTX, "Kurslarda sertifikat verilməsi"),
            pgettext_lazy(
                _CTX,
                "Söndürüləndə kurslarda yeni sertifikat verilmir, «Sertifikat proqramına qoşul» düyməsi, kurs "
                "kartlarındakı sertifikat nişanları, kursun «Sertifikat» tabı və «Sertifikatlarım» hamıdan gizlənir. "
                "Kursların sertifikat ayarları və verilmiş sertifikatlar silinmir — yandıranda geri qayıdır. Verilmiş "
                "sertifikatın QR yoxlama səhifəsi həmişə işləyir.",
            ),
        ),
    )  # fmt: skip


def register(groups: tuple, specs: dict, spec_cls) -> tuple:
    """``runtime_settings``-ə qrup və açarı əlavə edir; yeni ``GROUPS``-u qaytarır (idempotent)."""
    specs.update({spec.key: spec for spec in build_specs(spec_cls)})
    if any(code == GROUP[0] for code, _label in groups):
        return groups
    return groups + (GROUP,)


__all__ = ["GROUP", "KEY_CERTIFICATES_ENABLED", "build_specs", "default_certificates_enabled", "register"]
