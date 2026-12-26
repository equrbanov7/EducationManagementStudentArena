"""«İmtahan balının daxil edilməsi» — KÖHNƏ SƏHİFƏ (stale tab) qoruyucusu (server auditi, 2026-12-09).

Problem: forma HƏR sətrin cari xana dəyərini göndərir; düzəliş / RİM rejimində «Yekun» sətirlər də açıqdır və
toplu ``kind`` hər sətrə tətbiq olunur. Səhifə 10:00-da açılıb (X = 55), 10:02-də başqası X-i 58 edib, 10:10-da
köhnə səhifədən yalnız Y düzəldilir → X də 55-ə «düzəliş» kimi geri yazılırdı (58 itirdi). Apellyasiya xanası və
onlayn cəhddən gələn ballar da eyni yolla geri qaytarıla bilirdi.

Həll (optimistik müqayisə): şablon hər xananın SƏHİFƏ AÇILANDAKI dəyərini ``orig__<sahə>__<enrollment_id>``
gizli sahəsində göndərir (``orig__score__…``, ``orig__appeal__…``, ``orig__retake__…``, ``orig__retake_appeal__…``).
Sətir (``row["orig"]``) üçün:

* göndərilən dəyər == ``orig`` (sual bölgüsü yoxdur) → istifadəçi toxunmayıb → səssizcə atılır (yazı yox);
* göndərilən dəyər tam ədəd deyil («4o», «45.4») → yazıcıya keçir, o da sətri aydın mesajla rədd edir (QA 2026-12-20:
  əvvəl boş xana / eyni bal sayılıb «Dəyişiklik yoxdur» kimi itirdi);
* bazadakı cari dəyər == ``orig`` → adi yol (yazıcının qaydaları);
* bazadakı cari dəyər != ``orig``: göndərilən dəyər artıq bazadadırsa → uğur, yazı yox (cavabı itmiş göndərişin
  təkrarı — idempotent); əks halda sətir RƏDD olunur: «balı başqası dəyişib — səhifəni yeniləyin». Qalan sətirlər
  yazılır.

Sual bölgüsü (QA 2026-12-26): ``orig__q__<id>`` — səhifə açılandakı «S1,S2…». Cəm eyni qalsa da bölgü başqa yerdə
dəyişibsə köhnə səhifənin bölgüsü yazılmır (:func:`_decide_split`).

``orig`` göndərilməyibsə (köhnə klient) qoruyucu tətbiq olunmur — davranış əvvəlki kimidir.
"""

from __future__ import annotations

import uuid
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


def _malformed(value) -> bool:
    """Doludur, amma tam ədəd deyil — boş xana və ya «eyni bal» sayıla bilməz."""
    text = "" if value is None else str(value).strip()
    if not text or text == "—":
        return False
    try:
        number = Decimal(text)
        return _number(text) is None or number != number.to_integral_value()  # «sNaN», «1e999999» → ``None``
    except (InvalidOperation, ValueError):
        return True


def same(left, right) -> bool:
    return _number(left) == _number(right)


def decide(*, orig, submitted, current, has_questions=False) -> str:
    """``"write"`` (adi yol), ``"skip"`` (toxunulmayıb / artıq bazadadır) və ya ``ValidationError``."""
    if orig is None:
        return "write"
    if not has_questions:
        if str("" if submitted is None else submitted).strip() == orig:
            return "skip"
        if _malformed(submitted):
            return "write"  # yazıcı sətri öz mesajı ilə rədd edir
        if same(submitted, orig):
            return "skip"
    if same(current, orig):
        return "write"
    if _number(submitted) is not None and same(submitted, current):
        return "skip"
    raise ValidationError(stale_message())


def recheck_locked(row, *, locked, new_score) -> bool:
    """KİLİD ALTINDA təkrar yoxlama (2026-12-25): ``True`` — yaz, ``False`` — artıq bazadadır; əks halda rədd.

    :func:`filter_rows` bazanı sətir kilidindən ƏVVƏL oxuyur. Açılış kilidini götürməyən yazıcı (onlayn imtahanın
    körpüsü — ``finals.set_exam_score`` yalnız qeydiyyatı kilidləyir) o oxu ilə kilid arasında balı dəyişə bilər;
    yazıcı isə kilid altında TƏZƏ balı «köhnə bal» sayıb üstündən yazırdı. ``locked`` — kilidli sətirdən oxunan bal.
    Apellyasiya xanasının ``orig``-i apellyasiya balıdır (effektiv bal deyil) — o, açılış kilidi altında yoxlanıb.
    """
    orig = row.get("orig")
    if orig is None or row.get("appeal_cell") or same(locked, orig):
        return True
    if same(new_score, locked):
        return False
    raise ValidationError(stale_message())


def _uuid(value):
    try:
        return uuid.UUID(str(value))
    except (TypeError, ValueError, AttributeError):
        return None


def current_exam_scores(offering, assessment, enrollment_ids) -> dict:
    """``{str(enrollment_id): bal | None}`` — imtahan xanasının bazadakı dəyəri (final: ``FinalGrade.exam_score``,
    midterm: jurnalın «Midterm» xanası). Yalnız qoruyucu üçün (açılış kilidi çağırandadır — ``exam_score_appeal``)."""
    from .models import ComponentScore, ExamAssessment, FinalGrade

    ids = [value for value in (_uuid(raw) for raw in enrollment_ids) if value is not None]  # yad id sətirdə rədd olunur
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


def _split(values) -> list:
    """Müqayisə üçün bölgü: boş xana 0-dır (yazıcı ilə eyni), sondakı sıfırlar sayılmır; rəqəm deyilsə olduğu kimi."""
    cleaned = [str(value if value is not None else "").strip() or "0" for value in values or ()]
    cleaned = [str(int(value)) if value.isdecimal() else value for value in cleaned]
    while cleaned and cleaned[-1] == "0":
        cleaned.pop()
    return cleaned


def current_splits(assessment, enrollment_ids) -> dict:
    """``{str(enrollment_id): [S1, …]}`` — imtahan sətrinin sonuncu bölgüsü (siyahıdakı ilə eyni qayda, BİR sorğu)."""
    from .models import ExamScoreEntry, ExamScoreEntryKind

    ids = [value for value in (_uuid(raw) for raw in enrollment_ids) if value is not None]
    if not ids:
        return {}
    rows = (
        ExamScoreEntry.objects.filter(enrollment_id__in=ids, assessment=assessment)
        .exclude(kind__in=(ExamScoreEntryKind.APPEAL, ExamScoreEntryKind.CONCESSION))
        .order_by("enrollment_id", "-created_at")
        .distinct("enrollment_id")
        .values_list("enrollment_id", "question_scores")
    )
    return {str(enrollment_id): scores or [] for enrollment_id, scores in rows}


def guards_split(row) -> bool:
    return bool(row.get("orig_questions")) and _has_questions(row)


def _decide_split(row, current) -> str:
    """Bölgüsü olan sətrin qərarı: toxunulmayıb / artıq yazılıb → ``skip``; başqa yerdə dəyişib → rədd."""
    seen, submitted, now = (
        _split(row["orig_questions"].split(",")),
        _split(row["question_scores"]),
        _split(current),
    )
    if now == seen:
        return "write"
    if submitted in (seen, now):
        return "skip"
    raise ValidationError(stale_message())


def filter_rows(rows, *, current, sheet=None, cap=None, splits=None) -> tuple:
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
            if verdict == "write" and splits is not None and guards_split(row):
                verdict = _decide_split(row, splits.get(key))
        except ValidationError as exc:
            rejected[key] = " ".join(exc.messages)
            continue
        if verdict == "write":
            kept.append(row)
    return kept, rejected


__all__ = [
    "PREFIX",
    "current_exam_scores",
    "current_splits",
    "decide",
    "filter_rows",
    "guards_split",
    "orig_from_post",
    "recheck_locked",
    "same",
    "stale_message",
]
