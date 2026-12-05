"""Fənnin RƏSMİ saatı və müəllimin jurnal saatı — plan sətrinin iki ayrı hissəsi (sahib 2026-12-05).

Sahib: «dərs yükünü açanda iki hissə olsun: müəllimin jurnalda yazacağı saat (məs. mühazirə 25 + seminar 10 = 35)
və fənnin öz rəsmi saatı (məs. 45 = 30 mühazirə + 15 seminar) — rəsmi saatı doldurmaq MƏCBURİDİR».

* Müəllimin hissəsi — mövcud ``lecture_plan`` / ``seminar_plan`` / ``lab_plan`` (bir axın / qrup üçün; bölgü, jurnal
  həddi və mühasibat onu oxuyur — DƏYİŞMİR).
* Rəsmi hissə — ``official_lecture_hours`` / ``official_seminar_hours`` / ``official_lab_hours`` (bir qrup üçün).
  Fərq (rəsmi − müəllimin yazdığı) jurnalda «Passiv» dərslərlə avtomatik doldurulur (``registrar.passive_autofill``).

MƏCBURİLİK yalnız sətir modalının yolundadır (``row_save`` görünüşü, gövdədə rəsmi sahələr VAR): idxallar, sehrbaz və
köhnə API çağırışları rəsmi sahə göndərmir — onların davranışı dəyişmir (0 = «rəsmi saat yazılmayıb»).
"""

from __future__ import annotations

from django.utils.translation import pgettext

from ..constants import RowKind
from .scoping import WorkloadDenied

_CTX = "workload.official_hours"

#: Növ → (rəsmi sahə, müəllimin plan sahəsi).
OFFICIAL_FIELDS = {
    "lecture": ("official_lecture_hours", "lecture_plan"),
    "seminar": ("official_seminar_hours", "seminar_plan"),
    "lab": ("official_lab_hours", "lab_plan"),
}

OFFICIAL_REQUIRED = "workload.official_hours_required"
OFFICIAL_BELOW_PLAN = "workload.official_below_plan"
INPUT_CODES = frozenset({OFFICIAL_REQUIRED, OFFICIAL_BELOW_PLAN})


def _kind_label(kind: str) -> str:
    return {
        "lecture": pgettext(_CTX, "Mühazirə"),
        "seminar": pgettext(_CTX, "Seminar"),
        "lab": pgettext(_CTX, "Laboratoriya"),
    }[kind]


def _number(value) -> int:
    """Boş / yanlış dəyər → 0 (düzgünlüyü ``tasks._coerce`` yoxlayır — mənfi, kəsr və s.)."""
    text = str(value if value is not None else "").strip()
    return int(text) if text.isdigit() else 0


def official_hours(row) -> dict:
    """Sətrin rəsmi saatı növ üzrə (bir qrup üçün): ``{"lecture": 30, "seminar": 15, "lab": 0}``."""
    return {kind: int(getattr(row, field, 0) or 0) for kind, (field, _plan) in OFFICIAL_FIELDS.items()}


def has_official(row) -> bool:
    return any(official_hours(row).values())


def prepare_official(payload: dict, row=None) -> dict:
    """Modal gövdəsi: boş rəsmi sahə → 0; sonra məcburilik və «müəllimin saatı rəsmidən çox ola bilməz» yoxlanır.

    Gövdədə rəsmi sahə YOXDURSA (köhnə çağırış) — heç nə yoxlanmır, gövdə olduğu kimi qayıdır.
    """
    if not any(field in payload for field, _plan in OFFICIAL_FIELDS.values()):
        return payload
    data = dict(payload)
    for field, _plan in OFFICIAL_FIELDS.values():
        if field in data and not str(data[field] if data[field] is not None else "").strip():
            data[field] = 0
    row_kind = str(data.get("row_kind") or getattr(row, "row_kind", "") or RowKind.TEACHING)
    if row_kind != RowKind.TEACHING:
        return data

    def value(field):
        return _number(data[field]) if field in data else int(getattr(row, field, 0) or 0)

    official = {kind: value(field) for kind, (field, _plan) in OFFICIAL_FIELDS.items()}
    plan = {kind: value(plan_field) for kind, (_field, plan_field) in OFFICIAL_FIELDS.items()}
    if not any(official.values()):
        raise WorkloadDenied(
            OFFICIAL_REQUIRED,
            pgettext(
                _CTX,
                "Fənnin rəsmi saatını yazın (bir qrup üçün mühazirə, seminar, laboratoriya) — bu hissə məcburidir.",
            ),
        )
    for kind in OFFICIAL_FIELDS:
        if plan[kind] > official[kind]:
            raise WorkloadDenied(
                OFFICIAL_BELOW_PLAN,
                pgettext(
                    _CTX,
                    "%(kind)s: müəllimin jurnal saatı (%(plan)s) fənnin rəsmi saatından (%(official)s) çox ola bilməz.",
                )
                % {"kind": _kind_label(kind), "plan": plan[kind], "official": official[kind]},
            )
    return data


__all__ = [
    "INPUT_CODES",
    "OFFICIAL_BELOW_PLAN",
    "OFFICIAL_FIELDS",
    "OFFICIAL_REQUIRED",
    "has_official",
    "official_hours",
    "prepare_official",
]
