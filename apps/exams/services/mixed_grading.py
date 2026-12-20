"""«Test + Yazılı» imtahanın avtomatik hissəsi (sahib 2026-12-20).

Təhvildə (``ExamAttempt.mark_finished``) avtomatik yoxlanıla bilən HƏR cavaba ``ExamAnswer.teacher_score`` yazılır:

* variantlı sual — test imtahanının EYNİ açar qaydası (``answer_scoring_keys``: snapshot + dondurulmuş seçim);
* «konkret cavab»lı yazılı sual — ``correct_answer``-in hər sətri qəbul olunan variantdır, müqayisə
  ``normalize_text_answer`` ilədir (böyük/kiçik hərf, artıq boşluq, sondakı nöqtə, onluq vergül fərq etmir).

Bundan sonra cəhd adi yazılı imtahandır: müəllim qalan yazılı sualları yoxlayır, cəm ``teacher_score``, faiz,
jurnal, apellyasiya və statistika mövcud yazılı yolu ilə gedir. Müəllim yoxlaması lazım olan cavab qalmayıbsa
cəhd dərhal «yoxlanılıb» bağlanır (``close_if_fully_graded``).

Yoxlama anındakı redaktə keçmişi dəyişmir: açar və «konkret cavab» bayrağı çatdırılma snapshot-undandır.
"""

from __future__ import annotations

import re
import unicodedata

from django.utils import timezone

from apps.exams.domain.question_kinds import MIXED_EXAM_TYPE, is_choice_answer

_SPACES = re.compile(r"\s+")
_DECIMAL_COMMA = re.compile(r"(?<=\d),(?=\d)")
_EDGE_PUNCTUATION = " \t.,;:!?\"'«»“”„"
#: Azərbaycan hərfləri: «I» kiçildiləndə «ı», «İ» isə «i» olur — adi ``lower()`` onları qarışdırır.
_AZ_LOWER = str.maketrans({"I": "ı", "İ": "i"})


def is_mixed_exam(exam) -> bool:
    return getattr(exam, "exam_type", None) == MIXED_EXAM_TYPE


def normalize_text_answer(value) -> str:
    """Qısa cavabın müqayisə forması."""
    text = unicodedata.normalize("NFC", str(value or "")).translate(_AZ_LOWER).lower()
    text = _SPACES.sub(" ", text).strip(_EDGE_PUNCTUATION)
    return _DECIMAL_COMMA.sub(".", text)


def accepted_text_answers(raw) -> set:
    """``correct_answer``-in hər dolu sətri — bir qəbul olunan cavab."""
    return {normalized for line in str(raw or "").splitlines() if (normalized := normalize_text_answer(line))}


def _latin_i(text: str) -> str:
    return text.replace("ı", "i")


def text_answer_matches(answer_text, raw_correct) -> bool:
    """Tələbənin cavabı qəbul olunan variantlardan biridirmi.

    «ı»/«i» fərqi sayılmır: ingilis klaviaturasında yazılan «INSERT» ilə «insert» eyni cavabdır.
    """
    given = normalize_text_answer(answer_text)
    if not given:
        return False
    return _latin_i(given) in {_latin_i(option) for option in accepted_text_answers(raw_correct)}


def _auto_text_key(answer):
    """Avtomatik yoxlanılan yazılı cavabın açarı və ya ``None`` (müəllim yoxlayır)."""
    snapshot = getattr(answer, "question_snapshot", None)
    if isinstance(snapshot, dict) and "auto_grade_text" in snapshot:
        enabled, key = snapshot.get("auto_grade_text"), snapshot.get("correct_answer", "")
    else:
        enabled, key = answer.question.auto_grade_text, answer.question.correct_answer
    return key if enabled and accepted_text_answers(key) else None


def is_auto_text_answer(answer) -> bool:
    """«Konkret cavab»lı yazılı sual — balı sistem təklif edir, yoxlayan müəllim dəyişə bilər."""
    return not is_choice_answer(answer, MIXED_EXAM_TYPE) and _auto_text_key(answer) is not None


def delivered_max_by_attempt(attempt_ids) -> dict:
    """``{cəhd: çatdırılan sualların maksimum bal cəmi}`` — snapshot balları, tək sorğu.

    Təsadüfi seçimdə bankın cəmi tələbənin maksimumu deyil (40 sualdan 20-si düşür)."""
    from apps.exams.models import ExamAnswer

    totals: dict = {}
    rows = ExamAnswer.objects.filter(attempt_id__in=list(attempt_ids)).values_list(
        "attempt_id", "question_snapshot__points", "question__points"
    )
    for attempt_id, delivered, current in rows:
        points = current if delivered is None else delivered
        try:
            points = max(1, int(points))
        except (TypeError, ValueError):
            points = 1
        totals[attempt_id] = totals.get(attempt_id, 0) + points
    return totals


def is_auto_graded_answer(answer, exam_type) -> bool:
    """Bu cavabın balını sistem verir (müəllim yoxlama ekranında dəyişmir: variantlı sual)."""
    return exam_type == MIXED_EXAM_TYPE and is_choice_answer(answer, exam_type)


def _choice_verdict(answer):
    """``True`` düz · ``False`` səhv · ``None`` cavabsız."""
    from apps.exams.services.result_calculation import answer_scoring_keys

    _points, correct_ids, selected_ids = answer_scoring_keys(answer)
    if not selected_ids:
        return None
    return bool(correct_ids) and selected_ids == correct_ids


def mixed_answer_verdicts(answers) -> dict:
    """Nəticə səhifəsi üçün variantlı sualların düz/səhv/cavabsız vəziyyəti (yazılı suallar daxil deyil)."""
    names = {True: "correct", False: "wrong", None: "unanswered"}
    return {
        answer.question_id: names[_choice_verdict(answer)]
        for answer in answers
        if is_choice_answer(answer, MIXED_EXAM_TYPE)
    }


def _load_answers(attempt):
    return list(
        attempt.answers.select_related("question")
        .prefetch_related("question__options", "selected_options", "files")
        .order_by("id")
    )


def _answered_only_by_attachment(answer) -> bool:
    """Mətn yazılmayıb, amma fayl / rəsm var — sistem onu oxuya bilmir, balı müəllim verir."""
    return not normalize_text_answer(answer.text_answer) and (bool(answer.paint_image) or bool(answer.files.all()))


def grade_automatic_answers(attempt) -> None:
    """Avtomatik yoxlanılan cavabların balını yaz və cəhdin sayğaclarını yenilə (idempotent).

    Müəllimin artıq dəyişdiyi «konkret cavab» balına toxunulmur (``graded_by`` dolu cəhd). «Konkret cavab»lı suala
    yalnız fayl / rəsmlə cavab verilibsə bal yazılmır (``None``) — cəhd müəllimi gözləyir."""
    from apps.exams.models import ExamAnswer
    from apps.exams.services.manual_grading import answer_max_points

    correct = wrong = 0
    changed = []
    for answer in _load_answers(attempt):
        if is_choice_answer(answer, MIXED_EXAM_TYPE):
            verdict = _choice_verdict(answer)
            correct += verdict is True
            wrong += verdict is False
        else:
            key = _auto_text_key(answer)
            if key is None or attempt.graded_by_id is not None:
                continue
            verdict = text_answer_matches(answer.text_answer, key)
        score = answer_max_points(answer) if verdict else 0
        if not verdict and not is_choice_answer(answer, MIXED_EXAM_TYPE) and _answered_only_by_attachment(answer):
            score = None
        if answer.teacher_score != score or answer.is_correct != bool(verdict):
            answer.teacher_score = score
            answer.is_correct = bool(verdict)
            changed.append(answer)
    if changed:
        stamp = timezone.now()
        for answer in changed:
            answer.updated_at = stamp
        ExamAnswer.objects.bulk_update(changed, ["teacher_score", "is_correct", "updated_at"])
    if (attempt.correct_count, attempt.wrong_count) != (correct, wrong):
        attempt.correct_count, attempt.wrong_count = correct, wrong
        attempt.save(update_fields=["correct_count", "wrong_count"])


def close_if_fully_graded(attempt, *, now=None) -> bool:
    """Müəllimin yoxlayacağı cavab qalmayıbsa cəhdi «yoxlanılıb» bağla.

    Vaxta görə bitmiş cəhdə oflayn cavablar hələ gələ bilərsə gözlənilir — dövri tapşırıq sonra bağlayır."""
    from apps.exams.services.empty_attempt_review import (
        _close_review,
        offline_answers_may_arrive,
        ungraded_answer_count,
    )

    now = now or timezone.now()
    if not attempt.is_finished or attempt.checked_by_teacher:
        return False
    if offline_answers_may_arrive(attempt, now=now) or ungraded_answer_count(attempt):
        return False
    _close_review(attempt, grader=None, now=now, checked_at=attempt.finished_at or now)
    return True


def review_incomplete(attempt) -> bool:
    """«Test + Yazılı» cəhddə müəllimin yoxlayacağı cavab qalıbmı (başqa formatda həmişə ``False``).

    Variantlı və «konkret cavab»lı suallarda bal təhvildən var — «bal yazılıb» cəhdin yoxlandığını demir."""
    if not is_mixed_exam(attempt.exam):
        return False
    from apps.exams.services.empty_attempt_review import ungraded_answer_count

    return ungraded_answer_count(attempt) > 0


def finalize_mixed_attempt(attempt) -> None:
    """Təhvil nöqtəsi: avtomatik ballar + (mümkündürsə) yoxlamanın bağlanması. Başqa formatda heç nə etmir."""
    if not is_mixed_exam(attempt.exam):
        return
    grade_automatic_answers(attempt)
    close_if_fully_graded(attempt)


__all__ = [
    "accepted_text_answers",
    "close_if_fully_graded",
    "delivered_max_by_attempt",
    "finalize_mixed_attempt",
    "grade_automatic_answers",
    "is_auto_graded_answer",
    "is_auto_text_answer",
    "is_mixed_exam",
    "mixed_answer_verdicts",
    "normalize_text_answer",
    "review_incomplete",
    "text_answer_matches",
]
