"""Tələbənin imtahanda gördüyü sual nömrəsi (QA 2026-12-19, F/B5).

Sual sırası hər tələbə üçün qarışdırılır və ExamAnswer yaradılanda sabitlənir (``randomizer``): tələbənin ekranında
N-ci sual = cəhdin cavabları ``id`` sırası ilə N-cisi (apellyasiya formu da belə nömrələyir). ``question.order`` isə
müəllimin bankdakı sırasıdır — tələbəyə gedən mesajda onu yazmaq «3-cü sual» deyib başqa sualı göstərirdi.
"""


def student_question_no(attempt_id, question_id, fallback=None):
    from apps.exams.models import ExamAnswer

    answer_id = (
        ExamAnswer.objects.filter(attempt_id=attempt_id, question_id=question_id).values_list("id", flat=True).first()
    )
    if answer_id is None:
        return fallback if fallback is not None else question_id
    return ExamAnswer.objects.filter(attempt_id=attempt_id, id__lte=answer_id).count()


__all__ = ["student_question_no"]
