"""«Xarici dildə işgüzar kommunikasiya» qiymətləndirmə profili — «Sistem tənzimləmələri» açarı (sahib 2026-11-22).

Sahib (RİM rəhbəri): «Dil fənlərində 10 bal sərbəst iş, 10 bal davamiyyət, 10 bal midterm; midterm üçün xana; final
70»; əlavə: «Praktiki məşğələ balını hesabla seminar kimi». 2026-12-25: səviyyəsi yazılmayan adlar 50 / 50-dir.
``academic.language_business_profile`` — bayraq, DEFOLT YANILI (``settings.ACADEMIC_LANGUAGE_BUSINESS_PROFILE``),
mövcud «academic» qrupunda. Söndürüləndə səviyyəli adlar adi səviyyə qaydası ilə (davamiyyət + praktiki məşğələ +
midterm, imtahan 70) hesablanır. Qayda: :mod:`core.language_business_rule`.

``Spec`` sinfi IMPORT EDİLMİR (dövri import olmasın) — ``runtime_settings`` onu :func:`register`-ə ötürür.
"""

from __future__ import annotations

from django.conf import settings
from django.utils.translation import pgettext_lazy

from core.language_business_rule import SETTING_KEY

_CTX = "core.runtime_settings"

GROUP_CODE = "academic"
KEY_LANGUAGE_BUSINESS_PROFILE = SETTING_KEY


def _default() -> bool:
    return bool(getattr(settings, "ACADEMIC_LANGUAGE_BUSINESS_PROFILE", True))


def build_specs(spec_cls) -> tuple:
    return (
        spec_cls(
            KEY_LANGUAGE_BUSINESS_PROFILE, GROUP_CODE, "bool", _default,
            pgettext_lazy(
                _CTX, "«Xarici dildə işgüzar kommunikasiya» (səviyyəli): davamiyyət 10 + praktiki məşğələ 10 + midterm 10"
            ),
            pgettext_lazy(
                _CTX,
                "Adında səviyyə (Beginner, Elementary, Pre-intermediate, Intermediate) yazılan «Xarici dildə işgüzar (və "
                "akademik) kommunikasiya -1, -2, -3» fənlərinə aiddir: imtahana qədər 30 bal (davamiyyət 10 + praktiki "
                "məşğələ 10 + midterm 10), yekun imtahan 70. Yandırılıbsa müəllim midterm balını (0–10) jurnalda özü yaza "
                "bilər. Səviyyəsi yazılmayan fənn həmişə universitet standartı ilə hesablanır: imtahana qədər 50, "
                "imtahan 50.",
            ),
        ),
    )  # fmt: skip


def register(groups: tuple, specs: dict, spec_cls) -> tuple:
    """Açarı ``SPECS``-ə əlavə edir; ``GROUPS`` DƏYİŞMİR (açar mövcud «academic» qrupundadır)."""
    specs.update({spec.key: spec for spec in build_specs(spec_cls)})
    return groups


__all__ = ["GROUP_CODE", "KEY_LANGUAGE_BUSINESS_PROFILE", "build_specs", "register"]
