"""CTF tapşırığının tərifi və istifadəçiyə məxsus cavab («flag»).

Hər istifadəçinin cavabı fərqlidir: ``HMAC(SECRET_KEY, istifadəçi, tapşırıq)`` — yoldaşın cavabı işləmir və heç yerdə
saxlanmır. Brauzerə yalnız tapşırığın materialı (şifrəli mətn, şəkil, jurnal) gedir; düzgün cavab, ipucular və izah
yalnız server icazə verəndə göndərilir. Materiallar bütünlüklə uydurmadır: real sistem, ünvan və ya şəxs yoxdur
(IP-lər daxili / sənədləşmə aralığından, domenlər ``.example``).
"""

from __future__ import annotations

import random
from collections.abc import Callable
from dataclasses import dataclass, field
from functools import cached_property

from django.utils.crypto import constant_time_compare, salted_hmac

CATEGORIES = ("crypto", "stego", "web", "forensics", "network", "reverse", "logic")
POINTS = {1: 50, 2: 100, 3: 200}
#: Hər açılan ipucu balın bu faizini aparır.
HINT_COST_PERCENT = 20
FLAG_FORMAT = "WCU{…}"
MAX_ANSWER_CHARS = 120


@dataclass(frozen=True)
class Puzzle:
    """Bir istifadəçi üçün bir tapşırığın sabit variantı — eyni istifadəçi həmişə eyni materialı görür."""

    user_id: int
    challenge_id: str
    word: str

    @cached_property
    def _digest(self) -> bytes:
        return salted_hmac("labs.ctf", f"{self.user_id}:{self.challenge_id}", algorithm="sha256").digest()

    @property
    def flag(self) -> str:
        return f"WCU{{{self.word}_{self._digest[:4].hex()}}}"

    def rng(self) -> random.Random:
        """Materialın qurulması üçün; cavabı təyin edən hissə HMAC-dandır, bu isə yalnız ondan törəyir."""
        return random.Random(self._digest[4:])  # noqa: S311 # nosec B311 — tapşırığın variantı


@dataclass(frozen=True)
class Challenge:
    id: str
    category: str
    level: int
    title: str
    story: str
    hints: tuple[str, str, str]
    why: str
    protect: str
    word: str
    #: Brauzerə gedən material: ``[{"kind": "text" | "image" | "hex" | "packets" | "web" | "code" | "lamps", …}]``.
    parts: Callable[[Puzzle], list[dict]]
    answer: Callable[[Puzzle], str] = field(default=lambda puzzle: puzzle.flag)
    answer_format: str = FLAG_FORMAT
    #: Yüklənən fayl: ``(ad, MIME, baytlar)``.
    file: Callable[[Puzzle], tuple[str, str, bytes]] | None = None
    #: Simulyasiya olunan sayt: ``(puzzle, sorğu) → cavab``. Heç bir real sorğu göndərilmir.
    sim: Callable[[Puzzle, dict], dict] | None = None

    @property
    def points(self) -> int:
        return POINTS[self.level]

    def points_after_hints(self, used: int) -> int:
        return self.points * max(100 - HINT_COST_PERCENT * used, 0) // 100

    def puzzle(self, user_id: int) -> Puzzle:
        return Puzzle(user_id=user_id, challenge_id=self.id, word=self.word)

    def is_correct(self, user_id: int, answer: str) -> bool:
        given = "".join(str(answer or "").split()).lower()
        if not given.startswith("wcu{"):
            given = f"wcu{{{given}}}"
        return constant_time_compare(given, self.answer(self.puzzle(user_id)).lower())


__all__ = ["CATEGORIES", "Challenge", "FLAG_FORMAT", "HINT_COST_PERCENT", "MAX_ANSWER_CHARS", "POINTS", "Puzzle"]
