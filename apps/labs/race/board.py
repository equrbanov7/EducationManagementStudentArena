"""«Reytinq» və «İlk tapanlar» — yalnız yarışa QOŞULAN tələbələr görünür; siyahılar keşlənir.

Siyahı bir sorğu ilə qurulur və hamı üçün ortaqdır; baxanın öz xalı isə canlı hesablanıb onun yerinə qoyulur.
Qoşulma, çıxma və ləqəb dəyişikliyi keşin versiyasını artırır — ad dərhal görünür / itir.
"""

from __future__ import annotations

import time
from datetime import datetime, timedelta

from django.core.cache import cache
from django.db.models import Max, Q, Sum
from django.utils import timezone

from ..models.race import RaceAward, RacePlayer, RaceResult
from . import catalog, players

PERIODS = ("week", "month", "semester", "all")
SCOPES = ("all", "faculty", "group")
TOP = 50
BOARD_TTL = {"week": 45, "month": 90, "semester": 120, "all": 180}
FIRSTS_TTL = 60
_STALE = 900
_LOCK = 20
_WAIT_STEPS = 10
_WAIT_SECONDS = 0.1


def cached(key: str, ttl: int, build):
    """Siyahını bir sorğu qurur: qalanları köhnəsini alır, köhnəsi yoxdursa qısa müddət hazır olanı gözləyir."""
    lock = f"{key}:lock"
    hit = cache.get(key)
    now = time.time()
    if hit is not None and now - hit[0] < ttl:
        return hit[1]
    mine = cache.add(lock, 1, _LOCK)
    if not mine:
        if hit is not None:
            return hit[1]
        for _ in range(_WAIT_STEPS):
            time.sleep(_WAIT_SECONDS)
            if (hit := cache.get(key)) is not None:
                return hit[1]
    try:
        value = build()
        cache.set(key, (now, value), ttl + _STALE)
    finally:
        if mine:
            cache.delete(lock)
    return value


def day_start(day=None) -> datetime:
    return timezone.make_aware(datetime.combine(day or timezone.localdate(), datetime.min.time()))


def period_start(period: str) -> datetime | None:
    today = timezone.localdate()
    if period == "week":
        return day_start(today - timedelta(days=today.weekday()))
    if period == "month":
        return day_start(today.replace(day=1))
    if period == "semester":
        from .season import season_of  # dövri idxal: season → board

        return day_start(season_of(today).start)
    return None


def _awards(organization, period: str, room: str):
    rows = RaceAward.objects.filter(organization=organization)
    if (start := period_start(period)) is not None:
        rows = rows.filter(created_at__gte=start)
    return rows.filter(room=room) if room else rows


def _totals() -> dict:
    return {
        "score": Sum("points"),
        "before": Sum("points", filter=Q(created_at__lt=day_start())),
        "last": Max("created_at"),
    }


def _build(organization, period: str, scope: str, unit_id: str, room: str) -> list[dict]:
    rows = _awards(organization, period, room).filter(player__joined_at__isnull=False, player__user__is_active=True)
    if scope != "all":
        rows = rows.filter(**{f"player__{scope}_id": unit_id})
    ranked = list(rows.order_by().values("player_id").annotate(**_totals()).order_by("-score", "last"))
    earlier = sorted((r for r in ranked if r["before"]), key=lambda r: -r["before"])
    past = {r["player_id"]: index for index, r in enumerate(earlier, 1)}
    top = [r["player_id"] for r in ranked[: TOP + 1]]
    people = {p.pk: p for p in RacePlayer.objects.filter(pk__in=top).select_related("user", "group")}
    return [
        {
            "id": str(r["player_id"]),
            "points": r["score"],
            "last": r["last"],
            "past": past.get(r["player_id"]),
            **(_face(people[r["player_id"]]) if r["player_id"] in people else {}),
        }
        for r in ranked
    ]


def _face(player: RacePlayer) -> dict:
    return {
        "name": players.shown_name(player),
        "group": player.group.name if player.group else "",
        "nick": bool(player.display == RacePlayer.Display.NICK and player.nickname),
    }


def _public(row: dict, rank: int, *, me: bool = False, staff: bool = False) -> dict:
    data = {
        "rank": rank,
        "name": row["name"],
        "group": row["group"],
        "points": row["points"],
        "move": row["past"] - rank if row["past"] else None,
        "me": me,
    }
    if staff:
        data |= {"id": row["id"], "nick": row["nick"]}
    return data


def board(user, organization, *, period="week", scope="all", room="", staff=False, limit=TOP) -> dict:
    period = period if period in PERIODS else "week"
    scope = scope if scope in SCOPES else "all"
    room = room if room in catalog.ROOM_SIZES else ""
    person = players.who(user, organization)
    unit_id = {"faculty": person.faculty_id, "group": person.group_id}.get(scope, "")
    if organization is None or (scope != "all" and not unit_id):
        return {"rows": [], "total": 0, "me": None, "period": period, "scope": scope, "room": room}
    version = players.board_version(organization.pk)
    key = f"labs:race:board:{organization.pk}:{version}:{timezone.localdate()}:{period}:{scope}:{unit_id}:{room}"
    entries = cached(key, BOARD_TTL[period], lambda: _build(organization, period, scope, unit_id, room))
    mine = None
    if person.student:
        player = players.find_player(user, organization)
        entries, mine = _place_me(entries, player, _awards(organization, period, room), person)
    my_id = mine.pop("id", None) if mine else None
    rows = [
        _public(row, rank, me=row["id"] == my_id, staff=staff)
        for rank, row in enumerate(entries[:limit], 1)
        if "name" in row
    ]
    return {"rows": rows, "total": len(entries), "me": mine, "period": period, "scope": scope, "room": room}


def _place_me(entries: list[dict], player: RacePlayer | None, awards, person) -> tuple[list[dict], dict]:
    """Baxanın canlı xalı və yeri. Qoşulmayan siyahıya DÜŞMÜR — ona yalnız «qoşulsanız, yeriniz» deyilir."""
    if player is None:
        return entries, {"joined": False, "points": 0, "rank": None, "gap": None, "move": None, "group": person.group}
    live = awards.filter(player=player).aggregate(**_totals())
    points, last = live["score"] or 0, live["last"]
    others = [row for row in entries if row["id"] != str(player.pk)]
    index = sum(1 for row in others if row["points"] > points or (row["points"] == points and row["last"] < last)) if (
        points
    ) else len(others)  # fmt: skip
    joined = player.joined_at is not None
    past = (1 + sum(1 for row in entries if row["past"] and row["id"] != str(player.pk) and
                    row["past"] < _past_of(entries, player))) if joined and live["before"] else None  # fmt: skip
    mine = {
        "id": str(player.pk),
        "joined": joined,
        "name": players.shown_name(player),
        "group": person.group,
        "points": points,
        "rank": index + 1 if points else None,
        "gap": others[index - 1]["points"] - points + 1 if points and index else None,
        "move": past - index - 1 if past and points else None,
    }
    if joined and points:
        own = {"id": mine["id"], "points": points, "last": last, "past": past, "name": mine["name"]}
        own |= {"group": person.group, "nick": _face_is_nick(player)}
        others = [*others[:index], own, *others[index:]]
    return others, mine


def _past_of(entries: list[dict], player: RacePlayer) -> int:
    return next((row["past"] for row in entries if row["id"] == str(player.pk) and row["past"]), len(entries) + 1)


def _face_is_nick(player: RacePlayer) -> bool:
    return bool(player.display == RacePlayer.Display.NICK and player.nickname)


def firsts(user, organization, experiment: str = "") -> dict:
    """``{təcrübə: {"places": [{place, name, group, me}], "free": [boş yerlər]}}`` — qoşulmayanın adı verilmir."""
    if organization is None:
        return {}
    version = players.board_version(organization.pk)

    def build():
        found: dict[str, dict] = {}
        rows = (
            RaceResult.objects.filter(organization=organization, place__isnull=False)
            .select_related("player__user", "player__group")
            .order_by("experiment", "place")
        )
        for row in rows:
            item = found.setdefault(row.experiment, {"places": [], "free": list(catalog.PLACE_POINTS)})
            item["free"].remove(row.place)
            if row.player.joined_at is not None and row.player.user.is_active:
                face = _face(row.player)
                item["places"].append(
                    {"place": row.place, "name": face["name"], "group": face["group"], "user": row.player.user_id}
                )
        return found

    everything = cached(f"labs:race:firsts:{organization.pk}:{version}", FIRSTS_TTL, build)
    chosen = {experiment: everything.get(experiment)} if experiment else everything
    return {
        key: {
            "places": [
                {**{k: v for k, v in place.items() if k != "user"}, "me": place["user"] == user.pk}
                for place in item["places"]
            ],
            "free": item["free"],
        }
        for key, item in chosen.items()
        if item and key in catalog.EXPERIMENTS
    }


def drop_firsts(organization) -> None:
    """Yeni yer tutulanda siyahı dərhal təzələnsin."""
    cache.delete(f"labs:race:firsts:{organization.pk}:{players.board_version(organization.pk)}")


__all__ = ["PERIODS", "SCOPES", "board", "cached", "day_start", "drop_firsts", "firsts"]
