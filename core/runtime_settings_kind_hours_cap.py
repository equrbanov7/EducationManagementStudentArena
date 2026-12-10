"""«Dərs növü üzrə saat həddi» — «Sistem tənzimləmələri» açarı (sahib 2026-12-11).

Sahib: fənnin seminarı 30 saatdırsa, müəllim 32-ci saatı əlavə edəndə sistem dayandırsın və aydın izah versin.
Qayda: :mod:`apps.registrar.lesson_hours_cap`.

``journal.kind_hours_cap`` — bayraq, DEFOLT YANILI (``settings.JOURNAL_KIND_HOURS_CAP``), mövcud «journal» qrupunda.
Oxu nöqtəsi YALNIZ :func:`core.academic_rules.kind_hours_cap_enabled`. Söndürmək yalnız növ üzrə həddi götürür —
jurnalın ümumi saat həddi və «balı olan dərs mühazirə olmur» qaydası qalır.
"""

from __future__ import annotations

from django.conf import settings
from django.utils.translation import pgettext_lazy

_CTX = "core.runtime_settings"

GROUP_CODE = "journal"
KEY_KIND_HOURS_CAP = "journal.kind_hours_cap"


def _default() -> bool:
    return bool(getattr(settings, "JOURNAL_KIND_HOURS_CAP", True))


def build_specs(spec_cls) -> tuple:
    return (
        spec_cls(
            KEY_KIND_HOURS_CAP, GROUP_CODE, "bool", _default,
            pgettext_lazy(_CTX, "Dərs növü üzrə saat həddi"),
            pgettext_lazy(
                _CTX,
                "Yandırılıbsa jurnala yeni mühazirə / seminar / laboratoriya dərsi əlavə ediləndə (və ya dərsin növü, "
                "saatı dəyişdiriləndə) həmin növ üzrə fənnin nəzərdə tutulan saatı aşılırsa əməl dayandırılır və "
                "müəllimə izah göstərilir. Artıq yazılmış dərslərə toxunulmur; «Passiv» dərslər həddə düşmür.",
            ),
        ),
    )  # fmt: skip


def register(groups: tuple, specs: dict, spec_cls) -> tuple:
    """Açarı ``SPECS``-ə əlavə edir; ``GROUPS`` DƏYİŞMİR (açar mövcud «journal» qrupundadır)."""
    specs.update({spec.key: spec for spec in build_specs(spec_cls)})
    return groups


__all__ = ["GROUP_CODE", "KEY_KIND_HOURS_CAP", "build_specs", "register"]
