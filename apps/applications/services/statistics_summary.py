"""«Müraciət statistikası» — yekunlar (KPI, bölgülər, cavab gözləyənlər, cavab verənlər).

Süzgəcli dəst :func:`.statistics.filtered_queryset`-dən bir dəfə dar sütunlarla oxunur və Python-da sayılır:
müraciət sayı təşkilat üzrə minlərlədir, bölgülər isə müxtəlif oxlarda (növ, ailə, fakültə, kafedra, şöbə, şəxs) —
hər ox üçün ayrıca GROUP BY sorğusu əvəzinə tək keçid həm sadə, həm sürətlidir. Cavab verənlər ayrıca bir
sorğudur (hadisə cədvəli).
"""

from __future__ import annotations

from collections import Counter, defaultdict
from statistics import median

from django.contrib.auth import get_user_model
from django.db.models import F
from django.utils import timezone
from django.utils.translation import pgettext

from ..constants import OPEN_STATUSES, ApplicationStatus, SenderFamily
from ..models import ApplicationEvent
from .statistics import (
    ANSWER_KINDS,
    FINISHED_STATUSES,
    UnitIndex,
    duration_label,
    filtered_queryset,
    hours_between,
)

#: statistics.CTX ilə eyni — literal saxlanılır ki, i18n mənbə skaneri görsün.
CTX = "applications.statistics"
TOP_LIMIT = 10

_FIELDS = (
    "id",
    "kind_id",
    "kind__label",
    "sender_family",
    "sender_scope_unit__path",
    "current_unit__code",
    "current_unit__name",
    "status",
    "submitted_at",
    "first_answer_at",
    "finished_at",
    "sla_due_on",
    "assigned_to_id",
    "created_by_id",
)


def _share(part, total) -> int:
    return round(100 * part / total) if total else 0


def _median_label(values) -> str:
    values = [value for value in values if value is not None]
    return duration_label(median(values)) if values else "—"


class _Bucket:
    """Bir oxun bir dəyəri üzrə sayğaclar (növ, şöbə, fakültə …)."""

    __slots__ = ("count", "open", "unanswered", "overdue", "response", "resolution")

    def __init__(self):
        self.count = self.open = self.unanswered = self.overdue = 0
        self.response, self.resolution = [], []

    def add(self, row):
        self.count += 1
        self.open += row["is_open"]
        self.unanswered += row["is_unanswered"]
        self.overdue += row["is_overdue"]
        self.response.append(row["response"])
        self.resolution.append(row["resolution"])

    def payload(self, key, label, total) -> dict:
        return {
            "key": key,
            "label": label,
            "count": self.count,
            "share": _share(self.count, total),
            "open": self.open,
            "unanswered": self.unanswered,
            "overdue": self.overdue,
            "response_label": _median_label(self.response),
            "resolution_label": _median_label(self.resolution),
        }


def _ranked(buckets: dict, labels: dict, total: int, *, limit=None, key=lambda item: -item.count) -> list:
    ordered = sorted(buckets.items(), key=lambda pair: (key(pair[1]), str(labels.get(pair[0], ""))))
    items = [bucket.payload(k, labels.get(k) or "—", total) for k, bucket in ordered]
    return items[:limit] if limit else items


def _read(organization, filters) -> list:
    today = timezone.localdate()
    index = UnitIndex(organization)
    rows = []
    for values in filtered_queryset(organization, filters).values(*_FIELDS):
        status = values["status"]
        is_open = status in OPEN_STATUSES
        faculty_id, faculty, chair_id, chair = index.resolve(values["sender_scope_unit__path"])
        finished = values["finished_at"] if status in FINISHED_STATUSES else None
        rows.append(
            {
                **values,
                "is_open": is_open,
                "is_closed": not is_open,
                "is_unanswered": is_open and values["first_answer_at"] is None,
                "is_overdue": is_open
                and status != ApplicationStatus.WAITING_INFO
                and values["sla_due_on"] is not None
                and values["sla_due_on"] < today,
                "on_time": (
                    None
                    if finished is None or values["sla_due_on"] is None
                    else timezone.localtime(finished).date() <= values["sla_due_on"]
                ),
                "response": hours_between(values["submitted_at"], values["first_answer_at"]),
                "resolution": hours_between(values["submitted_at"], finished),
                "faculty_id": faculty_id,
                "faculty": faculty,
                "chair_id": chair_id,
                "chair": chair,
            }
        )
    return rows


def _people(user_ids) -> dict:
    users = get_user_model().objects.filter(pk__in=list(user_ids)).only("id", "username", "first_name", "last_name")
    return {user.pk: user for user in users}


def _person_payload(user, count, extra=None) -> dict:
    name = (user.get_full_name().strip() or user.username) if user is not None else "—"
    return {"label": name, "username": getattr(user, "username", ""), "count": count, **(extra or {})}


def _responders(organization, application_ids, people_limit) -> list:
    """Ən çox cavab verən əməkdaşlar: neçə müraciətə (fərqli) cavab yazıb + orta (median) ilk cavab müddəti."""
    if not application_ids:
        return []
    events = (
        ApplicationEvent.objects.filter(
            organization=organization,
            application_id__in=application_ids,
            kind__in=ANSWER_KINDS,
            is_internal=False,
            actor__isnull=False,
        )
        .exclude(actor_id=F("application__created_by_id"))
        .values_list("actor_id", "application_id")
        .distinct()
    )
    per_actor = Counter(actor for actor, _application in events)
    top = per_actor.most_common(people_limit)
    people = _people(actor for actor, _count in top)
    return [_person_payload(people.get(actor), count) for actor, count in top]


def summary(organization, filters) -> dict:
    rows = _read(organization, filters)
    total = len(rows)
    result = {"total": total}
    if not total:
        return result

    by_kind, by_family, by_faculty, by_chair, by_unit, by_status = (defaultdict(_Bucket) for _ in range(6))
    kind_labels, faculty_labels, chair_labels, unit_labels = {}, {}, {}, {}
    waiting_people = Counter()
    for row in rows:
        by_kind[str(row["kind_id"])].add(row)
        kind_labels[str(row["kind_id"])] = row["kind__label"]
        by_family[row["sender_family"]].add(row)
        by_status[row["status"]].add(row)
        if row["faculty_id"]:
            by_faculty[row["faculty_id"]].add(row)
            faculty_labels[row["faculty_id"]] = row["faculty"]
        if row["chair_id"]:
            by_chair[row["chair_id"]].add(row)
            chair_labels[row["chair_id"]] = row["chair"]
        by_unit[row["current_unit__code"]].add(row)
        unit_labels[row["current_unit__code"]] = row["current_unit__name"]
        if row["is_unanswered"] and row["assigned_to_id"]:
            waiting_people[row["assigned_to_id"]] += 1

    finished = [row for row in rows if row["resolution"] is not None]
    timed = [row["on_time"] for row in finished if row["on_time"] is not None]
    unanswered = sum(row["is_unanswered"] for row in rows)
    families = dict(SenderFamily.choices)
    statuses = dict(ApplicationStatus.choices)
    waiting_top = waiting_people.most_common(TOP_LIMIT)
    people = _people(user_id for user_id, _count in waiting_top)
    units = _ranked(by_unit, unit_labels, total)

    result.update(
        open=sum(row["is_open"] for row in rows),
        closed=sum(row["is_closed"] for row in rows),
        unanswered=unanswered,
        overdue=sum(row["is_overdue"] for row in rows),
        response_label=_median_label(row["response"] for row in rows),
        resolution_label=_median_label(row["resolution"] for row in finished),
        on_time_share=_share(sum(timed), len(timed)) if timed else None,
        by_kind=_ranked(by_kind, kind_labels, total, limit=TOP_LIMIT),
        by_family=_ranked(by_family, {k: str(v) for k, v in families.items()}, total),
        by_faculty=_ranked(by_faculty, faculty_labels, total),
        by_chair=_ranked(by_chair, chair_labels, total, limit=TOP_LIMIT),
        by_status=_ranked(by_status, {k: str(v) for k, v in statuses.items()}, total),
        by_unit=units,
        waiting_units=sorted(
            (unit for unit in units if unit["unanswered"]), key=lambda unit: (-unit["unanswered"], unit["label"])
        ),
        waiting_people=[
            _person_payload(people.get(user_id), count) for user_id, count in waiting_top if user_id in people
        ],
        responders=_responders(organization, [row["id"] for row in rows], TOP_LIMIT),
        unanswered_share=_share(unanswered, total),
    )
    return result


def kpi_note_unanswered(summary_data) -> str:
    return pgettext(CTX, "açıqların %(n)s%%-i") % {"n": _share(summary_data.get("unanswered", 0), summary_data["open"])}


__all__ = ["TOP_LIMIT", "kpi_note_unanswered", "summary"]
