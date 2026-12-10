"""MR-001382 (2026-12-10): 233 İT ing → 234 İT ing köçürülmüş TƏK tələbənin «əvvəlki jurnal» q/b köçürməsi ayrılır.

Dekanlıq: tələbə 2025-ci ildə akademik məzuniyyətə çıxıb, bu tədris ilində 234 İT ing qrupunda oxuyur; rəsmi köçürmə gec
qeydə alındığı üçün 233 İT ing jurnallarında semestr boyu q/b yığılıb və :mod:`.guest_merge` onları 234 İT ing
jurnallarının buraxılış həddinə əlavə edib (tələbə həddi keçmiş sayılır). Həmin q/b-lər yalnız qeydiyyat artefaktıdır.

Qayda MR-000675 ilə eynidir (:mod:`.carry_unlink_2026_11_23`), yalnız hədəf TƏK tələbənin cari ``enrolled``
qeydiyyatlarıdır: sələfin ``superseded_by``-ı boşaldılır (``dropped`` qalır, xanalar SİLİNMİR), hədəfin
``absence_hours``-u yenidən hesablanır; ``undo`` həmin ``batch``-ı geri bağlayır.
"""

from __future__ import annotations

from .carry_unlink_2026_11_23 import Plan

STUDENT_ID = 3897
TARGET_GROUP = "729f8452-1490-455f-9251-0222d19d1a1c"  # 234 İT ing
TARGET_NAME = "234 İT ing"
SOURCE_GROUP = "31bbf1f8-9360-4a12-8c86-ce4d7b40df69"  # 233 İT ing
SOURCE_NAME = "233 İT ing"
RESOURCE = "registrar.carry_unlink_20261210"
REASON = "MR-001382: 233 İT ing jurnallarından gələn q/b köçürməsi ayrıldı (tələbə 234 İT ing-də oxuyur)"
UNDO_REASON = "MR-001382: ayrılmış «əvvəlki jurnal» köçürməsinin geri bağlanması"


def plan() -> Plan:
    """Sabitlər çağırış anında oxunur (testlər onları patch edir)."""
    return Plan(
        TARGET_GROUP, TARGET_NAME, SOURCE_GROUP, SOURCE_NAME, RESOURCE, REASON, UNDO_REASON, student_id=STUDENT_ID
    )


__all__ = ["SOURCE_GROUP", "STUDENT_ID", "TARGET_GROUP", "plan"]
