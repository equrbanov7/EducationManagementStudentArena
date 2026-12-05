"""«Passiv saatın avtomatik doldurulması» — «Sistem tənzimləmələri» açarı (sahib 2026-12-05).

Sahib: müəllim jurnalda öz (yük) saatını yazıb bitirəndə fənnin rəsmi saatına qədər qalan hissəni sistem «Passiv»
dərslərlə özü doldursun — avtomatik olsun, cəmlər tam çıxsın. Qaydalar: :mod:`apps.registrar.passive_autofill`.

``journal.passive_autofill`` — bayraq, DEFOLT YANILI (``settings.JOURNAL_PASSIVE_AUTOFILL``), mövcud «journal»
qrupunda. Oxu nöqtəsi YALNIZ :func:`core.academic_rules.passive_autofill_enabled`. Söndürmək yalnız YENİ doldurmanı
dayandırır — artıq yaradılmış passiv dərslər qalır.
"""

from __future__ import annotations

from django.conf import settings
from django.utils.translation import pgettext_lazy

_CTX = "core.runtime_settings"

GROUP_CODE = "journal"
KEY_PASSIVE_AUTOFILL = "journal.passive_autofill"


def _default() -> bool:
    return bool(getattr(settings, "JOURNAL_PASSIVE_AUTOFILL", True))


def build_specs(spec_cls) -> tuple:
    return (
        spec_cls(
            KEY_PASSIVE_AUTOFILL, GROUP_CODE, "bool", _default,
            pgettext_lazy(_CTX, "Passiv saatın avtomatik doldurulması"),
            pgettext_lazy(
                _CTX,
                "Yandırılıbsa müəllim jurnalda öz yük saatını yazıb bitirəndə fənnin rəsmi saatına qədər qalan hissə "
                "«Passiv» dərslərlə avtomatik doldurulur: semestrin əvvəlindən, bayram və qeyri-iş günləri keçilməklə, "
                "müəllimin və qrupun boş saatlarına, həftədə 2–3 dərs. Söndürüləndə yeni doldurma olmur, yaradılmış "
                "passiv dərslər qalır.",
            ),
        ),
    )  # fmt: skip


def register(groups: tuple, specs: dict, spec_cls) -> tuple:
    """Açarı ``SPECS``-ə əlavə edir; ``GROUPS`` DƏYİŞMİR (açar mövcud «journal» qrupundadır)."""
    specs.update({spec.key: spec for spec in build_specs(spec_cls)})
    return groups


__all__ = ["GROUP_CODE", "KEY_PASSIVE_AUTOFILL", "build_specs", "register"]
