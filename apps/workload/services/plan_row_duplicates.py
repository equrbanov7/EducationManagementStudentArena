"""Eyni qrup + eyni fənn üçün İKİNCİ plan sətri — xəbərdarlıq və təsdiqlə məcburi əlavə (sahib 2026-12-05).

Sahib: «yük təyin edəndə eyni qrupun bu fənn üzrə plan sətri / patoku artıq varsa (bəlkə başqa kafedradan, heç kim
fərq etməyib) xəbərdarlıq çıxsın — "bu qrupun bu fənn üzrə plan sətri var"; təsdiq modalı olsun, təsdiq etsə yenə də
məcburi əlavə olunsun».

QAYDA
-----
* Axtarış TƏŞKİLAT üzrədir (bütün kafedraların tapşırıqları), eyni tədris ili, eyni fənn (kataloq fənni; kataloqsuz
  sətirdə — ad), eyni semestr (dövr verilibsə dövr, yoxsa fəsil) və ƏN AZI BİR ortaq qrup. İntensiv sətirlər sayılmır.
* Yeni sətirdə bütün qruplar yoxlanır; redaktədə — fənn/semestr dəyişməyibsə yalnız YENİ əlavə olunan qruplar (mövcud,
  artıq qəbul edilmiş təkrarı hər saxlamada yenidən soruşmamaq üçün).
* ``force_duplicate=1`` — istifadəçi təsdiq edib: sətir yazılır, audit qeydi ``workload.duplicate_plan_row_forced``.
* Eyni tapşırıqda TAM eyni qrup dəsti — köhnə qadağa (``tasks._duplicate_row_exists``) qüvvədədir.
"""

from __future__ import annotations

from django.utils.translation import pgettext

from core.audit import log_action
from core.constants import AuditAction

from ..constants import RowKind
from ..models import TeachingTaskRow
from .scoping import WorkloadDenied

_CTX = "workload.plan_row_duplicates"

DUPLICATE_PLAN_ROW = "workload.duplicate_plan_row"
_LIMIT = 10


class DuplicatePlanRow(WorkloadDenied):
    """409 — UI təsdiq modalı açır, razılıqda sorğunu ``force_duplicate=1`` ilə təkrarlayır."""

    def __init__(self, message: str, duplicates: list):
        super().__init__(DUPLICATE_PLAN_ROW, message)
        self.duplicates = duplicates


def _ids(values) -> set:
    return {str(value) for value in (values or []) if value}


def _subject_q(subject_id, subject_text):
    from django.db.models import Q

    if subject_id:
        return Q(subject_id=subject_id)
    name = (subject_text or "").strip()
    return Q(subject__isnull=True, subject_text__iexact=name) | Q(subject__name__iexact=name) if name else None


def _checked_groups(data: dict, row) -> set:
    wanted = _ids(data.get("group_ids"))
    if row is None:
        return wanted
    same_subject = str(data.get("subject_id") or "") == str(row.subject_id or "")
    same_period = "period_id" not in data or str(data.get("period_id") or "") == str(row.period_id or "")
    if same_subject and same_period:
        return wanted - _ids(row.groups.values_list("id", flat=True))
    return wanted


def find_duplicates(*, task, data: dict, row=None) -> list[dict]:
    """Ortaq qrupu olan digər plan sətirləri — ``[{row_id, chair, subject, groups, patok, teachers}]``."""
    groups = _checked_groups(data, row)
    subject_id = data.get("subject_id") if "subject_id" in data else getattr(row, "subject_id", None)
    subject_text = data.get("subject_text") if "subject_text" in data else getattr(row, "subject_text", "")
    subject = _subject_q(subject_id, subject_text)
    if not groups or subject is None:
        return []
    period_id = data.get("period_id") if "period_id" in data else getattr(row, "period_id", None)
    queryset = TeachingTaskRow.objects.filter(
        subject,
        organization_id=task.organization_id,
        task__academic_year=task.academic_year,
        groups__id__in=groups,
    ).exclude(row_kind=RowKind.INTENSIVE)
    if period_id:
        queryset = queryset.filter(period_id=period_id)
    elif data.get("season") or getattr(row, "season", ""):
        queryset = queryset.filter(season=data.get("season") or row.season)
    if row is not None and row.pk:
        queryset = queryset.exclude(pk=row.pk)
    found = []
    if "group_ids" in data or row is None:
        wanted = _ids(data.get("group_ids"))
    else:
        wanted = _ids(row.groups.values_list("id", flat=True))
    specialty_id = str(data.get("specialty_id") or getattr(row, "specialty_id", None) or "")
    rows = (
        queryset.select_related("task__chair", "subject")
        .prefetch_related("groups", "assignments__teacher")
        .distinct()
        .order_by("task__chair__name", "created_at")[:_LIMIT]
    )
    for other in rows:
        shared = sorted(group.name for group in other.groups.all() if str(group.pk) in groups)
        teachers = sorted(
            {(a.teacher.get_full_name() or a.teacher.username).strip() for a in other.assignments.all() if a.teacher_id}
        )
        found.append(
            {
                "row_id": str(other.pk),
                "chair": getattr(other.task.chair, "name", ""),
                "subject": other.subject_label,
                "groups": shared,
                "all_groups": len(other.groups.all()),
                "patok": len(other.groups.all()) > 1 or bool(other.patok_lead_id),
                "teachers": teachers,
                # Eyni sənəddə TAM eyni qrup dəsti — köhnə qadağa (``tasks._duplicate_row_exists``) cavab verir.
                "twin": other.task_id == task.pk
                and _ids(group.pk for group in other.groups.all()) == wanted
                and (not specialty_id or str(other.specialty_id or "") == specialty_id),
            }
        )
    return found


def _line(item: dict) -> str:
    parts = [item["chair"] or "—", ", ".join(item["groups"])]
    if item["patok"]:
        parts.append(pgettext(_CTX, "patok (%(n)s qrup)") % {"n": item["all_groups"]})
    if item["teachers"]:
        parts.append(", ".join(item["teachers"]))
    return "• " + " · ".join(parts)


def ensure_no_duplicate(*, task, data: dict, row=None) -> list:
    """Təkrar varsa və ``force_duplicate`` yoxdursa :class:`DuplicatePlanRow`; təsdiqlənibsə — təkrarlar (audit üçün).

    Audit saxlama UĞURLU olandan sonra yazılır (:func:`log_forced_duplicate`) — rədd olunan saxlama iz qoymur.
    """
    duplicates = find_duplicates(task=task, data=data, row=row)
    if not duplicates or any(item["twin"] for item in duplicates):
        return []  # əkiz sətir — təsdiq modalı mənasızdır, saxlama köhnə qadağa ilə rədd olunur
    if str(data.get("force_duplicate") or "").lower() in ("1", "true", "on", "yes"):
        return duplicates
    head = pgettext(
        _CTX,
        "Bu qrupun bu fənn üzrə plan sətri artıq var (başqa kafedrada və ya bu sənəddə). Yenə də əlavə edilsin?",
    )
    raise DuplicatePlanRow("\n".join([head, *[_line(item) for item in duplicates]]), duplicates)


def log_forced_duplicate(*, task, row, duplicates: list, actor=None, request=None) -> None:
    """İstifadəçi təsdiqlə təkrar sətri yazdı — audit ``workload.duplicate_plan_row_forced``."""
    log_action(
        AuditAction.UPDATE,
        user=getattr(actor, "user", None),
        organization=task.organization,
        obj=row,
        new_values={"duplicates": duplicates, "group_ids": sorted(_ids(row.groups.values_list("id", flat=True)))},
        reason="workload.duplicate_plan_row_forced",
        request=request,
        resource_type="workload.TeachingTaskRow",
        resource_id=str(row.pk),
    )


__all__ = ["DUPLICATE_PLAN_ROW", "DuplicatePlanRow", "ensure_no_duplicate", "find_duplicates", "log_forced_duplicate"]
