"""Sənədin status maşını — icazəli keçidlərin YEGANƏ mənbəyi.

Statusu heç bir servis birbaşa yazmır: hamısı :func:`transition`-dan keçir, cədvəldə olmayan keçid xəta verir.
"""

from __future__ import annotations

from django.utils.translation import pgettext

from .constants import DocumentStatus as S
from .errors import EsdError

TRANSITIONS: dict[str, frozenset[str]] = {
    S.DRAFT.value: frozenset({S.IN_ROUTE.value, S.CANCELLED.value}),
    S.IN_ROUTE.value: frozenset(
        {S.SIGNED.value, S.REGISTERED.value, S.RETURNED.value, S.REJECTED.value, S.CANCELLED.value}
    ),
    S.SIGNED.value: frozenset({S.REGISTERED.value, S.RETURNED.value, S.REJECTED.value, S.CANCELLED.value}),
    S.REGISTERED.value: frozenset({S.IN_EXECUTION.value, S.CLOSED.value, S.CANCELLED.value}),
    S.IN_EXECUTION.value: frozenset({S.CLOSED.value, S.CANCELLED.value}),
    S.RETURNED.value: frozenset({S.IN_ROUTE.value, S.CANCELLED.value}),
    S.REJECTED.value: frozenset(),
    S.CLOSED.value: frozenset(),
    S.CANCELLED.value: frozenset(),
}


def can_transition(old: str, new: str) -> bool:
    return str(new) in TRANSITIONS.get(str(old), frozenset())


def ensure_transition(old: str, new: str) -> None:
    if not can_transition(old, new):
        raise EsdError(
            "conflict.transition",
            pgettext("esd.error", "Sənədin hazırkı statusunda («{status}») bu əməl mümkün deyil.").format(
                status=S(old).label
            ),
        )


def transition(document, new: str) -> None:
    """Kilidlənmiş sənəd obyektinin statusunu dəyişir (bazaya yazmaq çağıranındır)."""
    ensure_transition(document.status, new)
    document.status = str(new)


__all__ = ["TRANSITIONS", "can_transition", "ensure_transition", "transition"]
