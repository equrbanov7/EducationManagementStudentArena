"""Midterm/kollokvium xanasının «gördüyüm dəyər» yoxlaması (audit 2026-12-09) — ``journal_mark_version``-un tayı.

Problem: Midterm tabının «Yadda saxla» tam POST-u bütün ``kscore__`` xanalarını göndərirdi, boş dəyər isə bazadakı
balı SİLİRDİ. Ssenari: vərəq 10:00-da açılıb (X boş), 10:05-də başqa cihazdan X=15 yazılıb, 10:10-da köhnə vərəqdən
Y yadda saxlananda X="" gedir və 15 silinirdi; brauzer qaralaması da daha yeni dəyərin üzərinə yaza bilərdi.

Qayda (davamiyyət/bal grid-inin ``orig__``/``origsent__`` qaydası ilə eyni məna):

* Yazıla bilən hər xana serverin render etdiyi balı gizli ``korig__<komponent>__<qeydiyyat>`` sahəsində aparır
  (boş xana → ``""``). Ad ``orig__`` deyil: qaralama (``journal_grid.js``) bütün formaların sahələrini bir lüğətdə
  saxlayır, dərs və komponent id-ləri isə üst-üstə düşə bilər.
* Göndərilən dəyər gördüyüm dəyərdirsə xana bu vərəqdə toxunulmayıb — yazılmır (köhnə vərəqin tam POST-u heç nəyi
  silmir / köhnə dəyərə qaytarmır).
* Bazadakı bal gördüyümdən və ``korigsent__``-dəki (cavabı itmiş) öz göndərişlərimdən fərqlidirsə xana YAZILMIR
  (``conflict``); göndərilən dəyər onsuz da bazadadırsa (cavabı itən sorğunun təkrarı) — uğur (``unchanged``).
* Boş dəyər balı yalnız vərəq həmin xanada DOLU dəyər görübsə silir.
* ``korig__`` gəlməyibsə (köhnə açıq qalmış vərəq, API): boş dəyər heç vaxt silmir; dolu dəyər əvvəlki kimi yazılır.
"""

from __future__ import annotations

from decimal import Decimal

from .journal_mark_version import SENT_LIMIT
from .journal_mark_version import _score as _parse
from .journal_mark_version import conflict_message

FIELD_PREFIX = "korig__"
SENT_PREFIX = "korigsent__"
OK, UNCHANGED, CONFLICT = "ok", "unchanged", "conflict"


def seen(post, component_id, enrollment_id) -> dict:
    """POST-dan xananın «gördüyüm dəyər»i (``expected``) və cavabsız göndərişləri (``expected_sent``)."""
    key = f"{component_id}__{enrollment_id}"
    expected = post.get(FIELD_PREFIX + key)
    if expected is None:
        return {}
    return {"expected": expected, "expected_sent": post.get(SENT_PREFIX + key) or ""}


def _same(raw, score) -> bool:
    """Mətn dəyəri (``"15"``, ``"12,5"``, ``""``) bazadakı bala (``Decimal`` və ya ``None``) bərabərdirmi."""
    value = _parse(raw if raw is None else str(raw))
    if value == "invalid":
        return False
    if value is None or score is None:
        return value is None and score is None
    return value == Decimal(score)


def _same_text(left, right) -> bool:
    value = _parse(None if right is None else str(right))
    return value != "invalid" and _same(left, value)


def matches_any(score, expected, sent="") -> bool:
    """Bazadakı bal vərəqin gördüyü dəyərdir və ya bu vərəqin cavabı itmiş göndərişlərindən biridir."""
    if _same(expected, score):
        return True
    candidates = [part.strip() for part in str(sent or "").split(";")[:SENT_LIMIT]]
    return any(part and _same(part, score) for part in candidates)


def verdict(entry, score) -> str:
    """Xana üçün qərar: ``ok`` (yaz) | ``unchanged`` (yazılacaq bir şey yoxdur) | ``conflict`` (köhnə vərəq)."""
    raw = entry.get("score")
    if "expected" not in entry:
        return UNCHANGED if _parse(None if raw is None else str(raw)) is None else OK
    expected = entry["expected"]
    if _same_text(raw, expected):
        return UNCHANGED  # bu vərəqdə toxunulmayıb (gördüyüm boş idisə boş dəyər heç nə silmir)
    if matches_any(score, expected, entry.get("expected_sent")):
        return OK
    return UNCHANGED if _same(raw, score) else CONFLICT


def screen(offering, entries):
    """Kilid altında (açılış ``FOR UPDATE``): ``(yazılacaq sətirlər, toqquşan xanalar, dəyişməyən say)``.

    Çağıran eyni tranzaksiyada ``save_component_scores``-u çağırır — yoxlama ilə yazı arasında başqa yazı girmir."""
    from .models import ComponentScore

    type(offering).objects.select_for_update().filter(pk=offering.pk).exists()
    scores = {
        (str(row.component_id), str(row.enrollment_id)): row.score
        for row in ComponentScore.objects.filter(component__offering=offering, enrollment__offering=offering).only(
            "component_id", "enrollment_id", "score"
        )
    }
    kept, conflicts, unchanged = [], [], 0
    for entry in entries:
        target = (str(entry["component_id"]), str(entry["enrollment_id"]))
        decision = verdict(entry, scores.get(target))
        if decision == OK:
            kept.append(entry)
        elif decision == CONFLICT:
            conflicts.append("__".join(target))
        else:
            unchanged += 1
    return kept, conflicts, unchanged


def save(offering, entries, *, by_user) -> dict:
    """``kollokvium_save``-in yazısı: :func:`screen` + ``save_component_scores`` BİR tranzaksiyada.

    Qaytarır ``journal_autosave.saved``-in açarları: ``sent``, ``written``, ``rejected``, ``conflict_cells``,
    ``unchanged`` (audit izi ``save_component_scores``-da qalır — yalnız həqiqətən dəyişən xanalar)."""
    from django.db import transaction

    from . import gradebook

    with transaction.atomic():
        kept, conflicts, unchanged = screen(offering, entries)
        result = gradebook.save_component_scores(
            offering=offering, entries=kept, by_user=by_user, bypass_edit_window=True, report=True
        )
    return {
        "sent": len(entries),
        "written": result["written"],
        "rejected": result["rejected"],
        "conflict_cells": conflicts,
        "unchanged": unchanged,
    }


__all__ = ["FIELD_PREFIX", "SENT_PREFIX", "conflict_message", "matches_any", "save", "screen", "seen", "verdict"]
