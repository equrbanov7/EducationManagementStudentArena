"""Fəallıq balında minimum 2 qiymət — «Sistem tənzimləmələri» açarı (sahib 2026-12-02).

Sahib: «tələbənin 2 seminar alma məcburiyyəti olsun … 1-ci yazılıb 2-ci olmasa 0 olacaq, 10 + 0 edəcək 5. Amma həm
labı da olsa, 1 qiymət olsa seminardan, onda elə 10 qalacaq … ancaq lab varsa yenə minimum 2 qiymət olmalıdır.»
Hesab :func:`apps.registrar.activity_kinds.activity`-dədir; oxu nöqtəsi :func:`core.academic_rules.activity_min_two`.

Açar MÖVCUD «academic» qrupuna düşür (yeni qrup yaradılmır). Defolt = YENİ qayda (``ACADEMIC_ACTIVITY_MIN_TWO``).
``Spec`` sinfi IMPORT EDİLMİR (dövri import olmasın) — ``runtime_settings`` onu :func:`register`-ə ötürür.
"""

from __future__ import annotations

from django.conf import settings
from django.utils.translation import pgettext_lazy

_CTX = "core.runtime_settings"

GROUP_CODE = "academic"
KEY_ACTIVITY_MIN_TWO = "academic.activity_min_two"


def _default_min_two() -> bool:
    return bool(getattr(settings, "ACADEMIC_ACTIVITY_MIN_TWO", True))


def build_specs(spec_cls) -> tuple:
    return (
        spec_cls(
            KEY_ACTIVITY_MIN_TWO, GROUP_CODE, "bool", _default_min_two,
            pgettext_lazy(_CTX, "Fəallıq balı üçün ən azı 2 qiymət"),
            pgettext_lazy(
                _CTX,
                "Yandırılanda fəallıq balının ortası ən azı 2 qiymətə bölünür: tələbənin cəmi 1 seminar (və ya 1 "
                "laboratoriya) qiyməti varsa, ikinci qiymət 0 sayılır (10 + 0 → 5). Fəndə həm seminar, həm "
                "laboratoriya varsa 1 seminar + 1 laboratoriya qiyməti kifayətdir. Söndürüləndə orta yalnız "
                "yazılmış qiymətlərdən çıxarılır. Yalnız 2026/2027 və sonrakı semestrlərə aiddir.",
            ),
        ),
    )  # fmt: skip


#: Səhifədə açar «Seminar və laboratoriya ayrıca (5 + 5 bal)» açarının ARDINCA göstərilir.
AFTER_KEY = "academic.activity_split"


def register(groups: tuple, specs: dict, spec_cls) -> tuple:
    """Açarı ``SPECS``-də :data:`AFTER_KEY`-dən sonra yerləşdirir (yerində, eyni lüğət obyekti); ``GROUPS`` DƏYİŞMİR."""
    new = {spec.key: spec for spec in build_specs(spec_cls)}
    items = [(key, spec) for key, spec in specs.items() if key not in new]
    specs.clear()
    for key, spec in items:
        specs[key] = spec
        if key == AFTER_KEY:
            specs.update(new)
    specs.update({key: spec for key, spec in new.items() if key not in specs})
    return groups


__all__ = ["AFTER_KEY", "GROUP_CODE", "KEY_ACTIVITY_MIN_TWO", "build_specs", "register"]
