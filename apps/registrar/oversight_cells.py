"""«Dəyişikliklərə nəzarət» — tapıntı sətrinin xanaları: jurnal, tələbə, dərs, əvvəl → sonra (sahib 2026-12-15).

Sahib: «üzərinə klik edəndə modal açılsın, izah kimi — əvvəl belə idi, sonra belə oldu». Kabinet
(:mod:`apps.accounts.services.change_oversight_detail`) qaydaya uyğun audit xanalarını seçir; bu modul onları
EKRAN üçün hazırlayır — jurnal «Dəyişiklik tarixçəsi» ilə EYNİ göstərmə qaydaları (``journal_history``):
«iə 8» → «i/e 8», dərs növü aktiv dildə, ``enrollment:<id>`` etiketi tələbə adına çevrilir. YALNIZ OXU.

Giriş xanası: ``{"journal_id", "kind", "created_at", "student", "item", "old", "new", "reason"}``.
Çıxış: jurnallar üzrə qruplar (ilk xananın vaxtına görə), hər jurnalda xanalar vaxt sırası ilə; ümumi tavan
``limit`` jurnallar arasında ƏDALƏTLƏ bölünür — bir jurnalın 300 xanası qalan jurnalları ekrandan sıxışdırmır.
"""

from __future__ import annotations

from django.urls import reverse
from django.utils import timezone
from django.utils.translation import pgettext

from core.http_ids import parse_uuid

CTX = "accounts.change_oversight"
_ENROLLMENT_PREFIX = "enrollment:"


def fair_caps(counts: dict, budget: int) -> dict:
    """Hər açara ``budget``-dən ədalətli pay (su doldurma): kiçik qruplar tam, qalan büdcə böyüklərə."""
    caps = {key: 0 for key in counts}
    remaining = {key: value for key, value in counts.items() if value > 0}
    while budget > 0 and remaining:
        share = max(1, budget // len(remaining))
        for key in list(remaining):
            take = min(share, remaining[key], budget)
            caps[key] += take
            remaining[key] -= take
            budget -= take
            if remaining[key] <= 0:
                del remaining[key]
            if budget <= 0:
                break
    return caps


def _kind_label(kind: str) -> str:
    from .journal_history import kind_label

    if kind == "mark_refused":
        return pgettext(CTX, "Rədd edilən cəhd (xana kilidli)")
    return str(kind_label(kind))


def _enrollment_names(cells) -> dict:
    """``enrollment:<uuid>`` etiketləri → tələbə adı (TƏK sorğu; yalnız göstərilən xanalar üçün)."""
    wanted = {}
    for cell in cells:
        label = str(cell.get("student") or "")
        if label.startswith(_ENROLLMENT_PREFIX):
            parsed = parse_uuid(label[len(_ENROLLMENT_PREFIX) :])
            if parsed is not None:
                wanted[label] = parsed
    if not wanted:
        return {}
    from . import grade_audit
    from .models import Enrollment

    rows = Enrollment.objects.filter(pk__in=set(wanted.values())).select_related("student")
    by_id = {row.pk: grade_audit.student_label(row) for row in rows}
    return {label: by_id[pk] for label, pk in wanted.items() if pk in by_id}


def _value(raw) -> str:
    from .journal_history import display_mark

    return display_mark(str(raw if raw is not None and raw != "" else "—"))


def _cell(cell, names) -> dict:
    from .journal_history import localize_lesson_item, row_date

    student = localize_lesson_item(str(cell.get("student") or ""))
    item = localize_lesson_item(str(cell.get("item") or ""))
    if student == "academic-record":
        student = pgettext(CTX, "Akademik qeyd")
    created = cell.get("created_at")
    local = timezone.localtime(created) if created is not None and timezone.is_aware(created) else created
    return {
        "time": local.strftime("%d.%m.%Y %H:%M") if local else "",
        "student": names.get(student, student) or "—",
        "item": item or "—",
        "date": row_date(item, student),
        "old": _value(cell.get("old")),
        "new": _value(cell.get("new")),
        "kind_label": _kind_label(str(cell.get("kind") or "")),
        "reason": str(cell.get("reason") or "")[:500],
    }


def _journal_url(journal_id) -> str:
    try:
        return reverse("registrar:journal_detail", args=[journal_id])
    except Exception:  # noqa: BLE001 — keçid yoxdursa sadəcə mətn göstərilir
        return ""


def present(cells: list[dict], *, limit: int) -> dict:
    """Xanalar → ``{"total", "shown", "truncated", "journals": [{"id", "label", "url", "total", "shown", "cells"}]}``."""
    from .exam_score_oversight import offering_labels

    order: list = []
    by_journal: dict = {}
    for cell in cells:
        key = str(cell.get("journal_id") or "")
        if key not in by_journal:
            by_journal[key] = []
            order.append(key)
        by_journal[key].append(cell)
    caps = fair_caps({key: len(by_journal[key]) for key in order}, limit)
    shown_cells = [cell for key in order for cell in by_journal[key][: caps[key]]]
    names = _enrollment_names(shown_cells)
    labels = offering_labels(order)
    journals = []
    for key in order:
        meta = labels.get(key)
        journals.append(
            {
                "id": key,
                "label": meta["label"] if meta else (key or "—"),
                "url": _journal_url(key) if meta else "",
                "total": len(by_journal[key]),
                "shown": caps[key],
                "cells": [_cell(cell, names) for cell in by_journal[key][: caps[key]]],
            }
        )
    total = len(cells)
    return {"total": total, "shown": len(shown_cells), "truncated": len(shown_cells) < total, "journals": journals}


__all__ = ["fair_caps", "present"]
