"""Registrar testləri üçün ümumi pytest qurğuları.

BAZAR GÜNÜ QAYDASI VƏ TƏQVİM (sahib 2026-12-19, :mod:`apps.registrar.lesson_day_rules`)
───────────────────────────────────────────────────────────────────────────────────────
Bazar günü dərs açılmır. Yüzlərlə köhnə jurnal testi «Yeni dərs»i BU GÜNƏ və ya bu gündən N gün əvvələ açır — CI bazar
günü (və ya «N gün əvvəl» bazar düşəndə) işləyəndə həmin testlər qaydaya görə yox, TƏQVİMƏ görə yıxılardı. Ona görə bu
qurğu testlərdə bazar yoxlamasını söndürür (``SUNDAY = -1``); qaydanın öz testləri modul səviyyəsində
``LESSON_DAY_RULE_STRICT = True`` yazır və sabit tarixlərlə (13.12.2026 bazar) yoxlayır. Bayram / qeyri-iş günü
yoxlaması toxunulmur (test təşkilatlarında bayram yalnız qəsdən yaradılır).
"""

from __future__ import annotations

import pytest


@pytest.fixture(autouse=True)
def _lesson_day_rule_calendar_independent(request, monkeypatch):
    if getattr(request.module, "LESSON_DAY_RULE_STRICT", False):
        yield
        return
    from apps.registrar import lesson_day_rules

    monkeypatch.setattr(lesson_day_rules, "SUNDAY", -1)
    yield
