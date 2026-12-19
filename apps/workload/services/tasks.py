"""Tapşırıq və sətir əməliyyatları (yaratma, redaktə, silmə, validasiya)."""

from __future__ import annotations

from django.apps import apps as django_apps
from django.db import transaction
from django.db.models import Sum

from core.audit import log_action
from core.constants import AuditAction, OrgUnitType

from ..constants import (
    ACTIVITY_TOTAL_FIELD,
    AMENDMENT_SCOPED_STATUSES,
    EDITABLE_STATUSES,
    TOTAL_HOUR_FIELDS,
    AmendmentTarget,
    DegreeLevel,
    EducationForm,
    RowKind,
    Season,
    TaskStatus,
)
from ..models import LoadObjection, TeacherAssignment, TeachingTask, TeachingTaskRow, WorkloadAmendment
from .intensive import ensure_not_intensive
from .patok import apply_patok_lead
from .people import resolve_chair
from .plan_calendar import season_from_period as _season_from_period
from .row_field_limits import DEFAULT_MAX, INT_MAX, field_label
from .scoping import WorkloadDenied, ensure_can_manage

#: Sətirdə birbaşa yazıla bilən skalyar sahələr (view qatı bunları filtrləyir).
ROW_SCALAR_FIELDS = (
    "season",
    "row_kind",
    "subject_text",
    "specialty_text",
    "groups_text",
    "education_form",
    "degree_level",
    "student_count",
    "student_count_text",
    "union_count",
    "subgroup_count",
    "lab_group_count",
    "lecture_plan",
    "lecture_total",
    "seminar_plan",
    "seminar_total",
    "lab_plan",
    "lab_total",
    "official_lecture_hours",
    "official_seminar_hours",
    "official_lab_hours",
    "seminar_is_practical",
    "consult_hours",
    "exam_hours",
    "thesis_hours",
    "postgrad_hours",
    "practice_research_hours",
    "practice_production_hours",
    "credits",
    "credits_value",
    "note",
    "order",
)

_CHOICE_FIELDS = {
    "season": {value for value, _ in Season.choices},
    # intensiv sətir yalnız services.intensive ilə yaranır (2026-10-25)
    "row_kind": {value for value, _ in RowKind.choices if value != RowKind.INTENSIVE},
    "education_form": {value for value, _ in EducationForm.choices},
    "degree_level": {value for value, _ in DegreeLevel.choices},
}

_INT_FIELDS = {
    "student_count",
    "union_count",
    "subgroup_count",
    "lab_group_count",
    "lecture_plan",
    "lecture_total",
    "seminar_plan",
    "seminar_total",
    "lab_plan",
    "lab_total",
    "official_lecture_hours",
    "official_seminar_hours",
    "official_lab_hours",
    "consult_hours",
    "exam_hours",
    "thesis_hours",
    "postgrad_hours",
    "practice_research_hours",
    "practice_production_hours",
    "credits_value",
    "order",
    # `total_hours` (əl ilə override) BURADA olmalıdır ki, `_coerce("total_hours", …)`
    # düz int-yoxlamasından keçsin (QA 2026-09-05 P3-20: əvvəllər çağırış
    # `_coerce("student_count", …)` işlədirdi — xəta mesajı yanlış sahə adı
    # göstərirdi, çünki `total_hours` bu dəstdə yox idi).
    "total_hours",
}


def normalize_academic_year(raw: str) -> str:
    """«2026», «2026-2027», «2026/2027» → «2026/2027» (AcademicPeriod konvensiyası).

    Yalnız formatlayırdı — `year='abc'` ilə tapşırıq yaranırdı (QA 2026-09-05
    WORKLOAD-SCHEDULE-02). İndi «YYYY/YYYY+1» nümunəsi tələb olunur; uyğunsuz → boş.
    """
    import re

    AcademicPeriod = django_apps.get_model("organizations", "AcademicPeriod")
    year = AcademicPeriod.format_year(raw) or ""
    match = re.fullmatch(r"(\d{4})/(\d{4})", year)
    if not match or int(match.group(2)) != int(match.group(1)) + 1 or not 2000 <= int(match.group(1)) <= 2100:
        return ""
    return year


# ── Tapşırıq ────────────────────────────────────────────────────────────────


def get_or_create_task(*, organization, chair_id, academic_year: str, actor, request=None):
    """Kafedra + il üçün tapşırıq (yoxdursa yaradılır). Kafedra müdiri / RİM."""
    chair = resolve_chair(organization, chair_id)  # UUID qapısı burada (WORKLOAD-SCHEDULE-01)
    ensure_can_manage(actor, chair.pk)
    year = normalize_academic_year(academic_year)
    if not year:
        raise WorkloadDenied("workload.year_required", "Tədris ili göstərilməlidir.")
    task, created = TeachingTask.objects.get_or_create(
        organization=organization,
        chair=chair,
        academic_year=year,
        defaults={"created_by": getattr(actor, "user", None), "status": TaskStatus.DRAFT},
    )
    if created:
        log_action(
            AuditAction.CREATE,
            user=getattr(actor, "user", None),
            organization=organization,
            obj=task,
            new_values={"academic_year": year, "chair": str(chair.pk), "status": task.status},
            reason="workload.task_created",
            request=request,
            resource_type="workload.TeachingTask",
            resource_id=str(task.pk),
            resource_repr=f"{chair.name} · {year}",
        )
    return task, created


def find_task(*, organization, chair_id, academic_year: str):
    return (
        TeachingTask.objects.filter(
            organization=organization,
            chair_id=chair_id,
            academic_year=normalize_academic_year(academic_year),
        )
        .select_related("chair")
        .first()
    )


def list_years(*, organization, chair_ids=None) -> list[str]:
    qs = TeachingTask.objects.filter(organization=organization)
    if chair_ids is not None:
        qs = qs.filter(chair_id__in=list(chair_ids))
    return sorted({row for row in qs.values_list("academic_year", flat=True)}, reverse=True)


# ── Sətir validasiyası ──────────────────────────────────────────────────────


#: Məntiqi sahələr (modal: «Seminar / Praktiki məşğələ» seçimi, sahib 2026-12-05).
_BOOL_FIELDS = {"seminar_is_practical"}
_TRUE = {"1", "true", "on", "yes"}


def _coerce(field: str, value):
    if field in _BOOL_FIELDS:
        return value if isinstance(value, bool) else str(value or "").strip().lower() in _TRUE
    if field in _INT_FIELDS:
        label = field_label(field)
        # QA 2026-09-05 (P3-22): JSON `true`/`false` `int(value)`-dan səssizcə
        # 1/0 alırdı (`bool` `int`-in alt-sinifidir) — məntiqi dəyər ədəd DEYİL,
        # açıq rədd edilir.
        if isinstance(value, bool):
            raise WorkloadDenied("workload.invalid_number", f"«{label}» rəqəm olmalıdır (məntiqi dəyər deyil).")
        # JSON float (12.5) `int()`-də səssizcə 12-yə kəsilirdi. Tam ədədə
        # bərabər float (12.0) məlumat itirmədiyi üçün keçir; kəsr hissəsi
        # olan dəyər açıq rədd edilir.
        if isinstance(value, float) and not value.is_integer():
            raise WorkloadDenied("workload.invalid_number", f"«{label}» tam ədəd olmalıdır (kəsr qəbul edilmir).")
        try:
            number = int(value)
        except (TypeError, ValueError):
            raise WorkloadDenied("workload.invalid_number", f"«{label}» rəqəm olmalıdır.")
        if number < 0:
            raise WorkloadDenied("workload.negative_number", f"«{label}» mənfi ola bilməz.")
        limit = INT_MAX.get(field, DEFAULT_MAX)
        if number > limit:
            raise WorkloadDenied("workload.number_too_large", f"«{label}» çox böyükdür (ən çox {limit}).")
        return number
    if field in _CHOICE_FIELDS:
        text = str(value or "").strip()
        if text not in _CHOICE_FIELDS[field]:
            raise WorkloadDenied("workload.invalid_choice", f"«{field}» üçün yanlış dəyər.")
        return text
    return str(value or "").strip()


def row_warnings(row: TeachingTaskRow) -> list[dict]:
    """BLOKLAMAYAN xəbərdarlıqlar (spec §5.2: real fayllarda kənarlaşmalar var)."""
    warnings: list[dict] = []
    expected_lecture = int(row.lecture_plan or 0) * int(row.union_count or 0)
    if row.lecture_plan and row.lecture_total != expected_lecture:
        warnings.append({"code": "lecture_total_mismatch", "expected": expected_lecture})
    expected_seminar = int(row.seminar_plan or 0) * int(row.subgroup_count or 0)
    if row.seminar_plan and row.seminar_total != expected_seminar:
        warnings.append({"code": "seminar_total_mismatch", "expected": expected_seminar})
    expected_lab = int(row.lab_plan or 0) * row.lab_groups_total  # 2026-11-26: lab qrupu sayı ayrıca ola bilər
    if row.lab_plan and row.lab_total != expected_lab:
        warnings.append({"code": "lab_total_mismatch", "expected": expected_lab})
    computed = row.computed_total_hours
    if row.total_hours != computed:
        warnings.append({"code": "total_hours_mismatch", "expected": computed})
    if row.specialty_id and row.pk:
        specialty = row.specialty
        outside = [
            group.name
            for group in row.groups.all()
            if specialty and not (group.path or "").startswith(f"{specialty.path}/")
        ]
        if outside:
            warnings.append({"code": "group_specialty_mismatch", "groups": outside})
    return warnings


def resolve_specialty_and_faculty(organization, specialty_id):
    """İxtisas ``OrgUnit`` + onun fakültəsi (path ilə yuxarı gedərək)."""
    if not specialty_id:
        return None, None
    OrgUnit = django_apps.get_model("organizations", "OrgUnit")
    specialty = OrgUnit.objects.filter(organization=organization, pk=specialty_id).first()
    if specialty is None:
        return None, None
    ancestor_ids = [part for part in (specialty.path or "").split("/") if part][:-1]
    faculty = (
        OrgUnit.objects.filter(organization=organization, pk__in=ancestor_ids, unit_type=OrgUnitType.FACULTY).first()
        if ancestor_ids
        else None
    )
    return specialty, faculty


def _amendment_target_row_ids(task: TeachingTask) -> set:
    """Açıq (son ``distributed``-dən sonrakı) sətir düzəlişlərinin hədəf sətirləri."""
    amendments = WorkloadAmendment.objects.filter(task=task, target_kind=AmendmentTarget.ROW)
    if task.distributed_at:
        amendments = amendments.filter(created_at__gte=task.distributed_at)
    return set(amendments.values_list("target_id", flat=True))


def _ensure_editable(task: TeachingTask, row=None, *, new_row_in_amendment: bool = False) -> None:
    """Sətir yazısı (saat/struktur) icazəlidirmi.

    Təhlükəsizlik auditi 2026-10-05: ``distributing`` (dekan təsdiqindən sonra) artıq
    redaktəyə açıq deyil; ``amended`` yalnız açıq düzəlişin HƏDƏF sətrini açır — yeni
    sətir və digər sətirlər bağlıdır.

    2026-10-15 (sahib: «RİM / kafedra müdiri əlavə edə bilsin»): təsdiqlənmiş sənədə YENİ sətir
    yalnız ``services.row_edit.save_row_amended`` yolu ilə — o, sətri yaradan kimi həmin
    tranzaksiyada onun üçün düzəliş açır (``new_row_in_amendment``; başqa çağıran bunu vermir).
    """
    allowed = task.status in EDITABLE_STATUSES
    if allowed and task.status in AMENDMENT_SCOPED_STATUSES:
        allowed = row is not None and row.pk is not None and row.pk in _amendment_target_row_ids(task)
    if not allowed and new_row_in_amendment and row is None:
        allowed = task.status in (TaskStatus.DISTRIBUTED, TaskStatus.AMENDED)
    if not allowed:
        raise WorkloadDenied(
            "workload.task_not_editable",
            "Bu statusda sətir dəyişmək olmaz — düzəliş axını (amendment) istifadə edilməlidir.",
        )


def _duplicate_row_exists(row: TeachingTaskRow) -> bool:
    """Eyni fənn + ixtisas + semestr + QRUP DƏSTİ ilə ikinci sətir varmı (QA P2-37).

    Qruplar M2M olduğu üçün müqayisə sətir yaddaşa yazılıb qruplar təyin
    ediləndən SONRA aparılır; `save_row` atomik olduğuna görə tapılan dublikat
    yazını geri qaytarır.
    """
    others = TeachingTaskRow.objects.filter(
        task=row.task,
        season=row.season,
        specialty_id=row.specialty_id,
    ).exclude(pk=row.pk)
    if row.subject_id:
        others = others.filter(subject_id=row.subject_id)
    else:
        others = others.filter(subject_id__isnull=True, subject_text__iexact=(row.subject_text or "").strip())
    wanted = set(row.groups.values_list("id", flat=True))
    for other in others.prefetch_related("groups"):
        if set(other.groups.values_list("id", flat=True)) == wanted:
            return True
    return False


def _sync_row_offerings(row, *, task, actor, request) -> dict:
    """Plan kafedraya çatmış sənəddə sətir dəyişəndə (yeni qrup/fənn/semestr) açılışlar DƏRHAL.

    Qaralama/qaytarılmış sənəddə heç nə yaranmır — plan hələ rəsmi deyil. Sinxron
    xətası sətrin yazısını geri qaytarmır (``offering_sync.run_safely``).
    """
    from .offering_sync import compact, plan_reached_chair, run_safely, sync_row_offerings

    if not plan_reached_chair(task):
        return {}
    row.task = task
    return compact(run_safely(sync_row_offerings, row, actor=actor, request=request, create=True))


#: Audit 2026-09-28 W2 — HTTP qatı bu kodu 409 (vəziyyət toqquşması) kimi qaytarır.
TOTAL_BELOW_ASSIGNED = "workload.total_below_assigned"


def _ensure_totals_cover_assigned(row) -> None:
    """Fəaliyyət cəmi artıq bölünmüş saatdan AZ ola bilməz (Audit 2026-09-28 W2).

    Əks halda 30 saatı bölünmüş mühazirənin cəmi 10-a endirilir, bölgü isə
    «tamamlanmış» sayılıb `confirm_distribution`-dan keçirdi.  Əvvəlcə bölgü
    azaldılmalı, sonra cəm.
    """
    if row._state.adding:  # UUID pk yaradılanda da dolu olur — yeni sətirdə bölgü yoxdur
        return
    assigned = {
        item["activity"]: int(item["total"] or 0)
        for item in TeacherAssignment.objects.filter(row_id=row.pk).values("activity").annotate(total=Sum("hours"))
    }
    for activity, field in ACTIVITY_TOTAL_FIELD.items():
        used = assigned.get(str(activity), 0)
        total = int(getattr(row, field, 0) or 0)
        if used > total:
            # Sahib 2026-11-11: mesaj HANSI bölgünün neçəyə enəcəyini adı ilə deyir (``assigned_floor``).
            from .assigned_floor import below_assigned_message

            raise WorkloadDenied(
                TOTAL_BELOW_ASSIGNED,
                below_assigned_message(row.pk, str(activity), assigned=used, total=total),
            )


@transaction.atomic
def save_row(
    *,
    task: TeachingTask,
    actor,
    data: dict,
    row=None,
    request=None,
    new_row_in_amendment: bool = False,
    sync_offerings: bool = True,
) -> TeachingTaskRow:
    """Sətir yaradır və ya redaktə edir (draft/returned; amended — yalnız düzəlişin hədəf sətri)."""
    ensure_can_manage(actor, task.chair_id)
    ensure_not_intensive(row)  # intensiv kurs sətri yalnız services.intensive ilə (2026-10-25)
    _ensure_editable(task, row, new_row_in_amendment=new_row_in_amendment)

    row = row or TeachingTaskRow(organization=task.organization, task=task)
    if row.pk and row.task_id != task.pk:
        raise WorkloadDenied("workload.row_foreign", "Sətir bu tapşırığa aid deyil.")
    if not row._state.adding:
        # Audit 2026-09-28 W2: sətir kilidlənir — paralel bölgü (`assign_teacher`
        # də bu sətri kilidləyir) ilə saat cəmi azaldılması yarışmasın.
        row = TeachingTaskRow.objects.select_for_update(of=("self",)).get(pk=row.pk)
    old_values = {field: getattr(row, field) for field in TOTAL_HOUR_FIELDS + ("total_hours",)} if row.pk else None

    for field in ROW_SCALAR_FIELDS:
        if field in data:
            setattr(row, field, _coerce(field, data[field]))

    if "subject_id" in data:
        subject_id = data.get("subject_id") or None
        if subject_id:
            Subject = django_apps.get_model("registrar", "Subject")
            subject = Subject.objects.filter(organization=task.organization, pk=subject_id).first()
            if subject is None:
                raise WorkloadDenied("workload.subject_not_found", "Fənn tapılmadı.")
            row.subject = subject
            if not row.subject_text:
                row.subject_text = subject.name
        else:
            row.subject = None

    if "period_id" in data:
        period_id = data.get("period_id") or None
        if period_id:
            AcademicPeriod = django_apps.get_model("organizations", "AcademicPeriod")
            period = AcademicPeriod.objects.filter(organization=task.organization, pk=period_id).first()
            if period is None:
                raise WorkloadDenied("workload.period_not_found", "Semestr tapılmadı.")
            row.period = period
            if "season" not in data:
                # Əl ilə `season` göndərilməyibsə dövrün ÖZÜNDƏN törədilir —
                # əks halda sətir modelin defolt «fall» dəyərində donub qalırdı
                # (QA 2026-09-05 P3-20 / WORKLOAD-SCHEDULE-07; ay qaydası
                # `plan_calendar.season_from_period`-dədir, `accounts` bölməsinin
                # `_season_label`-i ilə EYNİDİR). Açıq göndərilmiş `season` DƏYİŞMİR.
                row.season = _season_from_period(period)
        else:
            row.period = None

    if "specialty_id" in data:
        specialty, faculty = resolve_specialty_and_faculty(task.organization, data.get("specialty_id") or None)
        row.specialty = specialty
        row.faculty = faculty

    if not (row.subject_id or row.subject_text):
        raise WorkloadDenied("workload.subject_required", "Fənn adı və ya kataloq fənni göstərilməlidir.")

    # `total_hours` DB-də saxlanılır (rəsmi Excel-in «CƏMİ» sütunu); əl ilə
    # verilməyibsə cəmilərin cəmindən hesablanır — fərq varsa xəbərdarlıq
    # (`row_warnings`) çıxır, amma BLOKLANMIR.
    # QA 2026-09-05 (P3-20): bura `_coerce("student_count", …)` çağırırdı —
    # mənfi/ondalıq dəyərdə xəta mesajı «total_hours» əvəzinə «student_count»
    # göstərirdi (istifadəçini çaşdırırdı).
    manual_total = data.get("total_hours")
    row.total_hours = _coerce("total_hours", manual_total) if manual_total else row.computed_total_hours
    _ensure_totals_cover_assigned(row)
    # Sahib 2026-11-08: patok tərəfdaşı → aparıcı sətir açıq bağı (``patok_lead_id``; boş — açılır).
    apply_patok_lead(row, data)
    row.save()

    if "group_ids" in data:
        group_ids = [gid for gid in (data.get("group_ids") or []) if gid]
        OrgUnit = django_apps.get_model("organizations", "OrgUnit")
        groups = list(
            OrgUnit.objects.filter(organization=task.organization, pk__in=group_ids, unit_type=OrgUnitType.GROUP)
        )
        from .group_aliases import preserve_historical_bindings

        groups = preserve_historical_bindings(row, groups)
        row.groups.set(groups)
        if not row.groups_text:
            row.groups_text = " / ".join(group.name for group in groups)
            row.save(update_fields=["groups_text", "updated_at"])

    if _duplicate_row_exists(row):
        raise WorkloadDenied(
            "workload.duplicate_row",
            "Eyni fənn, ixtisas, semestr və qrup dəsti ilə sətir artıq var — mövcud sətri redaktə edin.",
        )

    offerings = _sync_row_offerings(row, task=task, actor=actor, request=request) if sync_offerings else {}
    log_action(
        AuditAction.UPDATE if old_values else AuditAction.CREATE,
        user=getattr(actor, "user", None),
        organization=task.organization,
        obj=row,
        old_values=old_values,
        new_values={
            "total_hours": row.total_hours,
            "subject": row.subject_label,
            "offerings": offerings,
            "patok_lead": str(row.patok_lead_id or ""),
        },
        reason="workload.row_saved",
        request=request,
        resource_type="workload.TeachingTaskRow",
        resource_id=str(row.pk),
        resource_repr=row.subject_label,
    )
    return row


#: Sətirdə müəllim etirazı var — silinə bilməz (409). 2026-11-04: ``LoadObjection.row`` CASCADE-dir, amma
#: ``workload_objection_append_only`` trigger-i etirazın DELETE-ini qadağan edir → ``row.delete()`` DB xətası
#: verib 500 qaytarırdı. Bölgünün silinməsi isə təhlükəsizdir (``assignment`` FK-si SET NULL — trigger buna icazə
#: verir), ona görə «sətri söndür» = saatları 0 et / fəaliyyəti çıxar yolu işləyir.
ROW_HAS_OBJECTIONS = "workload.row_has_objections"


def ensure_row_deletable(row: TeachingTaskRow) -> None:
    """Etiraz tarixçəsi (append-only) olan sətri silməyə qoyma — DB trigger-inə çatmadan aydın 409."""
    if LoadObjection.objects.filter(row_id=row.pk).exists():
        raise WorkloadDenied(
            ROW_HAS_OBJECTIONS,
            "Bu sətirdə müəllimin yük etirazı tarixçəsi var — etiraz tarixçəsi silinmədiyi üçün sətir silinə "
            "bilməz. Sətri silmək əvəzinə saatlarını 0 edin (fəaliyyətləri çıxarın); açıq etiraz varsa, onu "
            "«Müəllim etirazları» panelində həll edin.",
        )


@transaction.atomic
def delete_row(*, task: TeachingTask, row: TeachingTaskRow, actor, request=None, retire_journals: bool = False) -> None:
    ensure_can_manage(actor, task.chair_id)
    ensure_not_intensive(row)
    _ensure_editable(task, row)
    if row.task_id != task.pk:
        raise WorkloadDenied("workload.row_foreign", "Sətir bu tapşırığa aid deyil.")
    ensure_row_deletable(row)
    label = row.subject_label
    row_id = str(row.pk)
    keys = [(row.subject_id, row.period_id, group.pk) for group in row.groups.all()] if row.subject_id else []
    row.delete()
    # UI yolu (``retire_journals=True``); dəqiq vəziyyət yoxlayan təmir əmrləri jurnalı özləri idarə edir.
    retired = _retire_row_journals(task, keys, label=label, actor=actor, request=request) if retire_journals else []
    log_action(
        AuditAction.DELETE,
        user=getattr(actor, "user", None),
        organization=task.organization,
        reason="workload.row_deleted",
        request=request,
        resource_type="workload.TeachingTaskRow",
        resource_id=row_id,
        resource_repr=label,
        new_values={"retired_offerings": retired} if retired else None,
    )


def _retire_row_journals(task, keys, *, label, actor, request) -> list:
    """QA 2026-12-19: sətrin TƏK BAŞINA açdığı BOŞ jurnal (dərssiz, datasız) sətirlə birgə söndürülür.

    Əvvəl sətir silinir, jurnal isə aktiv qalırdı — qrupun fənn siyahısında müəllimsiz «fantom» fənn.
    Plan kafedraya çatmayıbsa sətir jurnal açmayıb — heç nəyə toxunulmur.
    """
    from apps.registrar.public import load_row_journal_retire

    from .offering_sync import plan_reached_chair

    if not keys or not plan_reached_chair(task):
        return []
    return load_row_journal_retire.retire_empty_offerings(
        organization_id=task.organization_id,
        keys=keys,
        reason=f"yük sətri silindi: {label}"[:200],
        actor=getattr(actor, "user", None),
        request=request,
    )


__all__ = [
    "ROW_HAS_OBJECTIONS",
    "ROW_SCALAR_FIELDS",
    "delete_row",
    "ensure_row_deletable",
    "find_task",
    "get_or_create_task",
    "list_years",
    "normalize_academic_year",
    "resolve_specialty_and_faculty",
    "row_warnings",
    "save_row",
]
