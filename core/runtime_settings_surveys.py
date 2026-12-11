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
#: Sahib 2026-12-11: «testuserlər … onların nəticəsi hesabata düşməlidir … sistemi check etmək üçün lazımdı».
KEY_COUNT_TEST_ACCOUNTS = "surveys.count_test_accounts"


def default_hide_groups() -> bool:
    return bool(getattr(settings, "SURVEY_RESULTS_HIDE_GROUPS", False))


def default_count_test_accounts() -> bool:
    return bool(getattr(settings, "SURVEY_COUNT_TEST_ACCOUNTS", False))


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
        spec_cls(
            KEY_COUNT_TEST_ACCOUNTS, GROUP[0], "bool", default_count_test_accounts,
            pgettext_lazy(_CTX, "Test hesablarının cavabları hesabata düşsün"),
            pgettext_lazy(
                _CTX,
                "Yandırılanda test hesablarının sorğu cavabları nəticələrə, hesabatlara və iştirak saylarına "
                "düşür — sistemi yoxlamaq üçün. Söndürüləndə test hesabı sorğunu yenə doldurur, amma cavabı "
                "yazılmır və heç bir saya düşmür.",
            ),
        ),
    )  # fmt: skip


def register(groups: tuple, specs: dict, spec_cls) -> tuple:
    """``runtime_settings``-ə qrup və açarı əlavə edir; yeni ``GROUPS``-u qaytarır (idempotent)."""
    specs.update({spec.key: spec for spec in build_specs(spec_cls)})
    if any(code == GROUP[0] for code, _label in groups):
        return groups
    return groups + (GROUP,)


__all__ = [
    "GROUP",
    "KEY_COUNT_TEST_ACCOUNTS",
    "KEY_HIDE_GROUPS",
    "build_specs",
    "default_count_test_accounts",
    "default_hide_groups",
    "register",
]
