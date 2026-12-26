"""Viktorina bankı — YALNIZ serverdə qalır: brauzerə sual cavabsız gedir (``apps.labs.race.quiz``).

Yeni sual: uyğun modula ``Question(...)`` əlavə edin; BİRİNCİ variant həmişə düzgün cavabdır, yerlər sonra qarışdırılır.
Mövcud ``id``-ləri dəyişməyin və silməyin: başlanmış cəhd suala ``id`` ilə istinad edir.
"""

from __future__ import annotations

from . import designroom, engineering, exact, life, newrooms, people, technology
from .base import Question

BANK: tuple[Question, ...] = tuple(
    question
    for module in (exact, life, technology, engineering, people, newrooms, designroom)
    for question in module.QUESTIONS
)
BY_ID = {question.id: question for question in BANK}

__all__ = ["BANK", "BY_ID", "Question"]
