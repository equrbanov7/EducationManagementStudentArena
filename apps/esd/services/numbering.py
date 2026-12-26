"""Reyestr nömrəsi: ``<prefiks>-<il>-<6 rəqəm>`` — təşkilat + prefiks + il üzrə boşluqsuz.

Sayğac sətri kilidlənir və nömrə qeydiyyatla EYNİ tranzaksiyada yazılır: geri qayıdış nömrəni də qaytarır.
"""

from __future__ import annotations

from django.db import transaction

from ..models import NumberCounter


def next_registration_number(organization, prefix: str, year: int) -> str:
    if not transaction.get_connection().in_atomic_block:
        raise RuntimeError("registration numbers must be assigned inside a transaction")
    NumberCounter.objects.get_or_create(organization=organization, prefix=prefix, year=year)
    counter = NumberCounter.objects.select_for_update().get(organization=organization, prefix=prefix, year=year)
    counter.last_number += 1
    counter.save(update_fields=["last_number"])
    return f"{prefix}-{year}-{counter.last_number:06d}"


__all__ = ["next_registration_number"]
