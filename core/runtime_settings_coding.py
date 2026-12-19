"""«İmtahanlar» qrupuna praktiki (kod) imtahan açarı (sahib 2026-12-19: «söndürüb yandırmaq olsun»).

Açıq olanda müəllim «Praktiki (kod)» imtahan növü yarada bilir, tələbə kodu «İşlət» / «Təhvil ver» ilə
icra serverində (Piston) yoxlanılır. Söndürüləndə imtahan növü formadan gizlənir və tələbənin kod
endpoint-ləri «deaktivdir» qaytarır — mövcud imtahanlar və cavablar SİLİNMİR.

İcra serverinin özü (konteyner) ayrıca yandırılıb söndürülür: «🧑‍💻 Kod icra serveri» workflow-u
(``.github/workflows/prod-coding-runner.yml``) server açılanda bu açarı da yandırır, söndürəndə söndürür.

Oxu nöqtəsi YALNIZ :func:`apps.exams.features.practical_exams_enabled`. Defolt
``settings.PRACTICAL_EXAMS_ENABLED`` (prod-da ``False``) — sətir olmayanda davranış əvvəlki kimidir.
``Spec`` sinfi IMPORT EDİLMİR (dövri import olmasın) — ``runtime_settings`` onu :func:`register`-ə ötürür.
"""

from __future__ import annotations

from django.conf import settings
from django.utils.translation import pgettext_lazy

_CTX = "core.runtime_settings"

KEY_PRACTICAL_ENABLED = "exam.practical_enabled"


def default_practical_enabled() -> bool:
    return bool(getattr(settings, "PRACTICAL_EXAMS_ENABLED", True))


def build_specs(spec_cls) -> tuple:
    return (
        spec_cls(
            KEY_PRACTICAL_ENABLED, "exam", "bool", default_practical_enabled,
            pgettext_lazy(_CTX, "Praktiki (kod) imtahanlar"),
            pgettext_lazy(
                _CTX,
                "Yandırılanda müəllim praktiki (kod yazma) imtahanı yarada bilir, tələbə kodunu işlədib yoxlaya "
                "bilir. Söndürüləndə bu imtahan növü gizlənir və tələbə kodu işlədə bilmir; yaradılmış imtahanlar "
                "və cavablar silinmir. Kod icra serveri söndürülübsə, «İşlət» düyməsi «icra serveri əlçatan deyil» "
                "göstərir.",
            ),
        ),
    )  # fmt: skip


def register(groups: tuple, specs: dict, spec_cls) -> tuple:
    """``runtime_settings``-ə açarı əlavə edir («exam» qrupu artıq var) — ``GROUPS``-u dəyişmir."""
    specs.update({spec.key: spec for spec in build_specs(spec_cls)})
    return groups


__all__ = ["KEY_PRACTICAL_ENABLED", "build_specs", "default_practical_enabled", "register"]
