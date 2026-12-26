"""Semestrin qalibləri və fakültələrarası yarış (2026-12-26).

* üçlük və otaq çempionları — yalnız yarışa QOŞULAN tələbələr (ad və ya ləqəb);
* fakültə cədvəli — fakültənin bütün tələbələrinin xalı CƏM kimi: ad yoxdur, ona görə qoşulmayanın xalı da sayılır.

Semestr təqvimlə müəyyən olunur: payız 1 sentyabr – 31 yanvar, yaz 1 fevral – 31 avqust. Bu da oyundur — qiymətə,
davamiyyətə və reytinq balına bağlanmır; söndürmə açarı (``catalog.enabled``) API-ni bütövlükdə bağlayır.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta

from django.db.models import Count, F, Max, Sum, Window
from django.db.models.functions import RowNumber
from django.utils import timezone

from ..models.race import RaceAward, RacePlayer
from . import board, catalog, players

WHICH = ("current", "previous")
TTL = 120
PODIUM = 3


@dataclass(frozen=True)
class Season:
    kind: str  # "fall" | "spring"
    start: date
    end: date

    @property
    def year(self) -> str:
        first = self.start.year if self.kind == "fall" else self.start.year - 1
        return f"{first}/{first + 1}"


def season_of(day: date) -> Season:
    if day.month >= 9:
        return Season("fall", date(day.year, 9, 1), date(day.year + 1, 1, 31))
    if day.month == 1:
        return Season("fall", date(day.year - 1, 9, 1), date(day.year, 1, 31))
    return Season("spring", date(day.year, 2, 1), date(day.year, 8, 31))


def pick(which: str, today: date | None = None) -> Season:
    current = season_of(today or timezone.localdate())
    return season_of(current.start - timedelta(days=1)) if which == "previous" else current


def _awards(organization, season: Season):
    return RaceAward.objects.filter(
        organization=organization,
        created_at__gte=board.day_start(season.start),
        created_at__lt=board.day_start(season.end + timedelta(days=1)),
        player__user__is_active=True,
    )


def _build(organization, season: Season) -> dict:
    rows = _awards(organization, season)
    joined = rows.filter(player__joined_at__isnull=False)
    totals = {"score": Sum("points"), "last": Max("created_at")}
    ranked = list(joined.order_by().values("player_id").annotate(**totals).order_by("-score", "last")[:PODIUM])
    champions: dict[str, dict] = {}
    per_room = joined.filter(room__in=catalog.ROOM_SIZES).order_by().values("room", "player_id").annotate(**totals)
    # Hər otaqdan yalnız birinci sətir bazadan gəlir (otaq × oyunçu cədvəlinin hamısı yox).
    place = Window(RowNumber(), partition_by=F("room"), order_by=[F("score").desc(), F("last").asc()])
    for row in per_room.annotate(place=place).filter(place=1):
        champions.setdefault(row["room"], row)
    wanted = {r["player_id"] for r in ranked} | {r["player_id"] for r in champions.values()}
    people = {p.pk: p for p in RacePlayer.objects.filter(pk__in=wanted).select_related("user", "group")}

    def face(row: dict) -> dict:
        player = people[row["player_id"]]
        return {
            "name": players.shown_name(player),
            "group": player.group.name if player.group else "",
            "points": row["score"],
            "user": player.user_id,
        }

    faculties = (
        rows.filter(player__faculty__isnull=False)
        .order_by()
        .values("player__faculty_id", "player__faculty__name")
        .annotate(points=Sum("points"), players=Count("player_id", distinct=True), last=Max("created_at"))
        .order_by("-points", "last")
    )
    return {
        "podium": [face(row) for row in ranked if row["player_id"] in people],
        "rooms": [{"room": room, **face(row)} for room, row in champions.items() if row["player_id"] in people],
        "faculties": [
            {
                "id": str(row["player__faculty_id"]),
                "name": row["player__faculty__name"],
                "points": row["points"],
                "players": row["players"],
                "average": round(row["points"] / row["players"]) if row["players"] else 0,
            }
            for row in faculties
        ],
    }


def winners(user, organization, which: str = "current") -> dict:
    """Semestrin üçlüyü, otaq çempionları və fakültələrin cədvəli; ``which`` — cari və ya keçən semestr."""
    which = which if which in WHICH else "current"
    today = timezone.localdate()
    season = pick(which, today)
    info = {
        "which": which,
        "kind": season.kind,
        "year": season.year,
        "start": season.start.isoformat(),
        "end": season.end.isoformat(),
        "over": today > season.end,
        "days_left": max(0, (season.end - today).days),
    }
    if organization is None:
        return {"season": info, "podium": [], "rooms": [], "faculties": []}
    version = players.board_version(organization.pk)
    key = f"labs:race:season:{organization.pk}:{version}:{season.start.isoformat()}"
    data = board.cached(key, TTL, lambda: _build(organization, season))
    mine = players.who(user, organization).faculty_id

    def public(row: dict) -> dict:
        return {**{k: v for k, v in row.items() if k != "user"}, "me": row["user"] == user.pk}

    return {
        "season": info,
        "podium": [{"rank": rank, **public(row)} for rank, row in enumerate(data["podium"], 1)],
        "rooms": [public(row) for row in data["rooms"]],
        "faculties": [
            {"rank": rank, **{k: v for k, v in row.items() if k != "id"}, "mine": bool(mine) and row["id"] == mine}
            for rank, row in enumerate(data["faculties"], 1)
        ],
    }


__all__ = ["Season", "WHICH", "pick", "season_of", "winners"]
