"""Registrar / struktur məlumatına YEGANƏ giriş nöqtəsi (app registry ilə).

MODUL SƏRHƏDİ: ``apps.registrar.models`` birbaşa import EDİLMİR (kontekst
ratchet-i, ``scripts/context_map.py``) — modellər ``django.apps.apps.get_model``
ilə həll olunur və bütün sorğular bu faylda toplanır. Jurnal konteksti gələcəkdə
mikroservisə çıxsa, dəyişəcək tək fayl budur.

«Jurnal bağlıdır» tərifi ``gradebook.journal_is_locked`` ilə EYNİDİR:
``AssessmentScheme.is_published`` və ya ``approval_status='approved'``
(RİM-in toplu bağlaması, ``registrar/journal_close.py``).

«Fənni kim tədris edib»: açılışın dərslərinin ``Lesson.instructor``-u, boşdursa
``CourseOffering.instructor`` (``journal_extras.journal_teaching_summary`` ilə
eyni qayda); dərsi olmayan açılış üçün yalnız açılışın müəllimi.
"""

from __future__ import annotations

import uuid
from collections import defaultdict

from django.apps import apps as django_apps
from django.db.models import Count, Q
from django.db.models.functions import Coalesce

from core.constants import OrgUnitType
from core.program_codes import program_display_code

#: Kafedra rolunu daşıyan bölmə tipləri (``syllabus.services.units`` ilə eyni).
CHAIR_UNIT_TYPES = (OrgUnitType.CHAIR, OrgUnitType.DEPARTMENT)
_DROPPED = "dropped"
_CLOSED_Q = Q(offering__assessment_scheme__is_published=True) | Q(
    offering__assessment_scheme__approval_status="approved"
)


def _model(app_label, name):
    return django_apps.get_model(app_label, name)


# ── Bağlı jurnallar və qeydiyyatlar ──────────────────────────────────────────


def closed_enrollments(organization, period_id, *, student=None):
    """Dövrün DROPPED olmayan, jurnalı BAĞLI qeydiyyatları (queryset)."""
    queryset = (
        _model("registrar", "Enrollment")
        .objects.filter(organization=organization, offering__period_id=period_id)
        .exclude(status=_DROPPED)
        .filter(_CLOSED_Q)
    )
    if student is not None:
        queryset = queryset.filter(student=student)
    return queryset


def closed_offerings(organization, period_id):
    """Dövrün jurnalı bağlı açılışları (queryset)."""
    return (
        _model("registrar", "CourseOffering")
        .objects.filter(organization=organization, period_id=period_id)
        .filter(Q(assessment_scheme__is_published=True) | Q(assessment_scheme__approval_status="approved"))
    )


def closed_offering_counts(organization, period_ids) -> dict:
    """``{period_id: {"closed": n, "total": m}}`` — dövrün açılışlarından neçəsinin jurnalı bağlıdır (2 sorğu).

    Sahib 2026-10-04: kampaniya hədəfləri YALNIZ bağlı jurnallardan yaranır — RİM dövrü seçəndə
    və kampaniya kartında «bağlı jurnal 0 / N» görməlidir, yoxsa tələbələrin sorğunu niyə
    görmədiyi aydın olmur.
    """
    period_ids = list(period_ids)
    if not period_ids:
        return {}
    CourseOffering = _model("registrar", "CourseOffering")
    base = CourseOffering.objects.filter(organization=organization, period_id__in=period_ids)
    totals = dict(base.values("period_id").annotate(n=Count("id")).values_list("period_id", "n"))
    closed = dict(
        base.filter(Q(assessment_scheme__is_published=True) | Q(assessment_scheme__approval_status="approved"))
        .values("period_id")
        .annotate(n=Count("id"))
        .values_list("period_id", "n")
    )
    return {pk: {"closed": closed.get(pk, 0), "total": totals.get(pk, 0)} for pk in period_ids}


def student_ids_in_offerings(organization, offering_ids) -> set:
    """Verilmiş açılışlarda (DROPPED olmayan) qeydiyyatı olan tələbələr."""
    rows = (
        _model("registrar", "Enrollment")
        .objects.filter(organization=organization, offering_id__in=offering_ids)
        .exclude(status=_DROPPED)
        .values_list("student_id", flat=True)
        .distinct()
    )
    return set(rows)


def offering_teachers(offering_ids) -> dict:
    """``{offering_id: {teacher_id, …}}`` — dərs müəllimləri, geri düşmə açılışın müəllimi.

    ``offering_ids`` siyahı və ya ``values("pk")`` alt-sorğusu ola bilər (2 sorğu).
    """
    Lesson = _model("registrar", "Lesson")
    CourseOffering = _model("registrar", "CourseOffering")
    result: dict = defaultdict(set)
    rows = (
        Lesson.objects.filter(offering_id__in=offering_ids)
        .annotate(teacher=Coalesce("instructor_id", "offering__instructor_id"))
        .order_by()
        .values_list("offering_id", "teacher")
        .distinct()
    )
    for offering_id, teacher_id in rows:
        if teacher_id:
            result[offering_id].add(teacher_id)
    for offering_id, instructor_id in (
        CourseOffering.objects.filter(pk__in=offering_ids)
        .exclude(pk__in=list(result))
        .values_list("pk", "instructor_id")
    ):
        if instructor_id:
            result[offering_id].add(instructor_id)
    return dict(result)


# ── Struktur: müəllimin kafedrası, fakültə ──────────────────────────────────


def teacher_chair_units(organization, teacher_ids) -> dict:
    """``{teacher_id: chair_unit_id}`` — müəllimin AKTİV kafedra üzvlüyü (əsas birinci)."""
    teacher_ids = [pk for pk in set(teacher_ids) if pk]
    if not teacher_ids:
        return {}
    from apps.organizations.public import kafedra_unit_types

    rows = (
        _model("organizations", "Membership")
        .objects.filter(
            organization=organization,
            user_id__in=teacher_ids,
            is_active=True,
            # İnzibati şöbə (``department``) kafedra deyil — bax ``organizations.kafedra_units``.
            scope_unit__unit_type__in=kafedra_unit_types(organization),
        )
        .order_by("user_id", "-is_primary", "pk")
        .values_list("user_id", "scope_unit_id")
    )
    result: dict = {}
    for user_id, unit_id in rows:
        result.setdefault(user_id, unit_id)
    return result


def resolve_departments(organization, pairs) -> dict:
    """``{(offering_id, teacher_id): chair_unit_id | None}``.

    Sıra: müəllimin kafedra üzvlüyü → fənnin sahib kafedrası (``Subject.chair_unit``).
    """
    pairs = list(pairs)
    if not pairs:
        return {}
    by_teacher = teacher_chair_units(organization, [teacher for _offering, teacher in pairs])
    need_subject = [offering for offering, teacher in pairs if teacher not in by_teacher]
    by_offering = {}
    if need_subject:
        by_offering = dict(
            _model("registrar", "CourseOffering")
            .objects.filter(pk__in=set(need_subject))
            .values_list("pk", "subject__chair_unit_id")
        )
    return {(offering, teacher): by_teacher.get(teacher) or by_offering.get(offering) for offering, teacher in pairs}


def unit_paths(unit_ids) -> dict:
    unit_ids = [pk for pk in set(unit_ids) if pk]
    if not unit_ids:
        return {}
    return dict(_model("organizations", "OrgUnit").objects.filter(pk__in=unit_ids).values_list("pk", "path"))


def faculties_for_units(unit_ids) -> dict:
    """``{unit_id: faculty_id | None}`` — ən yaxın ``faculty`` əcdadı (path ilə, 2 sorğu)."""
    paths = unit_paths(unit_ids)
    segments = {unit_id: [seg for seg in (path or "").strip("/").split("/") if seg] for unit_id, path in paths.items()}
    ancestor_ids = {seg for segs in segments.values() for seg in segs}
    faculties = set()
    if ancestor_ids:
        faculties = {
            str(pk)
            for pk in _model("organizations", "OrgUnit")
            .objects.filter(pk__in=ancestor_ids, unit_type=OrgUnitType.FACULTY)
            .values_list("pk", flat=True)
        }
    result = {}
    for unit_id, segs in segments.items():
        found = next((seg for seg in reversed(segs) if seg in faculties), None)
        result[unit_id] = uuid.UUID(found) if found else None
    return result


def group_course_year(group_settings, group_name="", *, today=None) -> int | None:
    """Qrupun CARİ kursu — registrar-ın TƏK qaydası (``registrar.services.group_course_year``).

    Əvvəl yalnız açıq ``settings.course_year`` oxunurdu; reyestr qruplarının çoxunda o yazılmayıb, kurs
    KOHORT ilindən (``settings.admission_year`` / «233 İ az» adı) gəlir — sahibin «Sorğunu dolduranlar»
    siyahısında «Kurs» hamıda «—» idi (2026-12-04). Tədris ili sentyabrdan başlayır; bilinmirsə ``None``.
    """
    from types import SimpleNamespace

    from apps.organizations.public import holiday_current_academic_year
    from apps.registrar.public import services as registrar_services

    group = SimpleNamespace(settings=group_settings if isinstance(group_settings, dict) else {}, name=group_name or "")
    course = registrar_services.group_course_year(group, str(holiday_current_academic_year(today)))
    return course or None


# ── Cavab snapshot-u (yalnız açılış/müəllim/struktur atributları) ────────────


def offering_snapshot(organization, offering_id, teacher_id) -> dict:
    """Müəllim bölməsi cavabının analitika sahələri — TƏLƏBƏYƏ aid atribut YOXDUR."""
    offering = (
        _model("registrar", "CourseOffering")
        .objects.filter(organization=organization, pk=offering_id)
        .select_related("group")
        .only("pk", "subject_id", "group_id", "group__settings", "group__name", "group__parent_id")
        .first()
    )
    if offering is None:
        return {}
    department_id = resolve_departments(organization, [(offering.pk, teacher_id)]).get((offering.pk, teacher_id))
    faculty_id = faculties_for_units([department_id]).get(department_id) if department_id else None
    program_id = None
    course_year = None
    if offering.group_id:
        course_year = group_course_year(offering.group.settings, offering.group.name)
        if offering.group.parent_id:
            program_id = (
                _model("registrar", "Program")
                .objects.filter(organization=organization, specialty_unit_id=offering.group.parent_id)
                .values_list("pk", flat=True)
                .first()
            )
    return {
        "subject_id": offering.subject_id,
        "group_id": offering.group_id,
        "teacher_department_id": department_id,
        "faculty_id": faculty_id,
        "program_id": program_id,
        "course_year": course_year,
    }


def student_snapshot(organization, student) -> dict:
    """Ümumi bölmə cavabının analitika sahələri — tələbənin aktiv qrupu/ixtisası."""
    record = (
        _model("registrar", "StudentAcademicRecord")
        .objects.filter(organization=organization, student=student, is_active=True)
        .select_related("group")
        .only("pk", "program_id", "group_id", "group__settings", "group__name", "group__path")
        .order_by("-created_at")
        .first()
    )
    if record is None:
        return {}
    faculty_id = faculties_for_units([record.group_id]).get(record.group_id) if record.group_id else None
    return {
        "group_id": record.group_id,
        "program_id": record.program_id,
        "faculty_id": faculty_id,
        "course_year": group_course_year(record.group.settings, record.group.name) if record.group_id else None,
    }


def offering_labels(offering_ids) -> dict:
    """``{offering_id: {"subject": ad, "subject_code": kod, "group": ad}}`` (tək sorğu)."""
    rows = (
        _model("registrar", "CourseOffering")
        .objects.filter(pk__in=offering_ids)
        .values_list("pk", "subject__name", "subject__code", "group__name")
    )
    return {pk: {"subject": name, "subject_code": code, "group": group or ""} for pk, name, code, group in rows}


# ── Sorğu qurucusu (2026-09-30): auditoriya daraltması ──────────────────────


def active_student_rows(organization, student_ids=None) -> list:
    """Aktiv akademik qeydlər: ``[{"student_id", "group_id", "group_path", "program_id", "course_year", "language"}]``
    (``language`` — qrupun tədris bölməsi, ``services.audience_scope.group_language``; qrupsuz qeyddə ``""``).

    ``student_ids`` verilərsə yalnız onlar (qapı yoxlaması — 1 sorğu); əks halda bütün təşkilat
    (iştirak faizi — 1 sorğu, yalnız lazımi sütunlar).
    """
    queryset = _model("registrar", "StudentAcademicRecord").objects.filter(organization=organization, is_active=True)
    if student_ids is not None:
        queryset = queryset.filter(student_id__in=list(student_ids))
    from .services.audience_scope import group_language

    rows, courses, languages = [], {}, {}  # kurs / dil qrupa görədir — hər qrup üçün bir dəfə hesablanır
    for student_id, group_id, group_path, group_settings, group_name, program_id in queryset.values_list(
        "student_id", "group_id", "group__path", "group__settings", "group__name", "program_id"
    ):
        if group_id and group_id not in courses:
            courses[group_id] = group_course_year(group_settings, group_name)
            languages[group_id] = group_language(group_settings, group_name)
        rows.append(
            {
                "student_id": student_id,
                "group_id": group_id,
                "group_path": group_path or "",
                "program_id": program_id,
                "course_year": courses.get(group_id),
                "language": languages.get(group_id, ""),
            }
        )
    return rows


def program_choices(organization) -> list:
    """Qurucu üçün ixtisas (proqram) seçimləri: ``[{"id", "label"}]`` (rəsmi şifr + ad)."""
    rows = (
        _model("registrar", "Program")
        .objects.filter(organization=organization)
        .order_by("official_code", "legacy_official_code", "name")
        .values_list("pk", "official_code", "legacy_official_code", "name")
    )
    return [{"id": str(pk), "label": _code_name(official, legacy, name)} for pk, official, legacy, name in rows]


def _code_name(official_code, legacy_official_code, name) -> str:
    """``şifr · ad`` — YALNIZ rəsmi şifr (cari, yoxsa köhnə); daxili ``Program.code`` (``MYEDU-*``, test
    proqramının ``QUIZ-TEST-*`` açarı) heç vaxt göstərilmir (sahib 2026-12-13: sorğu nəticəsində görünürdü)."""
    code = program_display_code(official_code, legacy_official_code)
    return f"{code} · {name}" if code else name


def program_labels(organization, program_ids) -> dict:
    ids = [pk for pk in program_ids if pk]
    if not ids:
        return {}
    rows = _model("registrar", "Program").objects.filter(organization=organization, pk__in=ids)
    return {str(pk): name for pk, name in rows.values_list("pk", "name")}


def program_display_labels(organization, program_ids) -> dict:
    """``{str(program_id): "şifr · ad"}`` — nəticə bölgüsü və filtr üçün (tək sorğu)."""
    ids = [pk for pk in program_ids if pk]
    if not ids:
        return {}
    rows = _model("registrar", "Program").objects.filter(organization=organization, pk__in=ids)
    fields = ("pk", "official_code", "legacy_official_code", "name")
    return {str(pk): _code_name(official, legacy, name) for pk, official, legacy, name in rows.values_list(*fields)}
