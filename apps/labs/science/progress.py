"""Kod / CTF irəliləyişinin yazılması — sətir kilidi ilə, bir istifadəçinin bir tapşırığı üçün tək sətir."""

from __future__ import annotations

from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from apps.labs.models import ScienceChallengeProgress

#: Ardıcıl bu qədər səhv cavabdan sonra tapşırıq ``LOCK_MINUTES`` dəqiqə bağlanır.
MAX_WRONG_STREAK = 5
LOCK_MINUTES = 10


def progress_map(user, prefix: str) -> dict[str, ScienceChallengeProgress]:
    rows = ScienceChallengeProgress.objects.filter(user=user, challenge__startswith=f"{prefix}:")
    return {row.challenge.split(":", 1)[1]: row for row in rows}


def _locked_row(user, key: str) -> ScienceChallengeProgress:
    """Çağıran ``transaction.atomic`` içində olmalıdır."""
    ScienceChallengeProgress.objects.get_or_create(user=user, challenge=key)
    return ScienceChallengeProgress.objects.select_for_update().get(user=user, challenge=key)


def lock_seconds(row: ScienceChallengeProgress | None) -> int:
    if row is None or row.locked_until is None:
        return 0
    return max(int((row.locked_until - timezone.now()).total_seconds()), 0)


@transaction.atomic
def record_check(user, key: str, *, solved: bool, points: int = 0) -> ScienceChallengeProgress:
    """Kod yoxlamasının nəticəsi — cəhd kilidi yoxdur (icra limiti ayrıca işləyir)."""
    row = _locked_row(user, key)
    row.attempts += 1
    if solved and row.solved_at is None:
        row.solved_at, row.points = timezone.now(), points
    row.save()
    return row


@transaction.atomic
def submit_answer(user, key: str, *, is_correct, points_for) -> tuple[str, ScienceChallengeProgress]:
    """``is_correct()`` yalnız kilid açıqdırsa çağırılır. Nəticə: ``correct`` / ``wrong`` / ``locked`` / ``already``."""
    row = _locked_row(user, key)
    if row.solved_at is not None:
        return "already", row
    if lock_seconds(row) > 0:
        return "locked", row
    row.attempts += 1
    if is_correct():
        row.solved_at, row.points = timezone.now(), points_for(row.hints_used)
        row.wrong_streak, row.locked_until = 0, None
        row.save()
        return "correct", row
    row.wrong_streak += 1
    if row.wrong_streak >= MAX_WRONG_STREAK:
        row.wrong_streak, row.locked_until = 0, timezone.now() + timedelta(minutes=LOCK_MINUTES)
    row.save()
    return "wrong", row


@transaction.atomic
def open_hint(user, key: str, *, total: int) -> ScienceChallengeProgress:
    row = _locked_row(user, key)
    if row.solved_at is None and row.hints_used < total:
        row.hints_used += 1
        row.save(update_fields=["hints_used", "updated_at"])
    return row


__all__ = [
    "LOCK_MINUTES",
    "MAX_WRONG_STREAK",
    "lock_seconds",
    "open_hint",
    "progress_map",
    "record_check",
    "submit_answer",
]
