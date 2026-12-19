"""«İmtahan balının daxil edilməsi» — KÖHNƏ SƏHİFƏ (stale tab) qoruyucusu (server auditi, 2026-12-09).

Problem: forma HƏR sətrin cari xana dəyərini göndərir; düzəliş / RİM rejimində «Yekun» sətirlər də açıqdır və
toplu ``kind`` hər sətrə tətbiq olunur. Səhifə 10:00-da açılıb (X = 55), 10:02-də başqası X-i 58 edib, 10:10-da
köhnə səhifədən yalnız Y düzəldilir → X də 55-ə «düzəliş» kimi geri yazılırdı (58 itirdi). Apellyasiya xanası və
onlayn cəhddən gələn ballar da eyni yolla geri qaytarıla bilirdi.

Həll (optimistik müqayisə): şablon hər xananın SƏHİFƏ AÇILANDAKI dəyərini ``orig__<sahə>__<enrollment_id>``
gizli sahəsində göndərir (``orig__score__…``, ``orig__appeal__…``, ``orig__retake__…``, ``orig__retake_appeal__…``).
Sətir (``row["orig"]``) üçün:

* göndərilən dəyər == ``orig`` (sual bölgüsü yoxdur) → istifadəçi toxunmayıb → səssizcə atılır (yazı yox);
* bazadakı cari dəyər == ``orig`` → adi yol (yazıcının qaydaları);
* bazadakı cari dəyər != ``orig``: göndərilən dəyər artıq bazadadırsa → uğur, yazı yox (cavabı itmiş göndərişin
  təkrarı — idempotent); əks halda sətir RƏDD olunur: «balı başqası dəyişib — səhifəni yeniləyin». Qalan sətirlər
  yazılır.

``orig`` göndərilməyibsə (fayl idxalı, köhnə klient) qoruyucu tətbiq olunmur — davranış əvvəlki kimidir.
"""

from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

from django.core.exceptions import ValidationError
from django.utils.translation import pgettext

_CTX = "registrar.exam_score_entry"

PREFIX = "orig__"


def stale_message() -> str:
    return pgettext(
        _CTX,
        "Bu tələbənin balı səhifə açılandan sonra dəyişdirilib (başqa tabda və ya başqası tərəfindən) — "
        "səhifəni yeniləyin.",
    )


def orig_from_post(post, field) -> str | None:
    """``orig__<field>`` dəyəri (``field`` = ``score__<id>`` və s.); sahə yoxdursa ``None``."""
    raw = post.get(f"{PREFIX}{field}") if post is not None else None
    return None if raw is None else str(raw).strip()


def _number(value):
    """Göstərişlə eyni yuvarlaqlaşdırma (``floatformat:0`` — yarım yuxarı); boş → ``None``."""
    if value is None:
        return None
    text = str(value).strip()
    if not text or text == "—":
        return None
    try:
        return Decimal(text).quantize(Decimal(1), rounding=ROUND_HALF_UP)
    except (InvalidOperation, ValueError):
        return None


def same(left, right) -> bool:
    return _number(left) == _number(right)


def decide(*, orig, submitted, current, has_questions=False) -> str:
    """``"write"`` (adi yol), ``"skip"`` (toxunulmayıb / artıq bazadadır) və ya ``ValidationError``."""
    if orig is None:
        return "write"
    if not has_questions and same(submitted, orig):
        return "skip"
    if same(current, orig):
        return "write"
    if _number(submitted) is not None and same(submitted, current):
        return "skip"
    raise ValidationError(stale_message())


def current_exam_scores(offering, assessment, enrollment_ids) -> dict:
    """``{str(enrollment_id): bal | None}`` — imtahan xanasının bazadakı dəyəri (final: ``FinalGrade.exam_score``,
    midterm: jurnalın «Midterm» xanası). Yalnız qoruyucu üçün (kilidsiz oxu; yazıcı öz kilidini alır)."""
    from .models import ComponentScore, ExamAssessment, FinalGrade

    ids = [str(value) for value in enrollment_ids if value]
    if not ids:
        return {}
    if assessment == ExamAssessment.MIDTERM:
        from .exam_score_midterm import midterm_component

        component = midterm_component(offering)
        rows = ComponentScore.objects.filter(component=component, enrollment_id__in=ids).values_list(
            "enrollment_id", "score"
        )
    else:
        rows = FinalGrade.objects.filter(enrollment_id__in=ids).values_list("enrollment_id", "exam_score")
    return {str(enrollment_id): score for enrollment_id, score in rows}


def _submitted_total(row, *, sheet, cap):
    from .exam_score_entry import clean_row_score

    try:
        return clean_row_score(
            score=row.get("score"), question_scores=row.get("question_scores"), sheet=sheet, cap=cap
        )[1]
    except ValidationError:
        return row.get("score")  # yazıcı öz xətasını verəcək


def _has_questions(row) -> bool:
    values = row.get("question_scores")
    return bool(values) and any(str(value or "").strip() for value in values)


def filter_rows(rows, *, current, sheet=None, cap=None) -> tuple:
    """``(yazılacaq sətirlər, rədd olunan {enrollment_id: mesaj})`` — ``current`` = :func:`current_exam_scores`
    (imtahan xanaları) və ya ``latest_appeals`` (apellyasiya xanaları)."""
    kept, rejected = [], {}
    for row in rows:
        key = str(row.get("enrollment_id") or "")
        has_questions = _has_questions(row)
        submitted = _submitted_total(row, sheet=sheet, cap=cap) if has_questions else row.get("score")
        try:
            verdict = decide(
                orig=row.get("orig"), submitted=submitted, current=current.get(key), has_questions=has_questions
            )
        except ValidationError as exc:
            rejected[key] = " ".join(exc.messages)
            continue
        if verdict == "write":
            kept.append(row)
    return kept, rejected


__all__ = ["PREFIX", "current_exam_scores", "decide", "filter_rows", "orig_from_post", "same", "stale_message"]
