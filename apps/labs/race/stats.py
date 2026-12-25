"""«Statistikam» (yalnız sahibinə), nişanlar və heyət üçün adsız yekunlar."""

from __future__ import annotations

from datetime import timedelta

from django.db.models import Count, Q, Sum
from django.db.models.functions import TruncDate
from django.utils import timezone

from ..models.race import RaceAward, RacePlayer, RaceQuiz, RaceResult
from . import board, catalog, quiz

DAYS = 28
STAFF_TTL = 300


def streak(days: set, today) -> tuple[int, int]:
    """``(cari, ən uzun)`` — ardıcıl günlər; bu gün hələ xal yoxdursa dünənə qədərki sıra qırılmış sayılmır."""
    best = run = 0
    previous = None
    for day in sorted(days):
        run = run + 1 if previous is not None and day - previous == timedelta(days=1) else 1
        best, previous = max(best, run), day
    return (run if previous is not None and today - previous <= timedelta(days=1) else 0), best


def _badges(results, days_best: int, quizzes: dict, points: int) -> list[dict]:
    finished = [r for r in results if r["finished_at"]]
    per_room: dict[str, int] = {}
    for row in finished:
        per_room[row["room"]] = per_room.get(row["room"], 0) + 1
    whole = [room for room, done in per_room.items() if done >= catalog.ROOM_SIZES.get(room, 1 << 30)]
    values = (
        ("first_task", sum(r["tasks_done"] for r in results), 1),
        ("first_lab", len(finished), 1),
        ("ten_labs", len(finished), 10),
        ("explorer", len({r["room"] for r in results}), 5),
        ("whole_room", len(whole), 1),
        ("finder", sum(1 for r in results if r["place"] == 1), 1),
        ("podium", sum(1 for r in results if r["place"]), 5),
        ("streak", days_best, 7),
        ("quiz_ten", quizzes["done"] or 0, 10),
        ("quiz_perfect", quizzes["perfect"] or 0, 1),
        ("flags", per_room.get("ctf", 0), 3),
        ("thousand", points, 1000),
    )
    return [{"id": key, "value": min(value, target), "target": target} for key, value, target in values]


def mine(player: RacePlayer | None) -> dict:
    today = timezone.localdate()
    start = today - timedelta(days=DAYS - 1)
    by_day, results = {}, []
    quizzes = {"done": 0, "perfect": 0, "correct": 0, "played": 0, "best": 0}
    answered = 0
    if player is not None:
        # Bütün günlər bir sorğudur: həm qrafik, həm sıra bundan qurulur (ildə ən çox 365 sətir).
        by_day = dict(
            RaceAward.objects.filter(player=player)
            .order_by()
            .annotate(day=TruncDate("created_at"))
            .values_list("day")
            .annotate(score=Sum("points"))
        )
        results = list(RaceResult.objects.filter(player=player).values("room", "tasks_done", "finished_at", "place"))
        rows = list(RaceQuiz.objects.filter(player=player).values_list("correct", "points", "finished_at", "answers"))
        answered = sum(len(row[3]) for row in rows)
        quizzes = {
            "played": len(rows),
            "done": sum(1 for row in rows if row[2]),
            "perfect": sum(1 for row in rows if row[2] and row[0] == quiz.SIZE),
            "correct": sum(row[0] for row in rows),
            "best": max((row[1] for row in rows), default=0),
        }
    now, best = streak(set(by_day), today)
    done = {room: 0 for room in catalog.ROOM_SIZES}
    for row in results:
        if row["finished_at"] and row["room"] in done:
            done[row["room"]] += 1
    points = player.points if player else 0
    return {
        "points": points,
        "days": [
            {"day": (start + timedelta(days=n)).isoformat(), "points": by_day.get(start + timedelta(days=n), 0)}
            for n in range(DAYS)
        ],
        "streak": {"now": now, "best": best},
        "labs": sum(done.values()),
        "tasks": sum(row["tasks_done"] for row in results),
        "rooms": [{"room": room, "done": done[room], "total": total} for room, total in catalog.ROOM_SIZES.items()],
        "quiz": {**quizzes, "answered": answered},
        "badges": _badges(results, best, quizzes, points),
    }


def staff(organization) -> dict:
    """Yalnız saylar — ad, qrup və ayrı tələbənin nəticəsi YOXDUR."""

    def build() -> dict:
        week = board.day_start(timezone.localdate() - timedelta(days=6))
        results = RaceResult.objects.filter(organization=organization)
        finished = Count("id", filter=Q(finished_at__isnull=False))
        rooms = (
            results.order_by()
            .values("room")
            .annotate(students=Count("player_id", distinct=True), finished=finished, tasks=Sum("tasks_done"))
            .order_by("-students", "room")
        )
        labs = (
            results.order_by()
            .values("experiment")
            .annotate(students=Count("id"), finished=finished)
            .order_by("-students", "experiment")[:12]
        )
        quizzes = RaceQuiz.objects.filter(organization=organization, day__gte=week.date()).aggregate(
            played=Count("id"), done=Count("id", filter=Q(finished_at__isnull=False)), correct=Sum("correct")
        )
        people = RacePlayer.objects.filter(organization=organization).aggregate(
            players=Count("id"), joined=Count("id", filter=Q(joined_at__isnull=False))
        )
        active = RaceAward.objects.filter(organization=organization, created_at__gte=week).aggregate(
            n=Count("player_id", distinct=True)
        )
        return {
            "people": {**people, "active": active["n"]},
            "quiz": {key: value or 0 for key, value in quizzes.items()},
            "rooms": list(rooms),
            "labs": [row for row in labs if row["experiment"] in catalog.EXPERIMENTS],
        }

    return board.cached(f"labs:race:staff:{organization.pk}", STAFF_TTL, build)


__all__ = ["mine", "staff", "streak"]
