"""«Apellyasiya statistikası» — KAĞIZ (yazılı / praktiki) imtahan apellyasiyaları (sahib 2026-12-07).

Sahib: «İmtahan forması = Yazılı seçəndə 0 çıxır» — kağız imtahanda ``Appeal`` yoxdur; apellyasiya balı imtahan
mərkəzinin «İmtahan balının daxil edilməsi» ekranında sağdakı «Apellyasiya balı» xanasına yazılır
(``ExamScoreEntry(kind="appeal")``). Sahib: «onlar da dəyər kimi götürülsün», «apellyasiya ilə düzəldilmiş hər şey
həmin müəllimə yazılsın statistik olaraq, onun fənninə».

Oxu ``apps.registrar.public.exam_score_appeals``-dadır (hər (qeydiyyat, mərhələ) = bir apellyasiya). Burada:

* GET süzgəclərinin kağız sətirlərinə tərcüməsi — tətbiq oluna bilməyən süzgəc (məs. «test» forması, «quiz» tipi,
  «gözləyir» statusu, köhnə kohort qrupu) seçiləndə kağız sətri GÖSTƏRİLMİR (yanlış data əvəzinə);
* status: bal dəyişibsə «Qəbul edildi», dəyişməyibsə «Rədd edildi»; müəllim = açılışın müəllimi;
* onlayn ``Appeal`` sətirləri ilə birləşmə: cədvəl (sıralama + səhifələmə), sayğaclar, qrafiklər.
"""

from __future__ import annotations

from collections import Counter

from django.contrib.auth.decorators import login_required
from django.core.paginator import Paginator
from django.db.models import Q
from django.http import JsonResponse
from django.urls import reverse
from django.utils import timezone
from django.views.decorators.http import require_GET

from apps.exams.public import split_group_filter_values
from apps.registrar.public import exam_score_appeals
from core.search_text import tolerant_q

from ...constants import (
    APPEAL_STATUS_ACCEPTED,
    APPEAL_STATUS_CHOICES,
    APPEAL_STATUS_REJECTED,
    APPEAL_STATUS_VALUES,
)

#: Səhifənin «İmtahan forması» dəyəri (``Exam.exam_type``) → vərəqin növü; «test»in kağız qarşılığı yoxdur.
_FORMAT_KINDS = {"written": ("written",), "coding": ("practical",)}
#: Vərəq növü → səhifənin forma dəyəri.
_KIND_FORMATS = {"written": "written", "practical": "coding"}
_ASSESSMENTS = ("midterm", "final")
_CHART_LIMIT = 10
_MONTHS_LIMIT = 24


def _status_labels():
    return dict(APPEAL_STATUS_CHOICES)


def _filter_kwargs(request, organization):
    """GET → ``appeal_pairs`` arqumentləri; kağız sətrinə uyğun gəlməyən süzgəcdə ``None``."""
    from .statistics import _csv_ints, _csv_uuids

    get = request.GET
    exam_format = (get.get("format") or "").strip()
    exam_type = (get.get("type") or "").strip()
    status = (get.get("status") or "").strip()
    if exam_format and exam_format not in _FORMAT_KINDS:
        return None
    if exam_type and exam_type not in _ASSESSMENTS:
        return None
    if status in APPEAL_STATUS_VALUES and status not in (APPEAL_STATUS_ACCEPTED, APPEAL_STATUS_REJECTED):
        return None  # kağız apellyasiyası gözləmədə / baxılmada olmur
    cohort_ids, unit_group_ids = split_group_filter_values(get.get("groups"))
    if cohort_ids and not unit_group_ids:
        return None  # köhnə kohort qrupları kağız sətrinə aid deyil
    unit_filters = [ids for ids in (_csv_uuids(get.get(k)) for k in ("units", "faculties", "departments")) if ids]
    return {
        "subject_ids": _csv_uuids(get.get("subjects")),
        "teacher_ids": _csv_ints(get.get("teachers")),
        "assessments": (exam_type,) if exam_type else None,
        "sheet_kinds": _FORMAT_KINDS[exam_format] if exam_format else None,
        "group_ids": unit_group_ids,
        "unit_filters": unit_filters,
        "search": (get.get("q") or "").strip(),
    }


def paper_appeals(request, organization) -> list[dict]:
    """Süzgəcdən keçmiş kağız apellyasiyaları (status, tədris ili, semestr daxil)."""
    from .statistics import _SEMESTERS, _academic_year_start

    kwargs = _filter_kwargs(request, organization)
    if kwargs is None:
        return []
    items = exam_score_appeals.appeal_pairs(organization, **kwargs)
    status = (request.GET.get("status") or "").strip()
    status = status if status in APPEAL_STATUS_VALUES else ""
    year = (request.GET.get("year") or "").strip()
    semester = (request.GET.get("semester") or "").strip()
    out = []
    for item in items:
        item["status"] = APPEAL_STATUS_ACCEPTED if item["changed"] else APPEAL_STATUS_REJECTED
        if status and item["status"] != status:
            continue
        if year.isdigit() and _academic_year_start(item["created_at"]) != int(year):
            continue
        if semester in _SEMESTERS and timezone.localtime(item["created_at"]).month not in _SEMESTERS[semester]:
            continue
        out.append(item)
    return out


def _type_labels():
    from apps.exams.models import Exam

    return dict(Exam.EXAM_TYPE_EXTENDED_CHOICES)


def _student_name(item):
    return f"{item['student_first_name']} {item['student_last_name']}".strip() or item["student_username"]


def _exam_title(item):
    return f"{item['subject_name']} — {item['assessment_label']} ({item['exam_kind_label'].lower()})"


def _score(value):
    if value is None:
        return "—"
    return format(value.normalize(), "f")


def paper_row(item) -> dict:
    """Cədvəl sətri — onlayn ``_row`` ilə eyni açarlar + «Detal» üçün daxiletmə ekranının linki."""
    labels = _status_labels()
    url = reverse("accounts:profile")
    url = f"{url}?section=exam-score-entry&ese_offering={item['offering_id']}&ese_assessment={item['assessment']}"
    subject = f"{item['subject_code']} — {item['subject_name']}" if item["subject_code"] else item["subject_name"]
    return {
        "appeal_id": None,
        "source": "paper",
        "student": _student_name(item),
        "username": item["student_username"],
        "group": item["group"],
        "teacher": item["teacher_name"],
        "uploader": "",  # kağız imtahanı sistemə yüklənmir
        "exam": _exam_title(item),
        "subject": subject,
        "type": str(_type_labels().get(item["assessment"], item["assessment_label"])),
        "items": "—",
        "status": str(labels.get(item["status"], item["status"])),
        "status_code": item["status"],
        "date": timezone.localtime(item["created_at"]).strftime("%d.%m.%Y %H:%M"),
        "decided_by_teacher": item["teacher_name"],
        "old_score": _score(item["old_score"]),
        "new_score": _score(item["new_score"]),
        "detail_url": url,
    }


# ── Birləşmiş cədvəl (onlayn + kağız) ────────────────────────────────────────

_ONLINE_KEY_FIELDS = (
    "id",
    "student__first_name",
    "student__last_name",
    "student__username",
    "exam__title",
    "exam__subject__name",
    "exam__exam_type_extended",
    "status",
    "created_at",
)


def _sort_key(sort_field, *, first, last, username, exam, subject, type_code, status, created_at):
    if sort_field == "student":
        return ((first or "").lower(), (last or "").lower(), (username or "").lower())
    if sort_field == "exam":
        return ((exam or "").lower(),)
    if sort_field == "subject":
        return ((subject or "").lower(),)
    if sort_field == "type":
        return (type_code or "",)
    if sort_field == "status":
        return (status or "",)
    return (created_at,)


def merged_page(request, online_qs, paper, page_size):
    """Onlayn + kağız sətirləri eyni sıralama ilə birləşdirir; yalnız səhifədəki onlayn sətirlər tam yüklənir.

    Qaytarır: ``(page_obj, entries)`` — ``entries`` səhifədəki ``("online", id)`` / ``("paper", item)`` cütləri.
    """
    raw = (request.GET.get("sort") or "").strip()
    field = raw[1:] if raw.startswith("-") else raw
    if field not in ("student", "exam", "subject", "type", "status", "date"):
        field, desc = "date", True
    else:
        desc = raw.startswith("-")
    entries = []
    for row in online_qs.order_by().values_list(*_ONLINE_KEY_FIELDS):
        key = _sort_key(
            field,
            first=row[1],
            last=row[2],
            username=row[3],
            exam=row[4],
            subject=row[5],
            type_code=row[6],
            status=row[7],
            created_at=row[8],
        )
        entries.append((key, ("online", row[0])))
    for item in paper:
        key = _sort_key(
            field,
            first=item["student_first_name"],
            last=item["student_last_name"],
            username=item["student_username"],
            exam=_exam_title(item),
            subject=item["subject_name"],
            type_code=item["assessment"],
            status=item["status"],
            created_at=item["created_at"],
        )
        entries.append((key, ("paper", item)))
    entries.sort(key=lambda pair: pair[0], reverse=desc)
    page_obj = Paginator([entry for _, entry in entries], page_size).get_page(request.GET.get("page"))
    return page_obj, list(page_obj.object_list)


# ── Sayğaclar və qrafiklər ───────────────────────────────────────────────────


def merge_summary(summary, online_qs, paper):
    """Onlayn xülasəyə kağız apellyasiyalarını əlavə edir (tələbə — birləşmiş unikal say)."""
    if not paper:
        return summary
    students = set(online_qs.order_by().values_list("student_id", flat=True).distinct())
    students.update(item["student_id"] for item in paper)
    statuses = Counter(item["status"] for item in paper)
    return {
        "total": summary["total"] + len(paper),
        "students": len(students),
        "exams": summary["exams"] + len({(item["offering_id"], item["assessment"]) for item in paper}),
        "by_status": [{**row, "n": row["n"] + statuses.get(row["code"], 0)} for row in summary["by_status"]],
    }


def _merge_counts(block, extra: Counter, limit=_CHART_LIMIT):
    counts = Counter()
    order = []
    for label, n in zip(block["labels"], block["counts"]):
        if label not in counts:
            order.append(label)
        counts[label] += n
    for label, n in extra.items():
        if label not in counts:
            order.append(label)
        counts[label] += n
    ranked = sorted(order, key=lambda label: -counts[label])[:limit]
    return {"labels": ranked, "counts": [counts[label] for label in ranked]}


def merge_charts(payload, paper):
    """Qrafik aqreqatlarına kağız sətirlərini əlavə edir (müəllim = açılışın müəllimi, fənn = açılışın fənni)."""
    if not paper:
        return payload
    labels = _status_labels()
    types = _type_labels()
    by_status = Counter(str(labels.get(item["status"], item["status"])) for item in paper)
    by_type = Counter(str(types.get(item["assessment"], item["assessment"])) for item in paper)
    by_subject = Counter(f"{item['subject_code']} — {item['subject_name']}" for item in paper if item["subject_id"])
    by_teacher = Counter(item["teacher_name"] for item in paper if item["teacher_id"])
    monthly = Counter(timezone.localtime(item["created_at"]).strftime("%Y-%m") for item in paper)
    months = Counter(dict(zip(payload["monthly"]["labels"], payload["monthly"]["counts"])))
    months.update(monthly)
    month_keys = sorted(months)[-_MONTHS_LIMIT:]
    return {
        "by_status": _merge_counts(payload["by_status"], by_status, limit=None),
        "monthly": {"labels": month_keys, "counts": [months[key] for key in month_keys]},
        "by_type": _merge_counts(payload["by_type"], by_type),
        "by_subject": _merge_counts(payload["by_subject"], by_subject),
        "by_teacher": _merge_counts(payload["by_teacher"], by_teacher),
    }


# ── Filtr metadatası + müəllim axtarışı ──────────────────────────────────────


def paper_years_and_teachers(organization):
    """Tədris illəri (başlanğıc il) və müəllimlər ``{id: ad}`` — kağız apellyasiyalarından."""
    from .statistics import _academic_year_start

    items = exam_score_appeals.appeal_pairs(organization, with_groups=False)
    years = {_academic_year_start(item["created_at"]) for item in items}
    teachers = {item["teacher_id"]: item["teacher_name"] for item in items if item["teacher_id"]}
    return years, teachers


@login_required
@require_GET
def appeal_stats_teacher_search(request):
    """Müəllim axtarışı — fənni tədris edənlər (açılışın jurnal sahibi / cədvəl slotunun müəllimi, 2026-12-19).

    «Müəllim» sütunu və filtri imtahanı yükləyəni (``exam.author``) yox, tələbəyə dərs deyəni göstərir.
    """
    from django.apps import apps as django_apps
    from django.contrib.auth import get_user_model

    from .statistics import _stats_org

    organization = _stats_org(request)
    offerings = django_apps.get_model("registrar", "CourseOffering").objects.filter(
        organization=organization, instructor__isnull=False
    )
    slots = django_apps.get_model("registrar", "ScheduleSlot").objects.filter(
        offering__organization=organization, instructor__isnull=False
    )
    users = get_user_model().objects.filter(
        Q(pk__in=offerings.values("instructor_id"))
        | Q(pk__in=slots.values("instructor_id"))
        | Q(pk__in=exam_score_appeals.appeal_instructor_ids(organization))
    )
    name_q = tolerant_q((request.GET.get("q") or "").strip(), ("first_name", "last_name", "username"))
    if name_q is not None:
        users = users.filter(name_q)
    try:
        offset = max(0, int(request.GET.get("offset", 0)))
    except (TypeError, ValueError):
        offset = 0
    try:
        limit = max(1, min(int(request.GET.get("limit", 10)), 50))
    except (TypeError, ValueError):
        limit = 10
    window = list(
        users.order_by("first_name", "last_name", "username").values("id", "first_name", "last_name", "username")[
            offset : offset + limit + 1
        ]
    )
    results = [
        {"id": str(row["id"]), "text": f"{row['first_name']} {row['last_name']}".strip() or row["username"]}
        for row in window[:limit]
    ]
    return JsonResponse({"results": results, "has_more": len(window) > limit})


__all__ = [
    "appeal_stats_teacher_search",
    "merge_charts",
    "merge_summary",
    "merged_page",
    "paper_appeals",
    "paper_row",
    "paper_years_and_teachers",
]
