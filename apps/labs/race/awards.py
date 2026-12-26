"""Xalın yazılması — hər səbəb bir dəfə, qısa tranzaksiyada; xəta işin saxlanmasına HEÇ VAXT mane olmur.

Adi təcrübələrdə bitmiş tapşırıqları brauzer bildirir (say serverdəki cədvəllə məhdudlaşır). Kod və CTF otaqlarında
brauzerin sözü nəzərə alınmır: say yalnız serverin yoxladığı həllərdən götürülür.
"""

from __future__ import annotations

import logging
from datetime import timedelta

from django.core.cache import cache
from django.db import IntegrityError, transaction
from django.utils import timezone

from ..models import ScienceChallengeProgress
from ..models.race import RaceAward, RacePlayer, RaceResult
from ..science import code_tasks, ctf
from . import board, catalog, players, weekly

logger = logging.getLogger(__name__)

Kind = RaceAward.Kind
OPEN_TTL = 6 * 3600
SEEN_TTL = 3600


def _open_key(user, organization, experiment: str) -> str:
    return f"labs:race:open:{organization.pk}:{user.pk}:{experiment}"


def mark_open(user, organization, experiment: str) -> None:
    """Təcrübənin açıldığı an — bazaya yazılmır; «həddən artıq tez» yoxlaması üçündür."""
    if organization is None or experiment not in catalog.EXPERIMENTS:
        return
    try:
        cache.add(_open_key(user, organization, experiment), timezone.now(), OPEN_TTL)
    except Exception:  # noqa: BLE001 — keş nasazlığı təcrübəni açmağa mane olmamalıdır
        logger.warning("lab race: open mark failed", exc_info=True)


def _checked_keys(experiment: str) -> list[str] | None:
    """Serverin özü yoxladığı otaqlar: ``ScienceChallengeProgress`` açarları; qalanlarında ``None``."""
    prefix, _, name = experiment.partition("_")
    if prefix == "code":
        return [f"code:{task.id}" for task in code_tasks.TASKS if task.set == name]
    if prefix == "ctf":
        return [f"ctf:{item.id}" for item in ctf.CHALLENGES if item.category == name]
    return None


def _checked(user, keys: list[str]) -> int:
    return ScienceChallengeProgress.objects.filter(user=user, challenge__in=keys, solved_at__isnull=False).count()


def _solved_earlier(user, keys: list[str]) -> bool:
    """Kod və CTF: son həll indicə olmayıbsa, otaq yarışdan əvvəl bitib — yer verilmir."""
    fresh = timezone.now() - timedelta(minutes=1)
    return not ScienceChallengeProgress.objects.filter(user=user, challenge__in=keys, solved_at__gte=fresh).exists()


def _count(tasks) -> int:
    return len({item for item in tasks if isinstance(item, str)}) if isinstance(tasks, (list, tuple)) else 0


def record(user, organization, experiment: str, tasks=(), before=()) -> dict | None:
    """Təcrübənin vəziyyəti saxlanandan sonra çağırılır. Yeni xal varsa təsviri, yoxdursa ``None``.

    ``before`` — bundan əvvəlki saxlamadakı tapşırıqlar: iş artıq bitmişdisə, xal verilir, «ilk tapan» yeri verilmir.
    """
    try:
        if organization is None or experiment not in catalog.EXPERIMENTS or not catalog.enabled():
            return None
        mark_open(user, organization, experiment)
        keys = _checked_keys(experiment)
        claimed = _count(tasks)
        room, total = catalog.EXPERIMENTS[experiment]
        seen_key = f"labs:race:seen:{organization.pk}:{user.pk}:{experiment}"
        seen = cache.get(seen_key) or 0
        # Avtomatik saxlama tez-tez gəlir: yeni tapşırıq yoxdursa baza sorğusu da yoxdur.
        if seen >= total or (keys is None and min(claimed, total) <= seen):
            return None
        started = cache.get(_open_key(user, organization, experiment)) or timezone.now()
        # Bütün sorğular savepoint içindədir: xəta işi saxlayan xarici tranzaksiyanı pozmur.
        with transaction.atomic():
            person = players.who(user, organization)
            if not person.student:
                return None
            done = min(claimed if keys is None else _checked(user, keys), total)
            earned = None
            if done > seen:
                old = _count(before) >= total if keys is None else _solved_earlier(user, keys)
                earned = _award(user, organization, person, experiment, room, total, done, started, old)
            transaction.on_commit(lambda: cache.set(seen_key, done, SEEN_TTL))
        return earned
    except Exception:  # noqa: BLE001 — yarış işin saxlanmasını poza bilməz
        logger.exception("lab race: award failed (%s)", experiment)
        return None


def _award(user, organization, person, experiment, room, total, done, started, old) -> dict | None:
    player = players.locked_player(user, organization, person)
    result, _created = RaceResult.objects.get_or_create(
        player=player,
        experiment=experiment,
        defaults={"organization": organization, "room": room, "started_at": started},
    )
    if done <= result.tasks_done:
        return None
    rows = [(Kind.TASK, f"task:{experiment}:{done}", (done - result.tasks_done) * catalog.TASK_POINTS, room)]
    now = timezone.now()
    result.tasks_done = done
    if done >= total and result.finished_at is None:
        result.finished_at = now
        rows.append((Kind.FINISH, f"finish:{experiment}", catalog.FINISH_POINTS, room))
        # «Həftənin marşrutu»: üçüncü təcrübə də bitdisə əlavə xal; otağa yazılmır (otaq reytinqini şişirtmir).
        if (route := weekly.bonus(player, experiment)) is not None:
            rows.append((Kind.FINISH, *route, ""))
        slow_enough = now - result.started_at >= timedelta(seconds=catalog.MIN_SECONDS_PER_TASK * total)
        if slow_enough and not old and _recent_places(player, now) < catalog.PLACES_PER_HOUR:
            result.place = _take_place(result)
        if result.place:
            transaction.on_commit(lambda: board.drop_firsts(organization))
            rows.append((Kind.PLACE, f"place:{experiment}", catalog.PLACE_POINTS[result.place], room))
    result.save(update_fields=["tasks_done", "finished_at", "updated_at"])
    RaceAward.objects.bulk_create(
        RaceAward(organization=organization, player=player, room=where, kind=kind, key=key, points=points)
        for kind, key, points, where in rows
    )
    earned = sum(points for _kind, _key, points, _where in rows)
    player.points += earned
    player.save(update_fields=["points", "updated_at"])
    return {
        "experiment": experiment,
        "earned": earned,
        "points": player.points,
        "finished": result.finished_at == now,
        "place": result.place if result.finished_at == now else None,
        "joined": player.joined_at is not None,
        "route": any(key.startswith("route:") for _kind, key, _points, _where in rows),
    }


def _recent_places(player: RacePlayer, now) -> int:
    recent = RaceResult.objects.filter(player=player, place__isnull=False, finished_at__gte=now - timedelta(hours=1))
    return recent.count()


def void_player(player_id, organization) -> dict:
    """Saxta xalı ləğv edir: xal və yerlər silinir, bitmiş işlər qalır (təkrar xal gəlmir). Çağıran audit yazır."""
    with transaction.atomic():
        player = RacePlayer.objects.select_for_update().get(pk=player_id, organization=organization)
        places = RaceResult.objects.filter(player=player, place__isnull=False)
        summary = {"points": player.points, "places": sorted(places.values_list("experiment", flat=True))}
        places.update(place=None, updated_at=timezone.now())
        RaceAward.objects.filter(player=player).delete()
        player.points = 0
        player.save(update_fields=["points", "updated_at"])
        transaction.on_commit(lambda: board.drop_firsts(organization))
        players.bump_board(organization.pk)
    return summary


def _take_place(result: RaceResult) -> int | None:
    """1–3-cü yerdən ilk boşu. Eyni anda iki tələbə gəlsə təklik məhdudiyyəti ikincini növbəti yerə ötürür."""
    taken = set(
        RaceResult.objects.filter(
            organization_id=result.organization_id, experiment=result.experiment, place__isnull=False
        ).values_list("place", flat=True)
    )
    for place in catalog.PLACE_POINTS:
        if place in taken:
            continue
        try:
            with transaction.atomic():
                RaceResult.objects.filter(pk=result.pk).update(place=place)
            return place
        except IntegrityError:
            continue
    return None


def set_quiz_points(player: RacePlayer, day, points: int) -> None:
    """Viktorinanın xalı bir sətirdir və cavab verildikcə artır; çağıran oyunçunun sətrini kilidləyib."""
    row, _created = RaceAward.objects.get_or_create(
        player=player,
        key=f"quiz:{day.isoformat()}",
        defaults={"organization_id": player.organization_id, "kind": Kind.QUIZ, "points": 0},
    )
    if points <= row.points:
        return
    player.points += points - row.points
    row.points = points
    row.save(update_fields=["points"])
    player.save(update_fields=["points", "updated_at"])


__all__ = ["mark_open", "record", "set_quiz_points", "void_player"]
