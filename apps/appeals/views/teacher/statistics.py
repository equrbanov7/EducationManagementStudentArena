"""İmtahan mərkəzi — apellyasiya statistikası (SPA bölmə backend-i).

Bütün apellyasiyaların analitikası: filtr (fənn, qrup, kafedra/fakültə, imtahan
tipi, status, semestr, il, mətn axtarışı) → sayğaclar + səhifələnən cədvəl +
qrafik aqreqatları + AI xülasə. İcazə: yalnız imtahan mərkəzi (rəhbər + işçi).

Data AJAX ilə gəlir:
* ``appeal_stats_data``     — filtr + summary + səhifələnən cədvəl
* ``appeal_stats_charts``   — bütün filtrlənmiş data üzrə qrafik aqreqatları
* ``appeal_stats_filters``  — filtr metadatası (illər, tiplər, kafedralar, ...)
* ``appeal_stats_ai``       — AI xülasə (data-hash keş + rate limit)
"""

from django.contrib.auth.decorators import login_required
from django.core.exceptions import PermissionDenied
from django.core.paginator import Paginator
from django.db.models import Count, Q
from django.db.models.functions import TruncMonth
from django.http import JsonResponse
from django.utils import timezone
from django.utils.translation import get_language, pgettext
from django.views.decorators.http import require_GET

from apps.exams.public import (
    allowed_units_prefetch,
    allowed_units_q,
    allowed_units_under_q,
    generate_appeal_statistics_summary,
    is_exam_center_user,
    split_group_filter_values,
    supervisor_org_or_403,
    unit_row_labels,
)
from core.search_text import tolerant_q

from ...constants import APPEAL_STATUS_CHOICES, APPEAL_STATUS_VALUES
from ...models import Appeal
from ...services.teachers import person_name, subject_teacher_map
from . import statistics_paper as paper_stats

_PAGE_SIZE = 15

# Tədris ili sentyabrda başlayır (sentyabr–avqust = bir tədris ili).
_ACADEMIC_YEAR_START_MONTH = 9


def _academic_year_start(dt):
    """datetime → tədris ilinin başlanğıc təqvim ili (lokal vaxta görə)."""
    local = timezone.localtime(dt)
    return local.year if local.month >= _ACADEMIC_YEAR_START_MONTH else local.year - 1


# Sütun → DB order ifadəsi (klik-sıralama).
_SORT_MAP = {
    "student": ("student__first_name", "student__last_name", "student__username"),
    "exam": ("exam__title",),
    "subject": ("exam__subject__name",),
    "type": ("exam__exam_type_extended",),
    "status": ("status",),
    "date": ("created_at",),
}

# Semestr → ay dəsti (payız: sen-yan, yaz: fev-iyun, yay: iyul-avqust).
_SEMESTERS = {
    "fall": (9, 10, 11, 12, 1),
    "spring": (2, 3, 4, 5, 6),
    "summer": (7, 8),
}
_SEMESTER_LABELS = {
    "fall": pgettext("appeals.stats.semester", "Payız semestri"),
    "spring": pgettext("appeals.stats.semester", "Yaz semestri"),
    "summer": pgettext("appeals.stats.semester", "Yay semestri"),
}


def _current_period(now=None):
    """Bu günün tədris ili (başlanğıc il, str) və semestr açarı — filtrlərin defoltu (sahib 2026-12-19)."""
    local = timezone.localtime(now or timezone.now())
    year = local.year if local.month >= _ACADEMIC_YEAR_START_MONTH else local.year - 1
    semester = next(key for key, months in _SEMESTERS.items() if local.month in months)
    return str(year), semester


def _stats_org(request):
    organization = supervisor_org_or_403(request)
    if not is_exam_center_user(request.user):
        raise PermissionDenied(pgettext("appeals.stats.permission", "Bu bölmə yalnız imtahan mərkəzi üçündür."))
    return organization


def _csv_ints(raw):
    return [int(x) for x in (raw or "").split(",") if x.strip().isdigit()]


def _csv_uuids(raw):
    """UUID PK-lı sahələr (Subject, OrgUnit) üçün. `_csv_ints` UUID-ləri
    ATIRDI (isdigit False) → fənn/fakültə/kafedra filtri səssizcə işləməzdi."""
    import uuid as _uuid

    out = []
    for x in (raw or "").split(","):
        x = x.strip()
        if not x:
            continue
        try:
            out.append(str(_uuid.UUID(x)))
        except ValueError:
            continue
    return out


def _unit_ids_with_children(organization, unit_ids):
    if not unit_ids:
        return []
    from apps.organizations.models import OrgUnit

    rows = OrgUnit.objects.filter(organization=organization).filter(Q(id__in=unit_ids) | Q(parent_id__in=unit_ids))
    return list(rows.values_list("id", flat=True))


def _filtered_appeals(request, organization):
    """GET filtrlərinə görə apellyasiyaların queryset-i (imtahan mərkəzinin org-u)."""
    qs = Appeal.objects.filter(organization=organization).select_related(
        "student", "exam", "exam__subject", "exam__author"
    )

    q = (request.GET.get("q") or "").strip()
    search_q = tolerant_q(q, ("student__first_name", "student__last_name", "student__username", "exam__title"))
    if search_q is not None:
        qs = qs.filter(search_q)

    subject_ids = _csv_uuids(request.GET.get("subjects"))
    if subject_ids:
        qs = qs.filter(exam__subject_id__in=subject_ids)

    # 2026-09-14 (W5 `w5left`, tapşırıq 1): qrup/fakültə/kafedra filtrləri kohort
    # (`allowed_groups`) VƏ YA reyestr qrupu (`allowed_units`) ilə uyğun gəlir —
    # imtahan statistikası ilə eyni sxem (`apps.exams.domain.unit_scope_filters`).
    cohort_ids, unit_group_ids = split_group_filter_values(request.GET.get("groups"))
    if cohort_ids or unit_group_ids:
        condition = Q()
        if cohort_ids:
            condition |= Q(exam__allowed_groups__id__in=cohort_ids)
        if unit_group_ids:
            condition |= allowed_units_q(unit_group_ids)
        qs = qs.filter(condition)

    unit_ids = _csv_uuids(request.GET.get("units"))
    if unit_ids:
        qs = qs.filter(
            Q(exam__allowed_groups__org_unit_id__in=_unit_ids_with_children(organization, unit_ids))
            | allowed_units_under_q(organization, unit_ids)
        )

    # Ayrı fakültə/kafedra/müəllim filtrləri (imtahan statistikası ilə eyni sxem;
    # fakültə seçiləndə onun kafedraları göstərilir — kaskad).
    faculty_ids = _csv_uuids(request.GET.get("faculties"))
    if faculty_ids:
        qs = qs.filter(
            Q(exam__allowed_groups__org_unit__parent_id__in=faculty_ids)
            | allowed_units_under_q(organization, faculty_ids)
        )

    department_ids = _csv_uuids(request.GET.get("departments"))
    if department_ids:
        qs = qs.filter(
            Q(exam__allowed_groups__org_unit_id__in=department_ids)
            | allowed_units_under_q(organization, department_ids)
        )

    # 2026-12-19 (sahib): «Müəllim» = tələbəyə həmin fənni tədris edən (jurnal sahibi / slot müəllimi),
    # imtahanı yükləyən (``exam.author``) deyil — filtr də sütunla eyni qaydadan.
    teacher_ids = _csv_ints(request.GET.get("teachers"))
    if teacher_ids:
        qs = _taught_by(qs, organization, teacher_ids)

    exam_type = (request.GET.get("type") or "").strip()
    if exam_type:
        qs = qs.filter(exam__exam_type_extended=exam_type)

    exam_format = (request.GET.get("format") or "").strip()
    if exam_format:
        qs = qs.filter(exam__exam_type=exam_format)

    status = (request.GET.get("status") or "").strip()
    if status in APPEAL_STATUS_VALUES:
        qs = qs.filter(status=status)

    # TƏDRİS İLİ filtri: `year` başlanğıc təqvim ili (2025 = 2025/2026).
    year = (request.GET.get("year") or "").strip()
    if year.isdigit():
        from datetime import datetime

        start = int(year)
        lo = timezone.make_aware(datetime(start, _ACADEMIC_YEAR_START_MONTH, 1))
        hi = timezone.make_aware(datetime(start + 1, _ACADEMIC_YEAR_START_MONTH, 1))
        qs = qs.filter(created_at__gte=lo, created_at__lt=hi)

    semester = (request.GET.get("semester") or "").strip()
    if semester in _SEMESTERS:
        qs = qs.filter(created_at__month__in=_SEMESTERS[semester])

    return qs.distinct()


def _taught_by(qs, organization, teacher_ids):
    """Seçilmiş müəllimin tədris etdiyi tələbələrin həmin fənn üzrə apellyasiyaları (sütunla eyni qayda)."""
    from django.apps import apps as django_apps
    from django.db.models import Exists, OuterRef

    Enrollment = django_apps.get_model("registrar", "Enrollment")  # noqa: N806 — modul sərhədi (public deyil)
    ScheduleSlot = django_apps.get_model("registrar", "ScheduleSlot")  # noqa: N806
    slots = ScheduleSlot.objects.filter(instructor_id__in=teacher_ids, deleted_at__isnull=True).values("offering_id")
    candidates = (
        Enrollment.objects.filter(
            student_id=OuterRef("student_id"),
            offering__subject_id=OuterRef("exam__subject_id"),
            offering__organization_id=organization.pk,
        )
        .exclude(status="dropped")
        .filter(Q(offering__instructor_id__in=teacher_ids) | Q(offering_id__in=slots))
    )
    narrowed = qs.filter(Exists(candidates))
    wanted = set(teacher_ids)
    matched = [
        appeal_id
        for appeal_id, users in subject_teacher_map(narrowed).items()
        if any(user.pk in wanted for user in users)
    ]
    return qs.filter(id__in=matched)


def _sorted(qs, request):
    raw = (request.GET.get("sort") or "").strip()
    key = raw[1:] if raw.startswith("-") else raw
    desc = raw.startswith("-")
    fields = _SORT_MAP.get(key)
    if not fields:
        return qs.order_by("-created_at", "-id")
    prefix = "-" if desc else ""
    return qs.order_by(*[f"{prefix}{f}" for f in fields], "-id")


def _dedup(names):
    seen, out = set(), []
    for name in names:
        if name and name not in seen:
            seen.add(name)
            out.append(name)
    return out


def _row(appeal, subject_teachers=()):
    exam = appeal.exam
    subject = getattr(exam, "subject", None)
    groups = list(exam.allowed_groups.all())
    # W5 `w5left`: reyestr qrupları da «Qrup» sütununa düşür (prefetch olunub).
    group_names = _dedup([g.name for g in groups] + unit_row_labels(exam.allowed_units.all())["groups"])
    # F-06: səhifələnən sorğuda annotasiya var; başqa çağıran üçün geri-düşmə.
    item_count = getattr(appeal, "item_count", None)
    uploader = ""
    if exam.author_id:
        uploader = exam.author.get_full_name() or exam.author.username
    return {
        "appeal_id": appeal.id,
        "student": appeal.student.get_full_name() or appeal.student.username,
        "username": appeal.student.username,
        "group": ", ".join(group_names),
        # 2026-12-19 (sahib): «Müəllim» = tələbəyə bu fənni dərs deyən; imtahanı yükləyən ayrıca sütundur.
        "teacher": ", ".join(person_name(user) for user in subject_teachers),
        "uploader": uploader,
        "exam": exam.title,
        "subject": (f"{subject.code} — {subject.name}" if subject else ""),
        "type": exam.get_exam_type_extended_display() if exam.exam_type_extended else "",
        "items": appeal.items.count() if item_count is None else int(item_count),
        "status": appeal.get_status_display(),
        "status_code": appeal.status,
        "date": timezone.localtime(appeal.created_at).strftime("%d.%m.%Y %H:%M"),
        # 2026-10-21 (sahib): «Qərarı verən müəllim» sütunu (item-lərdə qeyd olunmuş müəllimlər).
        "decided_by_teacher": _decided_teachers(appeal),
    }


def _decided_teachers(appeal):
    from ._review_decision import decided_teacher_names

    return decided_teacher_names(appeal)


def _summary(qs):
    # ``.order_by()`` Appeal.Meta.ordering-i təmizləyir — əks halda o, GROUP BY-a
    # sızır və eyni statuslu apellyasiyaları ayrı-ayrı sətirlərə bölür (aztsayma).
    by_status = {
        row["status"]: row["n"] for row in qs.order_by().values("status").annotate(n=Count("id", distinct=True))
    }
    return {
        "total": qs.count(),
        "students": qs.values("student_id").distinct().count(),
        "exams": qs.values("exam_id").distinct().count(),
        "by_status": [
            {"code": code, "label": str(label), "n": by_status.get(code, 0)} for code, label in APPEAL_STATUS_CHOICES
        ],
    }


@login_required
@require_GET
def appeal_stats_data(request):
    organization = _stats_org(request)
    appeals = _filtered_appeals(request, organization)
    # 2026-12-07 (sahib): kağız (yazılı / praktiki) imtahan apellyasiyaları da — `statistics_paper`.
    paper = paper_stats.paper_appeals(request, organization)
    # Perf auditi 2026-09-13 F-06: `_row` hər apellyasiya üçün
    # `exam.allowed_groups.all()` + `items.count()` atırdı (səhifədə 15 sətir →
    # +30 sorğu). Qruplar prefetch, bənd sayı annotasiya ilə gəlir — YALNIZ
    # səhifələnən sorğuda (`_summary` öz GROUP BY-larını `appeals` üzərində
    # qurur; annotasiya ora düşsə qruplaşmanı pozardı).
    listed = (
        _sorted(appeals, request)
        .prefetch_related("exam__allowed_groups", allowed_units_prefetch(), "items__decided_by_teacher")
        .annotate(item_count=Count("items", distinct=True))
    )
    if paper:
        # Birləşmiş sıralama: açarlar yüngül sorğu ilə, tam sətirlər yalnız səhifədəki onlayn id-lər üçün.
        page_obj, entries = paper_stats.merged_page(request, appeals, paper, _PAGE_SIZE)
        online = {a.id: a for a in listed.filter(id__in=[ref for src, ref in entries if src == "online"])}
        teachers = subject_teacher_map(Appeal.objects.filter(id__in=list(online)))
        results = [
            _row(online[ref], teachers.get(ref, ())) if src == "online" else paper_stats.paper_row(ref)
            for src, ref in entries
        ]
    else:
        page_obj = Paginator(listed, _PAGE_SIZE).get_page(request.GET.get("page"))
        appeals_on_page = list(page_obj.object_list)
        teachers = subject_teacher_map(Appeal.objects.filter(id__in=[a.id for a in appeals_on_page]))
        results = [_row(a, teachers.get(a.id, ())) for a in appeals_on_page]
    return JsonResponse(
        {
            "results": results,
            "summary": paper_stats.merge_summary(_summary(appeals), appeals, paper),
            "pagination": {
                "page": page_obj.number,
                "num_pages": page_obj.paginator.num_pages,
                "has_prev": page_obj.has_previous(),
                "has_next": page_obj.has_next(),
                "count": page_obj.paginator.count,
                # Vahid pager-in «N nəticədən a–b» sətri (EMSPager).
                "start": page_obj.start_index(),
                "end": page_obj.end_index(),
            },
        }
    )


def _breakdown(qs, field, label_map=None, limit=10):
    # `limit=None` — kağız sətirləri ilə birləşmədən əvvəl tam siyahı (`statistics_paper.merge_charts`).
    rows = qs.values(field).annotate(n=Count("id", distinct=True)).order_by("-n")[:limit]
    labels, counts = [], []
    for row in rows:
        raw = row[field]
        labels.append(str(label_map.get(raw, raw)) if label_map else (raw or "—"))
        counts.append(row["n"])
    return {"labels": labels, "counts": counts}


def _by_subject(qs, limit=10):
    rows = (
        qs.exclude(exam__subject__isnull=True)
        .values("exam__subject__code", "exam__subject__name")
        .annotate(n=Count("id", distinct=True))
        .order_by("-n")[:limit]
    )
    return {
        "labels": [f"{r['exam__subject__code']} — {r['exam__subject__name']}" for r in rows],
        "counts": [r["n"] for r in rows],
    }


def _by_teacher(qs, limit=10):
    """Fənni tədris edən müəllim üzrə (2026-12-19; əvvəl imtahanı yükləyən idi). Bir apellyasiya hər müəllimə sayılır."""
    counts, names = {}, {}
    for users in subject_teacher_map(qs).values():
        for user in users:
            counts[user.pk] = counts.get(user.pk, 0) + 1
            names[user.pk] = person_name(user)
    ranked = sorted(counts, key=lambda pk: (-counts[pk], names[pk]))
    ranked = ranked[:limit] if limit else ranked
    return {"labels": [names[pk] for pk in ranked], "counts": [counts[pk] for pk in ranked]}


def _monthly(qs, limit=24):
    rows = list(
        qs.annotate(month=TruncMonth("created_at"))
        .values("month")
        .annotate(n=Count("id", distinct=True))
        .order_by("month")
    )
    rows = rows[-limit:] if limit else rows
    return {
        "labels": [r["month"].strftime("%Y-%m") for r in rows if r["month"]],
        "counts": [r["n"] for r in rows if r["month"]],
    }


def _by_status(qs):
    label_map = dict(APPEAL_STATUS_CHOICES)
    rows = qs.values("status").annotate(n=Count("id", distinct=True)).order_by("-n")
    return {
        "labels": [str(label_map.get(r["status"], r["status"])) for r in rows],
        "counts": [r["n"] for r in rows],
    }


def _chart_payload(qs, paper=()):
    from apps.exams.models import Exam

    type_labels = dict(Exam.EXAM_TYPE_EXTENDED_CHOICES)
    limit = None if paper else 10  # kağız sətri varsa top-10 birləşmədən SONRA kəsilir
    payload = {
        "by_status": _by_status(qs),
        "monthly": _monthly(qs, limit=None if paper else 24),
        "by_type": _breakdown(qs, "exam__exam_type_extended", label_map=type_labels, limit=limit),
        "by_subject": _by_subject(qs, limit=limit),
        "by_teacher": _by_teacher(qs, limit=limit),
    }
    return paper_stats.merge_charts(payload, paper)


@login_required
@require_GET
def appeal_stats_charts(request):
    organization = _stats_org(request)
    qs = _filtered_appeals(request, organization)
    return JsonResponse(_chart_payload(qs, paper_stats.paper_appeals(request, organization)))


@login_required
@require_GET
def appeal_stats_filters(request):
    organization = _stats_org(request)
    from apps.exams.models import Exam
    from apps.organizations.models import OrgUnit
    from apps.organizations.public import narrow_kafedra_rows

    # Tədris illəri (2025/2026 formatı) — apellyasiya tarixlərindən sentyabr sərhədi ilə (kağız daxil).
    paper_years, paper_teachers = paper_stats.paper_years_and_teachers(organization)
    default_year, default_semester = _current_period()
    year_starts = sorted(
        {
            _academic_year_start(d)
            for d in Appeal.objects.filter(organization=organization).values_list("created_at", flat=True)
        }
        | paper_years
        | {int(default_year)},
        reverse=True,
    )
    academic_years = [{"value": str(s), "label": f"{s}/{s + 1}"} for s in year_starts]
    units = list(
        OrgUnit.objects.filter(organization=organization, is_active=True)
        .order_by("name")
        .values("id", "name", "unit_type", "parent_id")
    )
    # Fakültə (faculty/deanery) və kafedra (chair/department) ayrı — iki müstəqil
    # filtr + kaskad (imtahan statistikası ilə eyni sxem). Müəllim = Exam.author.
    faculty_types = {"faculty", "deanery"}
    faculties = [{"id": u["id"], "name": u["name"]} for u in units if u["unit_type"] in faculty_types]
    # İnzibati şöbə (``department``) kafedra deyil, təşkilatda ``chair`` varsa (``organizations.kafedra_units``).
    departments = [
        {"id": u["id"], "name": u["name"], "parent_id": u["parent_id"]}
        for u in narrow_kafedra_rows(units, lambda row: row["unit_type"])
    ]
    teachers = [
        {
            "id": row["author_id"],
            "name": (f"{row['author__first_name']} {row['author__last_name']}".strip() or row["author__username"]),
        }
        for row in (
            Exam.objects.filter(organization=organization, author__isnull=False)
            .values("author_id", "author__first_name", "author__last_name", "author__username")
            .distinct()
            .order_by("author__first_name", "author__last_name")
        )
    ]
    known = {row["id"] for row in teachers}
    teachers += [{"id": pk, "name": name} for pk, name in paper_teachers.items() if pk not in known]
    return JsonResponse(
        {
            "academic_years": academic_years,
            "units": units,  # geriyə-uyğunluq
            "faculties": faculties,
            "departments": departments,
            "teachers": teachers,
            "types": [{"value": v, "label": str(lbl)} for v, lbl in Exam.EXAM_TYPE_EXTENDED_CHOICES],
            "formats": [{"value": v, "label": str(lbl)} for v, lbl in Exam.EXAM_TYPE_CHOICES],
            "statuses": [{"value": v, "label": str(lbl)} for v, lbl in APPEAL_STATUS_CHOICES],
            "semesters": [{"value": k, "label": str(_SEMESTER_LABELS[k])} for k in ("fall", "spring", "summer")],
            # Səhifə açılanda cari tədris ili + semestr seçili gəlir (sahib 2026-12-19).
            "default_year": default_year,
            "default_semester": default_semester,
        }
    )


@login_required
@require_GET
def appeal_stats_ai(request):
    """Filtrlənmiş apellyasiyalar üzrə AI xülasə (data-hash keş + rate limit)."""
    organization = _stats_org(request)
    qs = _filtered_appeals(request, organization)
    paper = paper_stats.paper_appeals(request, organization)
    charts = _chart_payload(qs, paper)
    stats = {"summary": paper_stats.merge_summary(_summary(qs), qs, paper), **charts}
    result = generate_appeal_statistics_summary(
        stats=stats,
        language_code=get_language(),
        user_id=request.user.id,
    )
    return JsonResponse(result)


__all__ = [
    "appeal_stats_data",
    "appeal_stats_charts",
    "appeal_stats_filters",
    "appeal_stats_ai",
]
