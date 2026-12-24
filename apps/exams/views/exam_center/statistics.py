"""exam_center paketi — imtahan statistikaları / nəticələr (SPA bölməsi backend-i).

İmtahan mərkəzi üçün bütün imtahan cəhdlərinin (nəticələrin) analitikası:
* filtr — fənn, qrup, kafedra/fakültə, imtahan tipi, il, mətn axtarışı;
* sayğaclar (summary) + səhifələnən cədvəl (lazy, performanslı);
* Excel export.

Data AJAX ilə gəlir (``exam_center_stats_data``); Excel ``exam_center_stats_export``.
İcazə: imtahan mərkəzi (rəhbər + işçi) və superadmin.
"""

from django.contrib.auth.decorators import login_required
from django.core.exceptions import PermissionDenied
from django.core.paginator import Paginator
from django.db.models import Count, Q
from django.http import HttpResponse, JsonResponse
from django.utils import timezone
from django.utils.translation import pgettext, pgettext_lazy
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET

from apps.exams.domain.unit_scope_filters import (
    allowed_units_prefetch,
    allowed_units_q,
    allowed_units_under_q,
    split_group_filter_values,
    unit_row_labels,
)
from apps.exams.models import ExamAttempt
from apps.exams.services.access_policy import is_exam_center_user
from apps.exams.services.result_calculation import attach_test_result_summaries
from apps.exams.services.supervision import attach_attempt_interventions
from apps.registrar.public import result_analytics_common
from core.search_text import tolerant_q

from ._shared import supervisor_org_or_403

_FINISHED = ("submitted", "expired")
_PAGE_SIZE = 15

# Tədris ili sentyabrda başlayır (AZ universitetləri): sentyabr–avqust = bir
# tədris ili. Cəhdin təqvim tarixindən tədris ilinin BAŞLANĞIC ilini çıxarırıq
# (məs. 17.07.2026 → 2025/2026, çünki iyul sentyabrdan əvvəldir).
_ACADEMIC_YEAR_START_MONTH = 9


def _academic_year_start(dt):
    """datetime → tədris ilinin başlanğıc təqvim ili (lokal vaxta görə)."""
    local = timezone.localtime(dt)
    return local.year if local.month >= _ACADEMIC_YEAR_START_MONTH else local.year - 1


# Semestr ay qrupları — apellyasiya statistikası ilə eyni bölgü (bax
# apps/appeals/views/teacher/statistics.py), ona görə iki panel eyni cavabı verir.
_SEMESTERS = {
    "fall": (9, 10, 11, 12, 1),
    "spring": (2, 3, 4, 5, 6),
    "summer": (7, 8),
}
# DİQQƏT: modul səviyyəsində `pgettext` dili İMPORT anına dondurur (apellyasiya
# tərəfindəki mövcud tələ). `pgettext_lazy` sorğunun dilinə görə həll olunur.
_SEMESTER_LABELS = {
    "fall": pgettext_lazy("exams.center.stats.semester", "Payız semestri"),
    "spring": pgettext_lazy("exams.center.stats.semester", "Yaz semestri"),
    "summer": pgettext_lazy("exams.center.stats.semester", "Yay semestri"),
}

# Cəhd statusları — yalnız bitmiş cəhdlər statistikaya düşdüyü üçün siyahı
# `_FINISHED` ilə uyğun saxlanılır.
_ATTEMPT_STATUS_LABELS = {
    "submitted": pgettext_lazy("exams.center.stats.status", "Təhvil verilib"),
    "expired": pgettext_lazy("exams.center.stats.status", "Vaxtı bitib"),
}
_ATTEMPT_STATUS_VALUES = set(_ATTEMPT_STATUS_LABELS)

# İmtahan forması (sahib 2026-12-18): test / yazılı / praktiki — kağız nəticələr də bu üç formadadır.
_FORMAT_LABELS = {
    "test": pgettext_lazy("exams.center.stats.results", "Test (onlayn)"),
    "written": pgettext_lazy("exams.center.stats.results", "Yazılı"),
    "practical": pgettext_lazy("exams.center.stats.results", "Praktiki"),
}
_ONLINE_FORMAT = {"test": "test", "written": "written", "practical": "coding", "coding": "coding"}


# Sütun → DB order ifadəsi (klik-sıralama üçün). "score" xam düzgün cavab sayı
# (correct_count) ilə sıralanır — bal-proksi (bərabər-çəkili suallar üçün).
_SORT_MAP = {
    "student": ("user__first_name", "user__last_name", "user__username"),
    "exam": ("exam__title",),
    "subject": ("exam__subject__name",),
    "type": ("exam__exam_type_extended",),
    "score": ("correct_count",),
    "status": ("status",),
    "date": ("started_at",),
}


def _stats_org(request):
    organization = supervisor_org_or_403(request)
    if not is_exam_center_user(request.user):
        raise PermissionDenied(pgettext("exams.final_center.permission", "Bu bölmə yalnız imtahan mərkəzi üçündür."))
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
    """Seçilmiş bölmələr + onların birbaşa alt-bölmələri (fakültə → kafedralar)."""
    if not unit_ids:
        return []
    from apps.organizations.models import OrgUnit

    rows = OrgUnit.objects.filter(organization=organization).filter(Q(id__in=unit_ids) | Q(parent_id__in=unit_ids))
    return list(rows.values_list("id", flat=True))


def _filtered_attempts(request, organization):
    """GET filtrlərinə görə bitmiş (real) imtahan cəhdlərinin queryset-i."""
    return filtered_attempts(request.GET, organization)


def filtered_attempts(params, organization):
    """``params`` (``request.GET`` və ya worker-ə ötürülən lüğət) filtrlərinə görə bitmiş cəhdlər.

    2026-11-17: böyük Excel ixracı worker-də qurulur (``statistics_export``) — filtr məntiqi sorğudan asılı deyil.
    """
    # 2026-09-14 (W5 `w5left`, tapşırıq 1): reyestr qrupları (`allowed_units`) da
    # sətir sütunları üçün valideyn zənciri ilə prefetch olunur — kohortla eyni
    # sorğu büdcəsi (səhifə başına +1 prefetch, sətir sayından asılı deyil).
    qs = (
        ExamAttempt.objects.filter(exam__organization=organization, is_trial=False, status__in=_FINISHED)
        .select_related("user", "exam", "exam__subject", "exam__author")
        .prefetch_related("exam__allowed_groups__org_unit__parent", allowed_units_prefetch())
    )

    q = (params.get("q") or "").strip()
    student_q = tolerant_q(q, ("user__first_name", "user__last_name", "user__username"))
    if student_q is not None:
        qs = qs.filter(student_q)

    subject_ids = _csv_uuids(params.get("subjects"))
    if subject_ids:
        qs = qs.filter(exam__subject_id__in=subject_ids)

    # 2026-09-14 (W5 `w5left`, tapşırıq 1): hər qrup/fakültə/kafedra filtri
    # kohort (`allowed_groups`) VƏ YA reyestr qrupu (`allowed_units`) ilə
    # uyğun gəlir — reyestr qrupuna təyin olunmuş imtahanlar əvvəl bu
    # filtrlərdən düşürdü. `groups=` həm kohort int id-si, həm `unit:<uuid>`
    # (və ya çılpaq UUID) qəbul edir.
    cohort_ids, unit_group_ids = split_group_filter_values(params.get("groups"))
    if cohort_ids or unit_group_ids:
        condition = Q()
        if cohort_ids:
            condition |= Q(exam__allowed_groups__id__in=cohort_ids)
        if unit_group_ids:
            condition |= allowed_units_q(unit_group_ids)
        qs = qs.filter(condition)

    # Köhnə birləşmiş "units" filtri (geriyə-uyğunluq — bookmarked URL-lər).
    unit_ids = _csv_uuids(params.get("units"))
    if unit_ids:
        qs = qs.filter(
            Q(exam__allowed_groups__org_unit_id__in=_unit_ids_with_children(organization, unit_ids))
            | allowed_units_under_q(organization, unit_ids)
        )

    # Ayrı FAKÜLTƏ filtri: kohortda qrupun org_unit-inin VALİDEYNİ fakültədir;
    # reyestr qrupu fakültənin alt-ağacındadır (Fakültə → Kafedra → İxtisas → Qrup).
    faculty_ids = _csv_uuids(params.get("faculties"))
    if faculty_ids:
        qs = qs.filter(
            Q(exam__allowed_groups__org_unit__parent_id__in=faculty_ids)
            | allowed_units_under_q(organization, faculty_ids)
        )

    # Ayrı KAFEDRA filtri: kohortda qrupun org_unit-i birbaşa kafedradır;
    # reyestr qrupu kafedranın alt-ağacındadır.
    department_ids = _csv_uuids(params.get("departments"))
    if department_ids:
        qs = qs.filter(
            Q(exam__allowed_groups__org_unit_id__in=department_ids)
            | allowed_units_under_q(organization, department_ids)
        )

    # MÜƏLLİM (imtahan müəllifi) filtri.
    teacher_ids = _csv_ints(params.get("teachers"))
    if teacher_ids:
        qs = qs.filter(exam__author_id__in=teacher_ids)

    exam_type = (params.get("type") or "").strip()
    if exam_type:
        qs = qs.filter(exam__exam_type_extended=exam_type)

    # İMTAHAN FORMASI (test/yazılı/praktik) — apellyasiya statistikasındakı
    # `format` filtri ilə eyni parametr adı və eyni sahə.
    # 2026-12-18: «Praktiki» seçimi onlayn tərəfdə ``coding`` tipidir (kağız praktiki — nəticə analitikasında).
    exam_format = _ONLINE_FORMAT.get((params.get("format") or "").strip(), "")
    if exam_format:
        qs = qs.filter(exam__exam_type=exam_format)

    # STATUS: burada cəhdin statusudur (apellyasiyada müraciətin statusu idi).
    status = (params.get("status") or "").strip()
    if status in _ATTEMPT_STATUS_VALUES:
        qs = qs.filter(status=status)

    # TƏDRİS İLİ filtri: `year` tədris ilinin başlanğıc təqvim ilidir (məs. 2025 =
    # 2025/2026). Sentyabr–avqust aralığına görə süzülür.
    year = (params.get("year") or "").strip()
    if year.isdigit():
        from datetime import datetime

        start = int(year)
        lo = timezone.make_aware(datetime(start, _ACADEMIC_YEAR_START_MONTH, 1))
        hi = timezone.make_aware(datetime(start + 1, _ACADEMIC_YEAR_START_MONTH, 1))
        qs = qs.filter(started_at__gte=lo, started_at__lt=hi)

    # SEMESTR: təqvim ayı qruplarına görə (tədris ili filtri ilə birləşə bilir).
    semester = (params.get("semester") or "").strip()
    if semester in _SEMESTERS:
        qs = qs.filter(started_at__month__in=_SEMESTERS[semester])

    return qs.distinct()


def _sorted(qs, request):
    """``?sort=score|-score|...`` → order_by; default ən yeni (-started_at)."""
    return sorted_attempts(qs, request.GET)


def sorted_attempts(qs, params):
    raw = (params.get("sort") or "").strip()
    key = raw[1:] if raw.startswith("-") else raw
    desc = raw.startswith("-")
    fields = _SORT_MAP.get(key)
    if not fields:
        return qs.order_by("-started_at", "-id")
    prefix = "-" if desc else ""
    return qs.order_by(*[f"{prefix}{f}" for f in fields], "-id")


def _dedup(names):
    seen, out = set(), []
    for n in names:
        if n and n not in seen:
            seen.add(n)
            out.append(n)
    return out


def _row(attempt):
    result = getattr(attempt, "test_result", None)
    exam = attempt.exam
    subject = getattr(exam, "subject", None)
    groups = list(exam.allowed_groups.all())
    # Reyestr qrupları kohortlarla eyni sütunlara düşür (prefetch olunmuş zəncir).
    unit_labels = unit_row_labels(exam.allowed_units.all())
    group_names = _dedup([g.name for g in groups] + unit_labels["groups"])
    kafedras = _dedup([g.org_unit.name for g in groups if g.org_unit_id] + unit_labels["kafedras"])
    faculties = _dedup(
        [g.org_unit.parent.name for g in groups if g.org_unit_id and g.org_unit.parent_id] + unit_labels["faculties"]
    )
    teacher = exam.author.get_full_name() or exam.author.username if exam.author_id else ""
    intervention = getattr(attempt, "exam_intervention", None)
    removed = bool(intervention and intervention.get("is_terminal"))
    zeroed = bool(intervention and intervention.get("is_annulled"))  # rəsmi nəticə 0 (sahib 2026-12-24)
    return {
        "attempt_id": attempt.id,
        "exam_slug": exam.slug,
        "student": attempt.user.get_full_name() or attempt.user.username,
        "username": attempt.user.username,
        "group": ", ".join(group_names),
        "kafedra": ", ".join(kafedras),
        "faculty": ", ".join(faculties),
        "teacher": teacher,
        "exam": exam.title,
        "subject": (f"{subject.code} — {subject.name}" if subject else ""),
        "type": exam.get_exam_type_extended_display() if exam.exam_type_extended else "",
        "percentage": ("0" if zeroed else result.percentage_display) if result else "",
        "score": (f"{0 if zeroed else result.score}/{result.max_score}" if result else ""),
        "status": attempt.get_status_display(),
        # İmtahandan uzaqlaşdırılmış tələbə cədvəldə qırmızı görünsün + səbəb.
        "removed": removed,
        "removal_reason": (intervention.get("reason") if intervention else "") or "",
        "date": timezone.localtime(attempt.finished_at or attempt.started_at).strftime("%d.%m.%Y %H:%M"),
    }


def _paper_kind_stats(request, organization):
    """KAĞIZ (yazılı / praktiki) imtahan KPI-ları — növ üzrə (addendum 2026-09-14, W2 `w2paper`).

    Rəqəmsal cəhd cədvəlindən AYRI mənbə: İmtahan Mərkəzinin sistemə köçürdüyü
    ballar (``registrar.ExamScoreSheet`` / ``ExamScoreEntry``). Yalnız dövr
    filtri (tədris ili + semestr) tətbiq olunur — fənn/qrup/müəllim filtrləri
    rəqəmsal imtahana aiddir. ``paper_kind`` = ``written`` / ``practical`` / boş.
    Sabit sayda sorğu (2) — ``registrar.public.exam_score_entry.exam_score_changes``.
    """
    from apps.registrar.public import exam_score_entry as paper_service

    year = (request.GET.get("year") or "").strip()
    semester = (request.GET.get("semester") or "").strip()
    kind = (request.GET.get("paper_kind") or "").strip()
    exam_type = (request.GET.get("type") or "").strip()
    return paper_service.exam_score_changes.paper_kind_stats(
        organization=organization,
        year_start=int(year) if year.isdigit() else None,
        months=_SEMESTERS.get(semester),
        exam_kind=kind if kind in ("written", "practical") else "",
        # 2026-12-18: Midterm (0–30) və yekun ballarının ortası qarışmasın — tip seçilibsə yalnız o.
        assessment=exam_type if exam_type in ("midterm", "final") else "",
    )


# URL auditi B9 (2026-10-10): dekoratorlar köməkçidə (`_paper_kind_stats`) idi, view-da yox —
# POST `HttpResponseNotAllowed` obyektini JsonResponse-a ötürüb 500 verirdi; indi 405.
@login_required
@require_GET
def exam_center_stats_data(request):
    """Filtrlənmiş, səhifələnən nəticələr + sayğaclar (JSON)."""
    organization = _stats_org(request)
    # ``?paper=1`` — yalnız kağız imtahan KPI-ları (növ çipi dəyişəndə cəhd
    # cədvəli yenidən yüklənmir; `exam_center_stats_paper.js`).
    if (request.GET.get("paper") or "").strip() == "1":
        return JsonResponse({"paper": _paper_kind_stats(request, organization)})
    attempts = _filtered_attempts(request, organization)

    summary = {
        "total": attempts.count(),
        "students": attempts.values("user_id").distinct().count(),
        "exams": attempts.values("exam_id").distinct().count(),
        "by_type": list(
            attempts.values("exam__exam_type_extended")
            .order_by("exam__exam_type_extended")
            .annotate(n=Count("id", distinct=True))
        ),
        "paper": _paper_kind_stats(request, organization),
    }

    page_obj = Paginator(_sorted(attempts, request), _PAGE_SIZE).get_page(request.GET.get("page"))
    page_attempts = list(page_obj.object_list)
    attach_test_result_summaries(page_attempts)
    attach_attempt_interventions(page_attempts)

    return JsonResponse(
        {
            "results": [_row(a) for a in page_attempts],
            "summary": summary,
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


@login_required
@require_GET
@never_cache
def exam_center_stats_export(request):
    """Filtrlənmiş bütün nəticələrin Excel (.xlsx) ixracı.

    2026-11-17 (sahib: «236 bio excel yüklə — download.htm»): geniş filtrdə (minlərlə test cəhdi) ixrac hər cəhdin
    cavablarından balı yenidən hesablayır və 2 dəqiqəlik sorğu limitini aşırdı — brauzer serverin HTML xəta
    səhifəsini «download.htm» kimi endirirdi. İndi kiçik dəst (``EXPORT_SYNC_MAX_ROWS``, defolt 500) dərhal
    endirilir, böyüyü worker-də qurulur (gözləmə səhifəsi → avtomatik endirmə; ``export_registry``).
    """
    from django.conf import settings

    from apps.exams.views.teacher.extract_jobs import start_export_job

    from .statistics_export import EXPORT_NAME, build_stats_xlsx, export_params

    organization = _stats_org(request)
    threshold = getattr(settings, "EXPORT_SYNC_MAX_ROWS", 500)
    if _filtered_attempts(request, organization).count() <= threshold:
        filename, content_type, data = build_stats_xlsx(organization, request.GET)
        response = HttpResponse(data, content_type=content_type)
        response["Content-Disposition"] = f'attachment; filename="{filename}"'
        return response
    return start_export_job(request, export_name=EXPORT_NAME, params={"filters": export_params(request.GET)})


def _lookup_bounds(request):
    """(offset, limit) — axtarışlı seçicilər üçün lazy səhifələmə (default 10)."""
    try:
        offset = max(0, int(request.GET.get("offset", 0)))
    except (TypeError, ValueError):
        offset = 0
    try:
        limit = int(request.GET.get("limit", 10))
    except (TypeError, ValueError):
        limit = 10
    return offset, max(1, min(limit, 50))


def _lookup_page(qs, offset, limit, serializer):
    """`limit + 1` gətir → `has_more` təyin et (infinite scroll üçün)."""
    window = list(qs[offset : offset + limit + 1])
    return [serializer(o) for o in window[:limit]], len(window) > limit


@login_required
@require_GET
def stats_faculty_search(request):
    """Fakültə/dekanlıq axtarışı (OrgUnit) — statistika filtrləri üçün, lazy."""
    organization = _stats_org(request)
    from apps.organizations.models import OrgUnit

    query = (request.GET.get("q") or "").strip()
    qs = OrgUnit.objects.filter(organization=organization, is_active=True, unit_type__in=("faculty", "deanery"))
    name_q = tolerant_q(query, ("name",))
    if name_q is not None:
        qs = qs.filter(name_q)
    qs = qs.order_by("name")

    offset, limit = _lookup_bounds(request)
    results, has_more = _lookup_page(qs, offset, limit, lambda u: {"id": str(u.id), "text": u.name})
    return JsonResponse({"results": results, "has_more": has_more})


@login_required
@require_GET
def stats_department_search(request):
    """Kafedra/bölmə axtarışı — `?faculty=<id,...>` verilibsə həmin fakültə(lər)in ALT-AĞACINDA.

    2026-10-24: əvvəl ``parent_id`` (yalnız birbaşa uşaq) idi — fakültə ilə kafedra arasında ara
    səviyyə olanda seçici boş qalırdı; pozuq / naməlum id hamısını yox, BOŞ nəticə verir (fail-closed)."""
    organization = _stats_org(request)
    from apps.organizations.models import OrgUnit
    from apps.organizations.public import kafedra_unit_types

    query = (request.GET.get("q") or "").strip()
    qs = OrgUnit.objects.filter(
        organization=organization, is_active=True, unit_type__in=kafedra_unit_types(organization)
    )
    if (request.GET.get("faculty") or "").strip():
        faculty_ids = _csv_uuids(request.GET.get("faculty"))
        roots = OrgUnit.objects.filter(organization=organization, pk__in=faculty_ids).values_list("pk", "path")
        sub = Q(pk__in=[])
        for pk, path in roots:  # pozuq id-lər `_csv_uuids`-də atılır → kök yoxdur → boş
            sub |= Q(path__startswith=f"{path}/") if path else Q(parent_id=pk)
        qs = qs.filter(sub)
    name_q = tolerant_q(query, ("name",))
    if name_q is not None:
        qs = qs.filter(name_q)
    qs = qs.order_by("name")

    offset, limit = _lookup_bounds(request)
    results, has_more = _lookup_page(qs, offset, limit, lambda u: {"id": str(u.id), "text": u.name})
    return JsonResponse({"results": results, "has_more": has_more})


@login_required
@require_GET
def stats_teacher_search(request):
    """Müəllim (imtahan müəllifi) axtarışı — ad/soyad/istifadəçi adı üzrə, lazy."""
    organization = _stats_org(request)
    from apps.exams.models import Exam

    query = (request.GET.get("q") or "").strip()
    rows = Exam.objects.filter(organization=organization, author__isnull=False)
    author_q = tolerant_q(query, ("author__first_name", "author__last_name", "author__username"))
    if author_q is not None:
        rows = rows.filter(author_q)
    rows = (
        rows.values("author_id", "author__first_name", "author__last_name", "author__username")
        .distinct()
        .order_by("author__first_name", "author__last_name")
    )

    offset, limit = _lookup_bounds(request)
    results, has_more = _lookup_page(
        rows,
        offset,
        limit,
        lambda r: {
            "id": str(r["author_id"]),
            "text": (f"{r['author__first_name']} {r['author__last_name']}".strip() or r["author__username"]),
        },
    )
    return JsonResponse({"results": results, "has_more": has_more})


@login_required
@require_GET
def exam_center_stats_filters(request):
    """Filtr seçimləri üçün metadata (illər, tiplər, kafedralar)."""
    organization = _stats_org(request)
    from apps.exams.models import Exam
    from apps.organizations.models import OrgUnit
    from apps.organizations.public import narrow_kafedra_rows

    exam_type_choices = Exam.EXAM_TYPE_EXTENDED_CHOICES

    # Tədris illəri (2025/2026 formatı) — cəhd tarixlərindən sentyabr sərhədi ilə + (2026-12-18) təşkilatın
    # tədris dövrləri: kağız / jurnal nəticələri (Midterm, köhnə K1–K3, yekun) onlayn cəhdi olmayan illərdədir.
    attempt_years = {
        _academic_year_start(d)
        for d in ExamAttempt.objects.filter(
            exam__organization=organization, is_trial=False, status__in=_FINISHED
        ).values_list("started_at", flat=True)
    }
    year_starts = sorted(attempt_years | set(result_analytics_common.period_year_starts(organization)), reverse=True)
    academic_years = [{"value": str(s), "label": f"{s}/{s + 1}"} for s in year_starts]
    units = list(
        OrgUnit.objects.filter(organization=organization, is_active=True)
        .order_by("name")
        .values("id", "name", "unit_type", "parent_id")
    )
    # Fakültə (faculty/deanery) və kafedra (chair/department) ayrı siyahılara bölünür
    # ki, iki müstəqil filtr olsun (kaskad üçün kafedrada parent_id qalır).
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

    return JsonResponse(
        {
            "academic_years": academic_years,
            "units": units,  # geriyə-uyğunluq
            "faculties": faculties,
            "departments": departments,
            "teachers": teachers,
            "types": [{"value": v, "label": str(lbl)} for v, lbl in exam_type_choices],
            # Apellyasiya statistikası ilə paritet: forma/status/semestr.
            "formats": [{"value": v, "label": str(lbl)} for v, lbl in _FORMAT_LABELS.items()],
            # 2026-12-18: tədris ili + semestr defoltu — bu günə düşən dövr.
            "current": result_analytics_common.current_selection(organization),
            "statuses": [{"value": v, "label": str(lbl)} for v, lbl in _ATTEMPT_STATUS_LABELS.items()],
            "semesters": [{"value": k, "label": str(_SEMESTER_LABELS[k])} for k in ("fall", "spring", "summer")],
        }
    )


__all__ = [
    "exam_center_stats_data",
    "exam_center_stats_export",
    "exam_center_stats_filters",
    "stats_faculty_search",
    "stats_department_search",
    "stats_teacher_search",
]
