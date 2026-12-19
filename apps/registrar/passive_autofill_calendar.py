"""Avtomatik «Passiv» dərslərin TARİX və SAAT seçimi (sahib 2026-12-05) — :mod:`.passive_autofill`-in təqvim qatı.

QAYDALAR
────────
* Günlər semestrin ƏVVƏLİNDƏN (``period.start_date``) irəli sıra ilə; dövrün sonundan (yoxdursa bu gündən 120 gün)
  o yana keçilmir.
* İş günü: bazar ertəsi–cümə, təşkilatın təqvimində bayram / qeyri-iş günü DEYİL; «iş günü köçürməsi» (şənbə/bazar
  iş günü elan olunub) iş günü sayılır — :class:`apps.organizations.holidays.WorkCalendar`.
* Bu jurnalda həmin gün HEÇ BİR dərs (adi və ya passiv) yoxdur — bir gündə bir passiv dərs.
* Saat: universitetin standart cütlərindən (``schedule.STANDARD_LESSON_TIMES``) İLKİ ki, həmin vaxtda nə MÜƏLLİMİN,
  nə QRUPUN cədvəl slotu (həftə günü + üst/alt həftə) və ya jurnal dərsi var. Saatsız dərs bütün günü tutur.
* Həftədə əvvəl ən çox 2, çatmırsa 3, yenə çatmırsa hər iş günü (sahib: «həftədə 2–3, lazım olsa çox»).
* İntensiv kurs (qrupsuz, sahib 2026-12-06): «qrup» əvəzinə kursun TƏLƏBƏLƏRİ — onların həmin semestrdəki bütün
  qeydiyyatlarının və öz qruplarının cədvəli / dərsləri; son gün — intensivin son dərs günü (``until``).
"""

from __future__ import annotations

import datetime
from collections import defaultdict

from django.db.models import Q
from django.utils import timezone

from .models import Lesson, ScheduleSlot, WeekType
from .schedule import STANDARD_LESSON_TIMES, week_parity

#: Həftə başına passiv dərs həddi — ardıcıl keçidlər (sonuncu ``None`` = hədsiz, gündə bir).
WEEK_CAPS = (2, 3, None)
_WORK_WEEKDAYS = (0, 1, 2, 3, 4)
_PAIRS = tuple((datetime.time.fromisoformat(a), datetime.time.fromisoformat(b)) for a, b in STANDARD_LESSON_TIMES)
_WHOLE_DAY = (datetime.time(0, 0), datetime.time(23, 59))


def _as_date(value):
    if isinstance(value, datetime.datetime):
        return value.date()
    if isinstance(value, str):
        try:
            return datetime.date.fromisoformat(value[:10])
        except ValueError:
            return None
    return value


def _overlaps(a_start, a_end, b_start, b_end) -> bool:
    return a_start < b_end and b_start < a_end


def _audience(offering) -> Q:
    """Kimin cədvəli ilə toqquşmamalı: qrup jurnalında qrup; intensivdə kursun tələbələri (qeydiyyat + öz qrupu)."""
    if offering.group_id:
        return Q(offering__group_id=offering.group_id)
    audience = Q(offering_id=offering.pk)
    if not getattr(offering, "is_intensive", False):
        return audience
    from .models import Enrollment, StudentAcademicRecord

    live = (Enrollment.Status.ENROLLED, Enrollment.Status.COMPLETED)
    rows = list(
        Enrollment.objects.filter(offering_id=offering.pk, status__in=live).values_list("student_id", "source_group_id")
    )
    student_ids = {student for student, _group in rows}
    if not student_ids:
        return audience
    group_ids = {group for _student, group in rows if group}
    group_ids |= set(
        StudentAcademicRecord.objects.filter(
            organization_id=offering.organization_id, student_id__in=student_ids, group__isnull=False
        ).values_list("group_id", flat=True)
    )
    offering_ids = Enrollment.objects.filter(
        organization_id=offering.organization_id,
        student_id__in=student_ids,
        status__in=live,
        offering__period_id=offering.period_id,
    ).values_list("offering_id", flat=True)
    return audience | Q(offering_id__in=offering_ids) | Q(offering__group_id__in=group_ids)


class BusyMap:
    """Müəllimin və qrupun dövr üzrə məşğulluğu: həftəlik cədvəl slotları + konkret tarixli jurnal dərsləri."""

    def __init__(self, offering, teacher_ids, *, auto_days=()):
        self.offering = offering
        self.per_week = defaultdict(int)  # ISO həftə → bu jurnalın avto-passiv dərsləri (növlər birlikdə)
        for day in auto_days:
            self.per_week[day.isocalendar()[:2]] += 1
        self.period = offering.period
        self.teacher_ids = {pk for pk in teacher_ids if pk}
        org_id = offering.organization_id
        audience = _audience(offering)
        teacher_q = Q(instructor_id__in=self.teacher_ids) | Q(
            instructor__isnull=True, offering__instructor_id__in=self.teacher_ids
        )
        slots = ScheduleSlot.objects.filter(
            organization_id=org_id, offering__period_id=offering.period_id, is_parked=False
        ).filter(audience | teacher_q)
        self.slots = defaultdict(list)  # weekday (1..7) → [(start, end, week_type)]
        for slot in slots.only("weekday", "start_time", "end_time", "week_type"):
            self.slots[slot.weekday].append((slot.start_time, slot.end_time, slot.week_type))
        lessons = Lesson.objects.filter(organization_id=org_id, offering__period_id=offering.period_id).filter(
            audience | Q(instructor_id__in=self.teacher_ids)
        )
        self.lessons = defaultdict(list)  # tarix → [(start, end)]
        self.own_days = set()  # bu jurnalın dərs günləri
        for lesson in lessons.only("date", "start_time", "end_time", "offering_id", "hours"):
            if lesson.offering_id == offering.pk:
                self.own_days.add(lesson.date)
            if lesson.start_time:
                end = (
                    lesson.end_time
                    or (
                        datetime.datetime.combine(lesson.date, lesson.start_time)
                        + datetime.timedelta(minutes=45 * int(lesson.hours or 2))
                    ).time()
                )
                self.lessons[lesson.date].append((lesson.start_time, end))
            else:
                self.lessons[lesson.date].append(_WHOLE_DAY)

    def free_pair(self, day):
        """Günün ilk boş standart cütü ``(start, end)`` və ya ``None``."""
        if day in self.own_days:
            return None
        monday = day - datetime.timedelta(days=day.weekday())
        parity = week_parity(self.period, monday)
        busy = [
            (start, end)
            for start, end, week_type in self.slots.get(day.isoweekday(), [])
            if week_type in (WeekType.ALL, "", None) or week_type == parity
        ]
        busy += self.lessons.get(day, [])
        for start, end in _PAIRS:
            if not any(_overlaps(start, end, b_start, b_end) for b_start, b_end in busy):
                return start, end
        return None

    def occupy(self, day, start, end) -> None:
        self.own_days.add(day)
        self.lessons[day].append((start, end))
        self.per_week[day.isocalendar()[:2]] += 1


def working_days(offering, calendar, *, today=None, until=None):
    """Semestrin əvvəlindən BU GÜNƏ (``until`` verilibsə — ondan da gec olmayaraq) qədər iş günləri.

    Bayram / qeyri-iş günü çıxılır. ``until`` — intensiv kursun son dərs günü (sahib 2026-12-06).

    Gələcək tarixə dərs yazılmır (jurnalın adi qaydası) — yerləşməyən saat ``unplaced`` qalır və növbəti tətikdə
    (dərs yazılanda, sətir saxlananda, gecə əmri) yenidən sınanır.
    """
    period = offering.period
    start = _as_date(getattr(period, "start_date", None))
    if start is None:
        return []
    end = today or timezone.localdate()
    if until is not None:
        end = min(end, until)
    period_end = _as_date(getattr(period, "end_date", None))
    if period_end is not None:
        end = min(end, period_end)
    days, day = [], start
    while day <= end:
        # Bazar HEÇ VAXT (sahib 2026-12-20) — təqvim onu iş günü elan etsə də.
        if day.weekday() != 6 and calendar.is_working_day(day, _WORK_WEEKDAYS):
            days.append(day)
        day += datetime.timedelta(days=1)
    return days


def pick_slots(busy: BusyMap, days, count: int) -> list[tuple]:
    """``count`` ədəd ``(tarix, başlanğıc, son)`` — semestrin əvvəlindən, həftə həddi 2 → 3 → hədsiz."""
    chosen: list[tuple] = []
    for cap in WEEK_CAPS:
        for day in days:
            if len(chosen) >= count:
                return chosen
            if cap is not None and busy.per_week[day.isocalendar()[:2]] >= cap:
                continue
            pair = busy.free_pair(day)
            if pair is None:
                continue
            busy.occupy(day, *pair)
            chosen.append((day, pair[0], pair[1]))
    return chosen


__all__ = ["WEEK_CAPS", "BusyMap", "pick_slots", "working_days"]
