"""Kurs statistikasının zaman sırası — dövr seçimi + SVG sütun qrafikinin həndəsəsi (2026-12-02).

Qrafik SERVERDƏ çəkilir: ``<rect>`` atributları (x / y / height) CSP-yə tabe deyil (inline stil və JS yoxdur),
kitabxana yüklənmir. Tək sıra — «unikal baxanlar» (bir rəng, ``--ems-*`` tokeni CSS-də); hər sütunun ``<title>``-ı
tarix + baxan + baxış sayını verir, cədvəl görünüşü (`<details>`) ekran oxuyucu və çap üçündür.

Dövr ≤ 90 gün → gündəlik sütunlar; daha uzun dövr (365 gün / «Hamısı») → həftəlik sütunlar (son 52 həftə).
"""

from __future__ import annotations

from datetime import timedelta

from django.db.models import Count, Sum
from django.db.models.functions import TruncWeek
from django.utils import timezone
from django.utils.translation import pgettext

CTX = "courses.analytics"
PERIODS = ("7", "30", "90", "365", "all")
DEFAULT_PERIOD = "30"
_DAYS = {"7": 7, "30": 30, "90": 90, "365": 365, "all": None}
_DAILY_MAX = 90
_WEEKS = 52

# SVG həndəsəsi (viewBox vahidləri; şəkil konteynerin enini doldurur).
_BAR_W = 8
_GAP = 2
_PLOT_H = 120


def period_label(key: str) -> str:
    return {
        "7": pgettext(CTX, "Son 7 gün"),
        "30": pgettext(CTX, "Son 30 gün"),
        "90": pgettext(CTX, "Son 90 gün"),
        "365": pgettext(CTX, "Son 1 il"),
        "all": pgettext(CTX, "Bütün vaxt"),
    }[key]


def period_options():
    return [{"value": key, "label": period_label(key)} for key in PERIODS]


def clean_period(value) -> str:
    value = (value or "").strip()
    return value if value in _DAYS else DEFAULT_PERIOD


def period_since(key: str, today=None):
    """Dövrün ilk günü (daxil) və ya ``None`` («Bütün vaxt»)."""
    days = _DAYS[key]
    if days is None:
        return None
    today = today or timezone.localdate()
    return today - timedelta(days=days - 1)


def build_series(view_days, period: str, today=None) -> dict:
    """``view_days`` — artıq süzülmüş ``CourseViewDay`` queryset-i (kurs / kurslar). Tək GROUP BY sorğusu."""
    today = today or timezone.localdate()
    days = _DAYS[period]
    weekly = days is None or days > _DAILY_MAX
    if weekly:
        last_monday = today - timedelta(days=today.weekday())
        buckets = [last_monday - timedelta(weeks=n) for n in range(_WEEKS - 1, -1, -1)]
        start = buckets[0]
        rows = (
            view_days.filter(day__gte=start)
            .annotate(bucket=TruncWeek("day"))
            .order_by()
            .values("bucket")
            .annotate(viewers=Count("user_id", distinct=True), views=Sum("views"))
        )
        by_bucket = {_as_date(row["bucket"]): row for row in rows}
    else:
        buckets = [today - timedelta(days=n) for n in range(days - 1, -1, -1)]
        rows = (
            view_days.filter(day__gte=buckets[0])
            .order_by()
            .values("day")
            .annotate(viewers=Count("user_id", distinct=True), views=Sum("views"))
        )
        by_bucket = {row["day"]: row for row in rows}

    points = []
    for bucket in buckets:
        row = by_bucket.get(bucket) or {}
        points.append({"date": bucket, "viewers": row.get("viewers") or 0, "views": row.get("views") or 0})
    return _geometry(points, weekly=weekly)


def _as_date(value):
    return value.date() if hasattr(value, "date") else value


def _geometry(points, *, weekly: bool) -> dict:
    peak = max((point["viewers"] for point in points), default=0)
    step = _BAR_W + _GAP
    for index, point in enumerate(points):
        height = max(2, round(point["viewers"] / peak * _PLOT_H)) if point["viewers"] else 0
        point.update({"x": index * step, "y": _PLOT_H - height, "h": height, "w": _BAR_W})
        end = point["date"] + timedelta(days=6) if weekly else None
        point["label"] = (
            f"{point['date']:%d.%m}–{end:%d.%m.%Y}" if weekly else f"{point['date']:%d.%m.%Y}"  # noqa: E231
        )
    total_viewers = sum(point["viewers"] for point in points)
    return {
        "points": points,
        "peak": peak,
        "weekly": weekly,
        "width": max(step * len(points) - _GAP, 1),
        "height": _PLOT_H,
        "is_empty": total_viewers == 0,
        "first_label": points[0]["label"] if points else "",
        "last_label": points[-1]["label"] if points else "",
        "unit_label": pgettext(CTX, "həftəlik") if weekly else pgettext(CTX, "gündəlik"),
    }


__all__ = [
    "DEFAULT_PERIOD",
    "PERIODS",
    "build_series",
    "clean_period",
    "period_label",
    "period_options",
    "period_since",
]
