"""«Sorğular» — «Sistem tənzimləmələri» qrupu: nəticələrdə qrup bölgüsünü gizlətmək (sahib 2026-12-11).

Sahib: «anonimlik qorunsun deyə ümumi nəticələri yükləyəndə sorğunun qrupları görünməsin, qrupları gizlət. Sonra
tələbələr məlum olar. Bunu sistem tənzimləməsindən açıb-bağlaya bilim». Açar yanılı olanda sorğu nəticələrində
(ekran + XLSX/CSV ixracı) «Qrup üzrə bölgü», «Qrup» filtri və fənn × qrup sətirlərinin qrup adı görünmür; fakültə,
ixtisas, kurs, dil bölgüləri qalır.

Oxu nöqtəsi YALNIZ :func:`apps.surveys.services.anonymity.groups_hidden`. Defolt
``settings.SURVEY_RESULTS_HIDE_GROUPS`` (yoxdursa sönülü) — testlər runtime settings sönülü işləyir və əvvəlki
davranışı görür; prod-da ``accounts`` miqrasiyası açarı YANDIRIR (gizli).
``Spec`` sinfi IMPORT EDİLMİR (dövri import olmasın) — ``runtime_settings`` onu :func:`register`-ə ötürür.
"""

from __future__ import annotations

from django.conf import settings
from django.utils.translation import pgettext_lazy

_CTX = "core.runtime_settings"

GROUP = ("surveys", pgettext_lazy(_CTX, "Sorğular"))

KEY_HIDE_GROUPS = "surveys.hide_groups"


def default_hide_groups() -> bool:
    return bool(getattr(settings, "SURVEY_RESULTS_HIDE_GROUPS", False))


def build_specs(spec_cls) -> tuple:
    return (
        spec_cls(
            KEY_HIDE_GROUPS, GROUP[0], "bool", default_hide_groups,
            pgettext_lazy(_CTX, "Sorğu nəticələrində qrupları gizlət"),
            pgettext_lazy(
                _CTX,
                "Yandırılanda sorğu nəticələrində və yüklənən hesabatlarda qrup üzrə bölgü, «Qrup» filtri və "
                "qrup adları görünmür — kiçik qrupda cavab verənin kim olduğu bilinməsin. Fakültə, ixtisas, kurs "
                "və dil bölgüləri qalır. Söndürüləndə qrup bölgüsü yenidən görünür.",
            ),
        ),
    )  # fmt: skip


def register(groups: tuple, specs: dict, spec_cls) -> tuple:
    """``runtime_settings``-ə qrup və açarı əlavə edir; yeni ``GROUPS``-u qaytarır (idempotent)."""
    specs.update({spec.key: spec for spec in build_specs(spec_cls)})
    if any(code == GROUP[0] for code, _label in groups):
        return groups
    return groups + (GROUP,)


__all__ = ["GROUP", "KEY_HIDE_GROUPS", "build_specs", "default_hide_groups", "register"]
