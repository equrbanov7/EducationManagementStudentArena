"""Sual növü qaydası — «Test + Yazılı» imtahan (sahib 2026-12-20) üçün TƏK mənbə.

İmtahanın formatı (``Exam.exam_type``) əvvəl sualın növünü də təyin edirdi: «test»də hər sual variantlıdır,
«written»də hər sual sərbəst mətndir. «mixed» imtahanda isə növ SUALIN özündədir (``ExamQuestion.answer_mode``):

* ``single`` / ``multiple`` → variantlı sual, təhvildə avtomatik qiymətlənir;
* ``written`` → yazılı sual. ``auto_grade_text`` açıqdırsa ``correct_answer`` ilə tutuşdurulub avtomatik
  qiymətlənir («konkret cavab»), bağlıdırsa müəllim yoxlayır.

Köhnə formatların davranışı dəyişmir: «written»/«coding» suallarında ``answer_mode`` məcburi «single» yazılır,
ona görə bu modul əvvəl formata, yalnız «mixed»də ``answer_mode``-a baxır.
"""

from __future__ import annotations

MIXED_EXAM_TYPE = "mixed"
ANSWER_MODE_WRITTEN = "written"
CHOICE_ANSWER_MODES = ("single", "multiple")


def exam_has_choice_questions(exam_type) -> bool:
    """Bu formatda variantlı sual ola bilərmi (variant/seçim sorğuları lazımdır)."""
    return exam_type in ("test", MIXED_EXAM_TYPE)


def exam_has_written_questions(exam_type) -> bool:
    """Bu formatda sərbəst mətnli cavab ola bilərmi (fayl/rəsm/müəllim yoxlaması)."""
    return exam_type in ("written", MIXED_EXAM_TYPE)


def is_choice_mode(exam_type, answer_mode) -> bool:
    return exam_has_choice_questions(exam_type) and answer_mode in CHOICE_ANSWER_MODES


def is_choice_question(question, exam_type) -> bool:
    """Sual bu imtahanda VARİANTLI sualdırmı."""
    return is_choice_mode(exam_type, getattr(question, "answer_mode", ""))


def delivered_answer_mode(answer) -> str:
    """Cavabın ÇATDIRILMA anındakı rejimi (snapshot; köhnə cavabda canlı sual)."""
    snapshot = getattr(answer, "question_snapshot", None)
    mode = snapshot.get("answer_mode") if isinstance(snapshot, dict) else None
    return mode or getattr(answer.question, "answer_mode", "") or ""


def is_choice_answer(answer, exam_type) -> bool:
    """Tələbəyə çatdırılmış cavab variantlı sualındırmı — sonrakı redaktə keçmiş cəhdin növünü dəyişmir."""
    return is_choice_mode(exam_type, delivered_answer_mode(answer))


__all__ = [
    "ANSWER_MODE_WRITTEN",
    "CHOICE_ANSWER_MODES",
    "MIXED_EXAM_TYPE",
    "delivered_answer_mode",
    "exam_has_choice_questions",
    "exam_has_written_questions",
    "is_choice_answer",
    "is_choice_mode",
    "is_choice_question",
]
