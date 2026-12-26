"""Yarışın fasadı — kabinet API-si (``apps.accounts.views.science_room_race``) yalnız buradan istifadə edir."""

from __future__ import annotations

from . import players, quiz, weekly
from .awards import mark_open, record
from .board import board, firsts
from .catalog import enabled
from .players import Refused, Viewer, find_player, join, leave, reset_nickname, who
from .season import winners as season_winners
from .stats import mine as my_stats
from .stats import staff as staff_stats


def overview(user, organization) -> dict:
    """Dəhlizdəki zolaq: öz xalım, günün viktorinası və həftənin ilk üçlüyü."""
    person = who(user, organization)
    week = board(user, organization, limit=3)
    data = {"student": person.student, "top": week["rows"], "total": week["total"]}
    if person.student:
        player = find_player(user, organization)
        data["me"] = {
            "name": user.get_full_name(),
            "group": person.group,
            "faculty": person.faculty,
            "points": player.points if player else 0,
            "week": week["me"]["points"],
            "rank": week["me"]["rank"],
            "joined": bool(player and player.joined_at),
            "display": player.display if player else "name",
            "nickname": player.nickname if player else "",
            "shown": players.shown_name(player) if player else "",
        }
        data["quiz"] = quiz.brief(quiz.current(user, organization))
        data["route"] = weekly.state(player)
    return data


__all__ = [
    "Refused",
    "Viewer",
    "board",
    "enabled",
    "find_player",
    "firsts",
    "join",
    "leave",
    "mark_open",
    "my_stats",
    "overview",
    "quiz",
    "record",
    "reset_nickname",
    "season_winners",
    "staff_stats",
    "who",
]
