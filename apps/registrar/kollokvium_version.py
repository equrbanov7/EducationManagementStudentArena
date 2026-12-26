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
* Cavabı itmiş BOŞ göndəriş (balın silinməsi) ``korigsent__``-də ``-`` kimi gəlir (2026-12-25): bazada bal yoxdursa bu,
  vərəqin öz silməsidir — ondan sonra yazılan bal toqquşma sayılmır, əvvəlki bala qayıdış da yazılır.
* ``korig__`` gəlməyibsə (köhnə açıq qalmış vərəq, API): yalnız boş xanaya yeni bal yazılır.
"""

from __future__ import annotations

from decimal import Decimal

from .journal_mark_version import SENT_LIMIT
from .journal_mark_version import _score as _parse
from .journal_mark_version import conflict_message, stale, timing

FIELD_PREFIX = "korig__"
SENT_PREFIX = "korigsent__"
SENT_EMPTY = "-"  # ``korigsent__``-də «boş göndərmişəm» (journal_cell_state.js ``EMPTY``)
OK, UNCHANGED, CONFLICT = "ok", "unchanged", "conflict"


def seen(post, component_id, enrollment_id) -> dict:
    """POST-dan xananın «gördüyüm dəyər»i (``expected``) və cavabsız göndərişləri (``expected_sent``)."""
    key = f"{component_id}__{enrollment_id}"
    expected = post.get(FIELD_PREFIX + key)
    if expected is None:
        return {}
    return {"expected": expected, "expected_sent": post.get(SENT_PREFIX + key) or "", **timing(post, key)}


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
    if score is None:
        return SENT_EMPTY in candidates  # öz silməmiz çatıb, cavabı itib
    return any(part and _same(part, score) for part in candidates)


def _text(score) -> str:
    return "" if score is None else f"{Decimal(score).normalize():f}"


def verdict(entry, score) -> str:
    """Xana üçün qərar: ``ok`` (yaz) | ``unchanged`` (yazılacaq bir şey yoxdur) | ``conflict`` (köhnə vərəq)."""
    raw = entry.get("score")
    if "expected" not in entry:
        if _parse(None if raw is None else str(raw)) is None or _same(raw, score):
            return UNCHANGED
        return OK if score is None else CONFLICT
    expected = entry["expected"]
    sent = str(entry.get("expected_sent") or "")
    if _same_text(raw, expected) and sent and not _same(raw, score) and matches_any(score, expected, sent):
        return OK  # öz cavabı itmiş yazımız bazadadır, müəllim isə əvvəlki dəyərə qaytarıb (sahib 2026-12-23)
    if _same_text(raw, expected):
        if sent.strip() and not _same(raw, score) and _parse(None if raw is None else str(raw)) is not None:
            # Cavabsız göndərişdən sonra müəllim gördüyü BALA qayıdıb, bazada isə nə o, nə öz göndərişidir (başqa
            # cihaz yazıb): «dəyişməyib» demək ekrandakı balı yazılmış göstərərdi (2026-12-25).
            return CONFLICT
        return UNCHANGED  # bu vərəqdə toxunulmayıb (gördüyüm boş idisə boş dəyər heç nə silmir)
    if matches_any(score, expected, entry.get("expected_sent")):
        return OK
    return UNCHANGED if _same(raw, score) else CONFLICT


def _confirm(row, entry) -> None:
    """Bazadakı bal təkrar SEÇİLİB («10 → 15 → 10», 15 hələ yoldadır): xananın vaxtı bu seçimə çəkilir.

    Əvvəl yazı olmadığı üçün vaxt köhnə qalırdı və gec çatan «15» son seçimin üstünə yazılırdı (QA 2026-12-26)."""
    from django.utils import timezone

    from core.rls import journal_unlock

    from .models import ComponentScore

    now = timezone.now()
    at = min(entry.get("typed_at") or now, now)
    if at > row.updated_at:
        with journal_unlock():  # bal dəyişmir — yalnız vaxtı; redaktə müddəti ``created_at``-dan sayılır
            ComponentScore.objects.filter(pk=row.pk).update(updated_at=at)


def screen(offering, entries, *, skipped=None):
    """Kilid altında (açılış ``FOR UPDATE``): ``(yazılacaq sətirlər, toqquşan xanalar, dəyişməyən say)``.

    Çağıran eyni tranzaksiyada ``save_component_scores``-u çağırır — yoxlama ilə yazı arasında başqa yazı girmir.
    RİM-in rəsmi düzəliş etdiyi xana (``rim_item_locks``) yazılmır: ``skipped``-ə düşür, sətrə bazadakı bal
    (``corrected_value``) yazılır."""
    from . import rim_item_locks
    from .models import ComponentScore

    type(offering).objects.select_for_update().filter(pk=offering.pk).exists()
    rows = {
        (str(row.component_id), str(row.enrollment_id)): row
        for row in ComponentScore.objects.filter(component__offering=offering, enrollment__offering=offering).only(
            "component_id", "enrollment_id", "score", "updated_at", "exam_source"
        )
    }
    scores = {ids: row.score for ids, row in rows.items()}
    corrected = rim_item_locks.component_keys(offering, {entry["enrollment_id"] for entry in entries})
    kept, conflicts, unchanged = [], {}, 0
    for entry in entries:
        target = (str(entry["component_id"]), str(entry["enrollment_id"]))
        decision = verdict(entry, scores.get(target))
        if decision == OK:
            sent = str(entry.get("expected_sent") or "")
            own = bool(sent) and matches_any(scores.get(target), "invalid", sent)
            if _same(entry.get("score"), scores.get(target)):
                decision = UNCHANGED
            elif stale(entry, rows.get(target), own=own):
                decision = CONFLICT  # vərəq görəndən SONRA başqa cihazda yazılıb (2026-12-23/24)
        if decision != UNCHANGED and target in corrected:
            entry["corrected_value"] = _text(scores.get(target))
            if skipped is not None:
                skipped.append(
                    {
                        "enrollment_id": target[1],
                        "reason": rim_item_locks.REASON,
                        "typed": str(entry.get("score") or "").strip(),
                    }
                )
            continue
        if decision == OK:
            kept.append(entry)
        elif decision == CONFLICT:
            conflicts["__".join(target)] = _text(scores.get(target))
        else:
            unchanged += 1
            row = rows.get(target)
            if (
                row is not None
                and target not in corrected
                and not row.exam_source
                and str(entry.get("expected_sent") or "").strip()
                and _same(entry.get("score"), row.score)
            ):
                _confirm(row, entry)
    return kept, conflicts, unchanged


def save(offering, entries, *, by_user, skipped=None, request=None) -> dict:
    """``kollokvium_save``-in yazısı: :func:`screen` + ``save_component_scores`` BİR tranzaksiyada.

    Qaytarır ``journal_autosave.saved``-in açarları: ``sent``, ``written``, ``rejected``, ``conflict_cells``,
    ``skipped`` (siyahı) — qayda ilə yazılmayan xanalar (``component_score_rows.skip``) ora əlavə olunur.
    ``unchanged`` (audit izi ``save_component_scores``-da qalır — yalnız həqiqətən dəyişən xanalar)."""
    from django.db import transaction

    from . import gradebook

    removed = []
    skipped = [] if skipped is None else skipped
    with transaction.atomic():
        kept, conflicts, unchanged = screen(offering, entries, skipped=skipped)
        kept, conflicts = _drop_center_decided(offering, kept, conflicts)
        result = gradebook.save_component_scores(
            offering=offering,
            entries=kept,
            by_user=by_user,
            bypass_edit_window=True,
            report=True,
            skipped=skipped,
            strict_range=True,
            removed=removed,
            request=request,
        )
    return {
        "sent": len(entries),
        "written": result["written"],
        "rejected": result["rejected"],
        "conflict_cells": list(conflicts),
        "conflict_values": conflicts,
        # Silinən bal da yerinə yetirilib — «yazılmadı» sayılmasın (2026-12-24).
        "unchanged": unchanged + result.get("settled", 0),
        "removed": len(removed),  # forma mesajı üçün: silinən bal «dəyişiklik yoxdur» deyil (QA 2026-12-26)
    }


def _uuid_key(value) -> str:
    import uuid

    try:
        return str(uuid.UUID(str(value)))
    except (TypeError, ValueError, AttributeError):
        return ""


def _drop_center_decided(offering, kept, conflicts):
    """Təhlükəsizlik auditi 2026-12-12 (EXAMSCORE-03): İmtahan Mərkəzinin sənədli qərarı (düzəliş, apellyasiya,
    güzəşt) olan Midterm xanasını müəllim pəncərəsi üstündən yazmır — əks halda güzəşt səssizcə əvəzlənir,
    tarixçə ilə əsl bal ayrılır. Belə xana «toqquşma» kimi qaytarılır (səhifə yenilənəndə mərkəzin balı görünür).
    """
    from .models.exam_score_entry import ExamAssessment, ExamScoreEntry, ExamScoreEntryKind

    ids = {key for key in (_uuid_key(entry["enrollment_id"]) for entry in kept) if key}
    if not ids:
        return kept, conflicts
    decided = {
        str(value)
        for value in ExamScoreEntry.objects.filter(
            enrollment_id__in=ids,
            assessment=ExamAssessment.MIDTERM,
            kind__in=(ExamScoreEntryKind.CORRECTION, ExamScoreEntryKind.APPEAL, ExamScoreEntryKind.CONCESSION),
        ).values_list("enrollment_id", flat=True)
    }
    if not decided:
        return kept, conflicts
    from .models import ComponentScore

    scores = {
        f"{component}__{enrollment}": _text(score)
        for component, enrollment, score in ComponentScore.objects.filter(
            component__offering=offering, enrollment_id__in=decided
        ).values_list("component_id", "enrollment_id", "score")
    }
    kept_out = []
    for entry in kept:
        if _uuid_key(entry["enrollment_id"]) in decided:
            key = f"{entry['component_id']}__{entry['enrollment_id']}"
            conflicts[key] = scores.get(key, "")
        else:
            kept_out.append(entry)
    return kept_out, conflicts


__all__ = ["FIELD_PREFIX", "SENT_PREFIX", "conflict_message", "matches_any", "save", "screen", "seen", "verdict"]
