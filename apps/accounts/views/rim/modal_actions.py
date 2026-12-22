"""RİM detal kartının 2026-11-04 əməlləri — ``rim_action`` endpoint-inin allow-list budaqları.

Hər budaq öz servisini çağırır (qapı servisdədir); burada yalnız payload oxunur və istifadəçiyə göstərilən
(tərcümə olunan) nəticə mətni qurulur. Xəta ``RimAccessError`` kimi yuxarı qalxır və ``rim_action`` onu JSON-a
çevirir.
"""

from __future__ import annotations

from django.utils.translation import pgettext

from apps.accounts.services.rim import graduation, placement, staff_archive, student_record

_CTX = "accounts.rim.modal"

MODAL_ACTIONS = frozenset(
    {
        "place_unit",
        "remove_unit",
        "graduate",
        "reinstate",
        "edit_record",
        "archive_staff",
        "unarchive_staff",
        "move_fin",
        # Sahib 2026-12-22: «İki addımlı giriş»i sıfırla (``services/rim/two_step.py``).
        "reset_two_step",
    }
)


def run_modal_action(action, actor, target, payload, *, request=None, reason=""):
    """``(message, extra)`` qaytarır."""
    if action == "place_unit":
        result = placement.place(
            actor,
            target,
            membership_id=payload.get("membership_id"),
            unit_id=str(payload.get("unit_id") or "").strip(),
            expected_unit_id=str(payload.get("expected_unit_id") or "").strip(),
            reason=reason,
            request=request,
        )
        if result["changed"]:
            message = pgettext(_CTX, "Bölmə təyin edildi: %(unit)s.") % {"unit": result["unit_name"]}
        else:
            message = pgettext(_CTX, "Dəyişiklik yoxdur — bu bölmə artıq təyin olunub.")
        return message, {"placement_result": result}

    if action == "remove_unit":
        result = placement.remove(
            actor,
            target,
            membership_id=payload.get("membership_id"),
            expected_unit_id=str(payload.get("expected_unit_id") or "").strip(),
            reason=reason,
            request=request,
        )
        message = pgettext(_CTX, "Bölmədən çıxarıldı: %(unit)s. Tarixçə saxlanıldı.") % {
            "unit": result["unit_name"] or "—"
        }
        return message, {"placement_result": result}

    if action == "graduate":
        row = graduation.graduate(
            actor,
            target,
            record_id=payload.get("record_id") or "",
            order_number=payload.get("order_number") or "",
            order_date=payload.get("order_date") or "",
            reason=reason,
            request=request,
        )
        message = pgettext(_CTX, "Tələbə məzun edildi — hesab arxivə keçdi, tarixçə saxlanıldı.")
        return message, {"movement": row}

    if action == "reinstate":
        row = student_record.reinstate(
            actor,
            target,
            record_id=payload.get("record_id") or "",
            target_group_id=payload.get("target_group") or "",
            order_number=payload.get("order_number") or "",
            order_date=payload.get("order_date") or "",
            reason=reason,
            request=request,
        )
        message = pgettext(_CTX, "Tələbə bərpa olundu — «Oxuyur», qrup: %(group)s; giriş açıldı.") % {
            "group": row.get("to_label") or row.get("to") or "—"
        }
        return message, {"movement": row}

    if action == "edit_record":
        data = {name: payload[name] for name in student_record.EDITABLE_FIELDS if name in payload}
        result = student_record.update_record(
            actor, target, record_id=payload.get("record_id") or "", data=data, reason=reason, request=request
        )
        if result["changed"]:
            message = pgettext(_CTX, "Akademik qeyd yeniləndi. Dəyişiklik tarixçəyə yazıldı.")
        else:
            message = pgettext(_CTX, "Dəyişiklik yoxdur.")
        return message, {"record_result": result}

    if action == "move_fin":
        from apps.accounts.services.rim import fin_move

        result = fin_move.move_fin(actor, target, fin=payload.get("fin"), reason=reason, request=request)
        return pgettext(_CTX, "FİN bu hesaba köçürüldü; əvvəlki hesabdan silindi."), {"fin_move_result": result}

    if action == "reset_two_step":
        from apps.accounts.services.rim import two_step

        result = two_step.reset(actor, target, reason=reason, request=request)
        message = pgettext(
            _CTX, "İki addımlı giriş sıfırlandı. Şəxs növbəti kənardan girişdə telefondakı tətbiqi yenidən qoşacaq."
        )
        return message, {"two_step_result": result}

    if action == "archive_staff":
        result = staff_archive.archive(actor, target, reason=reason, request=request)
        message = pgettext(
            _CTX, "Hesab arxivə göndərildi: giriş bağlandı, %(count)d rol deaktiv edildi. Tarixçə saxlanıldı."
        ) % {"count": result["memberships_archived"]}
        return message, {"archive_result": result}

    # action == "unarchive_staff"
    result = staff_archive.unarchive(actor, target, reason=reason, request=request)
    message = pgettext(_CTX, "Hesab arxivdən çıxarıldı: giriş açıldı, %(count)d rol bərpa olundu.") % {
        "count": result["memberships_restored"]
    }
    extra = {"archive_result": result}
    if result["notices"]:
        extra["restore_notices"] = list(result["notices"])
    return message, extra


__all__ = ["MODAL_ACTIONS", "run_modal_action"]
