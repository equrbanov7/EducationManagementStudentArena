"""2026-12-03 (sahib): bir müəllimin cari semestr jurnallarını DƏRS CƏDVƏLİNƏ görə doldurmaq (``fill_teacher_journals_20261203``).

Sahibin tələbi: «elektron jurnalında müəyyən günlər yazılıb, müəyyən günlər yazılmayıb — bütün fənlərin jurnallarını
dərs cədvəlinə uyğun doldur; daimi qayıb alan tələbələr qayıb olaraq davam edəcək, digərlərinə iştirak; qiymətləndirməni
özüm edəcəm».

Hansı dərslər yaradılır — «Keçilmiş dərslər → Cədvəldə var, qeydə alınmayıb» ilə EYNİ məntiq
(:mod:`apps.registrar.lessons_log_unrecorded`): hər keçmiş gün HƏMİN GÜN qüvvədə olan slotlara görə (yumşaq silinmiş
slotlar da öz müddətində), üst/alt həftə pariteti, bayram / qeyri-iş günləri çıxılır; eyni açılış + tarixdə əvvəl eyni
saat, sonra eyni növ, sonra istənilən dərs varsa slot «keçirilib» sayılır. Yalnız bu müəllimin FAKTİKİ apardığı slotlar
(``schedule.effective_instructor_id``) — bölünmüş fənnin o biri müəllimininkinə toxunulmur. Pəncərə: dövrün başlanğıcı …
dünən (bu gün müəllimin özünə qalır).

Hər yeni dərs: slotun növü / saatı / akademik saatı / otağı, müəllim = bu müəllim, mövzu = sillabusun növbəti keçilməmiş
sətri (yoxdursa boş). Saat tavanı (``hours_cap_error``) aşılırsa, slot başqa dərslə tutulubsa və ya jurnal qaydası
icazə vermirsə — yaradılmır, sayılır.

Davamiyyət (bal YOX): qeydiyyatın jurnaldakı mövcud xanalarının ≥ :data:`CHRONIC_SHARE` hissəsi «qb»dirsə və ən azı
:data:`CHRONIC_MIN_MARKS` xanası varsa — DAİMİ QAYIB → «qb»; qalanlar «iə». Xanalar «Data bərpası» yolu ilə
(``save_marks(full_edit=True)``) səbəb :data:`REASON` ilə yazılır.

Geri qaytarma: hər açılış üçün ``batch`` audit sətri (yaradılmış dərs id-ləri); ``undo`` yalnız həmin dərsləri silir,
o şərtlə ki, sonradan heç bir xanasına bal yazılmayıb. Stdout-a YALNIZ saylar və ``offering=<id>`` sətirləri.
"""

from __future__ import annotations

import datetime as _dt
import secrets
from collections import Counter

from django.apps import apps as django_apps
from django.db.models import Q
from django.utils import timezone

from core.audit import log_action
from core.constants import AuditAction
from core.rls import journal_unlock

RESOURCE = "registrar.fill_teacher_journals_20261203"
REASON = "Jurnalın dərs cədvəlinə görə doldurulması (RİM, sahib 2026-12-03)"
UNDO_REASON = "Cədvəl üzrə doldurmanın geri alınması (RİM, 2026-12-03)"
CHRONIC_SHARE = 0.75
CHRONIC_MIN_MARKS = 2


def _model(name: str, app: str = "registrar"):
    return django_apps.get_model(app, name)


def new_batch() -> str:
    return f"tjfill-{timezone.localtime():%Y%m%d-%H%M%S}-{secrets.token_hex(2)}"


def teacher_slots(organization, teacher, start, end) -> list:
    """Müəllimin FAKTİKİ apardığı (öz və ya slotda təyin olunmuş) slotlar — pəncərədə qüvvədə olanlar da."""
    from apps.registrar import schedule

    ScheduleSlot = _model("ScheduleSlot")
    rows = (
        ScheduleSlot.all_objects.filter(organization=organization, is_parked=False)
        .filter(Q(is_deleted=False) | Q(deleted_at__date__gt=start))
        .filter(Q(instructor=teacher) | Q(instructor__isnull=True, offering__instructor=teacher))
        .filter(offering__period__start_date__lte=end, offering__period__end_date__gte=start)
        .select_related("offering__period", "offering__subject", "offering__instructor", "instructor")
        .order_by("weekday", "start_time")
    )
    return [slot for slot in rows if schedule.effective_instructor_id(slot) == teacher.pk]


def missing_lessons(organization, slots, start, end) -> list:
    """``[(day, slot)]`` — cədvəldə var, jurnalda yoxdur (``lessons_log_unrecorded`` qaydası), tarix sırası ilə."""
    from apps.organizations.public import work_calendar
    from apps.registrar.lessons_log_unrecorded import _occurrences, _unmatched

    Lesson = _model("Lesson")
    off_days = work_calendar(organization).non_working_between(start, end)
    offering_ids = {slot.offering_id for slot in slots}
    held: dict = {}
    for offering_id, day, start_time, kind in Lesson.objects.filter(
        offering_id__in=offering_ids, date__gte=start, date__lte=end
    ).values_list("offering_id", "date", "start_time", "kind"):
        held.setdefault((offering_id, day), []).append((start_time, kind))
    due: dict = {}
    for slot in slots:
        for day in _occurrences(slot, start, end):
            if day not in off_days:
                due.setdefault((slot.offering_id, day), []).append(slot)
    found = []
    for key, day_slots in due.items():
        for slot in _unmatched(day_slots, held.get(key, ())):
            found.append((key[1], slot))
    found.sort(key=lambda item: (item[0], item[1].start_time, str(item[1].offering_id)))
    return found


def roster_statuses(offering) -> dict:
    """``{enrollment_id: "absent" | "present"}`` — daimi qayıb (mövcud xanaların ≥ 75 %-i qb) → qb, qalan → iə."""
    from apps.registrar.models import AttendanceStatus

    Enrollment = _model("Enrollment")
    LessonMark = _model("LessonMark")
    enrollments = list(
        Enrollment.objects.filter(offering=offering)
        .exclude(status=Enrollment.Status.DROPPED)
        .values_list("pk", flat=True)
    )
    tally: dict = {pk: Counter() for pk in enrollments}
    for enrollment_id, status in LessonMark.objects.filter(
        lesson__offering=offering, enrollment_id__in=enrollments
    ).values_list("enrollment_id", "status"):
        tally[enrollment_id][status] += 1
    result = {}
    for pk, counter in tally.items():
        total = sum(counter.values())
        chronic = total >= CHRONIC_MIN_MARKS and counter[AttendanceStatus.ABSENT] >= CHRONIC_SHARE * total
        result[pk] = AttendanceStatus.ABSENT if chronic else AttendanceStatus.PRESENT
    return result


def _topic(offering, day, kind) -> str:
    from apps.registrar import journal_activation, journal_topics

    try:
        covered, _last, _todays = journal_activation.lesson_facts(offering, day)
        return journal_activation.next_topic(journal_topics.lesson_topic_meta(offering, []), covered, kind) or ""
    except Exception:  # noqa: BLE001 — mövzu köməkçidir; sillabus yoxdursa boş qalır
        return ""


def _create(*, offering, day, slot, teacher, actor, counts: Counter):
    from apps.registrar import gradebook, journal_activation
    from apps.registrar.journal_policy import SyllabusGateError

    kind = journal_activation.slot_kind(slot)
    hours = journal_activation.lesson_hours_for_slot(slot)
    if journal_activation.hours_cap_error(offering, hours):
        counts["skip_hours_cap"] += 1
        return None
    try:
        return gradebook.create_lesson(
            offering=offering,
            date=day,
            kind=kind,
            hours=hours,
            start_time=slot.start_time,
            end_time=slot.end_time,
            topic=_topic(offering, day, kind),
            created_by=actor,
            instructor=teacher,
            room=journal_activation.resolve_slot_room(offering, slot),
            allow_past=True,
            full_edit=True,
        )
    except gradebook.SlotTakenError:
        counts["skip_slot_taken"] += 1
    except SyllabusGateError:
        counts["skip_syllabus_gate"] += 1
    except gradebook.LessonRuleError:
        counts["skip_lesson_rule"] += 1
    return None


def _fill_offering(*, organization, actor, teacher, offering, items, batch, counts: Counter, details: list) -> None:
    statuses = roster_statuses(offering)
    created = []
    with journal_unlock():
        _create_all(
            offering=offering,
            items=items,
            teacher=teacher,
            actor=actor,
            statuses=statuses,
            created=created,
            counts=counts,
        )
    _report(
        organization=organization,
        actor=actor,
        teacher=teacher,
        offering=offering,
        items=items,
        batch=batch,
        statuses=statuses,
        created=created,
        counts=counts,
        details=details,
    )


def _create_all(*, offering, items, teacher, actor, statuses, created, counts: Counter) -> None:
    from apps.registrar import gradebook

    for day, slot in items:
        lesson = _create(offering=offering, day=day, slot=slot, teacher=teacher, actor=actor, counts=counts)
        if lesson is None:
            continue
        created.append(lesson)
        entries = [
            {"lesson_id": lesson.pk, "enrollment_id": enrollment_id, "status": status}
            for enrollment_id, status in statuses.items()
        ]
        result = gradebook.save_marks(
            offering=offering,
            by_user=actor,
            entries=entries,
            enforce_day=False,
            full_edit=True,
            full_reason=REASON,
            override_locks=True,
            report=True,
        )
        written = result["written"] if isinstance(result, dict) else int(result or 0)
        counts["cells_written"] += written
        counts["cells_not_written"] += len(entries) - written


def _report(
    *, organization, actor, teacher, offering, items, batch, statuses, created, counts: Counter, details
) -> None:
    absent = sum(1 for status in statuses.values() if status == "absent")
    counts["lessons_created"] += len(created)
    counts["chronic_absent_students"] += absent
    details.append(
        f"offering={offering.pk} due={len(items)} created={len(created)} students={len(statuses)} chronic_absent={absent}"
    )
    if created:
        counts["offerings_filled"] += 1
        log_action(
            AuditAction.CREATE,
            user=actor,
            organization=organization,
            reason=REASON,
            resource_type=RESOURCE,
            resource_id=str(offering.pk),
            resource_repr=f"{offering.subject.code} — cədvəl üzrə {len(created)} dərs",
            new_values={"batch": batch, "teacher": teacher.pk, "lessons": [str(lesson.pk) for lesson in created]},
        )


def run(
    *, organization, actor, teacher_id: int, counts: Counter, batch: str = "", details: list | None = None, today=None
):
    """Tap + yarat. Dry-run-da da eyni kod işləyir (çağıran tranzaksiyanı geri qaytarır)."""
    details = details if details is not None else []
    batch = batch or new_batch()
    from django.contrib.auth import get_user_model

    teacher = get_user_model().objects.filter(pk=teacher_id, is_active=True).first()
    if teacher is None:
        counts["teacher_unknown"] += 1
        return batch
    today = today or timezone.localdate()
    end = today - _dt.timedelta(days=1)
    Period = _model("AcademicPeriod", "organizations")
    periods = list(Period.objects.filter(organization=organization, start_date__lte=today, end_date__gte=today))
    if not periods:
        counts["no_current_period"] += 1
        return batch
    start = min(period.start_date for period in periods)
    slots = [slot for slot in teacher_slots(organization, teacher, start, end) if slot.offering.period in periods]
    counts["slots"] += len(slots)
    plan: dict = {}
    for day, slot in missing_lessons(organization, slots, start, end):
        plan.setdefault(slot.offering_id, []).append((day, slot))
    counts["lessons_due"] += sum(len(items) for items in plan.values())
    offerings = {slot.offering_id: slot.offering for slot in slots}
    for offering_id in sorted(plan, key=str):
        offering = offerings[offering_id]
        if not offering.is_active:  # ləğv olunmuş jurnal
            counts["skip_cancelled_offering"] += 1
            continue
        _fill_offering(
            organization=organization,
            actor=actor,
            teacher=teacher,
            offering=offering,
            items=plan[offering_id],
            batch=batch,
            counts=counts,
            details=details,
        )
    return batch


def undo(*, organization, actor, counts: Counter, batch: str) -> None:
    """Yalnız ``batch``-ın yaratdığı dərslər — heç bir xanasına sonradan bal yazılmayıbsa — silinir."""
    from apps.registrar import gradebook

    AuditLog = django_apps.get_model("audit", "AuditLog")
    Lesson = _model("Lesson")
    LessonMark = _model("LessonMark")
    rows = list(AuditLog.objects.filter(organization=organization, resource_type=RESOURCE, new_values__batch=batch))
    if not rows:
        counts["undo_batch_unknown"] += 1
        return
    for row in rows:
        ids = list((row.new_values or {}).get("lessons") or [])
        lessons = list(Lesson.objects.filter(pk__in=ids).select_related("offering"))
        counts["undo_lesson_missing"] += len(ids) - len(lessons)
        scored = set(
            LessonMark.objects.filter(lesson__in=lessons, score__isnull=False).values_list("lesson_id", flat=True)
        )
        for lesson in lessons:
            if lesson.pk in scored:
                counts["undo_kept_scored"] += 1
                continue
            with journal_unlock():
                gradebook.delete_lesson(lesson=lesson, by_user=actor, allow_locked=True, full_edit=True)
            counts["undo_deleted"] += 1
        log_action(
            AuditAction.DELETE,
            user=actor,
            organization=organization,
            reason=UNDO_REASON,
            resource_type=f"{RESOURCE}.undo",
            resource_id=row.resource_id,
            resource_repr=f"cədvəl üzrə doldurma geri alındı ({batch})",
            old_values={"batch": batch},
        )


__all__ = [
    "CHRONIC_MIN_MARKS",
    "CHRONIC_SHARE",
    "REASON",
    "RESOURCE",
    "missing_lessons",
    "new_batch",
    "roster_statuses",
    "run",
    "teacher_slots",
    "undo",
]
