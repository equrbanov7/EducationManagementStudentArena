"""IP blok yoxlaması üçün qat-arası qarmaq (SOC 2026-12-15).

``apps.monitoring`` (qalxanın sahibi) ``ready()``-də yoxlayıcını qeydiyyatdan keçirir; ``apps.accounts.ws_gate``
WebSocket qoşulmasında yalnız bu modulu çağırır — beləliklə accounts → monitoring asılılığı (və dövr) yaranmır.
Yoxlayıcı qeydiyyatda deyilsə və ya xəta atırsa — blok YOXDUR (fail-open; HTTP qapısı ayrıca işləyir).
"""

from __future__ import annotations

import logging
from typing import Callable

logger = logging.getLogger(__name__)

_checker: Callable[[str | None], object] | None = None


def register(checker: Callable[[str | None], object]) -> None:
    global _checker
    _checker = checker


def is_blocked(ip: str | None) -> bool:
    if _checker is None or not ip:
        return False
    try:
        return _checker(ip) is not None
    except Exception:  # noqa: BLE001 — qalxan xətası qoşulmanı kəsməsin
        logger.warning("ip_block_gate: yoxlama alınmadı", exc_info=True)
        return False
