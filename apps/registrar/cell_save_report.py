"""Avtomatik yazılmayan bal tabları (yaradıcılıq işi, sərbəst iş, komponent balları) üçün ortaq yazı + hesabat.

Sahib 2026-12-23: «müəllimin jurnala yazdığı heç nə səssiz itməməlidir». Üç qüsur bağlanır:

* köhnə vərəq — hər xana gördüyü dəyəri (``expected``) aparır, qərar Midterm ilə eynidir (``kollokvium_version``):
  toxunulmamış xana yazılmır, başqa yerdə dəyişdirilmiş xana rədd olunur, qalan xanalar yazılır;
* qayda ilə yazılmayan xana (müddət bitib, tələbə çıxarılıb) «uğurlu» sayılmır — tələbələrin adı göstərilir;
* bağlı jurnal — açıq xəta (əvvəl heç bir mesaj yox idi).
"""

from __future__ import annotations

from django.contrib import messages
from django.db import transaction
from django.utils.translation import gettext as _
from django.utils.translation import pgettext

from core import form_drafts

from . import kollokvium_version, rim_item_locks

_CTX = "registrar.cell_save"
#: Mesajda sadalanan tələbələrin sayı (555 nəfərlik açılış bildirişi doldurmasın).
NAMES_SHOWN = 10


def empty(**extra) -> dict:
    return {
        "sent": 0,
        "changed": 0,
        "removed": 0,
        "rejected": 0,
        "conflicts": [],
        "skipped": [],
        "closed": False,
        **extra,
    }


def save_scores(offering, entries, *, by_user, request=None) -> dict:
    """``save_component_scores`` + «gördüyüm dəyər» yoxlaması BİR kilid altında (:func:`empty` açarları).

    ``changed`` — bazada həqiqətən dəyişən xanalar (silinən bal da daxil), ``conflicts`` —
    ``[{"enrollment_id", "current"}]``, ``skipped`` — ``component_score_rows.skip`` sətirləri."""
    from . import gradebook

    entries = list(entries)
    if gradebook.journal_is_locked(offering):
        return empty(sent=len(entries), closed=True)
    skipped, corrected, removed = [], [], []
    with transaction.atomic():
        kept, conflicts, _unchanged = kollokvium_version.screen(offering, entries, skipped=corrected)
        result = gradebook.save_component_scores(
            offering=offering,
            entries=kept,
            by_user=by_user,
            report=True,
            skipped=skipped,
            strict_range=True,
            removed=removed,
            request=request,
        )
    return empty(
        sent=len(entries),
        changed=len(kept) - result["rejected"] - len(skipped),
        removed=len(removed),
        rejected=result["rejected"],
        conflicts=[{"enrollment_id": key.split("__", 1)[1], "current": value} for key, value in conflicts.items()],
        skipped=[*corrected, *skipped],
    )


def from_versioned(result, skipped) -> dict:
    """``kollokvium_version.save`` nəticəsi (+ ``skipped`` siyahısı) → :func:`notify` açarları."""
    values = result["conflict_values"]
    return empty(
        sent=result["sent"],
        changed=result["sent"]
        - result["unchanged"]
        - len(values)
        - result["rejected"]
        - len(skipped)
        + result["removed"],
        removed=result["removed"],
        rejected=result["rejected"],
        conflicts=[{"enrollment_id": key.split("__", 1)[1], "current": value} for key, value in values.items()],
        skipped=skipped,
    )


def _labels(offering, rows) -> str:
    """«Ad Soyad (indi: 8), …» — bir tələbə bir dəfə, ən çox :data:`NAMES_SHOWN` ad."""
    from . import grade_audit
    from .kollokvium_version import _uuid_key

    ids = {key for key in (_uuid_key(row["enrollment_id"]) for row in rows) if key}
    names = {
        str(enrollment.pk): grade_audit.student_label(enrollment)
        for enrollment in offering.enrollments.filter(pk__in=ids).select_related("student")
    }
    labels = []
    for row in rows:
        label = names.get(_uuid_key(row["enrollment_id"]))
        if not label:
            continue
        if "current" in row:
            label = pgettext(_CTX, "%(name)s (indi: %(value)s)") % {"name": label, "value": row["current"] or "—"}
        elif row.get("typed"):
            label = pgettext(_CTX, "%(name)s (yazdığınız: %(value)s)") % {"name": label, "value": row["typed"]}
        if label not in labels:
            labels.append(label)
    shown = ", ".join(labels[:NAMES_SHOWN])
    return f"{shown} … +{len(labels) - NAMES_SHOWN}" if len(labels) > NAMES_SHOWN else shown


def closed(request) -> None:
    messages.error(request, _("Jurnal bağlıdır — dəyişikliklər yazılmadı."))


def notify(request, offering, result, success) -> bool:
    """Nəticəni istifadəçiyə göstərir; ``success(n)`` — uğur mətni. ``True`` — göndərilənlərin hamısı bazadadır
    (yalnız onda brauzer qaralaması silinir, ``core.form_drafts``)."""
    from .journal_finals import warn_rejected_scores

    if result["closed"]:
        closed(request)
        return False
    warn_rejected_scores(request, result["rejected"])  # rəqəm olmayan xana yazılmır (J-03)
    conflicts, skipped = result["conflicts"], result["skipped"]
    if conflicts:
        messages.warning(
            request,
            pgettext(
                _CTX,
                "%(n)s xana başqa vərəqdə və ya cihazda artıq dəyişdirilib — yazdığınız dəyər yazılmadı: %(names)s. "
                "Cari dəyəri yoxlayıb lazım olsa yenidən yazın.",
            )
            % {"n": len(conflicts), "names": _labels(offering, conflicts)},
        )
    corrected = [row for row in skipped if row["reason"] == rim_item_locks.REASON]
    if corrected:
        messages.warning(
            request,
            pgettext(
                _CTX,
                "%(n)s xana dəyişdirilmədi — bu bala RİM rəsmi düzəliş edib: %(names)s. "
                "Dəyişiklik lazımdırsa, RİM-ə müraciət edin.",
            )
            % {"n": len(corrected), "names": _labels(offering, corrected)},
        )
    locked = [row for row in skipped if row["reason"] not in ("gone", rim_item_locks.REASON)]
    if locked:
        messages.warning(
            request,
            pgettext(
                _CTX,
                "%(n)s xana dəyişdirilmədi — redaktə müddəti bitib və ya bal avtomatik yazılıb: %(names)s. "
                "Düzəliş üçün RİM-ə müraciət edin.",
            )
            % {"n": len(locked), "names": _labels(offering, locked)},
        )
    gone = [row for row in skipped if row["reason"] == "gone"]
    if gone:
        messages.warning(
            request,
            pgettext(_CTX, "%(n)s xana yazılmadı — tələbə və ya sütun artıq bu jurnalda yoxdur: %(names)s.")
            % {"n": len(gone), "names": _labels(offering, gone) or "—"},
        )
    complete = not (conflicts or skipped or result["rejected"])
    removed = result["removed"]
    if result["changed"] > removed:
        messages.success(request, success(result["changed"] - removed))
    if removed:
        messages.success(request, pgettext(_CTX, "Silinən bal: %(n)s.") % {"n": removed})
    if not result["changed"] and complete:
        messages.info(request, pgettext(_CTX, "Dəyişiklik yoxdur — yazılacaq yeni dəyər tapılmadı."))
    if complete:
        form_drafts.mark_saved(request)
    return complete


__all__ = ["closed", "empty", "from_versioned", "notify", "save_scores"]
