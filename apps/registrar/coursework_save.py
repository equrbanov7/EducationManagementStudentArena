"""Kurs işi formasının yazısı — köhnə vərəq yeni qeydi əvəz etmir, boş sahə görünməyən dəyəri silmir (sahib 2026-12-23).

Forma bir tələbənin mövzu + bal + tarixini birlikdə yazır. Səhifə hər tələbə üçün gördüyü qeydin nömrəsini gizli
``cwseen__<qeydiyyat>`` sahəsində aparır (:func:`version`; qeyd yox idisə boş):

* qeyd arada başqa vərəqdə dəyişibsə — yazılmır, cari dəyər göstərilir (göndərilən onsuz da bazadadırsa — uğur);
* ``cwseen__`` sahəsi gəlməyibsə (köhnə açıq vərəq) — yalnız boş sahələr doldurulur, dolu dəyər əvəz olunmur;
* bal / tarix boşdursa mövcud dəyər yalnız forma həmin tələbənin qeydi ilə dolubsa silinir (``cw_filled``,
  ``journal_coursework.js``); əks halda saxlanılır və istifadəçiyə deyilir.
"""

from __future__ import annotations

from decimal import Decimal, InvalidOperation

from django.db import transaction
from django.utils.dateparse import parse_date

from . import grade_audit, rim_item_locks
from .models import CourseWork

SEEN_PREFIX = "cwseen__"
SCORE_MAX = Decimal("100")
SAVED, KEPT, LOCKED, CLOSED, GONE, INVALID, CONFLICT, CORRECTED = (
    "saved",
    "kept",
    "locked",
    "closed",
    "gone",
    "invalid",
    "conflict",
    "corrected",
)


def version(work) -> str:
    """Qeydin nömrəsi — hər yazıda dəyişir; qeyd yoxdursa boş."""
    return f"{work.updated_at.timestamp():.6f}" if work is not None else ""


def _number(raw):
    text = str(raw or "").strip().replace(",", ".")
    if not text:
        return None
    try:
        value = Decimal(text)
    except InvalidOperation as exc:
        raise ValueError("score") from exc
    if not value.is_finite() or not 0 <= value <= SCORE_MAX:
        raise ValueError("score")  # 850 səssiz 100 olmur (QA 2026-12-26)
    return value


def _date(raw):
    text = str(raw or "").strip()
    value = parse_date(text) if text else None
    if text and value is None:
        raise ValueError("date")
    return value


def _replaces(work, topic, value, submitted) -> bool:
    """Göndərilən dolu sahələrdən hər hansı biri bazadakı DOLU, lakin fərqli dəyərin yerinə keçərdimi."""
    pairs = ((work.topic or None, topic or None), (work.score, value), (work.submitted_on, submitted))
    return any(stored is not None and sent is not None and stored != sent for stored, sent in pairs)


def describe(work) -> str:
    """Toqquşma mesajı üçün cari dəyər: «Mövzu, 80, 12.10.2026»."""
    parts = [work.topic or "—", grade_audit.score_repr(work.score)]
    if work.submitted_on:
        parts.append(work.submitted_on.strftime("%d.%m.%Y"))
    return ", ".join(parts)


@transaction.atomic
def save(*, enrollment, topic, score, date, by_user, seen=None, filled=False, request=None) -> tuple[str, str]:
    """Bir tələbənin kurs işi → ``(nəticə, cari dəyərin mətni)``. ``seen=None`` — gördüyünü deməyən
    göndəriş: yalnız boş sahəni doldurur, dolu dəyəri əvəz etmir."""
    from . import journal_extras
    from .gradebook import journal_is_locked

    offering = enrollment.offering
    if journal_is_locked(offering):
        return CLOSED, ""
    type(enrollment).objects.select_for_update().filter(pk=enrollment.pk).exists()  # iki vərəq növbə ilə yazır
    if not type(enrollment).objects.filter(pk=enrollment.pk, status=type(enrollment).Status.ENROLLED).exists():
        return GONE, ""
    topic = (topic or "").strip()[:255]
    try:
        value, submitted = _number(score), _date(date)
    except ValueError:
        return INVALID, ""
    work = CourseWork.objects.filter(enrollment=enrollment).first()
    kept = False
    if work is not None:
        if (work.topic, work.score, work.submitted_on) == (topic, value, submitted):
            return SAVED, ""  # cavabı itən göndərişin təkrarı — onsuz da bazadadır
    if rim_item_locks.coursework_corrected(enrollment):
        return CORRECTED, describe(work) if work is not None else "—"  # RİM-in rəsmi düzəlişi (QA 2026-12-26)
    if work is not None:
        if seen is not None and seen != version(work):
            return CONFLICT, describe(work)
        if seen is None:
            # Gördüyünü deməyən göndəriş (köhnə vərəq, gecikmiş sorğu) yalnız BOŞ sahəni doldurur — bazadakı mövzunu,
            # balı və ya tarixi başqa dəyərlə əvəz etmir (sahib 2026-12-25).
            if _replaces(work, topic, value, submitted):
                return CONFLICT, describe(work)
            merged = (topic or work.topic, work.score if value is None else value, submitted or work.submitted_on)
            if merged == (work.topic, work.score, work.submitted_on):
                return SAVED, ""  # yazılacaq yeni heç nə yoxdur — göndərilənlər onsuz da bazadadır
        if not (filled and seen):
            kept = (value is None and work.score is not None) or (submitted is None and work.submitted_on is not None)
            value = work.score if value is None else value
            submitted = submitted or work.submitted_on
            topic = topic or work.topic
    ok = journal_extras.save_course_work(
        enrollment=enrollment,
        topic=topic,
        score=value,
        submitted_on=submitted,
        by_user=by_user,
        request=request,
        allow_locked=False,  # pəncərə bitibsə — yalnız sənədli düzəliş (2026-08 auditi)
    )
    if not ok:
        return LOCKED, ""
    return (KEPT if kept else SAVED), ""


__all__ = ["SEEN_PREFIX", "describe", "save", "version"]
