"""``unlink_transfer_carry_mr926_20261210`` — MR-000926: bir tələbənin 136 Sİ ing jurnalından gələn q/b köçürməsi ayrılır.

Qaydalar: :mod:`apps.registrar.carry_unlink_2026_12_10_mr926` (sabit id-lər). DEFOLT DRY-RUN. ``--undo --batch <id>``
yalnız həmin qaçışı geri qaytarır. Çıxış və arqumentlər ``unlink_qiyabi_carry_20261123`` ilə eynidir (``carry_unlink:``).
"""

from __future__ import annotations

from ... import carry_unlink_2026_12_10_mr926 as spec
from .unlink_qiyabi_carry_20261123 import Command as UnlinkCarryCommand


class Command(UnlinkCarryCommand):
    help = "MR-000926: 136 Si-2 tələbəsinin 136 Sİ ing jurnalından gələn köçürməsi ayrılır; defolt dry-run."

    def plan(self):
        return spec.plan()
