"""Sərbəst iş lövhəsinin «gördüyüm dəyər» yoxlaması və POST-u (sahib 2026-12-23) — ``kollokvium_version``-un tayı.

Lövhə BÜTÜN xanaları göndərir: əvvəl açılmış vərəq başqa yerdə yazılmış balı boş/köhnə dəyərlə əvəz edirdi. İndi hər
yazıla bilən xana gizli ``sworig__<mövzu>__<qeydiyyat>`` sahəsində gördüyünü aparır (çeklist «0»/«1», bal «»/«4.5»).
"""

from __future__ import annotations

from . import selfwork_points as rules

SEEN_PREFIX = "sworig__"
OK, UNCHANGED, CONFLICT = "ok", "unchanged", "conflict"


def cells_from_post(post) -> list[dict]:
    """``sw__<mövzu>__<qeydiyyat>`` = 0|1 və ``swp__…`` = «»|1…max → ``selfwork_marks.set_selfwork_marks`` xanaları.

    Lövhə yalnız TAM bal təklif edir (+ cari kəsr bal dəyişməz qalsın deyə); dəyər servis qatında yoxlanır."""
    cells = []
    for key, raw in post.items():
        parts = key.split("__", 2)
        if len(parts) != 3 or parts[0] not in ("sw", "swp"):
            continue
        cell = {
            "topic_id": parts[1],
            "enrollment_id": parts[2],
            "done": raw == "1" if parts[0] == "sw" else bool((raw or "").strip()),
        }
        if parts[0] == "swp":
            cell["points"] = (raw or "").strip()
        seen = post.get(f"{SEEN_PREFIX}{parts[1]}__{parts[2]}")
        if seen is not None:
            cell["expected"] = seen.strip()
        cells.append(cell)
    return cells


def _stored(mark, topic):
    return rules.effective_points(mark, topic) if rules.is_graded(mark) else None


def _seen(cell, topic):
    """Vərəqin gördüyü effektiv bal (``None`` — qiymət yox idi); pozuq dəyər heç nəyə bərabər deyil."""
    if "points" not in cell:
        return topic.max_points if cell["expected"] == "1" else None
    try:
        return rules.parse_points(cell["expected"])
    except ValueError:
        return "invalid"


def verdict(cell, topic, mark, done, points) -> str:
    """``ok`` (yaz) | ``unchanged`` (bu vərəqdə toxunulmayıb və ya onsuz da bazadadır) | ``conflict``."""
    stored = _stored(mark, topic)
    wanted = (points if points is not None else topic.max_points) if done else None
    if "expected" not in cell:
        # Gördüyünü deməyən göndəriş (köhnə açıq vərəq, gecikmiş sorğu): boş dəyər heç vaxt silmir, dolu dəyər yalnız
        # BOŞ xanaya yazılır. Bazada başqa bal varsa — əvəz olunmur, toqquşma kimi göstərilir (sahib 2026-12-25).
        if wanted is None or stored == wanted:
            return UNCHANGED
        return OK if stored is None else CONFLICT
    seen = _seen(cell, topic)
    if wanted == seen:
        return UNCHANGED
    if stored == seen:
        return OK
    return UNCHANGED if stored == wanted else CONFLICT


def current_text(mark, topic) -> str:
    return rules.display(_stored(mark, topic))


def save(offering, post, *, by_user, request=None) -> dict:
    """Lövhə POST-u → ``cell_save_report`` açarları (toqquşan və qayda ilə yazılmayan xanalar tələbə üzrə)."""
    from . import cell_save_report, selfwork_marks
    from .gradebook import journal_is_locked

    cells = cells_from_post(post)
    if journal_is_locked(offering):
        return cell_save_report.empty(sent=len(cells), closed=True)
    report = cell_save_report.empty(sent=len(cells))
    # allow_locked=False — pəncərə bitibsə → sənədli düzəliş rejimi
    selfwork_marks.set_selfwork_marks(
        offering=offering, cells=cells, by_user=by_user, allow_locked=False, report=report, request=request
    )
    return report


__all__ = ["SEEN_PREFIX", "cells_from_post", "current_text", "save", "verdict"]
