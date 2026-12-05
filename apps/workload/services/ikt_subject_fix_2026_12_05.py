"""İrina Abbaszadə «Müasir İKT …» — fall 2026/2027 journals and load rows onto the official subject (2026-12-05).

Owner 2026-12-05: «fənnin adı səhv gedib … düzgün fənn adı ilə, heç bir data itmədən». Her fall journals and load
rows sat on the legacy card QKU-2006 «Müasir İKT və informasiya təhlükəsizliyi» (5 ECTS, 409 graded past students —
a catalogue merge is blocked and renaming would rewrite old transcripts). The official name is QKU-575 «Müasir
informasiya -kommunikasiya texnologiyaları və informasiya təhlükəsizliyi». An earlier sync had left STALE QKU-575
journals in the same (period, group) slots: cancelled per-subgroup shells and two active «parent» journals
(«3/336 F», «336 F»); the 3/336F2 lecture of 06.11 was written only in the «3/336 F» parent.

Rule (fixed ids, :data:`PIN`; one transaction; dry-run unless applied):

1. 06.11 lecture → the 3/336F2 journal: the parent's lesson is cloned (every field) into the kept 3/336F2 journal
   and each 3/336F2 student's cell is copied (``twin_relocate.copy_mark``). The cancelled 3/336F2 shell holds the
   same lesson — its cells must equal the parent's, otherwise nothing is written.
2. The two parents are cancelled (``is_active=False``); their enrollments become ``dropped`` — rows, lessons and
   cells stay as history (nothing deleted).
3. The five stale QKU-575 shells are deleted (they block ``uniq_offering_subject_period_group``). Only offering,
   enrollments, lessons and cells may go; a full serializer snapshot is kept in the audit row for undo.
4. The five kept QKU-2006 journals switch subject IN PLACE (``subject_merge_apply`` permit): lessons, cells and
   enrollments are untouched — verified by a before/after fingerprint.
5. The four load rows switch subject through the amendment flow WITHOUT offering sync (patok links stay).

Refusal → :class:`Refused` (code), nothing written. ``undo`` reverses one ``batch``.
"""

from __future__ import annotations

import hashlib
import json
import secrets
from collections import Counter
from typing import NamedTuple

from django.apps import apps as django_apps
from django.core import serializers
from django.db import connection
from django.db.models.deletion import Collector, ProtectedError, RestrictedError
from django.utils import timezone

from apps.registrar.public import subject_merge_apply
from core.audit import log_action
from core.constants import AuditAction

from ..constants import AmendmentReason
from .row_edit import save_row_amended
from .scoping import WorkloadDenied, resolve_actor

RESOURCE = "workload.ikt_subject_fix_20261205"
UNDO_RESOURCE = f"{RESOURCE}.undo"
REASON = "İrina Abbaszadə «Müasir İKT»: payız jurnalları və yük sətirləri rəsmi fənnə (QKU-575) — data toxunulmadan"
ROW_NOTE = "Fənn rəsmi ada (QKU-575) düzəldildi — mövcud jurnal saxlanılır (fix_ikt_subject_20261205)"
#: Collector may only remove these (anything else → refuse).
DELETABLE = {"registrar.courseoffering", "registrar.enrollment", "registrar.lesson", "registrar.lessonmark"}
#: Auto-created journal config an EMPTY shell (no lessons) may take along — never scores (component scores block).
EMPTY_SHELL_CONFIG = {"registrar.assessmentscheme", "registrar.assessmentcomponent"}


class Pin(NamedTuple):
    old_subject: str
    new_subject: str
    period: str
    moves: tuple  # ((key, kept QKU-2006 offering, stale QKU-575 shell), …)
    parents: tuple  # ((key, active QKU-575 parent journal), …)
    lesson_copy: tuple  # (parent offering, shell offering, kept offering, ISO date, lesson kind)
    rows: tuple  # load rows, lead before partner


PIN = Pin(
    old_subject="2e8efa62-703e-4819-a9b1-c3504612b5b4",
    new_subject="a36c765c-b1dc-46bd-ae55-9364edd30bb5",
    period="a4f88744-8d49-4772-84ef-c28a96c3b372",
    moves=(
        ("pmain", "d01458df-b7f2-4277-aee1-549e5809ae4e", "c138413e-b777-4505-9a08-f9d81468a231"),
        ("faz_one", "7ca7b959-6bb7-4b4a-8e77-1410367f18b2", "b2172a35-5b0b-4633-9cc4-b1899383bb99"),
        ("faz_two", "45bbc4f6-0aa1-48ee-99eb-9fc425e8a3e6", "6f7ed532-a850-444f-b2b6-5180e57fe90b"),
        ("fing_one", "78a9f4eb-afa0-48ff-bae4-e7204b3ed31b", "a8c0f5cc-1614-4d02-b85d-00e34fe1021d"),
        ("fing_two", "1d6986bb-4e05-4ecd-b4c9-e4114ed567e5", "fe206d6c-10da-43ed-86b0-342a12ed7b8f"),
    ),
    parents=(
        ("patok_az", "c8832119-e21e-40b8-956b-538acd12442c"),
        ("patok_ing", "6d386809-8847-453f-b5aa-06cd25c65db7"),
    ),
    lesson_copy=(
        "c8832119-e21e-40b8-956b-538acd12442c",
        "6f7ed532-a850-444f-b2b6-5180e57fe90b",
        "45bbc4f6-0aa1-48ee-99eb-9fc425e8a3e6",
        "2026-11-06",
        "lecture",
    ),
    rows=(
        "49e3244b-878e-4ba4-a5a7-319fee0ccd75",
        "069664dd-dd28-4ab4-b9e4-5a21caa70a34",
        "8c7a3b23-e824-44e8-a279-8f87a61346ee",
        "20171e99-a914-4fab-8361-43c0bc5e2f0b",
    ),
)


class Refused(Exception):
    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def _m(label: str):
    return django_apps.get_model(label)


def new_batch() -> str:
    return f"ikt-{timezone.localtime():%Y%m%d-%H%M%S}-{secrets.token_hex(2)}"


def fingerprint(offering_id) -> str:
    """Lessons + cells + enrollments of one journal (the subject switch must not touch them)."""
    lessons = _m("registrar.Lesson").objects.filter(offering_id=offering_id)
    data = {
        "lessons": list(lessons.order_by("pk").values()),
        "marks": list(_m("registrar.LessonMark").objects.filter(lesson__in=lessons).order_by("pk").values()),
        "enrollments": list(_m("registrar.Enrollment").objects.filter(offering_id=offering_id).order_by("pk").values()),
    }
    return hashlib.sha256(json.dumps(data, sort_keys=True, default=str).encode()).hexdigest()


def _offering(pk):
    found = _m("registrar.CourseOffering")._base_manager.select_for_update(of=("self",)).filter(pk=pk).first()
    if found is None:
        raise Refused("offering_missing")
    return found


def _flag(counts: Counter | None, key: str, name: str, ok: bool) -> None:
    """Refusal diagnostics (digit-free keys: prod-data-ops prints only ``[a-z_]+=…`` pairs)."""
    if counts is not None:
        counts[f"{key}_{name}_{'yes' if ok else 'no'}"] += 1


def _slot_taken(kept, subject_id) -> bool:
    return (
        _m("registrar.CourseOffering")
        ._base_manager.filter(period_id=kept.period_id, subject_id=subject_id, group_id=kept.group_id)
        .exclude(pk=kept.pk)
        .exists()
    )


def _check(organization, pin: Pin, counts: Counter | None = None):
    moves = []
    for key, kept_id, shell_id in pin.moves:
        kept = _offering(kept_id)
        if kept.organization_id != organization.pk or str(kept.period_id) != pin.period:
            raise Refused(f"{key}_kept_scope")
        if str(kept.subject_id) == pin.new_subject:
            raise Refused("already_applied")
        shell = _offering(shell_id)
        _flag(counts, key, "kept_old_subject", str(kept.subject_id) == pin.old_subject)
        _flag(counts, key, "kept_active", kept.is_active)
        if str(kept.subject_id) != pin.old_subject or not kept.is_active:
            raise Refused(f"{key}_kept_state")
        _flag(counts, key, "shell_new_subject", str(shell.subject_id) == pin.new_subject)
        _flag(counts, key, "shell_same_group", shell.group_id == kept.group_id)
        _flag(counts, key, "shell_active", shell.is_active)
        if str(shell.subject_id) != pin.new_subject:
            raise Refused(f"{key}_shell_state")
        if str(shell.period_id) != pin.period:
            raise Refused(f"{key}_shell_scope")
        if shell.group_id != kept.group_id:
            # Same label, other group unit: the shell does not hold the kept journal's slot → leave it alone,
            # unless something else holds the (period, official subject, group) slot.
            if _slot_taken(kept, pin.new_subject):
                raise Refused(f"{key}_slot_taken")
            if counts is not None:
                counts[f"{key}_shell_left"] += 1
            shell = None
        moves.append((key, kept, shell))
    parents = []
    for key, parent_id in pin.parents:
        parent = _offering(parent_id)
        _flag(counts, key, "parent_active", parent.is_active)
        if str(parent.subject_id) != pin.new_subject or str(parent.period_id) != pin.period or not parent.is_active:
            raise Refused(f"{key}_parent_state")
        parents.append((key, parent))
    linked = _m("exams.Exam").objects.filter(journal_offerings__in=[kept for _key, kept, _shell in moves])
    if linked.exists():
        raise Refused("exam_link_requires_review")
    return moves, parents


def _cells(lesson) -> dict:
    return {
        mark.enrollment.student_id: (mark.status, mark.score)
        for mark in _m("registrar.LessonMark").objects.filter(lesson=lesson).select_related("enrollment")
    }


def _one_lesson(offering_id, day, kind):
    found = list(_m("registrar.Lesson").objects.filter(offering_id=offering_id, date=day, kind=kind))
    if len(found) != 1:
        raise Refused("lesson_copy_source_ambiguous" if found else "lesson_copy_source_missing")
    return found[0]


def copy_mark(mark, *, lesson, enrollment):
    """New cell row, ``created_at`` as the source (edit window does not reopen) — as ``twin_relocate.copy_mark``."""
    LessonMark = _m("registrar.LessonMark")
    created = LessonMark.objects.create(
        organization_id=lesson.organization_id,
        lesson=lesson,
        enrollment=enrollment,
        status=mark.status,
        score=mark.score,
        entered_by_id=mark.entered_by_id,
    )
    LessonMark.objects.filter(pk=created.pk).update(created_at=mark.created_at)
    return created


def copy_lesson(organization, pin: Pin, counts: Counter) -> dict:
    """Clone the parent's 06.11 lecture into the kept 3/336F2 journal with the 3/336F2 students' cells."""
    parent_id, shell_id, kept_id, day, kind = pin.lesson_copy
    Lesson, Enrollment = _m("registrar.Lesson"), _m("registrar.Enrollment")
    source = _one_lesson(parent_id, day, kind)
    if Lesson.objects.filter(offering_id=kept_id, date=day, kind=kind).exists():
        raise Refused("lesson_copy_target_taken")
    source_cells = _cells(source)
    for shell_lesson in Lesson.objects.filter(offering_id=shell_id):
        shell_cells = _cells(shell_lesson)
        if shell_lesson.date.isoformat() != day or shell_lesson.kind != kind:
            raise Refused("shell_has_other_lessons")
        differ = sum(1 for student, cell in shell_cells.items() if source_cells.get(student) != cell)
        counts["shell_cells_checked"] += len(shell_cells)
        if differ:
            counts["shell_cells_differ"] += differ
            raise Refused("shell_cells_differ")
    home = {
        row.student_id: row
        for row in Enrollment.objects.filter(offering_id=kept_id).exclude(status=Enrollment.Status.DROPPED)
    }
    values = {
        field.attname: getattr(source, field.attname)
        for field in Lesson._meta.concrete_fields
        if field.attname not in {"id", "offering_id", "created_at", "updated_at"}
    }
    clone = Lesson.objects.create(**{**values, "offering_id": kept_id})
    Lesson.objects.filter(pk=clone.pk).update(created_at=source.created_at)
    marks = []
    for mark in _m("registrar.LessonMark").objects.filter(lesson=source).select_related("enrollment"):
        enrollment = home.get(mark.enrollment.student_id)
        if enrollment is None:
            counts["copy_cells_not_home_student"] += 1
            continue
        marks.append(str(copy_mark(mark, lesson=clone, enrollment=enrollment).pk))
    counts["lesson_copied"] += 1
    counts["cells_copied"] += len(marks)
    counts["home_students"] += len(home)
    return {"lesson": str(clone.pk), "marks": marks}


def retire_parents(parents, counts: Counter) -> list:
    Enrollment = _m("registrar.Enrollment")
    done = []
    for key, parent in parents:
        rows = list(Enrollment.objects.filter(offering=parent).exclude(status=Enrollment.Status.DROPPED))
        Enrollment.objects.filter(pk__in=[row.pk for row in rows]).update(
            status=Enrollment.Status.DROPPED, updated_at=timezone.now()
        )
        _m("registrar.CourseOffering")._base_manager.filter(pk=parent.pk).update(
            is_active=False, updated_at=timezone.now()
        )
        counts[f"{key}_enrollments_dropped"] += len(rows)
        counts[f"{key}_lessons_kept"] += _m("registrar.Lesson").objects.filter(offering=parent).count()
        counts["parents_cancelled"] += 1
        done.append({"offering": str(parent.pk), "enrollments": {str(row.pk): row.status for row in rows}})
    return done


def _shell_has_lessons(shell) -> bool:
    return _m("registrar.Lesson").objects.filter(offering=shell).exists()


def delete_shells(moves, counts: Counter) -> tuple[list, list]:
    """Delete stale shells; an INACTIVE shell that holds evidence (hygiene decision …) is swapped instead."""
    snapshots, swapped = [], []
    for key, _kept, shell in moves:
        if shell is None:
            continue
        collector = Collector(using="default")
        try:
            collector.collect([shell])
        except (ProtectedError, RestrictedError) as exc:
            for obj in getattr(exc, "protected_objects", None) or getattr(exc, "restricted_objects", None) or ():
                counts[f"{key}_protected_{obj._meta.label_lower.replace('.', '_')}"] += 1
            if shell.is_active:
                raise Refused(f"{key}_shell_protected") from None
            swapped.append(_swap_mark(key, shell, counts))
            continue
        # An EMPTY shell (no lessons) may also take its auto-created journal config; anything else → refuse.
        allowed = DELETABLE | (EMPTY_SHELL_CONFIG if not _shell_has_lessons(shell) else set())
        objects, blocked = [], False
        found_sets = [(queryset.model, list(queryset)) for queryset in collector.fast_deletes]
        found_sets += list(collector.data.items())
        for model_class, found in found_sets:
            label = model_class._meta.label_lower
            if found and label not in allowed:
                counts[f"{key}_linked_{label.replace('.', '_')}"] += len(found)
                blocked = True
            objects.extend(found)
        if blocked:
            if shell.is_active:
                raise Refused(f"{key}_shell_linked")
            swapped.append(_swap_mark(key, shell, counts))
            continue
        for obj in objects:
            counts[f"{key}_deleted_{obj._meta.model_name}"] += 1
        order = ["courseoffering", "assessmentscheme", "assessmentcomponent", "enrollment", "lesson", "lessonmark"]
        objects.sort(key=lambda obj: order.index(obj._meta.model_name))
        snapshots.append(serializers.serialize("json", objects))
        shell.delete()
        counts["shells_deleted"] += 1
    return snapshots, swapped


def _swap_mark(key, shell, counts: Counter) -> str:
    counts[f"{key}_shell_swapped"] += 1
    return str(shell.pk)


def _swap_subjects(organization, batch, kept_ids, swapped, from_id, to_id, counts: Counter, key: str):
    """Kept journals ``from → to``; swapped shells ``to → from`` via a throw-away card (unique slot per subject)."""
    if not swapped:
        _switch(kept_ids, from_id, to_id, counts, key)
        return
    temp = _m("registrar.Subject").objects.create(
        organization=organization, code=f"T{batch}"[:32], name="ikt swap (müvəqqəti)", is_active=False
    )
    _switch(swapped, to_id, temp.pk, counts, "shells_parked")
    _switch(kept_ids, from_id, to_id, counts, key)
    _switch(swapped, temp.pk, from_id, counts, "shells_swapped")
    temp.delete()


def _switch(offering_ids, from_id, to_id, counts: Counter, key: str):
    subject_merge_apply.allow_offering_subject_change([from_id], to_id)
    try:
        changed = (
            _m("registrar.CourseOffering")
            ._base_manager.filter(pk__in=offering_ids, subject_id=from_id)
            .update(subject_id=to_id, updated_at=timezone.now())
        )
    finally:
        if not connection.needs_rollback:
            subject_merge_apply.clear_offering_subject_change()
    if changed != len(offering_ids):
        raise Refused("offering_changed_concurrently")
    counts[key] += changed


def _rows_to(organization, actor, row_ids, subject_id, counts: Counter, key: str):
    Row, Subject = _m("workload.TeachingTaskRow"), _m("registrar.Subject")
    subject = Subject.objects.get(pk=subject_id)
    member = resolve_actor(actor, organization)
    for row_id in row_ids:
        row = Row.objects.select_related("task").filter(pk=row_id, organization=organization).first()
        if row is None:
            raise Refused("row_missing")
        try:
            save_row_amended(
                task=row.task,
                row=row,
                actor=member,
                data={"subject_id": str(subject.pk), "subject_text": subject.name},
                amend={"reason": AmendmentReason.CORRECTION, "note": ROW_NOTE},
                sync_offerings=False,
            )
        except WorkloadDenied as exc:
            raise Refused("row_edit_denied_" + str(exc.code).replace("workload.", "").replace(".", "_")) from None
        counts[key] += 1


def run(*, organization, actor, counts: Counter, pin: Pin | None = None) -> str:
    pin = pin or PIN
    batch = new_batch()
    moves, parents = _check(organization, pin, counts)
    for row_id in pin.rows:
        row = _m("workload.TeachingTaskRow").objects.filter(pk=row_id, organization=organization).first()
        if row is None or str(row.subject_id) != pin.old_subject or str(row.period_id) != pin.period:
            raise Refused("row_state")
    copied = copy_lesson(organization, pin, counts)
    retired = retire_parents(parents, counts)
    snapshots, swapped = delete_shells(moves, counts)
    kept_ids = [kept.pk for _key, kept, _shell in moves]
    before = {str(pk): fingerprint(pk) for pk in kept_ids}
    _swap_subjects(
        organization, batch, kept_ids, swapped, pin.old_subject, pin.new_subject, counts, "offerings_switched"
    )
    changed = [pk for pk in kept_ids if fingerprint(pk) != before[str(pk)]]
    if changed:
        raise Refused("journal_data_changed")
    counts["journals_verified"] += len(kept_ids)
    _rows_to(organization, actor, pin.rows, pin.new_subject, counts, "rows_switched")
    log_action(
        AuditAction.UPDATE,
        user=actor,
        organization=organization,
        resource_type=RESOURCE,
        resource_id=batch,
        resource_repr="İrina Abbaszadə · Müasir İKT → QKU-575",
        new_values={
            "batch": batch,
            "copied": copied,
            "parents": retired,
            "shells": snapshots,
            "swapped": swapped,
            "kept": [str(pk) for pk in kept_ids],
            "rows": list(pin.rows),
            "old_subject": pin.old_subject,
            "new_subject": pin.new_subject,
        },
        reason=REASON,
    )
    return batch


def undo(*, organization, actor, counts: Counter, batch: str, pin: Pin | None = None) -> None:
    receipt = (
        _m("audit.AuditLog")
        .objects.filter(organization=organization, resource_type=RESOURCE, resource_id=batch)
        .order_by("-created_at")
        .first()
    )
    if receipt is None:
        raise Refused("batch_unknown")
    if (
        _m("audit.AuditLog")
        .objects.filter(organization=organization, resource_type=UNDO_RESOURCE, resource_id=batch)
        .exists()
    ):
        raise Refused("batch_already_undone")
    data = dict(receipt.new_values or {})
    _rows_to(organization, actor, list(reversed(data["rows"])), data["old_subject"], counts, "rows_restored")
    _swap_subjects(
        organization,
        batch,
        data["kept"],
        data.get("swapped") or [],
        data["new_subject"],
        data["old_subject"],
        counts,
        "offerings_restored",
    )
    for snapshot in data["shells"]:
        for item in serializers.deserialize("json", snapshot):
            item.save()
            counts[f"restored_{item.object._meta.model_name}"] += 1
    Enrollment = _m("registrar.Enrollment")
    for parent in data["parents"]:
        for enrollment_id, status in parent["enrollments"].items():
            Enrollment.objects.filter(pk=enrollment_id).update(status=status, updated_at=timezone.now())
            counts["parent_enrollments_restored"] += 1
        _m("registrar.CourseOffering")._base_manager.filter(pk=parent["offering"]).update(
            is_active=True, updated_at=timezone.now()
        )
        counts["parents_reactivated"] += 1
    copied = data.get("copied") or {}
    if copied.get("lesson"):
        _m("registrar.LessonMark").objects.filter(pk__in=copied.get("marks") or []).delete()
        deleted, _ = _m("registrar.Lesson").objects.filter(pk=copied["lesson"], marks__isnull=True).delete()
        counts["copied_lesson_removed"] += deleted
    log_action(
        AuditAction.UPDATE,
        user=actor,
        organization=organization,
        resource_type=UNDO_RESOURCE,
        resource_id=batch,
        resource_repr="İrina Abbaszadə · Müasir İKT geri",
        new_values={"batch": batch},
        reason="İrina Abbaszadə «Müasir İKT» düzəlişinin geri qaytarılması",
    )


__all__ = ["PIN", "Pin", "Refused", "fingerprint", "run", "undo"]
