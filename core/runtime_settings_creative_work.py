"""«Fərdi yaradıcılıq işi» — «Sistem tənzimləmələri» açarı (sahib 2026-12-04).

Sahib: «Bir də bunu aktiv etmək üçün də yer olsun, əlavə fənn olarsa əlavə edə bilək.» ``academic.creative_work_enabled``
— bayraq, DEFOLT YANILI (``settings.ACADEMIC_CREATIVE_WORK_ENABLED``), mövcud «academic» qrupunda. Fənn siyahısı ayrıca
səhifədədir (``RuntimeSetting`` sətri :data:`core.creative_work_rule.SUBJECTS_KEY`). Qayda: :mod:`core.creative_work_rule`.

``Spec`` sinfi IMPORT EDİLMİR (dövri import olmasın) — ``runtime_settings`` onu :func:`register`-ə ötürür.
"""

from __future__ import annotations

from django.conf import settings
from django.utils.translation import pgettext_lazy

from core.creative_work_rule import SETTING_KEY

_CTX = "core.runtime_settings"

GROUP_CODE = "academic"
KEY_CREATIVE_WORK = SETTING_KEY


def _default() -> bool:
    return bool(getattr(settings, "ACADEMIC_CREATIVE_WORK_ENABLED", True))


def build_specs(spec_cls) -> tuple:
    return (
        spec_cls(
            KEY_CREATIVE_WORK, GROUP_CODE, "bool", _default,
            pgettext_lazy(_CTX, "«Fərdi yaradıcılıq işi»: davamiyyət 10 + midterm 30 + fərdi yaradıcılıq işi 10"),
            pgettext_lazy(
                _CTX,
                "Yandırılanda «Fərdi yaradıcılıq işi fənləri» siyahısındakı fənlərin jurnalında «Fərdi yaradıcılıq işi» "
                "tabı açılır: müəllim hər tələbəyə 0–10 bal yazır. Bu fənlərdə imtahana qədər bal = davamiyyət 10 + "
                "midterm 30 + fərdi yaradıcılıq işi 10; seminar / laboratoriya balları giriş balına düşmür. Siyahını "
                "«Fərdi yaradıcılıq işi fənləri» səhifəsində dəyişin. Söndürüləndə bütün fənlər adi qayda ilə "
                "hesablanır, yazılmış ballar silinmir. Yalnız 2026/2027 və sonrakı semestrlərə aiddir.",
            ),
        ),
    )  # fmt: skip


def register(groups: tuple, specs: dict, spec_cls) -> tuple:
    """Açarı ``SPECS``-ə əlavə edir; ``GROUPS`` DƏYİŞMİR (açar mövcud «academic» qrupundadır)."""
    specs.update({spec.key: spec for spec in build_specs(spec_cls)})
    return groups


__all__ = ["GROUP_CODE", "KEY_CREATIVE_WORK", "build_specs", "register"]
