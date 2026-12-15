"""«Dəyişikliklərə nəzarət» — tapıntı sətrinin ətraflı izahı (sahib 2026-12-15).

Sahib: «üzərinə klik edəndə modal açılsın, izah kimi — əvvəl belə idi, sonra belə oldu». Jurnal qaydalarının
(:data:`DETAIL_RULES`) hər sətri bir şəxsin bir saatda / bir gündə etdiyi dəyişiklikləri TOPLAYIR; burada həmin
sətrin xanaları qaydanın EYNİ meyarı ilə yenidən seçilir (:mod:`change_oversight_rules`):

* ``bulk`` / ``many_journals`` — yazılmış xananın düzəlişi (ilk daxiletmə sayılmır; «Data bərpası» və rədd
  olunan cəhdlər ayrıca qaydadır);
* ``after_hours`` — eyni, yalnız 22:00–07:00 və ya bazar günü edilənlər;
* ``override`` — «Data bərpası» sətirlərinin bütün xanaları + səbəb;
* ``refused`` — sistemin rədd etdiyi cəhdlər (müəllim nəyi nəyə dəyişmək istəyib);
* ``view_as`` — «başqasının adından» möhürlü sətirlərin xanaları (əsl aktor ayrıca göstərilir).

Parametrlər müştəridən gəlir, amma YALNIZ seçim üçündür: təşkilat aktiv təşkilatdır (qapı view-dadır), pəncərə
bir saat / bir gündür. YALNIZ OXU — ``AuditLog(organization, -created_at)`` indeksi üzərindən.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from urllib.parse import urlencode

from django.core.exceptions import ValidationError
from django.utils import timezone

from apps.accounts.services.change_oversight_rules import (
    GRADE_PREFIX,
    IMPERSONATION_KEY,
    OVERRIDE_TYPE,
    REFUSED_TYPE,
    THRESHOLDS,
)

DETAIL_RULES = ("bulk", "many_journals", "after_hours", "override", "refused", "view_as")
#: Modalda göstərilən xana tavanı (jurnallar arasında ədalətlə bölünür); ümumi say tam verilir.
CELL_LIMIT = 200
#: Bir şəxsin bir gündəki audit sətri tavanı (hər sətir bir saxlamadır; tək sətirdə yüzlərlə xana ola bilər).
AUDIT_ROW_LIMIT = 3000
_HOUR_FORMAT = "%Y-%m-%dT%H"
_CORRECTION_RULES = ("bulk", "many_journals", "after_hours")


@dataclass(frozen=True)
class DetailQuery:
    rule: str
    user_id: int
    start: datetime
    end: datetime


def query_string(rule: str, row: dict) -> str:
    """Şablon üçün ``rule=&user=&day=`` (və ya ``hour=``); ətraflı izahı olmayan sətirdə boş sətir."""
    user_id = row.get("user_id")
    if rule not in DETAIL_RULES or not user_id:
        return ""
    if rule == "bulk":
        bucket = row.get("bucket")
        if not isinstance(bucket, datetime):
            return ""
        return urlencode({"rule": rule, "user": user_id, "hour": bucket.strftime(_HOUR_FORMAT)})
    day = row.get("day")
    if not isinstance(day, date):
        return ""
    return urlencode({"rule": rule, "user": user_id, "day": day.isoformat()})


def _aware(value: datetime) -> datetime:
    return timezone.make_aware(value, timezone.get_current_timezone())


def parse_query(params, *, today: date | None = None) -> DetailQuery | None:
    """GET parametrləri → :class:`DetailQuery`; səhv / gələcək tarix → ``None`` (400)."""
    from django.contrib.auth import get_user_model

    rule = str(params.get("rule") or "")
    if rule not in DETAIL_RULES:
        return None
    try:
        user_id = get_user_model()._meta.pk.to_python(str(params.get("user") or "").strip()[:20])
    except ValidationError:
        return None
    if not user_id:
        return None
    today = today or timezone.localdate()
    if rule == "bulk":
        try:
            hour = datetime.strptime(str(params.get("hour") or "").strip()[:13], _HOUR_FORMAT)
        except ValueError:
            return None
        if hour.date() > today:
            return None
        start = _aware(hour)
        return DetailQuery(rule=rule, user_id=user_id, start=start, end=start + timedelta(hours=1))
    try:
        day = date.fromisoformat(str(params.get("day") or "").strip()[:10])
    except ValueError:
        return None
    if day > today:
        return None
    start = _aware(datetime.combine(day, time.min))
    end = _aware(datetime.combine(day + timedelta(days=1), time.min))
    return DetailQuery(rule=rule, user_id=user_id, start=start, end=end)


def _audit_rows(organization, query: DetailQuery) -> list[dict]:
    from django.apps import apps as django_apps

    audit_log = django_apps.get_model("audit", "AuditLog")
    queryset = audit_log.objects.filter(
        organization=organization,
        user_id=query.user_id,
        created_at__gte=query.start,
        created_at__lt=query.end,
        resource_type__startswith=GRADE_PREFIX,
    )
    if query.rule == "override":
        queryset = queryset.filter(resource_type=OVERRIDE_TYPE)
    elif query.rule == "refused":
        queryset = queryset.filter(resource_type=REFUSED_TYPE)
    elif query.rule in _CORRECTION_RULES:
        queryset = queryset.exclude(resource_type__in=(OVERRIDE_TYPE, REFUSED_TYPE))
    fields = ("resource_id", "resource_type", "created_at", "changes", "new_values")
    return list(queryset.order_by("created_at", "id").values(*fields)[:AUDIT_ROW_LIMIT])


def _json_list(value) -> list:
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except ValueError:
            return []
    return value if isinstance(value, list) else []


def _text(value):
    """``jsonb ->> 'x'`` ilə eyni mətn forması (qaydanın SQL müqayisəsi ilə uyğun)."""
    if value is None or isinstance(value, str):
        return value
    if isinstance(value, bool):
        return "true" if value else "false"
    return json.dumps(value, ensure_ascii=False)


def is_correction(change) -> bool:
    """``_CORRECTED_CELLS`` SQL-i ilə eyni: köhnə dəyər yazılı idi və yenisi fərqlidir."""
    if not isinstance(change, dict) or "old" not in change:
        return False
    old = _text(change.get("old"))
    return (old or "") not in ("", "—") and old != _text(change.get("new"))


def is_after_hours(moment: datetime) -> bool:
    local = timezone.localtime(moment)
    late, early = THRESHOLDS["after_hours_start"], THRESHOLDS["after_hours_end"]
    return local.hour >= late or local.hour < early or local.weekday() == 6


def _impersonator(changes) -> str:
    for change in changes:
        if isinstance(change, dict) and IMPERSONATION_KEY in change and "student" not in change:
            return str((change.get(IMPERSONATION_KEY) or {}).get("username") or "")[:150]
    return ""


def _row_cells(rule, row, changes) -> list[dict]:
    values = row.get("new_values") if isinstance(row.get("new_values"), dict) else {}
    base = {
        "journal_id": row.get("resource_id") or "",
        "kind": (row.get("resource_type") or "").rsplit(".", 1)[-1],
        "created_at": row.get("created_at"),
        "reason": str(values.get("reason") or ""),
    }
    cells = []
    for change in changes:
        if not isinstance(change, dict) or (IMPERSONATION_KEY in change and "student" not in change):
            continue
        if rule in _CORRECTION_RULES and not is_correction(change):
            continue
        cells.append({**base, **{key: change.get(key) for key in ("student", "item", "old", "new")}})
    return cells


def collect_cells(organization, query: DetailQuery) -> tuple[list[dict], list[str]]:
    """Qaydaya uyğun xanalar (vaxt sırası ilə) + «başqasının adından» əsl aktorlar."""
    cells: list[dict] = []
    real_actors: list[str] = []
    for row in _audit_rows(organization, query):
        if query.rule == "after_hours" and not is_after_hours(row["created_at"]):
            continue
        changes = _json_list(row.get("changes"))
        actor = _impersonator(changes)
        if query.rule == "view_as" and not actor:
            continue
        if actor and actor not in real_actors:
            real_actors.append(actor)
        cells.extend(_row_cells(query.rule, row, changes))
    return cells, real_actors


def _actor(user_id) -> dict:
    from django.contrib.auth import get_user_model

    user = get_user_model().objects.filter(pk=user_id).only("username", "first_name", "last_name").first()
    if user is None:
        return {"name": "—", "username": ""}
    return {"name": user.get_full_name() or user.username, "username": user.username}


def build_detail(organization, query: DetailQuery) -> dict:
    """Modalın JSON-u: aktor, pəncərə, jurnallar üzrə xanalar (əvvəl → sonra), tavan bayrağı."""
    from apps.registrar.public import oversight_cells

    cells, real_actors = collect_cells(organization, query)
    start, end = timezone.localtime(query.start), timezone.localtime(query.end)
    payload = oversight_cells.present(cells, limit=CELL_LIMIT)
    payload.update(
        ok=True,
        rule=query.rule,
        actor=_actor(query.user_id),
        real_actors=real_actors,
        window={
            "start": start.isoformat(),
            "end": end.isoformat(),
            "label": (
                start.strftime("%d.%m.%Y %H:%M") + "–" + end.strftime("%H:%M")
                if query.rule == "bulk"
                else start.strftime("%d.%m.%Y")
            ),
        },
        limit=CELL_LIMIT,
    )
    return payload


__all__ = ["CELL_LIMIT", "DETAIL_RULES", "DetailQuery", "build_detail", "parse_query", "query_string"]
