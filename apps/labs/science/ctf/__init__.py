"""CTF otağı (sahib 2026-12-25) — tapşırıqların reyestri və brauzerə gedən təsvir."""

from __future__ import annotations

from ..progress import lock_seconds
from . import crypto, forensics, logic, network, reverse, stego, web
from .base import CATEGORIES, FLAG_FORMAT, HINT_COST_PERCENT, MAX_ANSWER_CHARS, POINTS, Challenge, Puzzle

CHALLENGES: tuple[Challenge, ...] = tuple(
    challenge for module in (crypto, stego, web, forensics, network, reverse, logic) for challenge in module.CHALLENGES
)
BY_ID = {challenge.id: challenge for challenge in CHALLENGES}


def progress_state(challenge: Challenge, row=None) -> dict:
    """Dəyişən hissə: hər cavab / ipucu sorğusundan sonra qayıdır. İzah yalnız həlldən SONRA açılır."""
    used = row.hints_used if row else 0
    solved = bool(row and row.solved_at)
    state = {
        "solved": solved,
        "attempts": row.attempts if row else 0,
        "hints": list(challenge.hints[: len(challenge.hints) if solved else used]),
        "hints_used": used,
        "worth": row.points if solved else challenge.points_after_hints(used),
        "locked_for": 0 if solved else lock_seconds(row),
    }
    if solved:
        state["why"], state["protect"] = challenge.why, challenge.protect
    return state


def summary(challenge: Challenge, row=None) -> dict:
    return {
        "id": challenge.id,
        "level": challenge.level,
        "points": challenge.points,
        "title": challenge.title,
        "story": challenge.story,
        "format": challenge.answer_format,
        "hints_total": len(challenge.hints),
        "has_file": challenge.file is not None,
        **progress_state(challenge, row),
    }


__all__ = [
    "BY_ID",
    "CATEGORIES",
    "CHALLENGES",
    "Challenge",
    "FLAG_FORMAT",
    "HINT_COST_PERCENT",
    "MAX_ANSWER_CHARS",
    "POINTS",
    "Puzzle",
    "progress_state",
    "summary",
]
