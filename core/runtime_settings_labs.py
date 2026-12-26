"""«Laboratoriya otağı» — «Sistem tənzimləmələri» qrupu: kod redaktorunun söndürmə açarı (sahib 2026-12-25).

Laboratoriyanın kod redaktoru imtahanın icra serverindən istifadə edir (ayrıca aşağı limitlə). Açar söndürüləndə
«İşlət» / «Yoxla» dayanır, yazılmış kod və irəliləyiş SİLİNMİR. Oxu nöqtəsi YALNIZ
``apps.exams.services.lab_runner.lab_code_enabled``. Defolt ``settings.LAB_CODE_RUNNER_ENABLED`` (yoxdursa yanılı).
Tələbə yarışının açarı da buradadır; oxu nöqtəsi YALNIZ ``apps.labs.race.catalog.enabled``.
``Spec`` sinfi IMPORT EDİLMİR (dövri import olmasın) — ``runtime_settings`` onu :func:`register`-ə ötürür.
"""

from __future__ import annotations

from django.conf import settings
from django.utils.translation import pgettext_lazy

_CTX = "core.runtime_settings"

GROUP = ("labs", pgettext_lazy(_CTX, "Laboratoriya otağı"))

KEY_CODE_RUNNER_ENABLED = "labs.code_runner_enabled"
KEY_RACE_ENABLED = "labs.race_enabled"
KEY_HISTORY_MAP_ENABLED = "labs.history_map_enabled"
KEY_YOLKA_ENABLED = "labs.yolka_enabled"
KEY_FREE_WALL_ENABLED = "labs.free_wall_enabled"


def default_code_runner_enabled() -> bool:
    return bool(getattr(settings, "LAB_CODE_RUNNER_ENABLED", True))


def default_race_enabled() -> bool:
    return bool(getattr(settings, "LAB_RACE_ENABLED", True))


def default_history_map_enabled() -> bool:
    """Açıq gəlir (sahib 2026-12-25). Tarix kafedrası səhv tapsa, tənzimləmədən dərhal söndürülür."""
    return bool(getattr(settings, "LAB_HISTORY_MAP_ENABLED", True))


def default_yolka_enabled() -> bool:
    return bool(getattr(settings, "LAB_YOLKA_ENABLED", True))


def default_free_wall_enabled() -> bool:
    return bool(getattr(settings, "LAB_FREE_WALL_ENABLED", True))


def build_specs(spec_cls) -> tuple:
    return (
        spec_cls(
            KEY_CODE_RUNNER_ENABLED, GROUP[0], "bool", default_code_runner_enabled,
            pgettext_lazy(_CTX, "Laboratoriyada kod işlətmək"),
            pgettext_lazy(
                _CTX,
                "Kod otağında yazılan proqramlar imtahanın icra serverində, ayrıca aşağı limitlə işləyir və kod "
                "imtahanı gedəndə özü dayanır. Söndürüləndə «İşlət» və «Yoxla» heç kimdə işləmir; yazılmış kodlar və "
                "irəliləyiş qalır.",
            ),
        ),
        spec_cls(
            KEY_RACE_ENABLED, GROUP[0], "bool", default_race_enabled,
            pgettext_lazy(_CTX, "Laboratoriyada tələbə yarışı"),
            pgettext_lazy(
                _CTX,
                "Tapşırıqlara xal, «Günün viktorinası» və reytinq. Bu, oyundur, qiymətə təsir etmir. Söndürüləndə yarış "
                "heç kimdə görünmür və xal yazılmır; təcrübələr əvvəlki kimi işləyir, yığılmış xallar qalır.",
            ),
        ),
        spec_cls(
            KEY_HISTORY_MAP_ENABLED, GROUP[0], "bool", default_history_map_enabled,
            pgettext_lazy(_CTX, "Tarix otağında «Zaman xəritəsi»"),
            pgettext_lazy(
                _CTX,
                "Dövlətlərin sərhədinin illər üzrə dəyişməsi. Tarixlərin mənbəyi Vikipediyadır, sərhədlər sxematikdir. "
                "Tarix kafedrası səhv tapsa, düzəldilənə qədər söndürün; söndürülü ikən otaqda heç kimə görünmür.",
            ),
        ),
        spec_cls(
            KEY_YOLKA_ENABLED, GROUP[0], "bool", default_yolka_enabled,
            pgettext_lazy(_CTX, "Yeni il yolkası"),
            pgettext_lazy(
                _CTX,
                "Laboratoriyadakı yolka otağı və ana səhifədəki kiçik yolka (1 dekabr – 31 yanvar). Hər kəs bir oyuncaq "
                "asır; içindəki arzunu hamı adsız oxuyur, kimin yazdığını yalnız RİM rəhbəri görür. Söndürüləndə yolka heç kimdə görünmür, asılmış "
                "oyuncaqlar və arzular qalır.",
            ),
        ),
        spec_cls(
            KEY_FREE_WALL_ENABLED, GROUP[0], "bool", default_free_wall_enabled,
            pgettext_lazy(_CTX, "Sərgidə «Sərbəst otaq»"),
            pgettext_lazy(
                _CTX,
                "Hamının birlikdə rənglədiyi və yazdığı divar. Yazılar söz süzgəcindən keçib dərhal görünür, hər "
                "hərəkətin müəllifi jurnalda qalır. Söndürüləndə otaq heç kimə açılmır; divar və jurnal silinmir.",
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
    "KEY_CODE_RUNNER_ENABLED",
    "KEY_FREE_WALL_ENABLED",
    "KEY_RACE_ENABLED",
    "KEY_YOLKA_ENABLED",
    "build_specs",
    "default_code_runner_enabled",
    "register",
]
