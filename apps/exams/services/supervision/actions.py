"""supervision paketi — actions."""

from datetime import timedelta

from django.db import transaction
from django.db.models import DateTimeField, ExpressionWrapper, F
from django.utils import timezone

from apps.exams.domain.attempt_deadline import MANUAL_PAUSE_MAX_SECONDS
from apps.exams.features import exam_supervision_enabled, supervision_disabled_message
from apps.exams.models import ExamAttempt, SupervisionIncident

from ._shared import (
    _notify_student_via_ws,
    get_supervision_config,
)

#: Bərpa/kilid qərarının oxuduğu sahələr — sətir kilidi altında TƏZƏDƏN oxunur.
_LOCKED_STATE_FIELDS = (
    "status",
    "finished_at",
    "started_at",
    "supervision_status",
    "supervision_manual_lock",
    "supervision_extra_chances",
    "supervision_violation_count",
    "supervision_locked_at",
    "supervision_resumed_at",
    "extra_time_seconds",
)

#: Müəllimin əl ilə pauzasının incident işarəsi (pauzanın başlama anı buradan oxunur).
_MANUAL_PAUSE_ACTION = "teacher_temporary_lock"


def _notify_after_commit(attempt_id, payload):
    """WS xəbəri yalnız COMMIT-dən sonra (2026-11-20).

    Prod-da ``ATOMIC_REQUESTS`` açıqdır: «resumed»/«locked» xəbəri tranzaksiya bağlanmamış gedirdi —
    tələbə səhifəsi status sorğusunda hələ KÖHNƏ vəziyyəti görüb kilid ekranını yenidən aça, autosave
    isə 423 ala bilirdi. Tranzaksiyadan kənarda ``on_commit`` dərhal icra olunur.
    """
    transaction.on_commit(lambda: _notify_student_via_ws(attempt_id, payload))


def _manual_pause_seconds(attempt, now):
    """Son əl ilə pauzanın davam etdiyi saniyə (tavanla); pauza qeydi yoxdursa 0."""
    paused_at = (
        SupervisionIncident.objects.filter(attempt_id=attempt.pk, teacher_action=_MANUAL_PAUSE_ACTION)
        .order_by("-timestamp", "-id")
        .values_list("timestamp", flat=True)
        .first()
    )
    if paused_at is None:
        return 0
    return max(0, min(int((now - paused_at).total_seconds()), MANUAL_PAUSE_MAX_SECONDS))


def _lock_fresh_state(attempt):
    """Cəhd sətrini ``FOR UPDATE`` ilə kilidləyir və vəziyyət sahələrini bazadan təzələyir.

    2026-11-06 (review): yaddaşdakı köhnə obyektlə qərar verilirdi — arada sweep/tələbə cəhdi təhvil
    veribsə «Bərpa et» onu ``in_progress``-ə qaytara, iki paralel bərpa isə iki ``SupervisionIncident``
    yarada bilərdi. Çağıran ``transaction.atomic()`` daxilindədir.
    """
    row = ExamAttempt.objects.select_for_update().filter(pk=attempt.pk).values(*_LOCKED_STATE_FIELDS).first()
    if row is None:
        raise ValueError("Attempt no longer exists.")
    for field, value in row.items():
        setattr(attempt, field, value)


def teacher_resume_attempt(attempt, teacher, grant_extra_chance=False):
    """
    Teacher resumes a locked/removed attempt.

    Returns True on success, raises ValueError on invalid state. The decision is taken on the row
    re-read under ``SELECT … FOR UPDATE`` (a finished attempt is never revived, a double resume is
    refused instead of logging a second incident).
    """
    if not exam_supervision_enabled():
        raise ValueError(supervision_disabled_message())
    with transaction.atomic():
        _lock_fresh_state(attempt)
        result = _resume_locked(attempt, teacher, grant_extra_chance=grant_extra_chance)
    # Vaxtı bitmiş cəhdin bağlanması (``expired``) tranzaksiya ilə BİRLİKDƏ yazılmalıdır — xəta atomic
    # blokun içində qaldırılsaydı geri alınardı və cəhd «in_progress» qalardı.
    if result is _TIME_EXPIRED:
        raise ValueError("Attempt time limit has expired and cannot be resumed.")
    return result


_TIME_EXPIRED = object()


def _resume_locked(attempt, teacher, *, grant_extra_chance):
    if attempt.supervision_status not in ("locked", "removed", "warned"):
        raise ValueError("Attempt is not in a locked/removed/warned state.")

    if attempt.is_finished:
        raise ValueError("Attempt is already finished and cannot be resumed.")

    # A manual teacher pause ("Müvəqqəti blokla") is the teacher's own decision,
    # not a student violation, so it is ALWAYS resumable — independent of the
    # exam clock, the recovery_policy, or even whether a supervision config is
    # still attached.  The teacher froze the screen, the teacher unfreezes it.
    is_manual_lock = bool(attempt.supervision_manual_lock)
    config = get_supervision_config(attempt.exam)

    if not is_manual_lock:
        # Auto-lock path: the exam clock still governs, and the recovery policy
        # decides whether a violation-locked attempt may be resumed at all.
        if attempt.expire_if_time_limit_reached():
            return _TIME_EXPIRED

        if config is None:
            raise ValueError("No active supervision config for this exam.")

        if config.recovery_policy == "no_second_chance":
            raise ValueError("Recovery policy does not allow resumption.")

        if config.recovery_policy == "one_extra_chance" and attempt.supervision_extra_chances >= 1:
            raise ValueError("Student has already used their extra chance.")

    old_status = attempt.supervision_status
    now = timezone.now()
    attempt.supervision_status = "resumed"
    attempt.supervision_resumed_at = now
    # 2026-11-20 (sahib: «dayandırdığım tələbəni bərpa edəndə olmur»): müəllimin pauzası tələbənin vaxtını
    # yeməməlidir — pauza müddəti fərdi əlavə vaxt kimi qaytarılır (deadline-ın tək mənbəyi, taymer WS/status
    # ilə yenilənir). Pauza deadline-dan sonra bitibsə də tələbə dayandırıldığı andakı qalan vaxtı alır.
    paused_seconds = _manual_pause_seconds(attempt, now) if is_manual_lock else 0
    if paused_seconds:
        attempt.extra_time_seconds = int(attempt.extra_time_seconds or 0) + paused_seconds
    # Teacher acted → stop any lock countdown and clear the manual-pause flag so
    # the sweep can no longer auto-finish this attempt and a later auto-lock is
    # handled on its own terms.
    attempt.supervision_locked_at = None
    attempt.supervision_manual_lock = False

    # Granting an extra chance only makes sense for an auto-lock (a real
    # violation).  For a manual pause we keep the violation count untouched —
    # the teacher simply lets the student carry on.
    if grant_extra_chance and not is_manual_lock:
        attempt.supervision_extra_chances += 1
        # 2026-11-20: sayğac limitdən YUXARI ola bilirdi (kilid altında da sayılırdı) — «-1»dən sonra da
        # limitdə qalır, növbəti hərəkət dərhal yenidən kilidləyirdi. Əvvəl limitə endir, sonra bir vahid.
        max_violations = config.get_max_total_violations() if config else attempt.supervision_violation_count
        current = min(attempt.supervision_violation_count, max_violations)
        attempt.supervision_violation_count = max(0, current - 1)

    attempt.status = "in_progress"
    attempt.save(
        update_fields=[
            "supervision_status",
            "supervision_resumed_at",
            "supervision_locked_at",
            "supervision_manual_lock",
            "supervision_extra_chances",
            "supervision_violation_count",
            "extra_time_seconds",
            "status",
        ]
    )
    # Final imtahan mərkəzində müvəqqəti dayandırma üçün saxlanmış cari səbəb
    # bərpadan sonra artıq aktiv müdaxilə deyil. Hadisənin özü incident tarixçəsində
    # qalır, tələbəyə göstərilən cari status isə təmizlənir.
    attempt.final_tickets.filter(removal_action="suspended").update(
        removal_action="",
        removal_reason="",
        removed_at=None,
        removed_by=None,
    )

    action_type = "teacher_granted_chance" if grant_extra_chance else "teacher_resumed"
    SupervisionIncident.objects.create(
        organization=attempt.exam.organization,
        exam=attempt.exam,
        attempt=attempt,
        student=attempt.user,
        event_type=action_type,
        severity="info",
        metadata={
            "teacher_id": teacher.id,
            "teacher_username": teacher.username,
            "previous_status": old_status,
            "extra_chance_granted": grant_extra_chance,
            "paused_seconds_credited": paused_seconds,
        },
        violation_count_at_time=attempt.supervision_violation_count,
        teacher_action=action_type,
    )

    _notify_after_commit(
        attempt.id,
        {
            "action": "resumed",
            "supervision_status": "resumed",
            "violation_count": attempt.supervision_violation_count,
            "max_violations": config.get_max_total_violations() if config else 3,
            # Taymer bərpa anında pauza vaxtını alır (cəm; brauzer yalnız artımı əlavə edir).
            "extra_time_seconds": int(attempt.extra_time_seconds or 0),
        },
    )

    return True


def teacher_lock_attempt(attempt, teacher, reason=""):
    """
    Teacher temporarily locks an attempt.

    The student's screen is locked (frozen) but the exam is NOT submitted.
    The teacher can later resume or permanently remove the student.

    Returns True on success, raises ValueError on invalid state.
    """
    if not exam_supervision_enabled():
        raise ValueError(supervision_disabled_message())
    with transaction.atomic():
        _lock_fresh_state(attempt)
        return _pause_locked(attempt, teacher, reason=reason)


def _pause_locked(attempt, teacher, *, reason):
    if attempt.is_finished:
        raise ValueError("Attempt is already finished.")

    if attempt.supervision_status == "locked":
        raise ValueError("Attempt is already locked.")

    display_reason = (reason or "").strip()[:1000]
    old_status = attempt.supervision_status
    attempt.supervision_status = "locked"
    # Mark this as a *manual* teacher pause. Unlike an auto-lock we deliberately
    # do NOT set ``supervision_locked_at`` so the resume-window sweep can never
    # auto-finish a teacher-paused attempt — the teacher controls when it ends.
    attempt.supervision_manual_lock = True
    attempt.supervision_locked_at = None
    attempt.save(update_fields=["supervision_status", "supervision_manual_lock", "supervision_locked_at"])

    SupervisionIncident.objects.create(
        organization=attempt.exam.organization,
        exam=attempt.exam,
        attempt=attempt,
        student=attempt.user,
        event_type="auto_locked",
        severity="high",
        metadata={
            "teacher_id": teacher.id,
            "teacher_username": teacher.username,
            "previous_status": old_status,
            "reason": "teacher_temporary_lock",
            "display_reason": display_reason,
        },
        violation_count_at_time=attempt.supervision_violation_count,
        teacher_action=_MANUAL_PAUSE_ACTION,
    )

    _notify_after_commit(
        attempt.id,
        {
            "action": "locked",
            "supervision_status": "locked",
            "reason": display_reason,
            "reason_code": "teacher_temporary_lock",
            "manual": True,
        },
    )

    return True


def teacher_stop_attempt(attempt, teacher, reason="", action="removed"):
    """
    Teacher force-stops a supervised attempt, submitting it immediately.

    Returns True on success, raises ValueError on invalid state.
    """
    if not exam_supervision_enabled():
        raise ValueError(supervision_disabled_message())

    if attempt.is_finished:
        raise ValueError("Attempt is already finished.")

    display_reason = (reason or "").strip()[:1000]
    old_status = attempt.supervision_status
    attempt.supervision_status = "removed"
    attempt.mark_finished(status="submitted", extra_update_fields=["supervision_status"])

    SupervisionIncident.objects.create(
        organization=attempt.exam.organization,
        exam=attempt.exam,
        attempt=attempt,
        student=attempt.user,
        event_type="auto_submitted",
        severity="critical",
        metadata={
            "teacher_id": teacher.id,
            "teacher_username": teacher.username,
            "previous_status": old_status,
            "reason": "teacher_force_stopped",
            "display_reason": display_reason,
            "intervention_action": action,
        },
        violation_count_at_time=attempt.supervision_violation_count,
        teacher_action="teacher_force_stopped",
    )

    _notify_student_via_ws(
        attempt.id,
        {
            "action": "stopped",
            "supervision_status": "removed",
            "is_finished": True,
            "reason": display_reason,
            "reason_code": "teacher_force_stopped",
            "intervention_action": action,
        },
    )

    if action == "removed":  # texniki dayandırma cəza deyil
        from .zero_result import notify_zero_result

        notify_zero_result(attempt, display_reason)

    # Qovulan tələbə → elektron jurnalda avtomatik F (0 bal). Körpü yuxarıdakı
    # ``mark_finished`` çağırışında planlanır (supervision_status ondan ƏVVƏL
    # "removed" olduğu üçün 0 bal yazılır).

    return True


def mark_student_returned(attempt):
    """
    Called when a student actually re-enters a supervised attempt after a
    teacher resume.  Clears the transient "resumed" state back to "active".

    No-op if the attempt is finished or not in the "resumed" state.
    """
    if attempt.is_finished or attempt.supervision_status != "resumed":
        return False

    attempt.supervision_status = "active"
    attempt.supervision_resumed_at = None
    attempt.save(update_fields=["supervision_status", "supervision_resumed_at"])
    return True


def sweep_expired_resume_windows(queryset=None, *, scope=None):
    """
    Finish any LOCKED attempts whose teacher-resume window has elapsed without
    the teacher resuming.  The attempt is submitted with the student's current
    answers.  Safe to call from the periodic Celery task and from lazy monitor
    reads.  Returns the number of attempts auto-finished.

    Tenant isolation: callers pass an org-scoped queryset; the unscoped
    default is only intended for the global periodic sweep, and each finished
    attempt records an incident under its own ``exam.organization``.

    2026-09-13 infra auditi P2-6 / P3-14: ``sweep_overdue_attempts`` ilə eyni
    qoruma — hər cəhd öz tranzaksiyasında ``select_for_update(skip_locked)``
    altında yenidən oxunur (tələbənin/müəllimin paralel yazısı üstündən
    yazılmır, ``SupervisionIncident`` ikiqat yaranmır); qlobal icra 55 s
    overlap kilidi ilə. Bax ``apps/exams/services/sweep_guard.py``.
    """
    if not exam_supervision_enabled():
        return 0

    from apps.exams.services.sweep_guard import finish_attempts_under_row_lock, sweep_overlap_lock, sweep_time_budget

    now = timezone.now()

    def _narrow(qs):
        # Fon işi tutumu 2026-10-07: əvvəl HƏR kilidli cəhd (pəncərəsi hələ bitməyən, əl ilə
        # pauza, konfiqi söndürülmüş) dəqiqədə bir `FOR UPDATE` ilə kilidlənib Python-da rədd
        # edilirdi (200 kilidli cəhd → dəqiqədə ~1 000 sorğu + tələbə autosave-i ilə kilid
        # yarışı). İndi `supervision_resume_deadline`-ın SQL ekvivalenti ön-filtrdir; dəqiq
        # qərar yenə kilid altında `expire_if_resume_window_expired` ilədir (üst çoxluq).
        return (
            qs.filter(
                supervision_status="locked",
                supervision_locked_at__isnull=False,
                supervision_manual_lock=False,
                exam__supervision_config__enabled=True,
                exam__supervision_config__resume_window_seconds__gt=0,
            )
            .exclude(status__in=["submitted", "expired"])
            .alias(
                _resume_deadline=ExpressionWrapper(
                    F("supervision_locked_at")
                    + F("exam__supervision_config__resume_window_seconds") * timedelta(seconds=1),
                    output_field=DateTimeField(),
                )
            )
            .filter(_resume_deadline__lte=now)
        )

    def _run(qs, time_budget=None):
        return finish_attempts_under_row_lock(
            qs,
            narrow=_narrow,
            select_related=("exam", "exam__organization", "exam__supervision_config", "user"),
            action=lambda attempt: attempt.expire_if_resume_window_expired(),
            # Audit 2026-09-28 EX28-05: hər cəhd öz tranzaksiyasında (qlobal kilid yoxdur).
            scope=scope,
            time_budget=time_budget,
        )

    if queryset is not None:
        return _run(queryset)

    with sweep_overlap_lock("expired_resume_windows") as acquired:
        if not acquired:
            return 0
        return _run(ExamAttempt.objects.all(), time_budget=sweep_time_budget())
