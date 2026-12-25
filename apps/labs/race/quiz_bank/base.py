"""Bir viktorina sualı və modulların sıx yazılışı."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Question:
    id: str
    room: str
    text: str
    #: Dörd variant; birincisi düzgündür.
    options: tuple[str, str, str, str]
    #: Cavabdan sonra göstərilən bir cümləlik izah.
    why: str


def section(room: str, prefix: str, rows) -> tuple[Question, ...]:
    """``(mətn, (düz, səhv, səhv, səhv), izah)`` sətirlərindən suallar; ``id`` sıra nömrəsindən alınır."""
    return tuple(Question(f"{prefix}{n:02d}", room, *row) for n, row in enumerate(rows, 1))


__all__ = ["Question", "section"]
