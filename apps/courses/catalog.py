"""«Kurs kataloqu» — YAYIMLANMIŞ kursların yalnız-oxu siyahısı (sahib 2026-12-01).

Kim nə görür (``oversight.catalog_visible_q``):
* hamı — «Bütün universitet» seçimi ilə açılmış kurslar (açıq material);
* nəzarət əhatəsi olan (``course.oversee``: RİM, rektorluq, dekanlıq, kafedra müdiri / laborantı …) — öz
  əhatəsindəki BÜTÜN yayımlanmış kurslar (kafedra → öz kafedrası, dekanlıq → öz məktəbi, universitet → hamısı);
* hər müəllim — öz yayımlanmış kursları («Mənim kurslarım» süzgəci).

SORĞU BÜDCƏSİ (kart sayından ASILI DEYİL): əhatə (üzvlüklər; request-də keş) → KPI aqreqatı → süzgəc seçimləri →
(süzgəc varsa) COUNT → görünən səhifənin kartları (sayğaclar korrelyasiyalı alt-sorğu, sahib/fənn/kafedra
``select_related``).
"""

from __future__ import annotations

import uuid
from urllib.parse import urlencode

from django.core.paginator import Paginator
from django.db.models import Count, Q
from django.urls import reverse
from django.utils.translation import pgettext

from . import presentation
from .areas import (
    AREA_KEYS,
    AREA_NONE,
    area_filter_options,
    area_q,
    certificate_filter_options,
    certificate_keys,
    certificate_q,
)
from .certificates.description_search import course_search_q
from .certificates.switch import certificates_enabled
from .course_list import _count_subquery
from .engagement import like_count_expression, viewer_count_expression
from .models import Course, CourseMembership, CourseResource, CourseTopic
from .oversight import catalog_visible_q, oversight_scope, scope_courses_q

CTX = "courses.catalog"
PREFIX = "cc_"
PAGE_SIZE = 12
SHOW_KEYS = ("open", "scope", "mine")
SORTS = {
    "updated": ("-updated_at", "-id"),
    "newest": ("-created_at", "-id"),
    "title": ("title", "id"),
    "students": ("-card_student_count", "title", "id"),
    "viewers": ("-card_viewer_count", "title", "id"),
    "likes": ("-card_like_count", "title", "id"),
}


def _clean(params, name, allowed=None, default=""):
    value = (params.get(PREFIX + name) or "").strip()
    if allowed is not None and value not in allowed:
        return default
    return value


def _uuid_or_none(value):
    try:
        return uuid.UUID(str(value or "").strip())
    except ValueError:
        return None


def _options(base):
    subjects, units, areas = {}, {}, set()
    rows = base.values_list("subject_id", "subject__name", "unit_id", "unit__name", "area").distinct()
    for subject_id, subject_name, unit_id, unit_name, area in rows:
        if area:
            areas.add(area)
        if subject_id:
            subjects[subject_id] = subject_name or ""
        if unit_id:
            units[unit_id] = unit_name or ""

    def as_options(mapping):
        return sorted(
            ({"value": str(key), "label": label} for key, label in mapping.items()),
            key=lambda option: option["label"].casefold(),
        )

    return as_options(subjects), as_options(units), areas


def _filter_fields(state, *, has_scope, subject_options, unit_options, area_keys):
    show_options = [
        {"value": "", "label": pgettext(CTX, "Hamısı")},
        {"value": "open", "label": pgettext(CTX, "Hamıya açıq kurslar")},
    ]
    if has_scope:
        show_options.append({"value": "scope", "label": pgettext(CTX, "Mənim əhatəm")})
    show_options.append({"value": "mine", "label": pgettext(CTX, "Mənim kurslarım")})
    fields = [
        {
            "name": PREFIX + "q",
            "label": pgettext(CTX, "Axtarış"),
            "kind": "search",
            "wide": True,
            "value": state["q"],
            "placeholder": pgettext(CTX, "Kurs adı, təsviri, fənn və ya müəllim"),
        },
        {
            "name": PREFIX + "show",
            "label": pgettext(CTX, "Göstər"),
            "kind": "select",
            "value": state["show"],
            "options": show_options,
        },
    ]
    # 2026-12-05 (sahib): «Sertifikatlı» və «Sahə» süzgəcləri («Kurslarım»dakı ilə eyni).
    if certificates_enabled():  # 2026-12-09: ümumi açar sönülüdürsə süzgəc göstərilmir
        fields.append(
            {
                "name": PREFIX + "cert",
                "label": pgettext(CTX, "Sertifikat"),
                "kind": "select",
                "value": state["cert"],
                "options": certificate_filter_options(
                    all_label=pgettext(CTX, "Bütün kurslar"),
                    yes_label=pgettext(CTX, "Yalnız sertifikatlı"),
                    no_label=pgettext(CTX, "Sertifikatsız"),
                ),
            }
        )
    fields.append(
        {
            "name": PREFIX + "area",
            "label": pgettext(CTX, "Sahə"),
            "kind": "select",
            "value": state["area"],
            "searchable": len(area_keys) > 8,
            "options": area_filter_options(
                all_label=pgettext(CTX, "Bütün sahələr"),
                none_label=pgettext(CTX, "Seçilməyib"),
                present_keys=area_keys | ({state["area"]} if state["area"] in AREA_KEYS else set()),
            ),
        }
    )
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
    if subject_options:
        fields.append(
            {
                "name": PREFIX + "subject",
                "label": pgettext(CTX, "Fənn"),
                "kind": "select",
                "value": state["subject"],
                "searchable": len(subject_options) > 8,
                "options": [{"value": "", "label": pgettext(CTX, "Bütün fənlər")}] + subject_options,
            }
        )
    fields.append(
        {
            "name": PREFIX + "sort",
            "label": pgettext(CTX, "Sıralama"),
            "kind": "select",
            "value": state["sort"],
            "default": "updated",
            "options": [
                {"value": "updated", "label": pgettext(CTX, "Son yenilənən")},
                {"value": "newest", "label": pgettext(CTX, "Ən yenisi əvvəl")},
                {"value": "title", "label": pgettext(CTX, "Ada görə (A–Z)")},
                {"value": "students", "label": pgettext(CTX, "Ən çox tələbə")},
                {"value": "viewers", "label": pgettext(CTX, "Ən çox baxılan")},
                {"value": "likes", "label": pgettext(CTX, "Ən çox bəyənilən")},
            ],
        }
    )
    return fields


def _apply(queryset, state, *, user_id, scope, organization):
    show = state["show"]
    if show == "open":
        queryset = queryset.filter(visibility=Course.VISIBILITY_UNIVERSITY)
    elif show == "mine":
        queryset = queryset.filter(owner_id=user_id)
    elif show == "scope" and scope.has_structure_access:
        queryset = queryset.filter(scope_courses_q(scope, organization))
    for condition in (certificate_q(state["cert"]), area_q(state["area"])):
        if condition is not None:
            queryset = queryset.filter(condition)
    unit_id = _uuid_or_none(state["unit"])
    if unit_id:
        queryset = queryset.filter(unit_id=unit_id)
    subject_id = _uuid_or_none(state["subject"])
    if subject_id:
        queryset = queryset.filter(subject_id=subject_id)
    # 2026-12-09: sertifikat sönülüdürsə təsvirin gizlənən sertifikat cümlələri axtarışda sayılmır.
    search = course_search_q(
        state["q"],
        queryset,
        fields=("title", "description", "subject__name", "owner__first_name", "owner__last_name"),
        compact_fields=("subject__code",),
    )
    if search is not None:
        queryset = queryset.filter(search)
    return queryset


def build_course_catalog(*, request, organization, params) -> dict:
    """Kataloq səhifəsinin tam konteksti (bax modul docstring-i — kim nə görür)."""
    user_id = getattr(request.user, "pk", None)
    scope = oversight_scope(request, organization)
    state = {
        "q": _clean(params, "q")[:120],
        "show": _clean(params, "show", SHOW_KEYS),
        "cert": _clean(params, "cert", certificate_keys()),
        "area": _clean(params, "area", (*AREA_KEYS, AREA_NONE)),
        "unit": _clean(params, "unit"),
        "subject": _clean(params, "subject"),
        "sort": _clean(params, "sort", SORTS, "updated"),
    }
    if state["show"] == "scope" and not scope.has_structure_access:
        state["show"] = ""

    base = Course.objects.filter(organization=organization).filter(catalog_visible_q(request, organization))
    stats = base.aggregate(
        total=Count("id", distinct=True),
        open=Count("id", filter=Q(visibility=Course.VISIBILITY_UNIVERSITY), distinct=True),
        mine=Count("id", filter=Q(owner_id=user_id), distinct=True),
    )
    subject_options, unit_options, area_keys = _options(base) if stats["total"] else ([], [], set())

    filtered = _apply(base, state, user_id=user_id, scope=scope, organization=organization)
    filtered = filtered.select_related("owner", "subject", "unit", "syllabus__subject").annotate(
        card_topic_count=_count_subquery(CourseTopic.objects.all()),
        card_resource_count=_count_subquery(CourseResource.objects.all()),
        card_student_count=_count_subquery(CourseMembership.objects.filter(role="student")),
        card_viewer_count=viewer_count_expression(),
        card_like_count=like_count_expression(),
    )
    filtered = filtered.order_by(*SORTS[state["sort"]])

    paginator = Paginator(filtered, PAGE_SIZE)
    is_filtered = any(state[key] for key in ("q", "show", "cert", "area", "unit", "subject"))
    if not is_filtered:
        paginator.__dict__["count"] = stats["total"]
    page_obj = paginator.get_page(params.get(PREFIX + "page"))
    courses = presentation.decorate(list(page_obj.object_list))

    query = urlencode({PREFIX + key: value for key, value in state.items() if value})
    return_to = f"{reverse('courses:catalog')}" + (f"?{query}" if query else "")
    kpi_tiles = [
        {"label": pgettext(CTX, "Görünən kurslar"), "value": stats["total"], "tone": "accent-primary"},
        {
            "label": pgettext(CTX, "Hamıya açıq"),
            "value": stats["open"],
            "note": pgettext(CTX, "bütün universitet görür"),
            "tone": "accent-success",
        },
        {"label": pgettext(CTX, "Mənim kurslarım"), "value": stats["mine"], "note": pgettext(CTX, "yayımlanmış")},
    ]
    return {
        "courses": courses,
        "page_obj": page_obj,
        "pagination_query": query,
        "return_to": return_to,
        "kpi_tiles": kpi_tiles,
        "filter_fields": _filter_fields(
            state,
            has_scope=scope.has_structure_access,
            subject_options=subject_options,
            unit_options=unit_options,
            area_keys=area_keys,
        ),
        "filter_count_label": pgettext(CTX, "Nəticə: %(n)s kurs") % {"n": paginator.count},
        "total": stats["total"],
        "is_filtered": is_filtered,
        "scope_kind": "org" if scope.is_org_wide else ("unit" if scope.is_unit_scoped else "none"),
        "state": state,
    }


__all__ = ["PAGE_SIZE", "build_course_catalog"]
