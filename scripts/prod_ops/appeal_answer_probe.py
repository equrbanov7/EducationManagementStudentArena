"""Apellyasiya «seçmədiyim variant seçilib» — YALNIZ-OXU prob (sahib 2026-12-18).

`manage.py shell`-ə STDIN ilə ötürülür (bax prod-exam-ops.yml). Heç nə YAZMIR və şəxs adı çap etmir.
Parametr: PROBE_STUDENTS — apellyasiya id-ləri (``appeals.Appeal.pk``; sətir / vergül / boşluqla ayrılmış).

Hər apellyasiya bəndi (AppealItem) üçün: cəhd / sual id-si, cavabın son dəyişmə vaxtı, variantlar TƏLƏBƏNİN
İMTAHANDA GÖRDÜYÜ sıra və hərflə (``build_shuffled_options`` ilə eyni toxum ``"{attempt_id}:{question_id}"`` —
alqoritm burada təkrarlanır ki, köhnə image-də də işləsin), AÇAR və SAXLANMIŞ cavab işarəli; bazadakı (müəllif)
hərf mötərizədə — köhnə nəticə/apellyasiya ekranı məhz onu göstərirdi. Üstəlik cəhdin yazı sayı
(``autosave_revision``), statusu, başlama/bitmə vaxtı, sual taymeri ayarları, sual/variant şəklinin olub-olmaması
və cəhdə aid oflayn / taymer audit sətirlərinin sayı.
"""

import os
import random
import re

from django.apps import apps

from core.rls import bypass_rls
from core.rls_pooling import rls_worker_atomic

LETTERS = "ABCDE"
AUDIT_PREFIXES = (
    "exam_attempt_offline_late_refused",
    "exam_attempt_offline_late_sync",
    "exam_attempt_offline_late_open",
    "exam_answer_question_timer_dropped",
)


def _appeal_ids():
    """Sətir, vergül və ya boşluqla ayrılmış id-lər (GitHub forması tək sətirdir)."""
    raw = os.environ.get("PROBE_STUDENTS") or ""
    return [int(token) for token in re.split(r"[^0-9]+", raw) if token][:50]


def _ts(value):
    return value.isoformat(sep=" ", timespec="seconds") if value else "None"


def _short(text, size=48):
    text = " ".join(str(text or "").split())
    return text if len(text) <= size else text[: size - 1] + "…"


def _delivered_options(answer):
    """``[{id, label, text, is_correct, image}]`` — çatdırılma snapshot-u (v2), yoxdursa canlı sual."""
    snapshot = answer.question_snapshot if isinstance(answer.question_snapshot, dict) else {}
    if snapshot.get("v") == 2 and snapshot.get("options"):
        return "snapshot", [
            {
                "id": int(o["id"]),
                "label": o.get("label", ""),
                "text": o.get("text", ""),
                "is_correct": bool(o.get("is_correct")),
                "image": bool(o.get("image")),
            }
            for o in snapshot["options"]
        ]
    return "live", [
        {"id": o.id, "label": o.label or "", "text": o.text, "is_correct": bool(o.is_correct), "image": bool(o.image)}
        for o in answer.question.options.all()
    ]


def _exam_order(attempt_id, question_id, options):
    ordered = sorted(options, key=lambda o: o["id"])
    random.Random(f"{attempt_id}:{question_id}").shuffle(ordered)  # nosec B311 — imtahan ekranı ilə eyni toxum
    return ordered


def _stored_ids(answer):
    frozen = answer.selected_option_ids_snapshot
    if frozen is not None:
        return {int(option_id) for option_id in frozen}, "snapshot"
    return {o.id for o in answer.selected_options.all()}, "m2m"


def _print_attempt(attempt, AuditLog):
    exam = attempt.exam
    print(
        f"  attempt={attempt.pk} status={attempt.status} started={_ts(attempt.started_at)} "
        f"finished={_ts(attempt.finished_at)}"
    )
    print(
        f"  autosave_revision={attempt.autosave_revision} extra_time_seconds={attempt.extra_time_seconds} "
        f"supervision_status={attempt.supervision_status} is_trial={attempt.is_trial}"
    )
    print(
        f"  exam={exam.pk} type={exam.exam_type}/{getattr(exam, 'exam_type_extended', '')} "
        f"total_duration_minutes={exam.total_duration_minutes} "
        f"default_question_time_seconds={exam.default_question_time_seconds}"
    )
    for prefix in AUDIT_PREFIXES:
        count = AuditLog.objects.filter(object_id=str(attempt.pk), reason__startswith=prefix).count()
        print(f"  audit[{prefix}]={count}")


def _print_item(item, attempt, neighbours):
    answer = item.answer
    question = item.question
    print(f"  --- item={item.pk} type={item.appeal_type} status={item.status} question={question.pk}")
    print(f"      comment: {_short(item.comment, 120)}")
    print(
        f"      question: {_short(question.text, 90)} | mode={question.answer_mode} "
        f"time_limit_seconds={question.time_limit_seconds} effective_time_limit={question.effective_time_limit} "
        f"image={'yes' if question.image else 'no'} replaces={getattr(question, 'replaces_id', None)}"
    )
    if answer is None:
        print("      answer: YOXDUR (AppealItem.answer boşdur)")
        return
    stored, stored_source = _stored_ids(answer)
    m2m = sorted(o.id for o in answer.selected_options.all())
    source, options = _delivered_options(answer)
    position = neighbours.get(answer.pk)
    print(
        f"      answer={answer.pk} updated_at={answer.updated_at:%Y-%m-%d %H:%M:%S.%f%z} is_correct={answer.is_correct} "
        f"no_in_exam={position} stored_ids={sorted(stored)} ({stored_source}) m2m_ids={m2m} options_from={source}"
    )
    timing = (attempt.question_timing or {}).get(str(question.pk))
    print(f"      question_timing[first seen]={timing}")
    print("      tələbənin imtahanda gördüyü sıra (hərf | option id | bazadakı hərf | mətn):")
    for index, option in enumerate(_exam_order(attempt.pk, question.pk, options)):
        letter = LETTERS[index] if index < len(LETTERS) else "?"
        marks = []
        if option["is_correct"]:
            marks.append("AÇAR")
        if option["id"] in stored:
            marks.append("SAXLANMIŞ CAVAB")
        if option["image"]:
            marks.append("şəkil")
        print(
            f"        {letter} | {option['id']} | ({option['label'] or '-'}) | {_short(option['text'])}"
            + (f"   <== {', '.join(marks)}" if marks else "")
        )


@rls_worker_atomic()
@bypass_rls()
def main():
    Appeal = apps.get_model("appeals", "Appeal")
    AppealItem = apps.get_model("appeals", "AppealItem")
    ExamAnswer = apps.get_model("exams", "ExamAnswer")
    AuditLog = apps.get_model("audit", "AuditLog")
    appeal_ids = _appeal_ids()
    if not appeal_ids:
        print("PROBE_STUDENTS boşdur — hər sətirdə bir apellyasiya id-si yazın.")
        return
    for appeal_id in appeal_ids:
        appeal = Appeal.objects.select_related("attempt", "attempt__exam").filter(pk=appeal_id).first()
        if appeal is None:
            print(f"=== appeal={appeal_id}: TAPILMADI")
            continue
        attempt = appeal.attempt
        print(
            f"=== appeal={appeal.pk} status={appeal.status} created={appeal.created_at:%Y-%m-%d %H:%M:%S%z} "
            f"filed_onsite={appeal.filed_onsite}"
        )
        _print_attempt(attempt, AuditLog)
        ordered_answers = list(
            ExamAnswer.objects.filter(attempt_id=attempt.pk).order_by("id").values_list("pk", "updated_at")
        )
        neighbours = {pk: index + 1 for index, (pk, _updated) in enumerate(ordered_answers)}
        items = list(
            AppealItem.objects.filter(appeal_id=appeal.pk)
            .select_related("question", "question__exam", "answer")
            .prefetch_related("question__options", "answer__selected_options")
            .order_by("id")
        )
        for item in items:
            _print_item(item, attempt, neighbours)
        print("  cavabların son dəyişmə vaxtı (imtahandakı sıra № → updated_at):")
        for index, (_pk, updated_at) in enumerate(ordered_answers, start=1):
            print(f"    {index:>3}: {updated_at:%H:%M:%S}")


main()
