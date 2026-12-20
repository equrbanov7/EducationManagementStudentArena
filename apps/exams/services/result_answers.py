"""Load only the answer data needed to score a page of attempts."""

from django.db.models import Prefetch, prefetch_related_objects

from apps.exams.models import ExamAnswer


def prefetch_result_options(answers, *, for_display=False):
    """Read live options only for answers whose delivered snapshot cannot supply them."""
    legacy_selections = []
    live_questions = []
    for answer in answers:
        if answer.selected_option_ids_snapshot is None:
            legacy_selections.append(answer)
        snapshot = answer.question_snapshot
        if not isinstance(snapshot, dict) or not snapshot.get("options") or (for_display and snapshot.get("v") != 2):
            live_questions.append(answer.question)
    prefetch_related_objects(legacy_selections, "selected_options")
    prefetch_related_objects(live_questions, "options")


def prefetch_score_answers(attempts):
    answers = ExamAnswer.objects.select_related("question").only(
        "attempt_id", "question__points", "question_snapshot", "selected_option_ids_snapshot"
    )
    prefetch_related_objects(attempts, Prefetch("answers", queryset=answers))
    prefetch_result_options(
        answer for attempt in attempts if attempt.exam.exam_type == "test" for answer in attempt.answers.all()
    )


def test_answer_verdicts(answers, selected_ids_by_qid):
    """Test sualları üzrə düz/səhv/cavabsız — ``calculate_test_attempt_result`` ilə eyni (dondurulmuş) mənbədən.

    EXAM-INTEGRITY-001: snapshot varsa düzgünlük ondan götürülür; yoxdursa canlı variantlara düşülür.
    """
    verdicts = {}
    for answer in answers:
        selected_ids = selected_ids_by_qid.get(answer.question_id, set())
        if not selected_ids:
            verdicts[answer.question_id] = "unanswered"
            continue
        snapshot = getattr(answer, "question_snapshot", None)
        snapshot_options = snapshot.get("options") if isinstance(snapshot, dict) else None
        if snapshot_options:
            correct_ids = {opt["id"] for opt in snapshot_options if opt.get("is_correct")}
        else:
            correct_ids = {opt.id for opt in answer.question.options.all() if opt.is_correct}
        verdicts[answer.question_id] = "correct" if (correct_ids and selected_ids == correct_ids) else "wrong"
    return verdicts


test_answer_verdicts.__test__ = False  # pytest test funksiyası saymasın
