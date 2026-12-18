"""«İmtahan statistikaları» Midterm analitikası — sıralamalar və tələbə siyahısı (sahib 2026-12-18).

:mod:`apps.registrar.result_analytics`-in köməkçisidir (modul-ölçü büdcəsi): artıq süzülmüş və bir şkalaya daraldılmış
``ComponentScore`` queryset-i (``form`` annotasiyası ilə) alır. Hər sıralama bir GROUP BY sorğusudur; siyahı Django
``Paginator`` ilə (say + səhifə = 2 sorğu).
"""

from __future__ import annotations

from decimal import Decimal

from django.core.paginator import Paginator
from django.db.models import Avg, Count, Q

from core.person_names import person_label_from_parts

from .result_analytics_common import form_label

#: Sıralamaya düşmək üçün minimum bal sayı və hər siyahının uzunluğu.
MIN_SAMPLE = 10
TOP = 8
PAGE_SIZE = 20

_RANKINGS = (
    "subjects_best",
    "subjects_worst",
    "teachers_best",
    "teachers_worst",
    "groups_best",
    "groups_worst",
    "subjects_in_range",
    "teachers_in_range",
)


def as_number(value):
    """``Decimal``/float → JSON ədədi; tam olanda ``.0`` atılır (``27.00`` → ``27``)."""
    if value is None:
        return None
    number = round(float(value), 2)
    return int(number) if number.is_integer() else number


def pct(part, whole):
    if part is None or not whole:
        return None
    return round(float(part) / float(whole) * 100, 1)


def range_q(bounds) -> Q:
    low, high = bounds
    return Q(score__gte=low, score__lte=high)


def _teacher_name(first, last, username) -> str:
    return f"{first or ''} {last or ''}".strip() or (username or "")


_SOURCES = {
    "subjects": (
        "enrollment__offering__subject_id",
        ("enrollment__offering__subject__name",),
        lambda row: row["enrollment__offering__subject__name"] or "",
    ),
    "teachers": (
        "enrollment__offering__instructor_id",
        (
            "enrollment__offering__instructor__first_name",
            "enrollment__offering__instructor__last_name",
            "enrollment__offering__instructor__username",
        ),
        lambda row: _teacher_name(
            row["enrollment__offering__instructor__first_name"],
            row["enrollment__offering__instructor__last_name"],
            row["enrollment__offering__instructor__username"],
        ),
    ),
    "groups": (
        "enrollment__offering__group_id",
        ("enrollment__offering__group__name",),
        lambda row: row["enrollment__offering__group__name"] or "",
    ),
}


def _grouped(qs, kind, bounds, scale) -> list:
    key, name_fields, name_of = _SOURCES[kind]
    extra = {"count": Count("id"), "avg": Avg("score")}
    if bounds is not None:
        extra["in_range"] = Count("id", filter=range_q(bounds))
    items = []
    for row in qs.order_by().exclude(**{f"{key}__isnull": True}).values(key, *name_fields).annotate(**extra):
        avg = row["avg"]
        items.append(
            {
                "id": str(row[key]),
                "name": name_of(row),
                "count": row["count"],
                "avg": as_number(round(avg, 2)) if avg is not None else None,
                "avg_pct": pct(avg, scale),
                "in_range": row.get("in_range"),
                "_avg": avg if avg is not None else Decimal(0),
            }
        )
    return items


def _strip(items) -> list:
    return [{k: v for k, v in item.items() if k != "_avg"} for item in items]


def _best_worst(items) -> tuple[list, list]:
    sample = [item for item in items if item["count"] >= MIN_SAMPLE]
    best = sorted(sample, key=lambda item: (-item["_avg"], -item["count"], item["name"]))[:TOP]
    worst = sorted(sample, key=lambda item: (item["_avg"], -item["count"], item["name"]))[:TOP]
    return _strip(best), _strip(worst)


def _by_range(items) -> list:
    hits = [item for item in items if item["in_range"]]
    hits.sort(key=lambda item: (-item["in_range"], -item["_avg"], item["name"]))
    return [{**item, "share": pct(item["in_range"], item["count"])} for item in _strip(hits[:TOP])]


def rankings(qs, bounds, scale) -> dict:
    """Fənn / müəllim / qrup — ən yaxşı və ən zəif orta bal (≥ ``MIN_SAMPLE`` bal), aralıq verilibsə aralığa düşən
    balların sayına görə fənn və müəllim. ``qs`` ``None`` → boş siyahılar."""
    out = {name: [] for name in _RANKINGS}
    if qs is None:
        return out
    for kind in ("subjects", "teachers", "groups"):
        items = _grouped(qs, kind, bounds, scale)
        out[f"{kind}_best"], out[f"{kind}_worst"] = _best_worst(items)
        if bounds is not None and kind != "groups":
            out[f"{kind}_in_range"] = _by_range(items)
    return out


_ROW_FIELDS = (
    "enrollment__student__last_name",
    "enrollment__student__first_name",
    "enrollment__student__username",
    "enrollment__student__profile__patronymic",
    "enrollment__offering__group__name",
    "enrollment__offering__subject__name",
    "enrollment__offering__instructor__first_name",
    "enrollment__offering__instructor__last_name",
    "enrollment__offering__instructor__username",
    "component__name",
    "component__max_score",
    "form",
    "score",
)


def _page_number(raw) -> int:
    text = str(raw or "").strip()
    return int(text) if text.isdigit() and int(text) > 0 else 1


def rows_page(qs, page) -> dict:
    """Tələbə siyahısı — bal azalan, sonra soyad / ad; səhifədə ``PAGE_SIZE`` sətir."""
    ordered = qs.values(*_ROW_FIELDS).order_by(
        "-score", "enrollment__student__last_name", "enrollment__student__first_name", "pk"
    )
    current = Paginator(ordered, PAGE_SIZE).get_page(_page_number(page))
    rows = [
        {
            "student": person_label_from_parts(
                row["enrollment__student__last_name"],
                row["enrollment__student__first_name"],
                row["enrollment__student__profile__patronymic"] or "",
                row["enrollment__student__username"],
            ),
            "username": row["enrollment__student__username"] or "",
            "group": row["enrollment__offering__group__name"] or "",
            "subject": row["enrollment__offering__subject__name"] or "",
            "teacher": _teacher_name(
                row["enrollment__offering__instructor__first_name"],
                row["enrollment__offering__instructor__last_name"],
                row["enrollment__offering__instructor__username"],
            ),
            "form": row["form"],
            "form_label": form_label(row["form"]),
            "component": row["component__name"] or "",
            "score": as_number(row["score"]),
            "max": row["component__max_score"],
        }
        for row in current.object_list
    ]
    return {
        "rows": rows,
        "pagination": {
            "page": current.number,
            "num_pages": current.paginator.num_pages,
            "count": current.paginator.count,
            "start": current.start_index(),
            "end": current.end_index(),
        },
    }


__all__ = ["MIN_SAMPLE", "PAGE_SIZE", "TOP", "as_number", "pct", "range_q", "rankings", "rows_page"]
