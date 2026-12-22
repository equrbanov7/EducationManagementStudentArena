"""«Təkrar avtomatik bloklarda hesaba xəbərdarlıq» — «Sistem tənzimləmələri» açarları (sahib 2026-12-22).

Sahib: eyni istifadəçinin hesabı ilə bağlı avtomatik IP blokları təkrarlananda (məs. ``nicat.babayev``) — İLK
blokda yox, pəncərə ərzində N-ci blokda — istifadəçiyə RİM adından avtomatik xəbərdarlıq getsin. Qayda:
:mod:`apps.monitoring.shield.repeat_block`.

Açarlar MÖVCUD «login» qrupuna («Giriş və parol cəhdləri») düşür. Oxu nöqtələri bu moduldakı funksiyalardır.
``Spec`` sinfi IMPORT EDİLMİR (dövri import olmasın) — ``runtime_settings`` onu :func:`register`-ə ötürür.
"""

from __future__ import annotations

from django.conf import settings
from django.utils.translation import pgettext_lazy

_CTX = "core.runtime_settings"

#: Açarların düşdüyü MÖVCUD qrup (``runtime_settings.GROUPS``-da artıq var).
GROUP_CODE = "login"

KEY_ENABLED = "login.repeat_block_warning"
KEY_THRESHOLD = "login.repeat_block_threshold"
KEY_WINDOW_DAYS = "login.repeat_block_window_days"
#: Sahib 2026-12-22 (2-ci addım): xəbərdarlıqdan SONRA daha N blok → hesab avtomatik dayandırılır.
KEY_SUSPEND = "login.repeat_block_suspend"
KEY_SUSPEND_AFTER = "login.repeat_block_suspend_after"

THRESHOLD_MIN, THRESHOLD_MAX = 2, 20
WINDOW_MIN, WINDOW_MAX = 1, 30
SUSPEND_AFTER_MIN, SUSPEND_AFTER_MAX = 1, 20


def _default_enabled() -> bool:
    return bool(getattr(settings, "SHIELD_REPEAT_BLOCK_WARNING_ENABLED", True))


def _default_threshold() -> int:
    return int(getattr(settings, "SHIELD_REPEAT_BLOCK_THRESHOLD", 3))


def _default_window_days() -> int:
    return int(getattr(settings, "SHIELD_REPEAT_BLOCK_WINDOW_DAYS", 7))


def _default_suspend() -> bool:
    return bool(getattr(settings, "SHIELD_REPEAT_BLOCK_SUSPEND_ENABLED", True))


def _default_suspend_after() -> int:
    return int(getattr(settings, "SHIELD_REPEAT_BLOCK_SUSPEND_AFTER", 2))


def build_specs(spec_cls) -> tuple:
    return (
        spec_cls(
            KEY_ENABLED, GROUP_CODE, "bool", _default_enabled,
            pgettext_lazy(_CTX, "Təkrar təhlükəsizlik bloklarında hesaba xəbərdarlıq"),
            pgettext_lazy(
                _CTX,
                "Yandırılanda hesabın istifadə olunduğu internet bağlantısı aşağıdakı müddət ərzində göstərilən sayda "
                "avtomatik bloklananda istifadəçiyə Rəqəmsal İnkişaf Mərkəzi adından xəbərdarlıq bildirişi gedir "
                "(müddət ərzində bir dəfə). Universitet şəbəkəsi və heç bir hesabla əlaqələndirilməyən bloklar sayılmır.",
            ),
        ),
        spec_cls(
            KEY_THRESHOLD, GROUP_CODE, "int", _default_threshold,
            pgettext_lazy(_CTX, "Xəbərdarlıq üçün blok sayı"),
            pgettext_lazy(
                _CTX,
                "Hesabla əlaqəli avtomatik blokların sayı bu həddə çatanda xəbərdarlıq göndərilir. Məsələn 3: birinci "
                "və ikinci blokda heç nə getmir, üçüncüdə xəbərdarlıq gedir.",
            ),
            pgettext_lazy(_CTX, "blok"), min=THRESHOLD_MIN, max=THRESHOLD_MAX,
        ),
        spec_cls(
            KEY_WINDOW_DAYS, GROUP_CODE, "int", _default_window_days,
            pgettext_lazy(_CTX, "Blokların sayıldığı müddət"),
            pgettext_lazy(
                _CTX,
                "Bloklar son bu qədər gün üzrə sayılır; bir istifadəçiyə bu müddət ərzində ən çox bir xəbərdarlıq gedir.",
            ),
            pgettext_lazy(_CTX, "gün"), min=WINDOW_MIN, max=WINDOW_MAX,
        ),
        spec_cls(
            KEY_SUSPEND, GROUP_CODE, "bool", _default_suspend,
            pgettext_lazy(_CTX, "Xəbərdarlıqdan sonra hesabı avtomatik dayandır"),
            pgettext_lazy(
                _CTX,
                "Yandırılanda xəbərdarlıq almış istifadəçinin bağlantısı eyni müddət ərzində yenə göstərilən sayda "
                "avtomatik bloklanarsa hesabı avtomatik dayandırılır və açıq sessiyaları bağlanır. Hesabı yalnız "
                "Rəqəmsal İnkişaf Mərkəzi aça bilər. Rəhbərlik və Rəqəmsal İnkişaf Mərkəzi rəhbərinin hesabları "
                "dayandırılmır — yalnız bildiriş gedir.",
            ),
        ),
        spec_cls(
            KEY_SUSPEND_AFTER, GROUP_CODE, "int", _default_suspend_after,
            pgettext_lazy(_CTX, "Xəbərdarlıqdan sonra dayandırma üçün blok sayı"),
            pgettext_lazy(
                _CTX,
                "Xəbərdarlıq göndəriləndən sonra hesabla əlaqəli bu qədər yeni avtomatik blok olanda hesab "
                "dayandırılır.",
            ),
            pgettext_lazy(_CTX, "blok"), min=SUSPEND_AFTER_MIN, max=SUSPEND_AFTER_MAX,
        ),
    )  # fmt: skip


def register(groups: tuple, specs: dict, spec_cls) -> tuple:
    """Açarları ``SPECS``-ə əlavə edir; ``GROUPS`` DƏYİŞMİR (açarlar mövcud «login» qrupundadır)."""
    specs.update({spec.key: spec for spec in build_specs(spec_cls)})
    return groups


def _get(key: str, fallback):
    try:
        from core import runtime_settings

        return runtime_settings.get(key)
    except Exception:  # noqa: BLE001 — tənzimləmə oxunmasa defolt (blok axını heç vaxt sınmasın)
        return fallback()


def enabled() -> bool:
    return bool(_get(KEY_ENABLED, _default_enabled))


def threshold() -> int:
    try:
        value = int(_get(KEY_THRESHOLD, _default_threshold))
    except (TypeError, ValueError):
        value = 3
    return max(THRESHOLD_MIN, min(THRESHOLD_MAX, value))


def window_days() -> int:
    try:
        value = int(_get(KEY_WINDOW_DAYS, _default_window_days))
    except (TypeError, ValueError):
        value = 7
    return max(WINDOW_MIN, min(WINDOW_MAX, value))


def suspend_enabled() -> bool:
    return bool(_get(KEY_SUSPEND, _default_suspend))


def suspend_after() -> int:
    try:
        value = int(_get(KEY_SUSPEND_AFTER, _default_suspend_after))
    except (TypeError, ValueError):
        value = 2
    return max(SUSPEND_AFTER_MIN, min(SUSPEND_AFTER_MAX, value))


__all__ = [
    "GROUP_CODE",
    "build_specs",
    "enabled",
    "register",
    "suspend_after",
    "suspend_enabled",
    "threshold",
    "window_days",
]
