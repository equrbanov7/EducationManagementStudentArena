"""Nəticəli FİNAL imtahanın fənni / bağlı jurnalı dəyişəndə balların doğru jurnala köçürülməsi (2026-12-24).

Midtermdə bunu ``exam_journal_link.resync_exam_journal`` edir: ``ComponentScore.exam_source`` xananı yazan imtahanı
göstərir. ``FinalGrade.exam_score``-un belə bağlantısı YOXDUR, ona görə burada hər tələbə üçün ayrıca:

1. rəsmi (ən son, 25% olmayan) cəhd yeni jurnala adi körpü ilə yazılır (``journal_sync.sync_final_attempt``);
2. köhnə jurnalın xanasına YALNIZ balı bu cəhdin yazdığı sübut olunanda toxunulur (``exam_attempt_purge`` qaydası +
   qiymət auditinin son sətri): başqa rəsmi final cəhdi varsa onun balı bərpa olunur, yoxdursa xana boşaldılır;
3. əl ilə yazılmış / düzəldilmiş / apellyasiyalı və ya mənbəyi sübut olunmayan bal YERİNDƏ QALIR — tələbə
   ``kept_students``-ə düşür və imtahan tarixçəsində heyətə göstərilir.

25% cəhdi öz yolunda qalır (``ResitRecord``): belə cəhdi olan tələbənin heç bir balı avtomatik köçürülmür.
Yeni jurnala yazı alınmasa köhnə bal da silinmir. Təsdiqsiz (``confirmed=False``) heç bir bal bir jurnaldan başqasına keçmir — yalnız boş qalan hədəf doldurulur.
"""

from __future__ import annotations

import logging
from collections import Counter
from contextlib import nullcontext
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation

from django.apps import apps as django_apps
from django.db import transaction
from django.db.models import F, Q
from django.utils.translation import pgettext

logger = logging.getLogger(__name__)

_CTX = "exams.subject_change"

#: Status sayları (körpünün öz statuslarına — ``written`` / ``no_enrollment`` / … — əlavə).
CLEARED = "cleared"
RESTORED = "restored"
KEPT_MANUAL = "kept_manual"
KEPT_RETAKE = "kept_retake"
NEEDS_CONFIRMATION = "needs_confirmation"
SAME_JOURNAL = "same_journal"
FAILED = "move_failed"

#: Qiymət auditində (``registrar.grade_audit``) yekun balın sətri və körpünün mənbə qeydi (``finals.exam_score_change``).
_GRADE_AUDIT_TYPE = "registrar.grade.final"
_ITEM_PREFIX = "Yekun imtahan"
_EXAM_ITEM_PREFIX = "Yekun imtahan (imtahan mərkəzi"
_EMPTY = "—"


@dataclass
class MoveResult:
    counts: Counter = field(default_factory=Counter)
    kept_students: list = field(default_factory=list)


def applies_to(exam) -> bool:
    """Adi final (25% növündə tələbə seçiləndən sonra fənn onsuz da dəyişmir, bal ``ResitRecord``-dadır)."""
    from apps.exams.services.access_policy import FINAL_EXAM_CATEGORY

    category = str(getattr(exam, "exam_type_extended", "") or "").strip()
    return category == FINAL_EXAM_CATEGORY and not getattr(exam, "is_retake", False)


def _keys(values) -> list:
    return sorted(str(value) for value in values or () if value)


def previous_link(subject_id, offering_ids) -> dict:
    """Dəyişiklikdən ƏVVƏLKİ bağlantı — Celery-yə ötürülən JSON forma."""
    return {"subject_id": "" if subject_id is None else str(subject_id), "offering_ids": _keys(offering_ids)}


def _finished_attempts(exam):
    from apps.exams.constants import ATTEMPT_FINISHED_STATUSES
    from apps.exams.models import ExamAttempt

    return ExamAttempt.objects.filter(exam_id=exam.pk, is_trial=False, status__in=ATTEMPT_FINISHED_STATUSES)


def _attempts_by_user(exam) -> list:
    """Hər tələbənin bitmiş cəhdləri, yenidən köhnəyə (birinci — imtahan daxilində rəsmi olan)."""
    rows = (
        _finished_attempts(exam)
        .select_related("exam", "exam__organization", "user")
        .prefetch_related("exam__journal_offerings")
        .order_by("user_id", F("started_at").desc(nulls_last=True), "-pk")
    )
    grouped: dict = {}
    for attempt in rows:
        grouped.setdefault(attempt.user_id, []).append(attempt)
    return list(grouped.values())


def _retake_grants(exam) -> dict:
    """Bu imtahanda 25% müraciəti üzrə şans alanlar → ``{user_id: ilk şansın vaxtı}``."""
    model = django_apps.get_model("registrar", "ExamChanceGrant")
    rows = model.objects.filter(exam_id=exam.pk, reason="retake_25", application__isnull=False)
    grants: dict = {}
    for user_id, created_at in rows.values_list("student_id", "created_at"):
        grants[user_id] = min(created_at, grants.get(user_id, created_at))
    return grants


def _has_retake_attempt(attempts, granted_at) -> bool:
    """``retake_results.application_for_attempt`` qaydası: şans qeydindən SONRA başlanmış cəhd 25% cəhdidir."""
    return granted_at is not None and any(
        (attempt.started_at or attempt.finished_at) and (attempt.started_at or attempt.finished_at) >= granted_at
        for attempt in attempts
    )


def _target(exam, student, *, subject_id, offering_ids):
    """Verilmiş fənn + bağlı jurnallarla körpünün seçəcəyi xana (``None`` — jurnalda deyil)."""
    from apps.registrar.public import resolve_exam_result_target

    if not subject_id:
        return None
    return resolve_exam_result_target(
        student=student,
        subject_id=subject_id,
        organization=exam.organization,
        offering_ids=list(offering_ids),
        exam_id=exam.pk,
    )


def moved_students(exam, old_link_ids, new_link_ids) -> int:
    """Fənn eyni qalıb bağlı jurnallar dəyişəndə yekun balı BAŞQA jurnala keçəcək tələbələrin sayı."""
    if not getattr(exam, "pk", None) or exam.organization_id is None or not exam.subject_id:
        return 0
    old_ids, new_ids = set(_keys(old_link_ids)), set(_keys(new_link_ids))
    enrollments = django_apps.get_model("registrar", "Enrollment").objects.filter(
        organization_id=exam.organization_id,
        offering_id__in=old_ids ^ new_ids,
        student_id__in=_finished_attempts(exam).values("user_id"),
    )
    # Hədəf yalnız dəyişən jurnallardan birində olan tələbədə fərqlənə bilər — qalanı yoxlanmır.
    affected = set(enrollments.values_list("student_id", flat=True))
    grants = _retake_grants(exam) if affected else {}
    moved = 0
    for attempts in _attempts_by_user(exam) if affected else ():
        student = attempts[0].user
        if student.pk not in affected or _has_retake_attempt(attempts, grants.get(student.pk)):
            continue
        old = _target(exam, student, subject_id=exam.subject_id, offering_ids=old_ids)
        if old is not None and old != _target(exam, student, subject_id=exam.subject_id, offering_ids=new_ids):
            moved += 1
    return moved


# ── köhnə xana ────────────────────────────────────────────────────────────────


def _score(value):
    try:
        return Decimal(str(value))
    except (InvalidOperation, ValueError):
        return None


def _audit_proof(enrollment, attempt, expected) -> tuple[bool, bool]:
    """Qiymət auditi → ``(balı bu cəhd yazıb, xana imtahandan əvvəl boş idi)``.

    Bərabər rəqəm təkbaşına sübut deyil: xananın SON dəyişikliyi imtahan körpüsünün yazısı olmalı, cəhd bitəndən
    sonra düşməli və məhz bu balı yazmalıdır. Sətir yoxdursa / başqasınındırsa bala toxunulmur."""
    student = enrollment.student
    label = student.get_full_name() or student.username
    classmates = enrollment.offering.enrollments.exclude(student_id=student.pk).select_related("student")
    if any((other.student.get_full_name() or other.student.username) == label for other in classmates):
        return False, False  # audit sətri tələbəni yalnız adla göstərir — adaşda sübut yoxdur
    rows = (
        django_apps.get_model("audit", "AuditLog")
        .objects.filter(
            organization_id=enrollment.organization_id,
            resource_type=_GRADE_AUDIT_TYPE,
            resource_id=str(enrollment.offering_id),
        )
        .order_by("-created_at")
        .values_list("created_at", "changes")
    )
    written = False
    for created_at, changes in rows.iterator(chunk_size=200):
        for change in changes if isinstance(changes, list) else ():
            if not isinstance(change, dict) or change.get("student") != label:
                continue
            item = str(change.get("item") or "")
            if not item.startswith(_ITEM_PREFIX):
                continue
            if not item.startswith(_EXAM_ITEM_PREFIX):
                return written, False  # imtahandan əvvəl başqa mənbəli bal var idi
            if not written:
                if attempt.finished_at is None or created_at < attempt.finished_at:
                    return False, False
                if _score(change.get("new")) != _score(expected):
                    return False, False
                written = True
            if change.get("old") == _EMPTY:
                return True, True
    return written, False


def _has_staff_entry(enrollment, attempt) -> bool:
    """Cəhddən sonra rəsmi bal qeydi (əl ilə, düzəliş, güzəşt və ya apellyasiya — rəqəmsal da) varmı."""
    entries = django_apps.get_model("registrar", "ExamScoreEntry").objects.filter(
        organization_id=enrollment.organization_id, enrollment=enrollment, assessment="final"
    )
    if attempt.finished_at is not None:
        entries = entries.filter(created_at__gte=attempt.finished_at)
    return entries.exists()


def _other_official_attempt(attempt, target):
    """Köhnə xanaya yazılan ən son BAŞQA rəsmi final cəhdi (``exam_attempt_purge`` ilə eyni seçim)."""
    from apps.exams.constants import ATTEMPT_FINISHED_STATUSES
    from apps.exams.models import ExamAttempt
    from apps.exams.services.access_policy import FINAL_EXAM_CATEGORY
    from apps.exams.services.journal_sync_scope import target_identity

    candidates = (
        ExamAttempt.objects.filter(
            user_id=attempt.user_id,
            exam__organization_id=attempt.exam.organization_id,
            exam__subject__isnull=False,
            exam__exam_type_extended=FINAL_EXAM_CATEGORY,
            exam__is_deleted=False,
            is_trial=False,
            status__in=ATTEMPT_FINISHED_STATUSES,
        )
        .exclude(exam_id=attempt.exam_id)
        .select_related("exam", "exam__organization", "user")
        .prefetch_related("exam__journal_offerings")
        .order_by(F("started_at").desc(nulls_last=True), "-pk")
    )
    return next((other for other in candidates if target_identity(other) == target), None)


def _is_later(other, attempt) -> bool:
    if other is None or other.started_at is None or attempt.started_at is None:
        return False
    return (other.started_at, other.pk) > (attempt.started_at, attempt.pk)


def _release_old_cell(attempt, previous, target) -> str | None:
    """Köhnə jurnalın xanası → ``cleared`` / ``restored`` / ``kept_manual`` və ya ``None`` (bu imtahanın balı yoxdur)."""
    from apps.exams.services import journal_sync
    from apps.registrar.public import exam_result_trace

    exam, organization = attempt.exam, attempt.exam.organization
    expelled = getattr(attempt, "supervision_status", "") == "removed"
    percent = 0 if expelled else journal_sync._attempt_percent(attempt)
    if percent is journal_sync.PERCENT_PENDING:
        percent = None
    trace = exam_result_trace.final_exam_trace(
        student=attempt.user,
        subject_id=previous["subject_id"],
        organization=organization,
        score_percent=percent,
        is_expelled=expelled,
        attempt=attempt,
        offering_ids=previous["offering_ids"],
        lock_enrollment=True,
    )
    if trace["current"] is None:
        return None
    enrollment = (
        django_apps.get_model("registrar", "Enrollment")
        .objects.select_related("student", "offering")
        .get(pk=target[1], organization_id=organization.pk)
    )
    source = _other_official_attempt(attempt, target)
    written, was_empty = _audit_proof(enrollment, attempt, trace["expected"]) if trace["matches"] else (False, False)
    if not written:
        # Sonrakı başqa final cəhdinin öz balıdır — bu imtahanın orada izi yoxdur, xəbərdarlığa ehtiyac yoxdur.
        return None if _is_later(source, attempt) and not _has_staff_entry(enrollment, attempt) else KEPT_MANUAL
    if _has_staff_entry(enrollment, attempt) or exam_result_trace.manual_restore_required(
        enrollment_id=enrollment.pk, attempt=attempt, source_attempt=source
    ):
        return KEPT_MANUAL
    if source is not None:
        restored = journal_sync.sync_final_attempt(source)[0]
        if restored == "written":
            return RESTORED
        if restored == journal_sync.SKIP_WRITE_FAILED:
            return KEPT_MANUAL
    if not was_empty:
        return KEPT_MANUAL
    cleared = exam_result_trace.clear_exam_result(
        student=attempt.user,
        subject_id=previous["subject_id"],
        organization=organization,
        expected_score=trace["expected"],
        offering_ids=previous["offering_ids"],
        expected_enrollment_id=enrollment.pk,
        source_note=exam_result_trace.MOVED_SOURCE_NOTE,
    )
    if not cleared:
        logger.warning("final_journal_move: exam %s old cell of attempt %s not cleared", exam.pk, attempt.pk)
    return CLEARED if cleared else KEPT_MANUAL


# ── köçürmə ───────────────────────────────────────────────────────────────────


def _move_student(attempts, *, exam, previous, granted_at, confirmed) -> list:
    from apps.exams.services import journal_sync
    from apps.exams.services.journal_sync_scope import target_identity

    attempt = attempts[0]
    if _has_retake_attempt(attempts, granted_at):
        return [KEPT_RETAKE]
    old = _target(exam, attempt.user, subject_id=previous["subject_id"], offering_ids=previous["offering_ids"])
    if old is not None and old == target_identity(attempt):
        return [SAME_JOURNAL]
    if old is not None and not confirmed:
        return [NEEDS_CONFIRMATION]
    status, _row = journal_sync.sync_final_attempt(attempt)
    if status == journal_sync.SKIP_WRITE_FAILED:
        return [status, FAILED] if old is not None else [status]
    if old is None:
        return [status]
    released = _release_old_cell(attempt, previous, old)
    return [status] if released is None else [status, released]


def move_results(exam, *, previous, confirmed, scope=None) -> MoveResult:
    """Bütün rəsmi final cəhdlərini hazırkı jurnala yaz, köhnə jurnalı sübut olunan yerdə təmizlə.

    ``scope`` — worker-də hər tələbənin öz qısa tranzaksiyası (``exams.tasks``). Bir tələbənin xətası (o tələbənin
    yazıları birlikdə geri qayıdır) qalanları dayandırmır."""
    scope = scope or nullcontext
    result = MoveResult()
    if not applies_to(exam) or not exam.subject_id or exam.organization_id is None:
        return result
    with scope():
        groups = _attempts_by_user(exam)
        grants = _retake_grants(exam)
    for attempts in groups:
        user_id = attempts[0].user_id
        try:
            with scope(), transaction.atomic():
                statuses = _move_student(
                    attempts, exam=exam, previous=previous, granted_at=grants.get(user_id), confirmed=confirmed
                )
        except Exception:  # noqa: BLE001 — sayılır, tarixçədə görünür
            logger.exception("final_journal_move: exam %s attempt %s failed", exam.pk, attempts[0].pk)
            statuses = [FAILED]
        result.counts.update(statuses)
        if {KEPT_MANUAL, KEPT_RETAKE, FAILED} & set(statuses):
            result.kept_students.append(user_id)
    if result.counts[NEEDS_CONFIRMATION]:
        logger.warning(
            "final_journal_move: exam %s — %s results stay in the old journal (no confirmed decision)",
            exam.pk,
            result.counts[NEEDS_CONFIRMATION],
        )
    return result


def result_notice(exam, decision) -> str:
    """Saxlama cavabında heyətə mesaj: köçürmə fonda gedir + toxunulmayacaq balların sayı (≤ 3 sorğu)."""
    if decision is None or not applies_to(exam):
        return ""
    scope = Q(enrollment__offering__subject_id=decision.old_subject_id) | Q(
        enrollment__offering_id__in=_keys(decision.old_link_ids)
    )
    entries = django_apps.get_model("registrar", "ExamScoreEntry").objects.filter(
        scope,
        organization_id=exam.organization_id,
        assessment="final",
        enrollment__student_id__in=_finished_attempts(exam).values("user_id"),
    )
    kept = set(entries.values_list("enrollment__student_id", flat=True)) | set(_retake_grants(exam))
    message = pgettext(
        _CTX, "Nəticələr yeni jurnala köçürülür — yekun saylar imtahan səhifəsindəki tarixçədə görünəcək."
    )
    if not kept:
        return message
    return "{} {}".format(
        message,
        pgettext(
            _CTX,
            "%(count)d tələbənin balı əl ilə yazılıb, düzəldilib, apellyasiya ilə dəyişib və ya 25%% imtahanına "
            "aiddir — ona avtomatik toxunulmaya bilər, köhnə jurnalda özünüz yoxlayın.",
        )
        % {"count": len(kept)},
    )


__all__ = [
    "CLEARED",
    "FAILED",
    "KEPT_MANUAL",
    "KEPT_RETAKE",
    "NEEDS_CONFIRMATION",
    "RESTORED",
    "SAME_JOURNAL",
    "MoveResult",
    "applies_to",
    "move_results",
    "moved_students",
    "previous_link",
    "result_notice",
]
