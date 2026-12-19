"""Kod icra serverinə (Piston) BÜTÜN app replikaları üzrə ümumi eyni-anlı icra tavanı (2026-12-19).

Niyə: Piston eyni anda yalnız ``PISTON_MAX_CONCURRENT_JOBS`` iş icra edir, artığı ÖZ növbəsində gözlədir.
Bu gözləmə tətbiqin HTTP timeout-una (``time_limit + 15`` s) daxil idi — 200 tələbə eyni anda «İşlət»
basanda növbənin sonundakıların düzgün kodu «vaxt aşımı» kimi qiymətlənə bilərdi, gözləyən hər sorğu isə
app thread-i və DB bağlantısı tuturdu. Qapı Piston-a eyni anda ən çox ``CODING_RUNNER_MAX_CONCURRENT``
sorğu buraxır (= Piston-un iş sayı), beləliklə timeout yalnız real icranı ölçür.

* «İşlət» (``coding_run``) qısa gözləyir (``CODING_RUN_SLOT_WAIT_SECONDS``); yer çıxmasa view 429 +
  ``retry_after_seconds`` qaytarır, brauzer özü təkrar yoxlayır (runner.js) — thread tutulmur.
* «Təhvil ver» və digər çağıranlar uzun gözləyir (``CODING_RUNNER_SLOT_WAIT_SECONDS``) — final cavab
  rədd olunmur; yer yenə çıxmasa icra ``sandbox_unavailable`` olur (müəllim yoxlamasına düşür).

Semafor Redis-dədir: ``cap`` ədəd açar, hər yer ``cache.add`` (SET NX) ilə TTL-li tutulur — replika
çökərsə yer ``SLOT_TTL_SECONDS`` sonra özü boşalır (sayğac sızmır). ``cap <= 0`` → qapı söndürülüb.
"""

from __future__ import annotations

import contextvars
import random
import time
import uuid
from contextlib import contextmanager
from dataclasses import dataclass

from django.conf import settings
from django.core.cache import cache
from django.utils.translation import pgettext

GATE_PREFIX = "coding:runner:gate:"
# Bir icra ən çox ``time_limit + 15`` s × 3 cəhd çəkir; yer ondan uzun tutulmur.
SLOT_TTL_SECONDS = 120
RETRY_AFTER_SECONDS = 2


@dataclass
class GateState:
    wait_seconds: float
    busy: bool = False


_state: contextvars.ContextVar[GateState | None] = contextvars.ContextVar("coding_runner_gate", default=None)


def _int_setting(name: str, default: int) -> int:
    try:
        return max(int(getattr(settings, name, default)), 0)
    except (TypeError, ValueError):
        return default


def capacity() -> int:
    return _int_setting("CODING_RUNNER_MAX_CONCURRENT", 0)


def run_wait_seconds() -> float:
    """«İşlət» yer üçün nə qədər gözləsin — sonra 429 (brauzer özü təkrar yoxlayır)."""
    return float(_int_setting("CODING_RUN_SLOT_WAIT_SECONDS", 5))


def busy_message() -> str:
    return pgettext(
        "exams.view.coding.error",
        "The code runner is busy. Your run will be retried automatically in a moment.",
    )


@contextmanager
def wait_budget(seconds: float):
    """Bu blokdakı icralar yer üçün ən çox ``seconds`` gözləsin; ``state.busy`` → yer tapılmadı."""
    state = GateState(wait_seconds=max(float(seconds), 0.0))
    token = _state.set(state)
    try:
        yield state
    finally:
        _state.reset(token)


def _try_acquire(cap: int, token: str) -> str | None:
    start = random.randrange(cap)  # noqa: S311 — yük paylanması, kriptoqrafiya deyil
    for offset in range(cap):
        key = f"{GATE_PREFIX}{(start + offset) % cap}"
        if cache.add(key, token, timeout=SLOT_TTL_SECONDS):
            return key
    return None


@contextmanager
def runner_slot():
    """Piston-a bir sorğu üçün yer tut. Yer çıxmasa ``yield False`` (çağıran icra etmir)."""
    cap = capacity()
    if cap <= 0:
        yield True
        return
    state = _state.get()
    wait = state.wait_seconds if state is not None else _int_setting("CODING_RUNNER_SLOT_WAIT_SECONDS", 120)
    token = uuid.uuid4().hex
    deadline = time.monotonic() + wait
    delay = 0.05
    key = _try_acquire(cap, token)
    while key is None and time.monotonic() < deadline:
        time.sleep(min(delay, max(deadline - time.monotonic(), 0)))
        delay = min(delay * 2, 0.5)
        key = _try_acquire(cap, token)
    if key is None:
        if state is not None:
            state.busy = True
        yield False
        return
    try:
        yield True
    finally:
        if cache.get(key) == token:
            cache.delete(key)


__all__ = [
    "GateState",
    "RETRY_AFTER_SECONDS",
    "busy_message",
    "capacity",
    "run_wait_seconds",
    "runner_slot",
    "wait_budget",
]
