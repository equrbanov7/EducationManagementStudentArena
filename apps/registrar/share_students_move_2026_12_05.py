"""MR-001180 (2026-12-05): 935 BM «İxtisasyönümlü xarici dil-2» — 2 tələbə Yeganə xanımın payından Aytac xanımın payına.

Jurnal (``9b213b20``) iki müəllim arasında tələbə üzrə bölünüb (``JournalShare``): Aytac Salmanlı (8361) və Yeganə
Hidayətova (8227). Yeganə xanım: Həsənzadə Nərgiz və Mehdiyev Sübhan onun siyahısından çıxsın — ikisi də Aytac xanımın
siyahısında olmalıdır. Qaydalar və qoruyucular :mod:`.share_students_move`-dədir (sabitlər yalnız buradadır).
"""

from __future__ import annotations

from . import share_students_move as core

RESOURCE = "registrar.share_students_move_20261205"
REASON = (
    "MR-001180: 935 BM «İxtisasyönümlü xarici dil-2» — tələbə Yeganə Hidayətovanın payından Aytac Salmanlının payına"
)
UNDO_REASON = "MR-001180: köçürülmüş tələbələrin əvvəlki paya qaytarılması"

OFFERING_ID = "9b213b20-2f8a-459d-ad20-841bfebdbcaf"  # 935 BM «İxtisasyönümlü xarici dil-2»
SUBJECT_MARK = "xtisasyönümlü xarici dil"  # «İ».casefold() = «i̇» — baş hərf daxil edilmir
AYTAC, YEGANE = 8361, 8227
#: (qeydiyyat id prefiksi, haradan — müəllim id, haraya — müəllim id)
MOVES = (
    ("9388b4eb", YEGANE, AYTAC),  # Həsənzadə Nərgiz
    ("f15219cc", YEGANE, AYTAC),  # Mehdiyev Sübhan
)


def run(*, organization, actor, counts, batch: str) -> str:
    return core.run(
        organization=organization,
        actor=actor,
        counts=counts,
        batch=batch,
        offering_id=OFFERING_ID,
        moves=MOVES,
        resource=RESOURCE,
        reason=REASON,
        subject_mark=SUBJECT_MARK,
    )


def undo(*, organization, actor, counts, batch: str) -> None:
    core.undo(organization=organization, actor=actor, counts=counts, batch=batch, resource=RESOURCE, reason=UNDO_REASON)


__all__ = ["MOVES", "OFFERING_ID", "run", "undo"]
