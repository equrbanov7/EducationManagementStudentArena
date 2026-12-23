"""«Yeni dərs»də yalnız fənnin ÖZ dərs növləri (sahib 2026-12-24).

Sahib: «yeni dərs yaradanda müəllimdə ancaq həmin fəndə mühazirə, seminardırsa o ikisi görünsün, ancaq seminardırsa
ancaq seminarı seçə bilsin». 2026-11-15 qərarı (növ kilidli deyil) qalır — müəllim fənnin növləri ARASINDA seçir.

Fənnin növləri: rəsmi saatı olan növlər (:func:`.lesson_hours_cap.planned_kind_hours` — dərs yükü, plan) + cədvəldəki
slotların növləri + bölünmüş jurnalın aktiv paylarının növləri (yük natamam olanda müəllim real dərsini yaza bilsin).
Səhv növlə yazılmış köhnə dərs sübut SAYILMIR — yoxsa səhv növ siyahıda qalardı. Lab fənnində planda olmayan
«Seminar» cədvəldə olsa belə açılmır (MR-001747). Heç bir plan yoxdursa məhdudiyyət yoxdur.

Yalnız müəllimə aiddir: jurnal düzəlişi edən əməkdaş (RİM) bütün növləri görür. Mövcud dərsin redaktəsində dərsin öz
növü həmişə qalır (``data-jd-kind-legacy`` — ``journal_lesson_hours.js``)."""

from __future__ import annotations

from core import academic_rules

from .lesson_hours_cap import KINDS, planned_kind_hours, unplanned_message


def subject_kinds(offering):
    """Fənnin dərs növləri (``KINDS`` sırası ilə) və ya ``None`` — plan yoxdur, məhdudiyyət yoxdur."""
    if not academic_rules.kind_hours_cap_enabled():
        return None
    plan = set(planned_kind_hours(offering))
    if not plan:
        return None
    from .journal_shares import active_shares
    from .models import ScheduleSlot

    found = set(plan)
    found.update(ScheduleSlot.objects.filter(offering=offering).values_list("kind", flat=True).distinct())
    for share in active_shares(offering):
        found.update(share.kinds or [])
    if "lab" in plan and "seminar" not in plan:
        found.discard("seminar")
    return tuple(kind for kind in KINDS if kind in found)


def post_error(offering, kind, *, corrector, current=None) -> str:
    """POST yoxlaması: müəllim fənnin növlərindən kənar növ göndəribsə aydın izah, əks halda «».

    ``current`` — redaktə olunan dərsin növü: dəyişməyibsə yoxlanmır."""
    if corrector or kind == current:
        return ""
    allowed = subject_kinds(offering)
    if allowed is None or kind in allowed:
        return ""
    return unplanned_message(offering, kind, changing=current is not None, kinds=allowed)


def restrict_context(context, offering, *, corrector) -> None:
    """Modalın növ siyahısı: fənnin növləri qalır, qalanlar yalnız öz dərsinin redaktəsi üçün gizli variantdır."""
    allowed = None if corrector else subject_kinds(offering)
    if allowed is None:
        return
    rows = list(context.get("lesson_kinds") or [])
    kept = [row for row in rows if row[0] in allowed]
    if not kept:
        return
    context["lesson_kinds"] = kept
    context["lesson_kinds_legacy"] = [row for row in rows if row[0] not in allowed]
    if context.get("default_lesson_kind") not in allowed:
        context["default_lesson_kind"] = kept[0][0] if len(kept) == 1 else None


__all__ = ["post_error", "restrict_context", "subject_kinds"]
