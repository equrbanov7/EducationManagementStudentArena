"""«Plan sətri» krediti məcburidir (sahib 2026-12-06: «fənnin krediti önəmlidir, bunu yazmadan icazə vermə»).

Yalnız istifadəçi yolu (``row_save`` endpoint-i, modal gövdəsində ``credits`` / ``credits_value`` var) və yalnız dərs
sətri (``row_kind=teaching``). «Hesabat üçün əsas kredit» boşdursa, amma «Plandakı kredit» mətnində ədəd varsa
(«6» və ya «6 / 7») — ilk ədəd götürülür; heç biri yoxdursa ``workload.credits_required`` (400).
"""

from __future__ import annotations

import re

from ..constants import RowKind
from .row_field_limits import MAX_CREDITS
from .scoping import WorkloadDenied

CREDITS_REQUIRED = "workload.credits_required"
CREDITS_TOO_LARGE = "workload.number_too_large"


def _int(value) -> int:
    text = str(value if value is not None else "").strip()
    return int(text) if text.isdigit() else 0


def prepare_credit(payload: dict, row=None) -> dict:
    if "credits" not in payload and "credits_value" not in payload:
        return payload
    row_kind = str(payload.get("row_kind") or getattr(row, "row_kind", "") or RowKind.TEACHING)
    if row_kind != RowKind.TEACHING:
        return payload
    data = dict(payload)
    value = _int(data["credits_value"]) if "credits_value" in data else int(getattr(row, "credits_value", 0) or 0)
    text = str(data["credits"] if "credits" in data else getattr(row, "credits", "") or "")
    if value <= 0:
        match = re.search(r"\d+", text)
        value = int(match.group()) if match else 0
        if value > 0:
            data["credits_value"] = value
    if value <= 0:
        raise WorkloadDenied(
            CREDITS_REQUIRED,
            "Fənnin kreditini yazın («Kredit» bölməsi) — kreditsiz plan sətri saxlanmır.",
        )
    # Sahib 2026-12-19: kredit ən çox 60 — «Plandakı kredit» mətnindəki hər ədəd («6 / 7») və əsas kredit.
    if value > MAX_CREDITS or any(int(number) > MAX_CREDITS for number in re.findall(r"\d+", text)):
        raise WorkloadDenied(CREDITS_TOO_LARGE, f"Kredit ən çox {MAX_CREDITS} ola bilər.")
    if not text.strip():
        data["credits"] = str(value)
    return data
