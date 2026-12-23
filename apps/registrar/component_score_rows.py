"""``save_component_scores``-un sətir köməkçiləri: toplu yazı, dəyərin oxunması, audit sətri, yazılmayan xana.

``gradebook_components`` modul-ölçü büdcəsinə görə bölünüb (2026-12-23) — davranış dəyişməyib.
"""

from __future__ import annotations

from decimal import Decimal

from . import final_results_store, grade_audit
from .models import ComponentScore


def skip(skipped, entry, reason, row=None) -> None:
    """Qayda ilə yazılmayan DƏYİŞİKLİYİ ``skipped`` siyahısına salır (sahib 2026-12-23: «səssiz itməsin»).

    ``reason``: ``locked`` (redaktə müddəti bitib) | ``exam`` (bal imtahandan gəlib) | ``gone`` (tələbə / komponent
    artıq jurnalda yoxdur). Göndərilən dəyər onsuz da bazadadırsa itən bir şey yoxdur — siyahıya düşmür."""
    if skipped is None:
        return
    raw = str(entry.get("score") if entry.get("score") is not None else "").strip()
    if row is None and not raw:
        return
    if row is not None and raw and _parse_finite(raw) == row.score:
        return
    skipped.append({"enrollment_id": str(entry.get("enrollment_id")), "reason": reason})


def _flush_component_scores(*, to_delete, to_create, to_update, now):
    """Toplu yazı: silinənlər → yeni sətirlər (bir INSERT) → mövcud sətirlər (bir UPDATE).

    ``update_or_create`` mövcud sətri HƏR dəfə yenidən yazırdı (bal dəyişməsə də —
    ``entered_by``/``updated_at``); bu davranış saxlanılır, sadəcə bir sorğu ilə.
    ``bulk_update`` ``auto_now``-u özü qoymur — ``updated_at`` burada təyin olunur."""
    if to_delete:
        ComponentScore.objects.filter(pk__in=to_delete).delete()
    if to_create:
        ComponentScore.objects.bulk_create(to_create)
    if to_update:
        for score in to_update:
            score.updated_at = now
        ComponentScore.objects.bulk_update(to_update, ["score", "entered_by", "updated_at"])
    final_results_store.touch_enrollments({score.enrollment_id for score in [*to_create, *to_update]})


def _parse_finite(raw):
    """J-03: bal mətni → sonlu ``Decimal``; rəqəm olmayan / NaN / Infinity → ``None``."""
    try:
        value = Decimal(str(raw).strip())
    except (ArithmeticError, TypeError, ValueError):
        return None
    return value if value.is_finite() else None


def _component_change(component, enrollment, old_score, new_score):
    return {
        "student": grade_audit.student_label(enrollment),
        "item": component.name,
        "old": grade_audit.score_repr(old_score),
        "new": grade_audit.score_repr(new_score),
    }
