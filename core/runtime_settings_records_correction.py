"""«Akademik qeydlər» → tələbə səhifəsində «Düzəlt» düyməsi — açar (sahib 2026-12-25).

Sahib: «mən söndürəndə ən sağda o düzəlt button-da görünməyəcək, nə vaxt aktiv etsəm görünəcək». Defolt SÖNDÜRÜLÜ:
düymə heç kimdə çıxmır və server düzəlişi qəbul etmir. Oxu nöqtəsi YALNIZ :func:`records_correction_enabled`.
"""

from __future__ import annotations

from django.conf import settings
from django.utils.translation import pgettext_lazy

_CTX = "core.runtime_settings"

GROUP_CODE = "exam"
KEY_ENABLED = "exam.records_correction_enabled"


def _default_enabled() -> bool:
    return bool(getattr(settings, "EXAM_RECORDS_CORRECTION_ENABLED", False))


def build_specs(spec_cls) -> tuple:
    return (
        spec_cls(
            KEY_ENABLED, GROUP_CODE, "bool", _default_enabled,
            pgettext_lazy(_CTX, "Akademik qeydlərdə imtahan balını düzəltmək"),
            pgettext_lazy(
                _CTX,
                "Yandırılanda «Akademik qeydlər»də tələbənin səhifəsində hər fənnin sağında «Düzəlt» düyməsi çıxır "
                "(yalnız RİM rəhbəri və superadmin). Səbəb məcburidir; köhnə və yeni bal audit jurnalına yazılır, "
                "RİM-ə, tələbəyə, prorektorlara və rektora bildiriş gedir. Söndürüləndə düymə heç kimdə görünmür; "
                "əvvəl edilmiş düzəlişlər qalır.",
            ),
        ),
    )  # fmt: skip


def register(groups: tuple, specs: dict, spec_cls) -> tuple:
    """Açarı mövcud «exam» qrupuna əlavə edir; qruplar dəyişmir."""
    specs.update({spec.key: spec for spec in build_specs(spec_cls)})
    return groups


def records_correction_enabled() -> bool:
    """Düzəliş açıqdırmı; oxunmasa bağlı sayılır (fail-closed)."""
    try:
        from core import runtime_settings

        return bool(runtime_settings.get_bool(KEY_ENABLED))
    except Exception:  # noqa: BLE001 — oxunmasa bağlı
        return False


__all__ = ["GROUP_CODE", "KEY_ENABLED", "build_specs", "records_correction_enabled", "register"]
