"""İmtahan mərkəzi «İmtahan statistikaları» — MIDTERM nəticə analitikası (sahib 2026-12-18).

Mənbə — registrar: tələbənin Midterm balı ``ComponentScore`` (``AssessmentComponent.kind="kollokvium"``). Əvvəlki
statistika yalnız onlayn ``ExamAttempt``-dən hesablanırdı, ona görə kağız (yazılı / praktiki) Midterm 0 görünürdü.

* **Şkala** — komponentin ``max_score``-u (2026/2027+: bir «Midterm» /30; ≤2025/2026: «Kollokvium 1/2/3» /10).
  Heç vaxt sabit yazılmır: ballar ``max_score`` üzrə qruplaşdırılır (``scales``), ``scale`` parametri birini seçir
  (defolt — mövcud olanların ən böyüyü); qalan hər şey YALNIZ seçilmiş şkalada hesablanır.
* **Forma** — ``exam_source`` JSON-dan SQL-də (``Case``): ``source="paper_sheet"`` → ``exam_kind`` (yoxdursa
  ``written``); ``attempt_id`` dolu → ``test``; mənbəsiz → ``journal`` (müəllim jurnalda yazıb).
* **Aralıq** (``range_min`` / ``range_max``, daxil) yalnız ``range`` blokuna, ``in_range`` sahələrinə və tələbə
  siyahısına təsir edir — xülasə / paylanma / formalara yox.
* Hamısı DB aqreqasiyası ilə (GROUP BY): «bütün illər» ~600k sətirdir — sətirlər Python-a yüklənmir. Median
  ``(forma, bal) → say`` histoqramından. Sorğu sayı sətir sayından asılı deyil.

Sıralamalar və səhifələnmiş siyahı: :mod:`apps.registrar.result_analytics_rows`.
"""

from __future__ import annotations

import uuid
from decimal import Decimal, InvalidOperation

from django.apps import apps as django_apps
from django.db.models import Avg, Case, CharField, Count, Q, Value, When
from django.db.models.fields.json import KT
from django.db.models.functions import Coalesce

from core.search_text import tolerant_q

from .result_analytics_common import (
    FORM_JOURNAL,
    FORM_PRACTICAL,
    FORM_TEST,
    FORM_WRITTEN,
    FORMAT_TO_FORM,
    SEMESTER_MONTHS,
    form_label,
    periods_for,
)
from .result_analytics_rows import as_number, pct, range_q, rankings, rows_page

#: Formaların göstərilmə sırası (naməlum ``exam_kind`` dəyərləri sonda, əlifba ilə).
FORM_ORDER = (FORM_TEST, FORM_WRITTEN, FORM_PRACTICAL, FORM_JOURNAL)
_UNIT_PREFIX = "unit:"


def _model(app_label, name):
    return django_apps.get_model(app_label, name)


# ── Parametrlər (zibil dəyər → nəzərə alınmır) ─────────────────────────────────


def _pieces(raw):
    return [piece.strip() for piece in str(raw or "").split(",") if piece.strip()]


def _uuid_text(raw):
    try:
        return str(uuid.UUID(str(raw).strip()))
    except (TypeError, ValueError, AttributeError):
        return None


def _uuids(raw) -> list:
    return [value for value in (_uuid_text(piece) for piece in _pieces(raw)) if value]


def _group_uuids(raw) -> list:
    """``groups`` CSV: ``unit:<uuid>`` və ya çılpaq UUID; tam ədəd (köhnə kohort id-si) registrar üçün atılır."""
    out = []
    for piece in _pieces(raw):
        if piece.isdigit():
            continue
        if piece.lower().startswith(_UNIT_PREFIX):
            piece = piece[len(_UNIT_PREFIX) :]
        value = _uuid_text(piece)
        if value and value not in out:
            out.append(value)
    return out


def _ints(raw) -> list:
    return [int(piece) for piece in _pieces(raw) if piece.isdigit()]


def _decimal(raw):
    text = str(raw or "").strip().replace(",", ".")
    if not text:
        return None
    try:
        value = Decimal(text)
    except (InvalidOperation, ValueError):
        return None
    return value if value.is_finite() else None


def _int(raw):
    text = str(raw or "").strip()
    return int(text) if text.isdigit() else None


def parse_range(params, scale):
    """``(alt, üst)`` daxil aralıq və ya ``None``. Boş tərəf açıqdır; [0, şkala]-ya sıxılır; alt > üst → yer dəyişir."""
    low, high = _decimal(params.get("range_min")), _decimal(params.get("range_max"))
    if low is None and high is None or scale is None:
        return None
    top = Decimal(scale)
    low = Decimal(0) if low is None else min(max(low, Decimal(0)), top)
    high = top if high is None else min(max(high, Decimal(0)), top)
    if low > high:
        low, high = high, low
    return low, high


# ── Baza sorğusu ──────────────────────────────────────────────────────────────


def form_expression():
    """``exam_source`` → forma açarı (SQL ``CASE``)."""
    text = CharField()
    return Case(
        When(
            _src="paper_sheet",
            then=Coalesce(KT("exam_source__exam_kind"), Value(FORM_WRITTEN), output_field=text),
        ),
        When(_attempt__isnull=False, then=Value(FORM_TEST)),
        default=Value(FORM_JOURNAL),
        output_field=text,
    )


def _faculty_q(organization, faculty_ids):
    OrgUnit = _model("organizations", "OrgUnit")
    paths = OrgUnit.objects.filter(organization=organization, pk__in=faculty_ids).values_list("pk", "path")
    condition = Q(pk__in=[])
    for pk, path in paths:
        condition |= Q(enrollment__offering__group_id=pk)
        if path:
            condition |= Q(enrollment__offering__group__path__startswith=f"{path}/")
    return condition


def _department_offering_ids(organization, periods, department_ids) -> list:
    """Kafedra süzgəci — ``offering_chairs`` tərifi (yekun dəstdəki ilə eyni); seçilmiş kafedra və ya alt-ağacı."""
    from .offering_chairs import chair_paths, offering_chairs

    Component = _model("registrar", "AssessmentComponent")
    CourseOffering = _model("registrar", "CourseOffering")
    candidate = Component.objects.filter(
        organization=organization, kind="kollokvium", offering__period__in=periods
    ).values("offering_id")
    offerings = CourseOffering.objects.filter(organization=organization, pk__in=candidate)
    mapping = offering_chairs(offerings, organization.pk)
    selected = chair_paths(organization.pk, department_ids)
    if not selected:
        return []
    prefixes = tuple(f"{path}/" for _name, path in selected.values() if path)
    found_paths = chair_paths(organization.pk, set().union(*mapping.values()) if mapping else set())
    wanted = {
        chair
        for chair, (_name, path) in found_paths.items()
        if chair in selected or (prefixes and path.startswith(prefixes))
    }
    return [pk for pk, chairs in mapping.items() if {str(chair) for chair in chairs} & wanted]


def base_queryset(organization, params, periods):
    """Süzülmüş Midterm balları (bütün şkalalar), ``form`` annotasiyası ilə."""
    from .models import Enrollment

    ComponentScore = _model("registrar", "ComponentScore")
    qs = (
        ComponentScore.objects.filter(
            organization=organization,
            component__kind="kollokvium",
            enrollment__offering__period__in=periods,
        )
        .exclude(enrollment__status=Enrollment.Status.DROPPED)
        .alias(_src=KT("exam_source__source"), _attempt=KT("exam_source__attempt_id"))
        .annotate(form=form_expression())
    )
    subjects = _uuids(params.get("subjects"))
    if subjects:
        qs = qs.filter(enrollment__offering__subject_id__in=subjects)
    groups = _group_uuids(params.get("groups"))
    if groups:
        qs = qs.filter(enrollment__offering__group_id__in=groups)
    faculties = _uuids(params.get("faculties"))
    if faculties:
        qs = qs.filter(_faculty_q(organization, faculties))
    departments = _uuids(params.get("departments"))
    if departments:
        qs = qs.filter(enrollment__offering_id__in=_department_offering_ids(organization, periods, departments))
    teachers = _ints(params.get("teachers"))
    if teachers:
        qs = qs.filter(enrollment__offering__instructor_id__in=teachers)
    form = FORMAT_TO_FORM.get(str(params.get("format") or "").strip())
    if form:
        qs = qs.filter(form=form)
    name_q = tolerant_q(
        str(params.get("q") or ""),
        fields=("enrollment__student__first_name", "enrollment__student__last_name", "enrollment__student__username"),
    )
    if name_q is not None:
        qs = qs.filter(name_q)
    return qs


# ── Histoqram əsaslı hesablamalar ─────────────────────────────────────────────


def _buckets(scale) -> tuple[list, list]:
    """``(etiketlər, alt sərhədlər)`` — şkala ≥ 20 → en 5, əks halda en 2; son kova qapalıdır."""
    width = 5 if scale >= 20 else 2
    lows = list(range(0, scale, width)) or [0]
    labels = [f"{lo}–{min(lo + width, scale)}" for lo in lows]
    return labels, lows


def _bucket_index(score, lows) -> int:
    index = 0
    for position, low in enumerate(lows):
        if score >= low:
            index = position
    return index


def _stats(pairs, scale) -> dict:
    """``[(bal, say)]`` → say / orta / median / min / max / 0 / tam / yarıdan çox."""
    pairs = sorted(pairs)
    count = sum(n for _score, n in pairs)
    if not count:
        return {"count": 0, "avg": None, "median": None, "min": None, "max": None, "zero": 0, "full": 0, "half": 0}
    total = sum(score * n for score, n in pairs)
    middle = (count - 1) // 2, count // 2
    picked, seen = [], 0
    for score, n in pairs:
        for target in middle:
            if seen <= target < seen + n:
                picked.append(score)
        seen += n
    half = Decimal(scale) / 2
    return {
        "count": count,
        "avg": as_number(round(total / count, 2)),
        "median": as_number(sum(picked) / len(picked)),
        "min": as_number(pairs[0][0]),
        "max": as_number(pairs[-1][0]),
        "zero": sum(n for score, n in pairs if score == 0),
        "full": sum(n for score, n in pairs if score >= scale),
        "half": sum(n for score, n in pairs if score >= half),
    }


def _in_range(pairs, bounds):
    if bounds is None:
        return None
    return sum(n for score, n in pairs if bounds[0] <= score <= bounds[1])


def _form_sort_key(form):
    return (FORM_ORDER.index(form) if form in FORM_ORDER else len(FORM_ORDER), form or "")


def _empty(scales=None) -> dict:
    summary = dict.fromkeys(("count", "students", "subjects", "groups", "zero", "full", "half_or_more"), 0)
    summary.update(dict.fromkeys(("avg", "avg_pct", "median", "min", "max", "half_or_more_pct")))
    return {
        "scales": scales or [],
        "scale": None,
        "summary": summary,
        "range": None,
        "distribution": {"labels": [], "counts": [], "by_form": []},
        "forms": [],
        "components": [],
        "rankings": rankings(None, None, None),
        "rows": [],
        "pagination": {"page": 1, "num_pages": 1, "count": 0, "start": 0, "end": 0},
    }


def _scales(qs) -> list:
    rows = (
        qs.order_by()
        .values("component__max_score")
        .annotate(count=Count("id"), students=Count("enrollment__student_id", distinct=True))
    )
    items = [
        {
            "max": row["component__max_score"],
            "label": f"0–{row['component__max_score']}",
            "count": row["count"],
            "students": row["students"],
        }
        for row in rows
        if row["count"]
    ]
    return sorted(items, key=lambda item: -item["max"])


def midterm_analytics(organization, params) -> dict:
    """Statistika səhifəsinin «Midterm» paneli üçün JSON (forma: ``common.md`` MIDTERM müqaviləsi)."""
    params = params or {}
    year = _int(params.get("year"))
    semester = str(params.get("semester") or "").strip()
    periods = periods_for(organization, year_start=year, semester=semester if semester in SEMESTER_MONTHS else "")
    if not periods:
        return _empty()
    base = base_queryset(organization, params, periods)
    scales = _scales(base)
    if not scales:
        return _empty(scales)
    present = [item["max"] for item in scales]
    wanted = _int(params.get("scale"))
    scale = wanted if wanted in present else present[0]
    qs = base.filter(component__max_score=scale)
    bounds = parse_range(params, scale)

    histogram = {}
    for row in qs.order_by().values("form", "score").annotate(n=Count("id")):
        histogram.setdefault(row["form"], []).append((row["score"], row["n"]))
    every = {}
    for pairs in histogram.values():
        for score, n in pairs:
            every[score] = every.get(score, 0) + n
    every = list(every.items())

    extra = {"students": Count("enrollment__student_id", distinct=True)}
    extra["subjects"] = Count("enrollment__offering__subject_id", distinct=True)
    extra["groups"] = Count("enrollment__offering__group_id", distinct=True)
    if bounds is not None:
        extra["range_students"] = Count("enrollment__student_id", distinct=True, filter=range_q(bounds))
    totals = qs.order_by().aggregate(**extra)
    form_students = {
        row["form"]: row["students"]
        for row in qs.order_by().values("form").annotate(students=Count("enrollment__student_id", distinct=True))
    }

    overall = _stats(every, scale)
    summary = {
        "count": overall["count"],
        "students": totals["students"],
        "subjects": totals["subjects"],
        "groups": totals["groups"],
        "avg": overall["avg"],
        "avg_pct": pct(overall["avg"], scale),
        "median": overall["median"],
        "min": overall["min"],
        "max": overall["max"],
        "zero": overall["zero"],
        "full": overall["full"],
        "half_or_more": overall["half"],
        "half_or_more_pct": pct(overall["half"], overall["count"]),
    }

    labels, lows = _buckets(scale)
    forms_order = sorted(histogram, key=_form_sort_key)

    def counts_of(pairs):
        counts = [0] * len(lows)
        for score, n in pairs:
            counts[_bucket_index(score, lows)] += n
        return counts

    forms = []
    for form in forms_order:
        stats = _stats(histogram[form], scale)
        forms.append(
            {
                "form": form,
                "label": form_label(form),
                "count": stats["count"],
                "students": form_students.get(form, 0),
                "avg": stats["avg"],
                "avg_pct": pct(stats["avg"], scale),
                "median": stats["median"],
                "half_or_more_pct": pct(stats["half"], stats["count"]),
                "in_range": _in_range(histogram[form], bounds),
            }
        )

    range_block = None
    if bounds is not None:
        hits = _in_range(every, bounds)
        range_block = {
            "min": as_number(bounds[0]),
            "max": as_number(bounds[1]),
            "count": hits,
            "students": totals["range_students"],
            "share": pct(hits, overall["count"]),
            # «share» — həmin formanın ballarının neçə faizi aralıqdadır.
            "by_form": [
                {
                    "form": item["form"],
                    "label": item["label"],
                    "count": item["in_range"],
                    "share": pct(item["in_range"], item["count"]),
                }
                for item in forms
            ],
        }

    components = [
        {
            "name": row["component__name"],
            "count": row["count"],
            "avg": as_number(round(row["avg"], 2)) if row["avg"] is not None else None,
            "avg_pct": pct(row["avg"], scale),
        }
        for row in qs.order_by()
        .values("component__name")
        .annotate(count=Count("id"), avg=Avg("score"))
        .order_by("component__name")
    ]
    page = rows_page(qs.filter(range_q(bounds)) if bounds is not None else qs, params.get("page"))
    return {
        "scales": scales,
        "scale": scale,
        "summary": summary,
        "range": range_block,
        "distribution": {
            "labels": labels,
            "counts": counts_of(every),
            "by_form": [
                {"form": form, "label": form_label(form), "counts": counts_of(histogram[form])} for form in forms_order
            ],
        },
        "forms": forms,
        "components": components if len(components) > 1 else [],
        "rankings": rankings(qs, bounds, scale),
        **page,
    }


__all__ = ["base_queryset", "form_expression", "midterm_analytics", "parse_range"]
