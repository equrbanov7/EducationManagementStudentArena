"""Bazar günü və rəsmi bayram / qeyri-iş günü dərs YOXDUR (sahib 2026-12-19, QA D/B5).

QAYDA
─────
* Yeni dərs (və mövcud dərsin tarixini dəyişmək) bazar gününə və təşkilatın təqvimindəki bayram / qeyri-iş gününə
  (``AcademicHoliday``, növ ``holiday`` / ``day_off`` — «Akademik təqvim» → «Bayram və qeyri-iş günləri») OLMAZ —
  müəllim, RİM, «Data bərpası», rəsmi düzəliş: hamı üçün eyni. Bayram mesajı günün adını deyir.
* «İş günü köçürməsi» (``workday``) — hökumət həmin bazar gününü İŞ GÜNÜ elan edib: dərs açıla bilər (təqvimin açıq
  qərarı; passiv dərslərin avtomatik yerləşdirilməsi də belə sayır — ``passive_autofill_calendar.working_days``).
* Artıq bu günlərdə olan dərslərə TOXUNULMUR: onların xanaları adi qaydalarla yazılır, tarixi dəyişmədən redaktə
  olunur (yoxlama yalnız tarix DƏYİŞƏNDƏ / yeni dərsdə).

QAPI: ``gradebook_lessons.create_lesson`` / ``update_lesson`` ``day_rule=True`` alanda :func:`ensure` çağırır —
istifadəçi yolları (dərs modalı, «Aktivləşdir», birgə jurnal, dərs redaktəsi, rəsmi düzəliş) onu ötürür. Sistem
yolları (passiv avtomatik doldurma, keçmiş dərslərin bərpası — onlar özləri bayramı/iş gününü süzür, seed, köçürmə)
ötürmür.

Klient (``journal_lesson_day_rules.js``): modalın tarix seçicisində bazar və bayram günləri bağlıdır, yazılmış tarix
də yoxlanır — :func:`modal_context` (``json_script``). Server həlledicidir.
"""

from __future__ import annotations

import datetime as _dt

from django.utils import timezone
from django.utils.translation import pgettext

_CTX = "registrar.lesson_day_rules"
SUNDAY = 6  # ``date.weekday()``


def _calendar(offering):
    from apps.organizations.public import work_calendar

    return work_calendar(offering.organization_id)


def _holiday_name(offering, day) -> str:
    from apps.organizations.public import holidays_between

    row = holidays_between(offering.organization_id, day, day).first()
    return row.name if row is not None else ""


def sunday_message(day) -> str:
    return pgettext(_CTX, "%(date)s bazar günüdür — bazar günü dərs əlavə etmək olmaz. Başqa tarix seçin.") % {
        "date": day.strftime("%d.%m.%Y") if hasattr(day, "strftime") else str(day)
    }


def holiday_message(day, name: str) -> str:
    return pgettext(
        _CTX, "%(date)s — «%(name)s» (bayram / qeyri-iş günü). Bu tarixə dərs əlavə etmək olmaz. Başqa tarix seçin."
    ) % {"date": day.strftime("%d.%m.%Y") if hasattr(day, "strftime") else str(day), "name": name}


def topic_required_message() -> str:
    return pgettext(_CTX, "Dərsin mövzusu tələb olunur — plandan seçin və ya özünüz yazın.")


def day_error(offering, day) -> str:
    """Bu tarixə dərs açmaq / dərsi bu tarixə köçürmək olmursa səbəb, olursa «»."""
    calendar = _calendar(offering)
    if calendar.is_non_working(day):
        return holiday_message(day, _holiday_name(offering, day) or pgettext(_CTX, "bayram"))
    if day.weekday() == SUNDAY and not calendar.is_extra_workday(day):
        return sunday_message(day)
    return ""


def ensure(offering, day) -> None:
    error = day_error(offering, day)
    if error:
        from .gradebook import LessonRuleError

        raise LessonRuleError(error)


def _bounds(offering, today):
    period = getattr(offering, "period", None)
    start = getattr(period, "start_date", None)
    end = getattr(period, "end_date", None)
    start = _dt.date.fromisoformat(str(start)) if start else today - _dt.timedelta(days=365)
    end = _dt.date.fromisoformat(str(end)) if end else today + _dt.timedelta(days=365)
    return min(start, today), max(end, today)


def modal_context(offering, *, today=None) -> dict:
    """Dərs modalının tarix seçicisi üçün (``json_script``): dövrün bayram/qeyri-iş günləri (ad ilə), iş gününə
    köçürülmüş bazar günləri və mətn şablonları (``{date}`` / ``{name}``). BİR sorğu."""
    from apps.organizations.public import holidays_between

    start, end = _bounds(offering, today or timezone.localdate())
    holidays, workdays = {}, []
    for row in holidays_between(offering.organization_id, start, end):
        if row.kind == "workday":
            workdays.append(row.date.isoformat())
        elif row.kind in ("holiday", "day_off"):
            holidays[row.date.isoformat()] = row.name
    return {
        "lesson_day_calendar": {
            "holidays": holidays,
            "workdays": workdays,
            "messages": {
                "sunday": sunday_message("{date}"),
                "holiday": holiday_message("{date}", "{name}"),
                "topic": topic_required_message(),
            },
        }
    }


__all__ = [
    "SUNDAY",
    "day_error",
    "ensure",
    "holiday_message",
    "modal_context",
    "sunday_message",
    "topic_required_message",
]
