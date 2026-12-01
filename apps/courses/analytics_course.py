"""Bir kursun statistikası — ``/courses/<id>/stats/`` (sahib 2026-12-02).

Kim nə görür:
* kursun sahibi və kursu idarə edən müəllim/assistent — aqreqatlar + QRUP bölgüsü + tələbə siyahısı (ad, qrup,
  ziyarət, son açılış). Adlar yalnız burada, çünki həmin şəxslər kursun üzvlər bölməsində onsuz da görünür;
* nəzarət əhatəsi olan rəhbərlik (``course.oversee``, yalnız yayımlanmış kurs) — YALNIZ aqreqatlar və qrup bölgüsü,
  ad yoxdur;
* tələbə — bu səhifəyə girmir (başlıqda yalnız ümumi saylar).

SORĞU BÜDCƏSİ (tələbə sayından ASILI DEYİL): baxış aqreqatı → bəyənmə sayı → tələbə üzvlər (baxış alt-sorğuları
eyni SELECT-də) → imtahan iştirakı → zaman sırası.
"""

from __future__ import annotations

from urllib.parse import urlencode

from django.core.paginator import Paginator
from django.db.models import Count, IntegerField, Max, OuterRef, Q, Subquery, Sum, Value
from django.db.models.functions import Coalesce
from django.utils.translation import pgettext

from apps.exams.models import ExamAttempt

from .analytics_series import build_series, clean_period, period_label, period_options, period_since
from .models import CourseLike, CourseMembership, CourseViewDay

CTX = "courses.analytics"
MEMBER_PAGE_SIZE = 25
WHO_KEYS = ("", "opened", "not_opened")


def pct(part, whole):
    return round(part * 100 / whole) if whole else 0


def _member_rows(course, since):
    views = CourseViewDay.objects.filter(course_id=course.pk, user_id=OuterRef("user_id"))
    period_views = views.filter(day__gte=since) if since is not None else views
    visits = period_views.order_by().values("user_id").annotate(n=Sum("views")).values("n")
    last_seen = views.order_by().values("user_id").annotate(t=Max("last_viewed_at")).values("t")
    return list(
        CourseMembership.objects.filter(course=course, role="student")
        .select_related("user")
        .annotate(
            st_visits=Coalesce(Subquery(visits, output_field=IntegerField()), Value(0)),
            st_last_seen=Subquery(last_seen),
        )
        .order_by("group_name", "user__last_name", "user__first_name", "user__username")
    )


def _group_rows(members):
    groups = {}
    for member in members:
        name = (member.group_name or "").strip() or pgettext(CTX, "Qrupsuz")
        row = groups.setdefault(name, {"name": name, "students": 0, "opened": 0, "visits": 0})
        row["students"] += 1
        row["opened"] += 1 if member.st_visits else 0
        row["visits"] += member.st_visits
    rows = sorted(groups.values(), key=lambda row: row["name"].casefold())
    for row in rows:
        row["reach"] = pct(row["opened"], row["students"])
    return rows


def _member_page(members, params):
    who = (params.get("st_who") or "").strip()
    who = who if who in WHO_KEYS else ""
    if who == "opened":
        members = [member for member in members if member.st_visits]
    elif who == "not_opened":
        members = [member for member in members if not member.st_visits]
    members = sorted(members, key=lambda member: (member.st_last_seen is None, -(member.st_visits or 0)))
    paginator = Paginator(members, MEMBER_PAGE_SIZE)
    return who, paginator.get_page(params.get("st_page"))


def build_course_stats(*, course, can_see_people: bool, params) -> dict:
    period = clean_period(params.get("st_period"))
    since = period_since(period)
    view_days = CourseViewDay.objects.filter(course_id=course.pk)
    period_days = view_days.filter(day__gte=since) if since is not None else view_days

    totals = period_days.aggregate(
        viewers=Count("user_id", distinct=True),
        views=Coalesce(Sum("views"), Value(0)),
        last_seen=Max("last_viewed_at"),
        outsiders=Count(
            "user_id",
            distinct=True,
            filter=~Q(user_id__in=CourseMembership.objects.filter(course=course).values("user_id")),
        ),
    )
    likes = CourseLike.objects.filter(course=course).count()
    members = _member_rows(course, since)
    students = len(members)
    opened = sum(1 for member in members if member.st_visits)
    exam_takers = (
        ExamAttempt.objects.filter(
            exam__course=course,
            exam__is_deleted=False,
            user_id__in=CourseMembership.objects.filter(course=course, role="student").values("user_id"),
        )
        .exclude(status="draft")
        .values("user_id")
        .distinct()
        .count()
        if members
        else 0
    )

    kpi_tiles = [
        {
            "label": pgettext(CTX, "Unikal baxan"),
            "value": totals["viewers"],
            "note": period_label(period),
            "tone": "accent-primary",
        },
        {"label": pgettext(CTX, "Baxış"), "value": totals["views"], "note": pgettext(CTX, "ziyarət sayı")},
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
        {
            "label": pgettext(CTX, "İmtahan iştirakı"),
            "value": exam_takers,
            "note": pgettext(CTX, "kurs imtahanına girən tələbə"),
        },
    ]
    who, member_page = _member_page(members, params) if can_see_people else ("", None)
    period_links = [
        {**option, "url": "?" + urlencode({"st_period": option["value"], **({"st_who": who} if who else {})})}
        for option in period_options()
    ]
    who_links = [
        {
            "value": key,
            "label": label,
            "url": "?" + urlencode({"st_period": period, **({"st_who": key} if key else {})}),
        }
        for key, label in (
            ("", pgettext(CTX, "Hamısı")),
            ("opened", pgettext(CTX, "Açanlar")),
            ("not_opened", pgettext(CTX, "Açmayanlar")),
        )
    ]
    return {
        "period": period,
        "period_label": period_label(period),
        "period_links": period_links,
        "who_links": who_links,
        "query": urlencode({"st_period": period, **({"st_who": who} if who else {})}),
        "kpi_tiles": kpi_tiles,
        "students": students,
        "opened": opened,
        "outsiders": totals["outsiders"],
        "last_seen": totals["last_seen"],
        "likes": likes,
        "series": build_series(view_days, period),
        "groups": _group_rows(members),
        "can_see_people": can_see_people,
        "who": who,
        "member_page": member_page,
    }


__all__ = ["MEMBER_PAGE_SIZE", "build_course_stats", "pct"]
