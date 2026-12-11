"""«Sorğular» tənzimləmələrinin yeganə oxu nöqtəsi (sahib 2026-12-11): qrupları gizlət, test cavablarını say.

Açar: «Sistem tənzimləmələri» → «Sorğular» → ``surveys.hide_groups`` (``core.runtime_settings_surveys``).
"""

from __future__ import annotations

from core import runtime_settings
from core.runtime_settings_surveys import KEY_COUNT_TEST_ACCOUNTS, KEY_HIDE_GROUPS


def groups_hidden() -> bool:
    try:
        return runtime_settings.get_bool(KEY_HIDE_GROUPS)
    except Exception:  # noqa: BLE001 — tənzimləmə oxunmasa anonimlik tərəfində qal
        return True


def test_answers_counted() -> bool:
    """«Test hesablarının cavabları hesabata düşsün» (sahib 2026-12-11) — oxunmasa sönülü (real nəticə təmiz qalır)."""
    try:
        return runtime_settings.get_bool(KEY_COUNT_TEST_ACCOUNTS)
    except Exception:  # noqa: BLE001
        return False


__all__ = ["groups_hidden", "test_answers_counted"]
