"""İntensiv kursun başlama / bitmə tarixini dəyişmək — registrar tərəfi (sahib 2026-12-19).

Sahib: «İntensiv kursun başlama və bitmə tarixlərini dəyişmə mümkün olsun». Açılışdan sonra tarix dəyişmirdi.
Qaydalar açılışdakı ilə eynidir (:func:`.intensive.validate_course`): hər iki tarix məcburi, başlama ≤ bitmə, ikisi də
semestrin pəncərəsindədir (:func:`.intensive.period_window`). Əlavə: bitmə tarixi jurnalda artıq yazılmış SON dərsdən
əvvəl ola bilməz — əks halda o dərs kursun aralığından kənarda qalardı (:func:`.intensive.lesson_date_error`).
Başlama tarixi plandır (sahib 2026-11-07: erkən başlamaq olar) — dərslərə görə yoxlanmır.

Qeydiyyatlara, dərslərə, xanalara toxunulmur; audit — registrar izi. Səlahiyyət dərs yükü servisindədir.
"""

from __future__ import annotations

from django.db.models import Max
from django.utils.translation import pgettext

from core.audit import log_action
from core.constants import AuditAction

from .intensive import IntensiveError, _coerce, period_window
from .intensive_hours import _ensure_intensive
from .models import CourseOffering, Lesson

_CTX = "registrar.intensive"


def set_course_dates(*, offering, starts_on, ends_on, by_user, reason: str = "") -> dict:
    """Açılışın ``starts_on`` / ``ends_on``-unu yaz; ``{"starts_on", "ends_on", "changed"}`` qaytarır.

    Səhv olsa :class:`IntensiveError` (``code="dates"``)."""
    _ensure_intensive(offering)
    starts_on, ends_on = _coerce(starts_on), _coerce(ends_on)
    if starts_on is None or ends_on is None:
        raise IntensiveError("dates", pgettext(_CTX, "Başlama və bitmə tarixi seçilməlidir."))
    if starts_on > ends_on:
        raise IntensiveError("dates", pgettext(_CTX, "Bitmə tarixi başlama tarixindən əvvəl ola bilməz."))
    locked = CourseOffering.objects.select_for_update().select_related("period", "subject").get(pk=offering.pk)
    low, high = period_window(locked.period)
    if starts_on < low or ends_on > high:
        raise IntensiveError(
            "dates",
            pgettext(_CTX, "Tarixlər semestrin daxilində olmalıdır (%(lo)s – %(hi)s).")
            % {"lo": f"{low:%d.%m.%Y}", "hi": f"{high:%d.%m.%Y}"},
        )
    last = Lesson.objects.filter(offering_id=locked.pk).aggregate(last=Max("date"))["last"]
    if last is not None and ends_on < last:
        raise IntensiveError(
            "dates",
            pgettext(_CTX, "Jurnalda %(day)s tarixli dərs var — bitmə tarixi ondan əvvəl ola bilməz.")
            % {"day": f"{last:%d.%m.%Y}"},
        )
    old = {"starts_on": locked.starts_on, "ends_on": locked.ends_on}
    changed = old["starts_on"] != starts_on or old["ends_on"] != ends_on
    if changed:
        locked.starts_on, locked.ends_on = starts_on, ends_on
        locked.save(update_fields=["starts_on", "ends_on", "updated_at"])
        offering.starts_on, offering.ends_on = starts_on, ends_on
        log_action(
            AuditAction.UPDATE,
            user=by_user,
            organization=locked.organization,
            obj=locked,
            old_values={key: value.isoformat() if value else None for key, value in old.items()},
            new_values={"starts_on": starts_on.isoformat(), "ends_on": ends_on.isoformat()},
            reason=" ".join(str(reason or "").split())[:255],
            resource_type="registrar.CourseOffering",
            resource_id=str(locked.pk),
            resource_repr=f"{locked.subject.code} · {pgettext(_CTX, 'İntensiv')}",
        )
    return {"starts_on": starts_on.isoformat(), "ends_on": ends_on.isoformat(), "changed": changed}


__all__ = ["set_course_dates"]
