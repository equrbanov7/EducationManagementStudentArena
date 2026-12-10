"""``unlink_transfer_carry_20261210`` — MR-001382: bir tələbənin 233 İT ing jurnallarından gələn q/b köçürməsi ayrılır.

Qaydalar: :mod:`apps.registrar.carry_unlink_2026_12_10` (sabit id-lər). DEFOLT DRY-RUN. ``--undo --batch <id>`` yalnız
həmin qaçışı geri qaytarır. Çıxış və arqumentlər ``unlink_qiyabi_carry_20261123`` ilə eynidir (``carry_unlink:``).
"""

from __future__ import annotations

from ... import carry_unlink_2026_12_10 as spec
from .unlink_qiyabi_carry_20261123 import Command as UnlinkCarryCommand


class Command(UnlinkCarryCommand):
    help = "MR-001382: 234 İT ing tələbəsinin 233 İT ing jurnallarından gələn köçürməsi ayrılır; defolt dry-run."

    def plan(self):
        return spec.plan()
