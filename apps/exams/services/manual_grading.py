"""Atomic manual grading for written/practical exam attempts."""

from decimal import ROUND_HALF_UP, Decimal

from django.db import transaction
from django.utils import timezone

from apps.exams.services.mixed_grading import is_auto_graded_answer, is_auto_text_answer, review_incomplete
from apps.exams.services.review_visibility import attempt_review_window_locked, closed_by_system


class ManualGradingWindowClosed(Exception):
    """The attempt became immutable before the grading transaction acquired its lock."""


class ManualGradingAttemptNotFinished(Exception):
    """Audit 2026-09-28 EX28-02: cəhd hələ bitməyib (draft / in_progress) — qiymətləndirilə bilməz.

    Əvvəl müəllim tələbə hələ yazarkən cəhdi yoxlaya bilirdi: qismən bal jurnala
    sinxronlaşır, 5 dəqiqəlik redaktə pəncərəsi bağlanandan sonra isə tələbənin
    tam cavabları üçün bal düzəldilə bilmirdi."""


def _ensure_gradeable(attempt, *, now):
    """Kilid altında: bitməmiş cəhd və bağlanmış redaktə pəncərəsi rədd olunur."""
    if not attempt.is_finished:
        raise ManualGradingAttemptNotFinished
    if attempt_review_window_locked(attempt, current_time=now):
        raise ManualGradingWindowClosed


def answer_max_points(answer):
    """Resolve the authoritative grading ceiling from the delivered snapshot."""
    snapshot = getattr(answer, "question_snapshot", None)
    points = snapshot.get("points") if isinstance(snapshot, dict) else None
    if points is None:
        points = getattr(answer.question, "points", 1)
    try:
        return max(1, int(points))
    except (TypeError, ValueError):
        return 1


def _bounded_integer_score(score, *, max_points):
    value = int(Decimal(str(score)).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    return min(max(0, value), max_points)


def _attempt_score_from_answers(attempt):
    scores = [score for score in attempt.answers.values_list("teacher_score", flat=True) if score is not None]
    return (sum(scores), True) if scores else (None, False)


def is_score_locked(answer, attempt, *, system_closed=None) -> bool:
    """Müəllim bu cavabın balını / rəyini dəyişə bilmirmi («Test + Yazılı»).

    Variantlı sualın balını yalnız açar verir. Sistemin bağladığı cəhddə isə yalnız «konkret cavab»lı sual
    düzəldilir: qalan yazılı suallar cavabsızdır (cavab olsaydı cəhd müəllimi gözləyərdi)."""
    if is_auto_graded_answer(answer, attempt.exam.exam_type):
        return True
    system_closed = closed_by_system(attempt) if system_closed is None else system_closed
    return system_closed and not is_auto_text_answer(answer)


def _settle_attempt(attempt, *, grader, total_score, checked, now):
    """Cavab balları yazıldıqdan sonra cəhdin xülasəsi.

    «Test + Yazılı»da məzmunlu cavab yoxlanmamış qalıbsa yoxlama AÇIQ qalır: qismən cəm nə tələbəyə, nə jurnala
    düşür, müəllim qalan cavabları istənilən vaxt yoxlayır. Sonuncu cavab yoxlananda cəhd adi yolla bağlanır."""
    if review_incomplete(attempt):
        attempt.teacher_score = None
        attempt.checked_by_teacher = False
        attempt.teacher_checked_at = None
        update_fields = ["teacher_score", "checked_by_teacher", "teacher_checked_at"]
        if attempt.graded_by_id is None and grader is not None:
            # Dövri tapşırıq müəllimin dəyişdiyi «konkret cavab» balını avtomatik balla əvəz etməsin.
            attempt.graded_by = grader
            update_fields.append("graded_by")
        attempt.save(update_fields=update_fields)
        return
    if closed_by_system(attempt):
        attempt.teacher_checked_at = None  # sistemin bağladığı cəhdə ilk düzəliş — 5 dəqiqə indidən sayılır
    _mark_attempt_graded(attempt, grader=grader, total_score=total_score, checked=checked, now=now)


def _mark_attempt_graded(attempt, *, grader, total_score, checked, now):
    attempt.teacher_score = total_score
    attempt.checked_by_teacher = checked
    update_fields = ["teacher_score", "checked_by_teacher"]
    if checked and not attempt.teacher_checked_at:
        attempt.teacher_checked_at = now
        update_fields.append("teacher_checked_at")
    if attempt.graded_by_id is None and grader is not None:
        attempt.graded_by = grader
        update_fields.append("graded_by")
    attempt.save(update_fields=update_fields)
    # Yazılı imtahan yoxlanıb bitəndə nəticəni elektron jurnala yaz (best-effort).
    # Aktor YOXLAYAN MÜƏLLİMdir — tələbə deyil (2026-08 auditi, G7). Yazılı / kodlaşdırma MIDTERM də buradan
    # jurnalın «Midterm» xanasına düşür (sahib 2026-10-24) — yalnız TAM yoxlanılıbsa (``grading_complete``).
    if checked:
        from apps.exams.services.journal_sync import schedule_journal_sync

        schedule_journal_sync(attempt, actor=grader)


def _answer_has_content(answer) -> bool:
    """Tələbə bu suala nəsə yazıb / yükləyib (boş cavab yoxlanmasa da 0 sayılır)."""
    from apps.exams.services.ai_grading import has_written_answer_content

    return has_written_answer_content(
        student_answer=answer.text_answer or "",
        answer_files=list(answer.files.all()),
        paint_image=getattr(answer, "paint_image", None),
    )


def grading_complete(attempt) -> bool:
    """Yazılı / kodlaşdırma cəhdi TAM yoxlanılıb — yekun bal məlumdur (sahib 2026-10-24, midterm → jurnal).

    * ``checked_by_teacher`` + ``teacher_score`` dolu olmalıdır;
    * heç bir cavabın sual-səviyyəli balı yoxdursa bal CƏHD səviyyəsindədir (kodlaşdırmanın test keyslərindən
      avtomatik balı, köhnə cəhd-səviyyəli yoxlama) — tamdır;
    * sual-səviyyəli bal varsa, məzmunlu (boş olmayan) HƏR cavab qiymətləndirilməlidir — qismən yoxlanmış
      cəhdin ``teacher_score``-u yalnız yoxlanmış sualların cəmidir və rəsmi jurnala yazılmamalıdır.
      Boş (cavabsız) sual yoxlanmasa da 0 sayılır (yoxlama xəritəsinin «Cavabsız» halı)."""
    if not getattr(attempt, "checked_by_teacher", False) or getattr(attempt, "teacher_score", None) is None:
        return False
    answers = list(attempt.answers.prefetch_related("files"))
    if not any(answer.teacher_score is not None for answer in answers):
        return True
    return all(answer.teacher_score is not None or not _answer_has_content(answer) for answer in answers)


def _log_score_changes(attempt, *, grader, events, request=None):
    """Bal dəyişikliklərini ``AuditLog``-a da yaz (``ExamGradeEvent`` qalır).

    2026-09-13 təhlükəsizlik auditi, F-11 (P3): imtahan cavabının müəllim balı
    yalnız ``ExamGradeEvent`` cədvəlinə düşürdü — audit ekranında görünmürdü.
    ``ExamGradeEvent`` sual-səviyyəli ledger olaraq QALIR (old/new/max_points);
    burada eyni dəyişiklik cəhd üzrə tək ``UPDATE`` qeydi kimi audit jurnalına
    əlavə olunur ki, «kim, nə vaxt, hansı balı» sualına audit səhifəsi cavab versin.
    """
    if not events:
        return
    from apps.audit.public import log_action
    from core.constants import AuditAction

    changes = {
        str(event.question_id) if event.question_id is not None else "attempt": {
            "old": event.old_score,
            "new": event.new_score,
            "max": event.max_points,
        }
        for event in events
    }
    log_action(
        action=AuditAction.UPDATE,
        user=grader,
        organization=attempt.exam.organization,
        obj=attempt,
        changes=changes,
        reason="exam_answer_score_change",
        request=request,
        resource_type="ExamAttempt",
        resource_id=str(attempt.pk),
        resource_repr=f"attempt<{attempt.pk}> exam<{attempt.exam_id}>",
    )


@transaction.atomic
def apply_single_answer_grade(*, answer_id, score, grader=None, feedback=None, current_time=None):
    """Grade one answer through the same lock/ledger invariant as the UI."""
    from apps.exams.models import ExamAnswer, ExamAttempt, ExamGradeEvent

    attempt_id = ExamAnswer.objects.only("attempt_id").get(pk=answer_id).attempt_id
    attempt = ExamAttempt.objects.select_for_update().get(pk=attempt_id)
    now = current_time or timezone.now()
    _ensure_gradeable(attempt, now=now)

    answer = ExamAnswer.objects.select_for_update().select_related("question").get(pk=answer_id)
    if is_score_locked(answer, attempt):
        return answer
    max_points = answer_max_points(answer)
    bounded_score = _bounded_integer_score(score, max_points=max_points)
    previous_score = answer.teacher_score
    previous_feedback = answer.teacher_feedback or ""
    next_feedback = previous_feedback if feedback is None else str(feedback)
    if bounded_score == previous_score and next_feedback == previous_feedback:
        return answer

    answer.teacher_score = bounded_score
    answer.teacher_feedback = next_feedback
    answer.save(update_fields=["teacher_score", "teacher_feedback", "updated_at"])
    if bounded_score != previous_score:
        event = ExamGradeEvent.objects.create(
            attempt=attempt,
            question=answer.question,
            grader=grader,
            old_score=previous_score,
            new_score=bounded_score,
            max_points=max_points,
        )
        _log_score_changes(attempt, grader=grader, events=[event])

    total_score, any_score = _attempt_score_from_answers(attempt)
    _settle_attempt(
        attempt,
        grader=grader,
        total_score=total_score,
        checked=any_score or next_feedback != previous_feedback,
        now=now,
    )
    return answer


@transaction.atomic
def apply_attempt_grade(*, attempt_id, score, feedback, grader, max_points=100, current_time=None):
    """Persist a legacy attempt-level manual grade without bypassing the ledger."""
    from apps.exams.models import ExamAttempt, ExamGradeEvent

    now = current_time or timezone.now()
    attempt = ExamAttempt.objects.select_for_update().get(pk=attempt_id)
    _ensure_gradeable(attempt, now=now)

    bounded_score = None if score is None else _bounded_integer_score(score, max_points=max_points)
    feedback = (feedback or "").strip()
    previous_score = attempt.teacher_score
    previous_feedback = attempt.teacher_feedback or ""
    if bounded_score == previous_score and feedback == previous_feedback:
        return attempt, False

    if bounded_score != previous_score:
        event = ExamGradeEvent.objects.create(
            attempt=attempt,
            question=None,
            grader=grader,
            old_score=previous_score,
            new_score=bounded_score,
            max_points=max_points,
        )
        _log_score_changes(attempt, grader=grader, events=[event])

    attempt.teacher_feedback = feedback
    _mark_attempt_graded(
        attempt,
        grader=grader,
        total_score=bounded_score,
        checked=bounded_score is not None,
        now=now,
    )
    if feedback != previous_feedback:
        attempt.save(update_fields=["teacher_feedback"])
    return attempt, True


@transaction.atomic
def apply_manual_grading(*, attempt_id, grader, payload, current_time=None):
    """Persist answer grades, their ledger rows and attempt summary atomically.

    The attempt lock serializes concurrent reviewers. Answer rows are locked too,
    so every ledger event observes the score committed by the preceding request.
    A no-op payload does not claim original-grader ownership or start the review
    edit window.
    """
    from apps.exams.models import ExamAnswer, ExamAttempt, ExamGradeEvent

    now = current_time or timezone.now()
    attempt = ExamAttempt.objects.select_for_update().get(pk=attempt_id)
    _ensure_gradeable(attempt, now=now)

    system_closed = closed_by_system(attempt)
    answers = list(attempt.answers.select_for_update().select_related("question").order_by("id"))
    grade_events = []
    changed_answers = []
    grading_changed = False
    total_score = 0
    any_score = False

    for answer in answers:
        question = answer.question
        score_key = f"score_{question.id}"
        feedback_key = f"feedback_{question.id}"
        max_points = answer_max_points(answer)
        previous_score = answer.teacher_score
        previous_feedback = answer.teacher_feedback or ""

        # «Test + Yazılı»: kilidli sualın (variantlı …) POST-dakı dəyəri nəzərə alınmır.
        locked = is_score_locked(answer, attempt, system_closed=system_closed)
        if score_key not in payload or locked:
            score = previous_score
        else:
            score_raw = (payload.get(score_key) or "").strip()
            if score_raw == "":
                score = None
            else:
                try:
                    score = int(score_raw)
                except ValueError:
                    score = 0
                score = min(max(0, score), max_points)

        feedback = previous_feedback
        if feedback_key in payload and not locked:
            feedback = (payload.get(feedback_key) or "").strip()

        if score is not None:
            total_score += score
            any_score = True

        if score == previous_score and feedback == previous_feedback:
            continue

        grading_changed = True
        answer.teacher_score = score
        answer.teacher_feedback = feedback
        changed_answers.append(answer)

        if score != previous_score:
            grade_events.append(
                ExamGradeEvent(
                    attempt=attempt,
                    question=question,
                    grader=grader,
                    old_score=previous_score,
                    new_score=score,
                    max_points=max_points,
                )
            )

    if changed_answers:
        # Sual başına UPDATE əvəzinə TƏK toplu UPDATE (20 suallıq yoxlama: 20 → 1 sorğu).
        # ``updated_at`` auto_now-dur — bulk_update onu özü qoymur, ona görə burada
        # (``save()``-in etdiyi kimi real yazı anı ilə) təyin olunur.
        stamp = timezone.now()
        for answer in changed_answers:
            answer.updated_at = stamp
        ExamAnswer.objects.bulk_update(changed_answers, ["teacher_score", "teacher_feedback", "updated_at"])

    if grade_events:
        ExamGradeEvent.objects.bulk_create(grade_events)
        _log_score_changes(attempt, grader=grader, events=grade_events)

    if grading_changed:
        # 2026-08 auditi (G8): əsas müəllim yoxlama UI-ı cəhdin xülasəsini
        # ƏL İLƏ yazırdı və `_mark_attempt_graded`-i keçirdi → verilən bal
        # jurnala heç vaxt sync olmurdu. İndi eyni ortaq yoldan keçir.
        _settle_attempt(
            attempt,
            grader=grader,
            total_score=total_score if any_score else None,
            checked=True,
            now=now,
        )

    return attempt, grading_changed


__all__ = [
    "ManualGradingAttemptNotFinished",
    "ManualGradingWindowClosed",
    "answer_max_points",
    "apply_attempt_grade",
    "apply_manual_grading",
    "apply_single_answer_grade",
    "grading_complete",
    "is_score_locked",
]
