"""MR-000926 (2026-12-10): 136 Si-2 tələbəsinin 136 Sİ ing jurnalından gələn «əvvəlki jurnal» q/b köçürməsi ayrılır.

Tələbə əvvəldən 136 Si-2-də oxuyur; hesabı səhvən əvvəlcə 136 Sİ ing-ə bağlı olduğu üçün həmin qrupun «Psixologiya»
jurnalında ona bir q/b (28.10, yeganə qeyd) yazılıb və :mod:`.guest_merge` onu 136 Si-2 jurnalının buraxılış həddinə
əlavə edib. Qayda MR-001382 ilə eynidir (:mod:`.carry_unlink_2026_12_10`): sələfin ``superseded_by``-ı boşaldılır
(``dropped`` qalır, xanalar SİLİNMİR), hədəfin ``absence_hours``-u yenidən hesablanır; ``undo`` həmin ``batch``-ı geri bağlayır.
"""

from __future__ import annotations

from .carry_unlink_2026_11_23 import Plan

STUDENT_ID = 9142
TARGET_GROUP = "ad456b2c-7b72-40fe-8235-4559dbd7a7d6"  # 136 Si-2
TARGET_NAME = "136 Si-2"
SOURCE_GROUP = "8a5ce079-928b-44d8-ab80-3b9bc2892725"  # 136 Sİ ing
SOURCE_NAME = "136 Sİ ing"
RESOURCE = "registrar.carry_unlink_20261210_mr926"
REASON = "MR-000926: 136 Sİ ing jurnalından gələn q/b köçürməsi ayrıldı (tələbə 136 Si-2-də oxuyur)"
UNDO_REASON = "MR-000926: ayrılmış «əvvəlki jurnal» köçürməsinin geri bağlanması"


def plan() -> Plan:
    """Sabitlər çağırış anında oxunur (testlər onları patch edir)."""
    return Plan(
        TARGET_GROUP, TARGET_NAME, SOURCE_GROUP, SOURCE_NAME, RESOURCE, REASON, UNDO_REASON, student_id=STUDENT_ID
    )


__all__ = ["SOURCE_GROUP", "STUDENT_ID", "TARGET_GROUP", "plan"]
