"""Qrup köçürməsi: köhnə qrupun SONRAKI semestr jurnallarındakı BOŞ sətirlər də köçür (QA 2026-12-19).

``transfer_student_group`` yalnız köçürmənin dövrünü (cari semestr) daşıyır. Gələcək semestrin yükü artıq
paylanıbsa (PR #633: gələcək dövrlərin jurnalı açıq reyestrlə açılır), tələbə köhnə qrupun «Yaz» jurnalında
``enrolled`` qalırdı, yeni qrupun «Yaz» jurnalında isə yox idi — növbəti semestr açılanda səssiz reyestr sürüşməsi.

Qayda (yalnız BOŞ sətir — dərs / qiymət / qayıb datası olan sətrə toxunulmur, ``drop_empty_enrollments``):

* köhnə qrupun, köçürmə dövründən SONRA başlayan dövrlərdəki öz (alt qrup əlavəsi olmayan) sətirləri → ``dropped``
  (jurnal təmizliyi qeydi + audit ilə);
* yeni qrupun həmin dövrdə həmin fəndən AKTİV jurnalı varsa tələbə ora yazılır; jurnal yoxdursa YARADILMIR —
  yeni qrupun yükü paylananda açılış öz reyestri ilə gəlir.
"""

from __future__ import annotations

from . import journal_hygiene_guard
from .models import CourseOffering, Enrollment

REASON = "Tələbə başqa qrupa köçürüldü — köhnə qrupun sonrakı semestr jurnalından çıxır"


def move_future_rows(*, record, old_group, new_group, period, by_user) -> dict:
    if old_group is None or new_group is None or period is None or period.start_date is None:
        return {"future_dropped": 0, "future_enrolled": 0}
    future = Enrollment.objects.filter(
        organization=record.organization,
        student=record.student,
        offering__group=old_group,
        offering__period__start_date__gt=period.start_date,
        status=Enrollment.Status.ENROLLED,
    )
    pending = list(future.values_list("pk", "offering__subject_id", "offering__period_id", "kind"))
    if not pending:
        return {"future_dropped": 0, "future_enrolled": 0}
    dropped = journal_hygiene_guard.drop_empty_enrollments(
        Enrollment.objects.filter(pk__in=[row[0] for row in pending]),
        organization=record.organization,
        reason_code=journal_hygiene_guard.hygiene.TAG_GROUP_CHANGED,
        reason=REASON,
        actor=by_user,
    )
    still = set(Enrollment.objects.filter(pk__in=[row[0] for row in pending]).values_list("pk", "status"))
    gone = {pk for pk, status in still if status == Enrollment.Status.DROPPED}
    enrolled = 0
    for pk, subject_id, period_id, kind in pending:
        if pk not in gone:
            continue
        target = CourseOffering.objects.filter(
            organization=record.organization,
            subject_id=subject_id,
            period_id=period_id,
            group=new_group,
            is_active=True,
        ).first()
        if target is None:
            continue
        _row, created = Enrollment.objects.get_or_create(
            organization=record.organization, student=record.student, offering=target, defaults={"kind": kind}
        )
        enrolled += int(created)
    return {"future_dropped": dropped, "future_enrolled": enrolled}


def join_new_group_journals(*, record, period, by_user) -> int:
    """Yeni qrupun BU dövrdəki digər aktiv jurnallarına da yazılır (QA 2026-12-19).

    Köçürmə yalnız tələbənin köhnə sətirlərini fənn-fənn daşıyırdı; yeni qrupun tələbənin əvvəl keçmədiyi
    fənləri üzrə jurnallarına düşmürdü — müəllimin siyahısında yox idi (davamiyyət / qiymət yazılmırdı).
    Qaydalar :func:`student_group_journals.sync_student`-dir (yalnız ƏLAVƏ: tarixçə sətri olan jurnal, başqa
    jurnalda aktiv olduğu fənn, azad olunduğu fənn, səviyyə fənləri toxunulmur).
    """
    from collections import Counter

    from .student_group_journals import sync_student

    if period is None or record.group_id is None or record.status != "enrolled" or not record.is_active:
        return 0
    counts = Counter()
    sync_student(
        organization=record.organization, actor=by_user, student_id=record.student_id, counts=counts, period=period
    )
    return int(counts["enrollments_added"])


__all__ = ["join_new_group_journals", "move_future_rows"]
