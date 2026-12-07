"""MR-001242 / MR-000384 (2026-12-07): 236 SBİO «Ümumi kimya» — seminar/lab müəlliminin payına çatışmayan 2 tələbə.

Müəllimin (id 9549) bu jurnaldakı payı sadalanan tələbə siyahısı ilə məhdudlaşıb; 2 tələbə jurnalda ``enrolled``-dir
(Lab-1-dədir), amma siyahıda yoxdur — müəllim onları nə seminarda, nə Lab-1-də görür (41 əvəzinə 39). Qaydalar və
geri qaytarma :mod:`.share_students_fix_2026_11_20`-dəkidir (MR-000607 nümunəsi); bu modul yalnız sabitləri verir.
"""

from __future__ import annotations

from collections import Counter

from . import share_students_fix_2026_11_20 as core

REASON = "MR-001242: 236 SBİO «Ümumi kimya» — seminar/lab müəlliminin payına jurnalda oxuyan 2 tələbə əlavə edildi"
UNDO_REASON = "MR-001242: müəllimin payına əlavə edilmiş tələbələrin geri qaytarılması"

OFFERING_ID = "648d7125-c379-4ef0-8371-e921ee42a7a8"  # 236 SBİO «Ümumi kimya»
SUBJECT_MARK = "ümumi kimya"
TEACHER_ID = 9549  # seminar + Lab-1 müəllimi
#: Qeydiyyat id prefiksləri (açılışın ``enrolled`` sətirləri arasında hər biri dəqiq bir sətir).
ENROLLMENT_PREFIXES = ("abc885bd", "659b52f9")

new_batch = core.new_batch


def run(*, organization, actor, counts: Counter, batch: str) -> str:
    return core.run(
        organization=organization,
        actor=actor,
        counts=counts,
        batch=batch,
        offering_id=OFFERING_ID,
        teacher_id=TEACHER_ID,
        prefixes=ENROLLMENT_PREFIXES,
        subject_mark=SUBJECT_MARK,
        reason=REASON,
    )


def undo(*, organization, actor, counts: Counter, batch: str) -> None:
    core.undo(organization=organization, actor=actor, counts=counts, batch=batch, reason=UNDO_REASON)


__all__ = ["ENROLLMENT_PREFIXES", "OFFERING_ID", "SUBJECT_MARK", "TEACHER_ID", "new_batch", "run", "undo"]
