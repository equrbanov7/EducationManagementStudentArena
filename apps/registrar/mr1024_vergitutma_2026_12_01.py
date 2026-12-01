"""MR-001024 (2026-12-01): iki əcnəbi tələbə YALNIZ 533MU «Vergitutmanın auditi» jurnalına (``enroll_mr1024_vergitutma_20261201``).

Aziza Alimova və Gulmira Rajapova «0055 / (A)» qrupunda idilər və Cavid Xəlilovun «0055 / (A) · Vergitutmanın auditi»
jurnalında (2e45ec89…) davamiyyət, bal və Midterm balları var. 26.11 «Qrupdan çıxar» həmin sətirləri ``dropped`` etdi
(varis yoxdur). 01.12 rəsmi köçürmə (MR-001024) onları 533MU-ya keçirdi; qrupsuz olduqları üçün köçürmə heç bir
qeydiyyat yaratmadı. Sahib: «Yalnız Vergitutma» — 533MU-nun digər fənlərinə YAZILMIR.

Qayda (sabit id-lər, :data:`FIX`):

* hər tələbə üçün 533MU «Vergitutmanın auditi» (8390e6fd) jurnalında ``enrolled`` / ``mandatory`` qeydiyyat —
  ``services.enroll_student_in_subject`` ilə (yalnız bu fənn; başqa açılışa toxunulmur); köhnə ``dropped`` sətir
  (``superseded_by`` boş) varsa yenidən aktivləşdirilir;
* köhnə (2e45ec89) qeydiyyatın xanaları hədəfin EYNİ tarix + başlama saatı + növ dərsinə SURƏT kimi yazılır
  (``twin_relocate.copy_mark`` — bal, q/b, yazan, ``created_at``); dərs yoxdursa / qeyri-müəyyəndirsə / alt qrupa
  bağlıdırsa / xana doludursa — sayılır, toxunulmur. Komponent balları (Midterm …) eyni ad + növlü komponentə;
* köhnə sətirlər tarixçə kimi OLDUĞU KİMİ qalır. ``superseded_by`` YAZILMIR: əvəzləmə zənciri köhnə jurnalın q/b
  saatını hədəfə ``guest_merge.carried_absence_hours`` ilə ƏLAVƏ edir və «əvvəlki jurnal» çipində eyni xanaları
  yenidən göstərir — surətlə birlikdə qayıb İKİ DƏFƏ sayılardı (``moved_student_marks_2026_11_23`` ilə eyni qərar);
* hədəfin qayıb saatı yenidən hesablanır; hər dəyişiklik üçün audit sətri (snapshot + ``batch``).

Gözlənilən vəziyyət pozulubsa :class:`Refused` (kod) — heç nə yazılmır. Hədəfdə aktiv qeydiyyatı olan tələbə
(``already``) toxunulmur — təkrar qaçış no-op-dur. ``undo`` yalnız həmin ``batch``-ın yaratdıqlarını geri götürür.
"""

from __future__ import annotations

import secrets
from collections import Counter
from typing import NamedTuple

from django.apps import apps as django_apps
from django.db import transaction
from django.utils import timezone

from core.audit import log_action
from core.constants import AuditAction

RESOURCE = "registrar.mr1024_vergitutma_20261201"
UNDO_RESOURCE = f"{RESOURCE}.undo"
REASON = "MR-001024: əcnəbi tələbə yalnız 533MU «Vergitutmanın auditi» jurnalına — 0055 / (A) jurnalındakı qeydlərlə"
UNDO_REASON = "MR-001024: «Vergitutmanın auditi» yazılışının geri götürülməsi"


class Pin(NamedTuple):
    target_offering: str
    target_group: str
    source_group: str
    source_offering_prefix: str
    subject: str
    students: tuple  # ((user_id, StudentAcademicRecord id), …)


#: 533MU «Vergitutmanın auditi» (QKU-1410) ← «0055 / (A)» jurnalı (2e45ec89…); Aziza Alimova, Gulmira Rajapova.
FIX = Pin(
    target_offering="8390e6fd-e457-479b-ac27-bd519116be76",
    target_group="95cd66eb-3be1-410f-a231-8d28cc7223e8",
    source_group="31b35d36-ff01-4c27-ac14-e5411fa8fae5",
    source_offering_prefix="2e45ec89-0dad-4e01-bc69-b67c1ad8fe3",
    subject="8fb278ca-23b8-4971-a2b2-a103db124a0a",
    students=((11552, "4a321dd2-acd1-42bf-8d1d-bfbaf9419fa0"), (11551, "8d6fdd8d-93f2-4d62-b1a3-3265d359dd81")),
)


class Refused(Exception):
    """Canlı vəziyyət pinə uyğun deyil — əmr ``vergitutma_refused_<code>`` ilə dayanır, yazı yoxdur."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def _model(name: str, app: str = "registrar"):
    return django_apps.get_model(app, name)


def new_batch() -> str:
    return f"mr1024-{timezone.localtime():%Y%m%d-%H%M%S}-{secrets.token_hex(2)}"


def _offerings(organization, pin: Pin):
    from .gradebook import journal_is_locked
    from .handover import closed_offering_ids

    CourseOffering = _model("CourseOffering")
    target = (
        CourseOffering.objects.select_for_update(of=("self",))
        .select_related("subject", "period")
        .filter(organization=organization, pk=pin.target_offering)
        .first()
    )
    if target is None:
        raise Refused("target_offering_missing")
    checks = (
        (str(target.subject_id) == pin.subject, "target_subject_changed"),
        (str(target.group_id or "") == pin.target_group, "target_group_changed"),
        (target.is_active, "target_inactive"),
    )
    for ok, code in checks:
        if not ok:
            raise Refused(code)
    source = CourseOffering.objects.filter(
        organization=organization, group_id=pin.source_group, period_id=target.period_id, subject_id=pin.subject
    ).first()
    if source is None or not str(source.pk).startswith(pin.source_offering_prefix):
        raise Refused("source_offering_missing")
    if closed_offering_ids([target.pk]) or journal_is_locked(target):
        raise Refused("target_journal_closed")
    return target, source


def _record(organization, pin: Pin, student_id: int, record_id: str):
    record = (
        _model("StudentAcademicRecord")
        .objects.select_related("organization", "group")
        .filter(organization=organization, pk=record_id, student_id=student_id)
        .first()
    )
    if record is None:
        raise Refused("student_record_missing")
    if str(record.group_id or "") != pin.target_group:
        raise Refused("student_group_not_target")
    if not record.is_active or record.status != "enrolled":
        raise Refused("student_not_enrolled")
    return record


def _source_enrollment(organization, source, student_id):
    Enrollment = _model("Enrollment")
    row = Enrollment.objects.filter(organization=organization, offering=source, student_id=student_id).first()
    if row is None or row.status != Enrollment.Status.DROPPED or row.superseded_by_id is not None:
        raise Refused("source_enrollment_unexpected")
    if _model("AbsenceCredit").objects.filter(enrollment=row).exists():
        raise Refused("source_absence_credit")
    return row


def _audit(organization, actor, batch, kind, resource_id, old, new):
    log_action(
        AuditAction.UPDATE,
        user=actor,
        organization=organization,
        reason=REASON,
        resource_type=RESOURCE,
        resource_id=str(resource_id),
        resource_repr=f"MR-001024 · {kind}",
        old_values=old,
        new_values={"batch": batch, "kind": kind, **new},
    )


def _enroll(organization, actor, batch, record, target, counts: Counter):
    from . import services

    Enrollment = _model("Enrollment")
    enrollment, created = services.enroll_student_in_subject(
        record=record, subject=target.subject, period=target.period, kind="mandatory"
    )
    if enrollment is None or enrollment.offering_id != target.pk:
        raise Refused("target_enrollment_not_created")
    previous = None
    if not created:
        if enrollment.superseded_by_id is not None:
            raise Refused("target_enrollment_superseded")
        previous = enrollment.status
        enrollment.status = Enrollment.Status.ENROLLED
        enrollment.full_clean(validate_unique=False, validate_constraints=False)
        enrollment.save(update_fields=["status", "updated_at"])
        counts["enrollments_reactivated"] += 1
    else:
        counts["enrollments_created"] += 1
    _audit(
        organization,
        actor,
        batch,
        "enrollment",
        enrollment.pk,
        {"status": previous},
        {"student": record.student_id, "offering": str(target.pk), "created": created},
    )
    return enrollment


def _target_lesson(target, lesson, counts: Counter):
    rows = list(
        _model("Lesson").objects.filter(
            offering=target, date=lesson.date, start_time=lesson.start_time, kind=lesson.kind
        )[:3]
    )
    whole = [row for row in rows if row.lab_group is None and row.seminar_group is None]
    if len(whole) == 1:
        return whole[0]
    key = "no_lesson" if not rows else ("subgroup" if not whole else "ambiguous")
    counts[f"marks_skipped_{key}"] += 1
    return None


def _copy_marks(organization, actor, batch, source_row, enrollment, target, counts: Counter):
    from .twin_relocate import copy_mark

    LessonMark = _model("LessonMark")
    filled = set(LessonMark.objects.filter(enrollment=enrollment).values_list("lesson_id", flat=True))
    for mark in LessonMark.objects.filter(enrollment=source_row).select_related("lesson").order_by("lesson__date"):
        lesson = _target_lesson(target, mark.lesson, counts)
        if lesson is None:
            counts["marks_skipped"] += 1
            continue
        if lesson.pk in filled:
            counts["marks_skipped_filled"] += 1
            counts["marks_skipped"] += 1
            continue
        created = copy_mark(mark, lesson=lesson, enrollment=enrollment)
        filled.add(lesson.pk)
        counts["marks_copied"] += 1
        _audit(
            organization,
            actor,
            batch,
            "mark",
            created.pk,
            {"source_mark": str(mark.pk), "source_lesson": str(mark.lesson_id)},
            {"lesson": str(lesson.pk), "status": created.status, "score": _num(created.score)},
        )


def _num(value):
    return None if value is None else str(value)


def _target_component(target, component):
    from . import interim_components

    AssessmentComponent = _model("AssessmentComponent")
    lookup = {"offering": target, "name": component.name, "kind": component.kind}
    rows = list(AssessmentComponent.objects.filter(**lookup)[:2])
    if not rows and component.kind == "kollokvium":
        interim_components.ensure_kollokviums(target)  # Midterm komponenti jurnal açılanda da belə yaranır
        rows = list(AssessmentComponent.objects.filter(**lookup)[:2])
    return rows[0] if len(rows) == 1 else None


def _copy_components(organization, actor, batch, source_row, enrollment, target, counts: Counter):
    ComponentScore = _model("ComponentScore")
    for score in ComponentScore.objects.filter(enrollment=source_row).select_related("component"):
        component = _target_component(target, score.component)
        if component is None or score.score > component.max_score:
            counts["components_skipped"] += 1
            continue
        if ComponentScore.objects.filter(component=component, enrollment=enrollment).exists():
            counts["components_skipped"] += 1
            continue
        created = ComponentScore.objects.create(
            organization=organization,
            component=component,
            enrollment=enrollment,
            score=score.score,
            entered_by_id=score.entered_by_id,
            exam_source=score.exam_source,
        )
        ComponentScore.objects.filter(pk=created.pk).update(created_at=score.created_at)
        counts["components_copied"] += 1
        _audit(
            organization,
            actor,
            batch,
            "component",
            created.pk,
            {"source_score": str(score.pk)},
            {"component": str(component.pk), "name": component.name, "score": _num(created.score)},
        )


def run(*, organization, actor, counts: Counter, batch: str = "", pin: Pin | None = None) -> str:
    from .twin_relocate import recompute_absences

    batch = batch or new_batch()
    pin = FIX if pin is None else pin
    Enrollment = _model("Enrollment")
    with transaction.atomic():
        target, source = _offerings(organization, pin)
        plan = []
        for student_id, record_id in pin.students:
            record = _record(organization, pin, student_id, record_id)
            source_row = _source_enrollment(organization, source, student_id)
            plan.append((record, source_row))
        for record, source_row in plan:
            counts["students"] += 1
            active = Enrollment.objects.filter(
                organization=organization, offering=target, student_id=record.student_id, status="enrolled"
            ).exists()
            if active:
                counts["already"] += 1
                continue
            enrollment = _enroll(organization, actor, batch, record, target, counts)
            _copy_marks(organization, actor, batch, source_row, enrollment, target, counts)
            _copy_components(organization, actor, batch, source_row, enrollment, target, counts)
            recompute_absences([enrollment])
    return batch


def _undo_rows(model, rows, counts: Counter, key: str) -> list:
    """Batch-ın yaratdığı xana / balları sil (sonradan dəyişibsə saxla)."""
    touched = []
    for entry in rows:
        values = entry.new_values or {}
        row = model.objects.filter(pk=entry.resource_id).first()
        if row is None:
            counts["undo_missing"] += 1
            continue
        if _num(row.score) != values.get("score") or (key == "marks" and row.status != values.get("status")):
            counts["undo_changed_kept"] += 1
            continue
        touched.append(row.enrollment_id)
        row.delete()
        counts[f"undo_{key}_removed"] += 1
    return touched


def _undo_enrollment(entry, counts: Counter):
    Enrollment = _model("Enrollment")
    row = Enrollment.objects.select_for_update(of=("self",)).filter(pk=entry.resource_id).first()
    if row is None:
        counts["undo_missing"] += 1
        return None
    work = (
        _model("LessonMark").objects.filter(enrollment=row).exists()
        or _model("ComponentScore").objects.filter(enrollment=row).exists()
        or _model("FinalGrade").objects.filter(enrollment=row).exists()
    )
    previous = (entry.old_values or {}).get("status")
    if (entry.new_values or {}).get("created") and not work:
        row.delete()
        counts["undo_enrollments_removed"] += 1
        return None
    row.status = previous or Enrollment.Status.DROPPED
    row.save(update_fields=["status", "updated_at"])
    counts["undo_enrollments_dropped" if not previous else "undo_enrollments_restored"] += 1
    return row


def undo(*, organization, actor, counts: Counter, batch: str) -> None:
    from .twin_relocate import recompute_absences

    AuditLog = _model("AuditLog", "audit")
    Enrollment = _model("Enrollment")
    with transaction.atomic():
        entries = list(
            AuditLog.objects.filter(organization=organization, resource_type=RESOURCE, new_values__batch=batch)
        )
        if not entries:
            counts["undo_batch_unknown"] += 1
            return
        by_kind = {
            kind: [e for e in entries if (e.new_values or {}).get("kind") == kind] for kind in ("mark", "component")
        }
        touched = _undo_rows(_model("LessonMark"), by_kind["mark"], counts, "marks")
        touched += _undo_rows(_model("ComponentScore"), by_kind["component"], counts, "components")
        kept = [
            _undo_enrollment(entry, counts) for entry in entries if (entry.new_values or {}).get("kind") == "enrollment"
        ]
        remaining = list(Enrollment.objects.filter(pk__in=touched)) + [row for row in kept if row is not None]
        recompute_absences(list({row.pk: row for row in remaining}.values()))
        log_action(
            AuditAction.UPDATE,
            user=actor,
            organization=organization,
            reason=UNDO_REASON,
            resource_type=UNDO_RESOURCE,
            resource_id=batch,
            resource_repr="MR-001024 · geri",
            old_values={"batch": batch},
            new_values={"undone_batch": batch, "entries": len(entries)},
        )


__all__ = ["FIX", "Pin", "RESOURCE", "Refused", "new_batch", "run", "undo"]
