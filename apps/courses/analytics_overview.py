"""«Kurs statistikası» — bütün kurslar bir yerdə: ``/courses/stats/`` (sahib 2026-12-02).

İki görünüş (``cs_view``):
* ``mine`` — müəllimin ÖZ kursları (bütün statuslar): baxan, baxış, bəyənmə, tələbə, tələbələrin açma faizi;
* ``scope`` — ``course.oversee`` əhatəsi olan rəhbərlik (rektorluq / RİM — bütün universitet, dekanlıq — öz məktəbi,
  kafedra — öz kafedrası): əhatədəki YAYIMLANMIŞ kurslar + kafedralar üzrə bölgü + müəllim reytinqi + CSV ixracı.
  Şəxs səviyyəli (kim baxıb) məlumat burada YOXDUR — yalnız aqreqat.

SORĞU BÜDCƏSİ (kurs sayından ASILI DEYİL): əhatə (request-də keş) → kurs sətirləri (bütün metriklər korrelyasiyalı
alt-sorğularla TƏK SELECT-də) → unikal baxan aqreqatı → zaman sırası → (scope) kafedra seçimləri. Sıralama,
səhifələmə, kafedra / müəllim bölgüsü Python-da həmin sətirlərdən qurulur (əhatə yüzlərlə kursdur).
"""

from __future__ import annotations

import csv
import uuid
from urllib.parse import urlencode

from django.core.paginator import Paginator
from django.db.models import Count, IntegerField, Max, OuterRef, Subquery, Sum, Value
from django.db.models.functions import Coalesce
from django.http import HttpResponse
from django.urls import reverse
from django.utils import timezone
from django.utils.translation import pgettext

from core.search_text import tolerant_q
from core.ui import status_catalog

from .analytics_course import pct
from .analytics_series import build_series, clean_period, period_label, period_options, period_since
from .engagement import like_count_expression, viewer_count_expression
from .models import Course, CourseMembership, CourseViewDay
from .oversight import oversight_scope, scope_courses_q

CTX = "courses.analytics"
PREFIX = "cs_"
PAGE_SIZE = 25
TOP_TEACHERS = 10
SORT_KEYS = ("viewers", "views", "likes", "students", "reach", "last_seen", "title")
STATUS_KEYS = ("published", "draft", "archived")
VISIBILITY_KEYS = (Course.VISIBILITY_UNIVERSITY, Course.VISIBILITY_GROUPS)


def _param(params, name, allowed=None, default=""):
    value = (params.get(PREFIX + name) or "").strip()
    if allowed is not None and value not in allowed:
        return default
    return value


def _state(params, *, has_scope: bool) -> dict:
    views = (["scope"] if has_scope else []) + ["mine"]
    state = {
        "view": _param(params, "view", views, "scope" if has_scope else "mine"),
        "q": _param(params, "q")[:120],
        "period": clean_period(params.get(PREFIX + "period")),
        "unit": _param(params, "unit"),
        "visibility": _param(params, "visibility", VISIBILITY_KEYS),
        "status": _param(params, "status", STATUS_KEYS),
        "sort": _param(params, "sort", SORT_KEYS, "viewers"),
        "dir": _param(params, "dir", ("asc", "desc"), "desc"),
    }
    if state["view"] == "mine":
        state["unit"] = state["visibility"] = ""
    else:
        state["status"] = ""
    return state


def _base_queryset(request, organization, state):
    if state["view"] == "scope":
        scope = oversight_scope(request, organization)
        queryset = Course.objects.filter(organization=organization, status="published")
        if not scope.is_org_wide:
            queryset = queryset.filter(scope_courses_q(scope, organization))
        if state["visibility"]:
            queryset = queryset.filter(visibility=state["visibility"])
        if state["unit"]:
            queryset = queryset.filter(unit_id=state["unit"]) if _is_uuid(state["unit"]) else queryset.none()
    else:
        queryset = Course.objects.filter(organization=organization, owner=request.user)
        if state["status"]:
            queryset = queryset.filter(status=state["status"])
    search = tolerant_q(
        state["q"],
        ("title", "subject__name", "owner__first_name", "owner__last_name"),
        compact_fields=("subject__code",),
    )
    return queryset.filter(search) if search is not None else queryset


def _is_uuid(value) -> bool:
    try:
        uuid.UUID(str(value))
    except ValueError:
        return False
    return True


def _rows(queryset, since):
    students = CourseMembership.objects.filter(course_id=OuterRef("pk"), role="student")
    opened = CourseViewDay.objects.filter(
        course_id=OuterRef("pk"),
        user_id__in=CourseMembership.objects.filter(course_id=OuterRef(OuterRef("pk")), role="student").values(
            "user_id"
        ),
    )
    views = CourseViewDay.objects.filter(course_id=OuterRef("pk"))
    if since is not None:
        opened = opened.filter(day__gte=since)
        views = views.filter(day__gte=since)

    def scalar(rows):
        return Coalesce(Subquery(rows, output_field=IntegerField()), Value(0))

    return list(
        queryset.order_by()
        .annotate(
            m_viewers=viewer_count_expression(since=since),
            m_views=scalar(views.order_by().values("course_id").annotate(n=Sum("views")).values("n")),
            m_likes=like_count_expression(),
            m_students=scalar(students.order_by().values("course_id").annotate(n=Count("pk")).values("n")),
            m_opened=scalar(
                opened.order_by().values("course_id").annotate(n=Count("user_id", distinct=True)).values("n")
            ),
            m_last_seen=Subquery(
                CourseViewDay.objects.filter(course_id=OuterRef("pk"))
                .order_by()
                .values("course_id")
                .annotate(t=Max("last_viewed_at"))
                .values("t")
            ),
        )
        .values(
            "pk",
            "title",
            "status",
            "visibility",
            "owner_id",
            "owner__first_name",
            "owner__last_name",
            "owner__username",
            "unit_id",
            "unit__name",
            "m_viewers",
            "m_views",
            "m_likes",
            "m_students",
            "m_opened",
            "m_last_seen",
        )
    )


def _decorate(rows):
    for row in rows:
        row["owner_name"] = (
            f"{row['owner__first_name'] or ''} {row['owner__last_name'] or ''}".strip() or row["owner__username"]
        )
        row["unit_name"] = row["unit__name"] or ""
        row["m_reach"] = pct(row["m_opened"], row["m_students"])
        row["status_label"] = status_catalog.label("course", row["status"])
        row["is_open"] = row["visibility"] == Course.VISIBILITY_UNIVERSITY
    return rows


_SORT_FIELD = {
    "viewers": "m_viewers",
    "views": "m_views",
    "likes": "m_likes",
    "students": "m_students",
    "reach": "m_reach",
    "last_seen": "m_last_seen",
}


def _sorted(rows, state):
    reverse_order = state["dir"] == "desc"
    if state["sort"] == "title":
        return sorted(rows, key=lambda row: row["title"].casefold(), reverse=reverse_order)
    field = _SORT_FIELD[state["sort"]]
    present = sorted(
        (row for row in rows if row[field] is not None),
        key=lambda row: (row[field], row["title"].casefold()),
        reverse=reverse_order,
    )
    return present + [row for row in rows if row[field] is None]


def _group(rows, key, label):
    groups = {}
    for row in rows:
        group = groups.setdefault(
            row[key],
            {"name": label(row), "courses": 0, "viewers": 0, "views": 0, "likes": 0, "students": 0, "opened": 0},
        )
        group["courses"] += 1
        group["viewers"] += row["m_viewers"]
        group["views"] += row["m_views"]
        group["likes"] += row["m_likes"]
        group["students"] += row["m_students"]
        group["opened"] += row["m_opened"]
    result = list(groups.values())
    for group in result:
        group["reach"] = pct(group["opened"], group["students"])
    return sorted(result, key=lambda group: (-group["viewers"], -group["likes"], group["name"].casefold()))


def _query(state, **override):
    merged = {**state, **override}
    return urlencode({PREFIX + key: value for key, value in merged.items() if value})


def _columns(state, base_url):
    def col(key, label, align=""):
        current = state["sort"] == key
        next_dir = "asc" if current and state["dir"] == "desc" else "desc"
        if key == "title" and not current:
            next_dir = "asc"
        return {
            "key": key,
            "label": label,
            "sortable": True,
            "sort_url": f"{base_url}?{_query(state, sort=key, dir=next_dir)}",
            "sort_dir": ("descending" if state["dir"] == "desc" else "ascending") if current else None,
            "align": align,
        }

    columns = [col("title", pgettext(CTX, "Kurs"))]
    if state["view"] == "scope":
        columns.append({"key": "owner", "label": pgettext(CTX, "Müəllim")})
    columns += [
        col("viewers", pgettext(CTX, "Unikal baxan"), "end"),
        col("views", pgettext(CTX, "Baxış"), "end"),
        col("likes", pgettext(CTX, "Bəyənmə"), "end"),
        col("students", pgettext(CTX, "Tələbə"), "end"),
        col("reach", pgettext(CTX, "Açma faizi"), "end"),
        col("last_seen", pgettext(CTX, "Son baxış"), "end"),
    ]
    return columns


def _filter_fields(state, unit_options):
    fields = [
        {
            "name": PREFIX + "q",
            "label": pgettext(CTX, "Axtarış"),
            "kind": "search",
            "wide": True,
            "value": state["q"],
            "placeholder": pgettext(CTX, "Kurs adı, fənn və ya müəllim"),
        },
        {
            "name": PREFIX + "period",
            "label": pgettext(CTX, "Dövr"),
            "kind": "select",
            "value": state["period"],
            "default": "30",
            "options": period_options(),
        },
    ]
    if state["view"] == "scope":
        if unit_options:
            fields.append(
                {
                    "name": PREFIX + "unit",
                    "label": pgettext(CTX, "Kafedra"),
                    "kind": "select",
                    "value": state["unit"],
                    "searchable": len(unit_options) > 8,
                    "options": [{"value": "", "label": pgettext(CTX, "Bütün kafedralar")}] + unit_options,
                }
            )
        fields.append(
            {
                "name": PREFIX + "visibility",
                "label": pgettext(CTX, "Kimlər görür"),
                "kind": "select",
                "value": state["visibility"],
                "options": [
                    {"value": "", "label": pgettext(CTX, "Hamısı")},
                    {"value": Course.VISIBILITY_UNIVERSITY, "label": pgettext(CTX, "Hamıya açıq")},
                    {"value": Course.VISIBILITY_GROUPS, "label": pgettext(CTX, "Yalnız qruplar")},
                ],
            }
        )
    else:
        fields.append(
            {
                "name": PREFIX + "status",
                "label": pgettext(CTX, "Status"),
                "kind": "select",
                "value": state["status"],
                "options": [{"value": "", "label": pgettext(CTX, "Bütün statuslar")}]
                + [{"value": key, "label": status_catalog.label("course", key)} for key in STATUS_KEYS],
            }
        )
    return fields


def _unit_options(request, organization):
    scope = oversight_scope(request, organization)
    queryset = Course.objects.filter(organization=organization, status="published", unit__isnull=False)
    if not scope.is_org_wide:
        queryset = queryset.filter(scope_courses_q(scope, organization))
    rows = queryset.order_by().values_list("unit_id", "unit__name").distinct()
    return sorted(
        ({"value": str(unit_id), "label": name or ""} for unit_id, name in rows),
        key=lambda option: option["label"].casefold(),
    )


def build_overview(*, request, organization, params) -> dict:
    """Statistika səhifəsinin konteksti (bax modul docstring-i)."""
    has_scope = oversight_scope(request, organization).has_structure_access
    state = _state(params, has_scope=has_scope)
    since = period_since(state["period"])
    base = _base_queryset(request, organization, state)
    rows = _decorate(_rows(base, since))

    view_days = CourseViewDay.objects.filter(organization=organization, course__in=base.values("pk"))
    period_days = view_days.filter(day__gte=since) if since is not None else view_days
    unique = period_days.aggregate(viewers=Count("user_id", distinct=True), views=Coalesce(Sum("views"), Value(0)))
    students = sum(row["m_students"] for row in rows)
    opened = sum(row["m_opened"] for row in rows)
    likes = sum(row["m_likes"] for row in rows)
    kpi_tiles = [
        {"label": pgettext(CTX, "Kurslar"), "value": len(rows), "tone": "accent-primary"},
        {"label": pgettext(CTX, "Unikal baxan"), "value": unique["viewers"], "note": period_label(state["period"])},
        {"label": pgettext(CTX, "Baxış"), "value": unique["views"], "note": pgettext(CTX, "ziyarət sayı")},
        {
            "label": pgettext(CTX, "Bəyənmə"),
            "value": likes,
            "note": pgettext(CTX, "bütün vaxt"),
            "tone": "accent-danger",
        },
        {
            "label": pgettext(CTX, "Tələbələrin açması"),
            "value": pct(opened, students),
            "unit": "%",
            "note": pgettext(CTX, "%(opened)s / %(total)s tələbə") % {"opened": opened, "total": students},
            "has_bar": True,
            "pct": pct(opened, students),
            "tone": "accent-success",
        },
    ]

    base_url = reverse("courses:analytics")
    ordered = _sorted(rows, state)
    page_obj = Paginator(ordered, PAGE_SIZE).get_page(params.get(PREFIX + "page"))
    is_scope = state["view"] == "scope"
    view_tabs = []
    if has_scope:
        view_tabs = [
            {
                "key": "scope",
                "label": pgettext(CTX, "Əhatəmdəki kurslar"),
                "url": f"{base_url}?{_query(state, view='scope', status='', page='')}",
                "current": is_scope,
            },
            {
                "key": "mine",
                "label": pgettext(CTX, "Mənim kurslarım"),
                "url": f"{base_url}?{_query(state, view='mine', unit='', visibility='', page='')}",
                "current": not is_scope,
            },
        ]
    return {
        "state": state,
        "is_scope": is_scope,
        "scope_is_org": oversight_scope(request, organization).is_org_wide,
        "view_tabs": view_tabs,
        "kpi_tiles": kpi_tiles,
        "series": build_series(view_days, state["period"]),
        "rows": list(page_obj.object_list),
        "page_obj": page_obj,
        "pagination_query": _query(state),
        "columns": _columns(state, base_url),
        "filter_fields": _filter_fields(state, _unit_options(request, organization) if is_scope else []),
        "filter_count_label": pgettext(CTX, "Nəticə: %(n)s kurs") % {"n": len(rows)},
        "total": len(rows),
        "units": (
            _group(rows, "unit_id", lambda row: row["unit_name"] or pgettext(CTX, "Kafedrasız")) if is_scope else []
        ),
        "teachers": _group(rows, "owner_id", lambda row: row["owner_name"])[:TOP_TEACHERS] if is_scope else [],
        "period_label": period_label(state["period"]),
        "csv_url": f"{base_url}?{_query(state, export='csv')}",
        "_all_rows": ordered,
    }


def overview_csv_response(section) -> HttpResponse:
    """Cari süzgəclə BÜTÜN sətirlər (səhifələməsiz) — Excel üçün UTF-8 BOM ilə."""
    response = HttpResponse(content_type="text/csv; charset=utf-8")
    stamp = timezone.localdate().strftime("%Y%m%d")
    response["Content-Disposition"] = f'attachment; filename="kurs-statistikasi-{stamp}.csv"'
    response.write("﻿")
    writer = csv.writer(response)
    writer.writerow(
        [
            pgettext(CTX, "Kurs"),
            pgettext(CTX, "Müəllim"),
            pgettext(CTX, "Kafedra"),
            pgettext(CTX, "Status"),
            pgettext(CTX, "Hamıya açıq"),
            pgettext(CTX, "Unikal baxan"),
            pgettext(CTX, "Baxış"),
            pgettext(CTX, "Bəyənmə"),
            pgettext(CTX, "Tələbə"),
            pgettext(CTX, "Açma faizi"),
            pgettext(CTX, "Son baxış"),
        ]
    )
    for row in section["_all_rows"]:
        last_seen = timezone.localtime(row["m_last_seen"]).strftime("%d.%m.%Y %H:%M") if row["m_last_seen"] else ""
        writer.writerow(
            [
                _csv_safe(row["title"]),
                _csv_safe(row["owner_name"]),
                _csv_safe(row["unit_name"]),
                row["status_label"],
                "+" if row["is_open"] else "",
                row["m_viewers"],
                row["m_views"],
                row["m_likes"],
                row["m_students"],
                row["m_reach"],
                last_seen,
            ]
        )
    return response


def _csv_safe(value) -> str:
    """CSV formul inyeksiyasına qarşı (``=``, ``+``, ``-``, ``@`` ilə başlayan xana mətn kimi qalır)."""
    text = str(value or "")
    return f"'{text}" if text[:1] in {"=", "+", "-", "@", "\t", "\r"} else text


__all__ = ["PAGE_SIZE", "build_overview", "overview_csv_response"]
