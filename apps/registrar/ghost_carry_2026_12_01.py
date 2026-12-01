"""Sahib 2026-12-01: «əvvəlki jurnal»dan gələn XƏYALİ q/b-lər — ``clear_ghost_carried_absences_20261201``.

Tələbə səhvən əkiz jurnala (məs. 236 BİO az) yazılıb, əslində öz jurnalında (236 BİO ing) oxuyurdu; sonra sətir
``dropped`` + ``superseded_by`` ilə düzgün jurnala keçib. Əkiz jurnalın müəllimi onu siyahıda görüb «q/b» yazırdı —
həmin qayıblar :mod:`.guest_merge` ilə cari jurnalın sətrində «əvvəlki jurnal N q/b» kimi görünür və buraxılış
həddinə əlavə olunur, halbuki tələbə o günlərdə cari jurnalda «i/e» idi (köhnə sistemdə də qayıbı yoxdur).
Sahib: «o jurnalda i/e olan, köhnədən köçüb deyə q/b görünənləri sil».

QAYDA (yalnız CARİ semestr; təşkilat üzrə, tələbəyə bağlı deyil):

* E — aktiv (``enrolled``) qeydiyyat, P — onun DƏQİQ sələfi (:func:`enrollment_history.predecessors`: eyni tələbə,
  eyni fənn, eyni dövr, ``dropped``). ``guest_merge.carry_over_map`` də məhz bu cütləri göstərir.
* «İlk iştirak» — E-nin öz xanalarından ən erkən dərs tarixi, harada ki status ``present``/``excused`` və ya bal
  yazılıb (tələbə o vaxt artıq cari jurnalın siyahısında idi və orada qeyd olunurdu).
* P-dəki q/b (``absent``, balsız) xanasının dərsi ilk iştirak tarixində və ya ondan SONRA olubsa — XƏYALDIR, silinir.
  Ondan ƏVVƏLKİ q/b (köçürmədən əvvəlki real tarixçə), E-də iştirakı olmayanlar, rəsmi düzəlişli xana
  (``JournalCorrection``), üzrlü saat güzəşti olan P sətri və ballı q/b — SAXLANILIR (ayrıca sayılır).
* E-nin öz xanalarına, imtahan/komponent ballarına toxunulmur. Silmə MR-209 (``applications_repair_2026_11_05c``)
  ilə eynidir: ``journal_unlock`` altında ``LessonMark`` silinir, sonra ``twin_relocate.recompute_absences`` P + E.

Hər silinən xana üçün audit sətri (tam snapshot: id, dərs, qeydiyyat, status, bal, müəllif, tarixlər) — ``undo``
yalnız həmin ``batch``-ın xanalarını eyni id ilə bərpa edir (yer boşdursa). Şəxsi məlumat çap olunmur.
"""

from __future__ import annotations

import secrets
from collections import Counter
from decimal import Decimal

from django.apps import apps as django_apps
from django.db.models import Min, Q
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from core.audit import log_actions
from core.constants import AuditAction

RESOURCE = "registrar.ghost_carry_20261201"
REASON = (
    "Sahib 2026-12-01: tələbə cari jurnalda iştirak edərkən əvvəlki (əkiz) jurnalda yazılmış q/b — "
    "«əvvəlki jurnal» xəyali qayıbı silinir"
)
UNDO_REASON = "Sahib 2026-12-01: silinmiş «əvvəlki jurnal» q/b-lərinin geri qaytarılması"
BATCH_PATTERN = r"^ghostcarry-\d{8}-\d{6}-[0-9a-f]{4}$"
PRESENCE = ("present", "excused")


def _model(name: str, app: str = "registrar"):
    return django_apps.get_model(app, name)


def new_batch() -> str:
    return f"ghostcarry-{timezone.localtime():%Y%m%d-%H%M%S}-{secrets.token_hex(2)}"


def _first_presence(target_ids) -> dict:
    """``{E id: ən erkən iştirak tarixi}`` — E-nin öz i/e, ü/q və ya ballı xanaları."""

    rows = (
        _model("LessonMark")
        .objects.filter(enrollment_id__in=target_ids)
        .filter(Q(status__in=PRESENCE) | Q(score__isnull=False))
        .values("enrollment_id")
        .annotate(first=Min("lesson__date"))
    )
    return {row["enrollment_id"]: row["first"] for row in rows}


def find(*, organization, counts: Counter, offering=None) -> list:
    """Xəyali q/b xanalarının siyahısı ``[(mark, sələf, hədəf)]``; saxlananlar ``counts``-a yazılır."""

    from .enrollment_history import predecessors
    from .twin_relocate import corrected_mark_ids

    Enrollment = _model("Enrollment")
    pairs = (
        predecessors()
        .filter(
            organization=organization,
            superseded_by__status=Enrollment.Status.ENROLLED,
            superseded_by__offering__period__is_current=True,
        )
        .select_related("superseded_by")
        .order_by("pk")
    )
    if offering:
        pairs = pairs.filter(superseded_by__offering_id=offering)
    pairs = list(pairs)
    counts["predecessors_checked"] += len(pairs)
    if not pairs:
        return []
    by_id = {row.pk: row for row in pairs}
    first = _first_presence({row.superseded_by_id for row in pairs})
    credited = set(
        _model("AbsenceCredit").objects.filter(enrollment_id__in=by_id).values_list("enrollment_id", flat=True)
    )
    absences = list(
        _model("LessonMark")
        .objects.filter(enrollment_id__in=by_id, status="absent")
        .select_related("lesson")
        .order_by("lesson__date", "pk")
    )
    corrected = corrected_mark_ids([mark.pk for mark in absences])
    ghosts = []
    for mark in absences:
        source = by_id[mark.enrollment_id]
        since = first.get(source.superseded_by_id)
        if since is None or mark.lesson.date < since:
            reason = "kept_no_presence" if since is None else "kept_before_presence"
        elif source.pk in credited:
            reason = "kept_credit"
        elif mark.score is not None:
            reason = "kept_scored"
        elif str(mark.pk) in corrected:
            reason = "kept_corrected"
        else:
            ghosts.append((mark, source, source.superseded_by))
            continue
        counts[reason] += 1
        counts["kept_absences"] += 1
        counts["kept_hours"] += int(mark.lesson.hours or 0)
    counts["ghost_absences"] += len(ghosts)
    counts["ghost_hours"] += sum(int(mark.lesson.hours or 0) for mark, _s, _t in ghosts)
    counts["students"] += len({source.student_id for _m, source, _t in ghosts})
    counts["ghost_enrollments"] += len({source.pk for _m, source, _t in ghosts})
    counts["current_journals"] += len({target.offering_id for _m, _s, target in ghosts})
    return ghosts


def per_offering(ghosts) -> dict:
    """``{cari açılış id: (xəyali q/b, saat)}`` — ``--detail`` üçün (yalnız id-lər)."""

    result: dict = {}
    for mark, _source, target in ghosts:
        count, hours = result.get(target.offering_id, (0, 0))
        result[target.offering_id] = (count + 1, hours + int(mark.lesson.hours or 0))
    return result


def _snapshot(mark, source, target, batch: str) -> dict:
    return {
        "action": AuditAction.DELETE,
        "organization": source.organization,
        "resource_type": RESOURCE,
        "resource_id": str(mark.pk),
        "resource_repr": "«Əvvəlki jurnal» xəyali q/b xanası",
        "reason": REASON,
        "old_values": {
            "id": str(mark.pk),
            "lesson": str(mark.lesson_id),
            "enrollment": str(mark.enrollment_id),
            "status": mark.status,
            "score": None if mark.score is None else str(mark.score),
            "entered_by": mark.entered_by_id,
            "created_at": mark.created_at.isoformat(),
            "updated_at": mark.updated_at.isoformat(),
            "lesson_date": mark.lesson.date.isoformat(),
            "lesson_hours": int(mark.lesson.hours or 0),
        },
        "new_values": {
            "deleted": True,
            "batch": batch,
            "successor": str(target.pk),
            "successor_offering": str(target.offering_id),
        },
    }


def run(*, organization, actor, counts: Counter, batch: str = "", offering=None, ghosts=None) -> str:
    """Xəyali q/b-ləri sil (MR-209 yolu) və qayıb sayğaclarını yenidən hesabla; ``batch`` qaytarır."""

    from core.rls import journal_unlock

    from .twin_relocate import recompute_absences

    batch = batch or new_batch()
    if ghosts is None:
        ghosts = find(organization=organization, counts=counts, offering=offering)
    if not ghosts:
        counts["nothing_to_clear"] += 1
        return batch
    entries = []
    for mark, source, target in ghosts:
        entry = _snapshot(mark, source, target, batch)
        entry["user"] = actor
        entries.append(entry)
    log_actions(entries)
    with journal_unlock():
        deleted, _ = _model("LessonMark").objects.filter(pk__in=[mark.pk for mark, _s, _t in ghosts]).delete()
    counts["ghost_deleted"] += deleted
    touched = {row.pk: row for _m, source, target in ghosts for row in (source, target)}
    recompute_absences(list(touched.values()))
    counts["enrollments_recomputed"] += len(touched)
    return batch


def undo(*, organization, actor, counts: Counter, batch: str) -> None:
    """Yalnız ``batch``-ın sildiyi xanaları eyni id ilə bərpa et (dərs/qeydiyyat varsa və yer boşdursa)."""

    from core.audit import log_action
    from core.rls import journal_unlock

    from .twin_relocate import recompute_absences

    AuditLog, LessonMark, Enrollment = _model("AuditLog", "audit"), _model("LessonMark"), _model("Enrollment")
    rows = list(
        AuditLog.objects.filter(organization=organization, resource_type=RESOURCE, new_values__batch=batch).order_by(
            "created_at"
        )
    )
    if not rows:
        counts["undo_batch_unknown"] += 1
        return
    Lesson = _model("Lesson")
    touched: dict = {}
    with journal_unlock():
        for row in rows:
            snap = row.old_values or {}
            if (
                LessonMark.objects.filter(pk=snap.get("id")).exists()
                or LessonMark.objects.filter(
                    lesson_id=snap.get("lesson"), enrollment_id=snap.get("enrollment")
                ).exists()
            ):
                counts["undo_skip_occupied"] += 1
                continue
            enrollment = Enrollment.objects.filter(organization=organization, pk=snap.get("enrollment")).first()
            if (
                enrollment is None
                or not Lesson.objects.filter(organization=organization, pk=snap.get("lesson")).exists()
            ):
                counts["undo_skip_missing"] += 1
                continue
            mark = LessonMark.objects.create(
                pk=snap["id"],
                organization=organization,
                lesson_id=snap["lesson"],
                enrollment=enrollment,
                status=snap.get("status") or "absent",
                score=None if snap.get("score") in (None, "") else Decimal(snap["score"]),
                entered_by_id=snap.get("entered_by"),
            )
            # INSERT-dən dərhal sonra (copy_mark kimi): redaktə pəncərəsi yenidən açılmır.
            LessonMark.objects.filter(pk=mark.pk).update(
                created_at=parse_datetime(snap["created_at"]), updated_at=parse_datetime(snap["updated_at"])
            )
            counts["undo_restored"] += 1
            touched[enrollment.pk] = enrollment
    recompute_absences(list(touched.values()))
    log_action(
        AuditAction.UPDATE,
        user=actor,
        organization=organization,
        reason=UNDO_REASON,
        resource_type=f"{RESOURCE}.undo",
        resource_id=batch,
        resource_repr="«Əvvəlki jurnal» q/b-ləri bərpa olundu",
        new_values={"batch": batch, "restored": counts["undo_restored"]},
    )


__all__ = ["BATCH_PATTERN", "RESOURCE", "find", "new_batch", "per_offering", "run", "undo"]
