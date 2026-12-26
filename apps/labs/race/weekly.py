"""«Həftənin marşrutu» (2026-12-26): hər həftə üç fərqli otaqdan üç təcrübə — hamısını bitirənə əlavə xal.

Marşrut həftənin tarixindən toxumlanır və hər tələbə üçün onun həftədən ƏVVƏL bitirdiyi təcrübələr atlanır, yəni
köhnə iştirakçıya da təzə iş düşür. Bu da oyundur: xal yalnız yarışa aiddir, qiymətə və davamiyyətə bağlanmır.
"""

from __future__ import annotations

import hashlib
from datetime import date, timedelta

from django.utils import timezone

from ..models.race import RaceAward, RacePlayer, RaceResult
from . import catalog

SIZE = 3
POINTS = 60


def week_start(day: date | None = None) -> date:
    day = day or timezone.localdate()
    return day - timedelta(days=day.weekday())


def order(week: date) -> list[str]:
    """Həftənin qarışdırılmış sırası — hamı üçün eynidir.

    Hər adın öz sabit açarı var: kataloqa yeni təcrübə düşəndə qalanların sırası (və başlanmış marşrut) pozulmur.
    """
    stamp = week.isoformat()
    return sorted(catalog.EXPERIMENTS, key=lambda name: hashlib.sha256(f"lab-route:{stamp}:{name}".encode()).digest())


def route(week: date, finished_before: set[str]) -> list[str]:
    """Sıradan ilk ``SIZE`` təcrübə: əvvəl bitirilənlər atlanır, otaqlar təkrarlanmır (çatmasa, təkrarlana bilər)."""
    fresh = [name for name in order(week) if name not in finished_before]
    chosen: list[str] = []
    rooms: set[str] = set()
    for name in fresh:
        if catalog.EXPERIMENTS[name][0] not in rooms:
            chosen.append(name)
            rooms.add(catalog.EXPERIMENTS[name][0])
        if len(chosen) == SIZE:
            return chosen
    for name in fresh:
        if name not in chosen:
            chosen.append(name)
        if len(chosen) == SIZE:
            break
    return chosen


def _finished(player: RacePlayer | None) -> dict[str, date]:
    if player is None:
        return {}
    rows = RaceResult.objects.filter(player=player, finished_at__isnull=False).values_list("experiment", "finished_at")
    return {name: timezone.localtime(at).date() for name, at in rows if name in catalog.EXPERIMENTS}


def _split(player: RacePlayer | None, week: date, extra: str = "") -> tuple[list[str], set[str]]:
    finished = _finished(player)
    items = route(week, {name for name, day in finished.items() if day < week and name != extra})
    done = {name for name in items if name in finished or name == extra}
    return items, done


def state(player: RacePlayer | None) -> dict:
    """Zolaq üçün: marşrutun təcrübələri, hansı bitib, bonus alınıbmı."""
    week = week_start()
    items, done = _split(player, week)
    claimed = bool(player) and RaceAward.objects.filter(player=player, key=_key(week)).exists()
    return {
        "week": week.isoformat(),
        "items": [{"experiment": n, "room": catalog.EXPERIMENTS[n][0], "done": n in done} for n in items],
        "done": len(done),
        "total": len(items),
        "points": POINTS,
        "claimed": claimed,
    }


def _key(week: date) -> str:
    return f"route:{week.isoformat()}"


def bonus(player: RacePlayer, experiment: str) -> tuple[str, int] | None:
    """``experiment`` indicə bitib (hələ yazılmayıb): marşrut tamamlandısa ``(açar, xal)``. Çağıran oyunçunu kilidləyib."""
    week = week_start()
    items, done = _split(player, week, extra=experiment)
    if experiment not in items or len(items) < SIZE or len(done) < len(items):
        return None
    if RaceAward.objects.filter(player=player, key=_key(week)).exists():
        return None
    return _key(week), POINTS


__all__ = ["POINTS", "SIZE", "bonus", "order", "route", "state", "week_start"]
