"""«Günün viktorinası» — 10 sual, gündə bir cəhd; düzgün cavab brauzerə yalnız cavabdan SONRA gedir.

Suallar tarixdən müəyyən olunur və hamıda eynidir; sıra və variantların yeri isə hər tələbədə başqadır. Vaxtı server
ölçür: sual göstəriləndə ``shown_at`` yazılır, cavabdan sonra izah oxunarkən vaxt getmir.
"""

from __future__ import annotations

import random
from datetime import date, timedelta

from django.db import transaction
from django.utils import timezone
from django.utils.translation import pgettext

from ..models.race import RaceQuiz
from . import awards, players
from .catalog import CTX
from .players import Refused
from .quiz_bank import BANK, BY_ID, Question

SIZE = 10
MAX_POINTS = 100
#: Düzgün cavab 6 xaldır; tez cavab (saniyə → əlavə) ən çoxu 10 edir.
CORRECT_POINTS = 6
SPEED = ((10, 4), (18, 3), (28, 2), (40, 1))
#: Gecəyarısından sonra yarımçıq cəhdi bitirmək üçün vaxt.
GRACE = timedelta(hours=1)


def _shuffled(items, seed: str) -> list:
    # Kriptoqrafik məqsəd yoxdur: sıra yalnız gün və tələbə üçün sabit olmalıdır.
    result = list(items)
    random.Random(f"labs.race.quiz:{seed}").shuffle(result)  # noqa: S311 # nosec B311
    return result


def daily_ids(day: date) -> list[str]:
    """Günün sualları: bütün bank dövr edir, fənlər bərabər paylanır, dövr daxilində sual təkrarlanmır."""
    rounds = len(BANK) // SIZE
    cycle, index = divmod(day.toordinal(), rounds)
    by_room: dict[str, list[Question]] = {}
    for question in _shuffled(BANK, f"{cycle}"):
        by_room.setdefault(question.room, []).append(question)
    spread = [
        ((n + 0.5) / len(items), order, question.id)
        for order, items in enumerate(by_room.values())
        for n, question in enumerate(items)
    ]
    return [question_id for _pos, _order, question_id in sorted(spread)[index * SIZE : (index + 1) * SIZE]]


def option_order(attempt_id, question_id: str) -> list[int]:
    return _shuffled(range(4), f"{attempt_id}:{question_id}")


def speed_points(seconds: float) -> int:
    return CORRECT_POINTS + next((extra for limit, extra in SPEED if seconds <= limit), 0)


def _attempts(user, organization):
    return RaceQuiz.objects.filter(organization=organization, player__user=user)


def current(user, organization) -> RaceQuiz | None:
    """Bugünkü cəhd; bugünkü yoxdursa — dünən gecə başlanıb hələ bitməmiş cəhd."""
    if organization is None:
        return None
    today = timezone.localdate()
    rows = list(_attempts(user, organization).filter(day__gte=today - timedelta(days=1)).order_by("-day"))
    for row in rows:
        if row.day == today or (row.finished_at is None and timezone.now() - row.created_at < GRACE):
            return row
    return None


def _asked(row: RaceQuiz, index: int) -> dict:
    question = BY_ID[row.questions[index]]
    options = [question.options[i] for i in option_order(row.pk, question.id)]
    return {"room": question.room, "text": question.text, "options": options}


def _reviewed(row: RaceQuiz, index: int) -> dict:
    question, answer = BY_ID[row.questions[index]], row.answers[index]
    order = option_order(row.pk, question.id)
    return {
        **_asked(row, index),
        "picked": order.index(answer["pick"]),
        "right": order.index(0),
        "ok": answer["ok"],
        "points": answer["points"],
        "seconds": round(answer["ms"] / 1000, 1),
        "why": question.why,
    }


def brief(row: RaceQuiz | None) -> dict:
    """Zolaq üçün qısa vəziyyət — sual mətni yoxdur."""
    state = "ready" if row is None else "done" if row.finished_at else "active"
    return {
        "state": state,
        "answered": len(row.answers) if row else 0,
        "total": len(row.questions) if row else SIZE,
        "points": row.points if row else 0,
        "correct": row.correct if row else 0,
        "max": MAX_POINTS,
    }


def state(row: RaceQuiz | None) -> dict:
    """Tam vəziyyət: yalnız GÖSTƏRİLMİŞ sual (cavabsız) və cavablanmış sualların təhlili."""
    data = brief(row)
    if row is None:
        return data
    data["marks"] = [answer["ok"] for answer in row.answers]
    if row.finished_at:
        data["review"] = [_reviewed(row, index) for index in range(len(row.answers))]
    elif row.shown_at:
        elapsed = (timezone.now() - row.shown_at).total_seconds()
        data["question"] = {**_asked(row, len(row.answers)), "elapsed": max(round(elapsed, 1), 0)}
    return data


def start(user, organization) -> RaceQuiz:
    person = players.who(user, organization)
    if not person.student:
        raise Refused(pgettext(CTX, "Viktorinada yalnız tələbələr iştirak edir."), 403)
    if (row := current(user, organization)) is not None:
        return row
    with transaction.atomic():
        player = players.locked_player(user, organization, person)
        today = timezone.localdate()
        row, _created = RaceQuiz.objects.get_or_create(
            player=player,
            day=today,
            defaults={
                "organization": organization,
                "questions": _shuffled(daily_ids(today), f"{player.pk}:{today}"),
                "shown_at": timezone.now(),
            },
        )
    return row


def _locked(user, organization) -> RaceQuiz:
    """Oyunçu, sonra cəhd kilidlənir — xal yazan digər yolla eyni sıra."""
    row = current(user, organization)
    if row is None:
        raise Refused(pgettext(CTX, "Viktorina başlanmayıb."), 409)
    player = players.locked_player(user, organization, players.who(user, organization))
    row = RaceQuiz.objects.select_for_update().get(pk=row.pk)
    row.player = player
    return row


@transaction.atomic
def answer(user, organization, number, pick) -> tuple[RaceQuiz, dict]:
    """Cari suala TƏK cavab. ``number`` köhnədirsə (ikiqat klik, ikinci tab) heç nə yazılmır."""
    row = _locked(user, organization)
    index = len(row.answers)
    if row.finished_at or row.shown_at is None or type(number) is not int or number != index:
        raise Refused(pgettext(CTX, "Bu suala artıq cavab vermisiniz."), 409)
    if type(pick) is not int or not 0 <= pick < 4:
        raise Refused(pgettext(CTX, "Variantlardan birini seçin."))
    now = timezone.now()
    seconds = max((now - row.shown_at).total_seconds(), 0)
    original = option_order(row.pk, row.questions[index])[pick]
    right = original == 0
    points = speed_points(seconds) if right else 0
    row.answers = [
        *row.answers,
        {"pick": original, "ok": right, "ms": min(int(seconds * 1000), 86_400_000), "points": points},
    ]
    row.shown_at = None
    row.correct += right
    row.points += points
    if len(row.answers) == len(row.questions):
        row.finished_at = now
    row.save(update_fields=["answers", "shown_at", "correct", "points", "finished_at", "updated_at"])
    if points:
        awards.set_quiz_points(row.player, row.day, row.points)
    return row, _reviewed(row, index)


@transaction.atomic
def advance(user, organization) -> RaceQuiz:
    """Növbəti sualı açır və vaxtını başladır; artıq açıqdırsa vaxt sıfırlanmır."""
    row = _locked(user, organization)
    if row.finished_at is None and row.shown_at is None:
        row.shown_at = timezone.now()
        row.save(update_fields=["shown_at", "updated_at"])
    return row


__all__ = ["MAX_POINTS", "SIZE", "advance", "answer", "brief", "current", "daily_ids", "start", "state"]
