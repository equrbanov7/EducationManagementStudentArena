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
# Brauzer (runner.js) 429-dan sonra özü təkrar yoxlayır (≤ 5 s qəbul edir). 4 s + 0,5 s gözləmə: Java dolu
# olanda 200 tələbənin təkrar sorğuları app thread-lərinin ~20-sini tutur (2 s + 1 s ilə ~65 idi).
RETRY_AFTER_SECONDS = 4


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
    try:
        return max(float(getattr(settings, "CODING_RUN_SLOT_WAIT_SECONDS", 0.5)), 0.0)
    except (TypeError, ValueError):
        return 0.5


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


def language_weight(language: str) -> int:
    """Dilin neçə yer tutduğu. JVM/kompilyasiya CPU-ya ac olduğu üçün Java-ya çox yer verilir — bench 2026-12-19:
    2 CPU-da 16 paralel Java-nın 95%-i Piston timeout-u ilə öldürülürdü. Format: ``"java:4,cpp:2"``."""
    raw = str(getattr(settings, "CODING_RUNNER_LANGUAGE_WEIGHTS", "") or "")
    for part in raw.split(","):
        name, _, value = part.partition(":")
        if name.strip() == language:
            try:
                return max(int(value), 1)
            except ValueError:
                return 1
    return 1


def _release(keys: list[str], token: str) -> None:
    for key in keys:
        if cache.get(key) == token:
            cache.delete(key)


def _try_acquire(cap: int, token: str, weight: int) -> list[str] | None:
    """``weight`` yeri bir dəfəyə tut; çatmasa tutulanları burax (yarımçıq tutub saxlamırıq)."""
    start = random.randrange(cap)  # noqa: S311 — yük paylanması, kriptoqrafiya deyil
    keys: list[str] = []
    for offset in range(cap):
        key = f"{GATE_PREFIX}{(start + offset) % cap}"
        if cache.add(key, token, timeout=SLOT_TTL_SECONDS):
            keys.append(key)
            if len(keys) >= weight:
                return keys
    _release(keys, token)
    return None


@contextmanager
def runner_slot(language: str = ""):
    """Piston-a bir sorğu üçün yer tut. Yer çıxmasa ``yield False`` (çağıran icra etmir)."""
    cap = capacity()
    if cap <= 0:
        yield True
        return
    weight = min(language_weight(language), cap)
    state = _state.get()
    wait = state.wait_seconds if state is not None else _int_setting("CODING_RUNNER_SLOT_WAIT_SECONDS", 120)
    token = uuid.uuid4().hex
    deadline = time.monotonic() + wait
    delay = 0.05
    keys = _try_acquire(cap, token, weight)
    while keys is None and time.monotonic() < deadline:
        time.sleep(min(delay, max(deadline - time.monotonic(), 0)))
        delay = min(delay * 2, 0.5)
        keys = _try_acquire(cap, token, weight)
    if keys is None:
        if state is not None:
            state.busy = True
        yield False
        return
    try:
        yield True
    finally:
        _release(keys, token)


__all__ = [
    "GateState",
    "RETRY_AFTER_SECONDS",
    "busy_message",
    "capacity",
    "language_weight",
    "run_wait_seconds",
    "runner_slot",
    "wait_budget",
]
