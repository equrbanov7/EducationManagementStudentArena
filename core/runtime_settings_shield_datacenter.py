"""«Data mərkəzi IP-lərini ilk şübhəli hadisədə blokla» — «Sistem tənzimləmələri» açarı (sahib 2026-12-22).

Qayda: :mod:`apps.monitoring.shield.datacenter`. Açar MÖVCUD «login» qrupuna («Giriş və parol cəhdləri») düşür.
Env ``ATTACK_SHIELD_DATACENTER_ENABLED=False`` sərt söndürmədir — onda bu açarın dəyəri nəzərə alınmır.
``Spec`` sinfi IMPORT EDİLMİR (dövri import olmasın) — ``runtime_settings`` onu :func:`register`-ə ötürür.
"""

from __future__ import annotations

from django.utils.translation import pgettext_lazy

_CTX = "core.runtime_settings"

#: Açarın düşdüyü MÖVCUD qrup (``runtime_settings.GROUPS``-da artıq var).
GROUP_CODE = "login"

KEY_ENABLED = "login.datacenter_first_strike"


def _default_enabled() -> bool:
    return True


def build_specs(spec_cls) -> tuple:
    return (
        spec_cls(
            KEY_ENABLED, GROUP_CODE, "bool", _default_enabled,
            pgettext_lazy(_CTX, "Data mərkəzi IP-lərini ilk şübhəli hadisədə blokla"),
            pgettext_lazy(
                _CTX,
                "Yandırılanda bulud/hostinq serverlərindən (AWS, Google Cloud, Azure, Hetzner və s.) gələn ünvan "
                "ilk şübhəli sorğuda (kəşfiyyat skanı, zərərli sorğu, «admin» girişi, parol çiləmə) dərhal müvəqqəti "
                "bloklanır. Adi sorğular (məs. VPN ilə daxil olan tələbə) bloklanmır; universitet şəbəkəsi heç vaxt "
                "bloklanmır. Söndürüləndə belə ünvanlar da adi xal qaydası ilə yoxlanır.",
            ),
        ),
    )  # fmt: skip


def register(groups: tuple, specs: dict, spec_cls) -> tuple:
    """Açarı ``SPECS``-ə əlavə edir; ``GROUPS`` DƏYİŞMİR (açar mövcud «login» qrupundadır)."""
    specs.update({spec.key: spec for spec in build_specs(spec_cls)})
    return groups


def enabled() -> bool:
    try:
        from core import runtime_settings

        return bool(runtime_settings.get(KEY_ENABLED))
    except Exception:  # noqa: BLE001 — tənzimləmə oxunmasa defolt (blok axını heç vaxt sınmasın)
        return _default_enabled()


__all__ = ["GROUP_CODE", "KEY_ENABLED", "build_specs", "enabled", "register"]
