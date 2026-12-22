"""RİM detal kartının 2026-11-04 blokları — «Vəzifə və bölmə», «Məzun et», «Arxivə göndər / Arxivdən çıxar»;
2026-12-22 — «İki addımlı giriş».

``detail.serialize_detail`` sətri qurur; bu modul ona əlavə açarlar yazır (``detail.py`` 600 sətir büdcəsində
qalsın deyə ayrıdır). Düymələrin görünməsi UI rahatlığıdır — FAKTİKİ qapı hər əməliyyatın öz servisindədir.
"""

from __future__ import annotations

from urllib.parse import urlencode

from django.urls import reverse

from . import graduation, placement, staff_archive, two_step
from .policy import PERM_EDIT
from .positions import position_options


def attach_cards(row: dict, user, actor, *, manageable: bool) -> None:
    status = row["status"]
    alive = status != "deleted"
    row["position_options"] = position_options()
    row["can_edit_position"] = bool(manageable and actor.has(PERM_EDIT) and alive)
    # Arxivdəki əməkdaşın rolları deaktivdir — bölmə yalnız «Arxivdən çıxar»dan sonra dəyişir.
    row["placement"] = placement.card(actor, user) if manageable and alive and status != "archived" else None
    row["graduation"] = graduation.card(actor, user, manageable=manageable) if alive else None
    if row["graduation"] is not None:
        row["graduation"]["registry_url"] = registry_url(actor, user)
    row["staff_archive"] = staff_archive.card(actor, user, manageable=manageable) if alive else None
    # Sahib 2026-12-22: «İki addımlı giriş» vəziyyəti + sıfırlama (telefon itəndə).
    row["two_step"] = two_step.card(actor, user, manageable=manageable) if alive else None

    actions = row["actions"]
    graduation_card = row["graduation"] or {}
    archive_card = row["staff_archive"] or {}
    actions["graduate"] = bool(graduation_card.get("can_graduate"))
    actions["reinstate"] = bool(graduation_card.get("can_reinstate"))
    actions["edit_record"] = bool(graduation_card.get("can_edit_records"))
    actions["archive_staff"] = bool(archive_card.get("can_archive"))
    actions["unarchive_staff"] = bool(archive_card.get("can_unarchive"))
    actions["reset_two_step"] = bool((row["two_step"] or {}).get("can_reset"))


def registry_url(actor, user) -> str:
    """«Tələbə reyestri»ndə bu tələbəyə dərin link (sahib 2026-12-05) — qrup dəyişmə, dondurma və s. ORADA olur.

    Yalnız aktor reyestri görürsə (`student.registry_view`) VƏ tələbənin qeydi onun reyestr OXU əhatəsindədirsə;
    əks halda boş sətir → düymə çıxmır. Link qlobal axtarışın reyestr linki ilə eynidir (``sr_q=<username>``).
    """
    from ..people.movements import registry_records_qs

    pa = graduation.people_actor(actor)
    if not pa.can_view_registry or not registry_records_qs(pa).filter(student=user).exists():
        return ""
    query = urlencode({"section": "student-registry", "sr_q": user.username})
    return f"{reverse('accounts:profile')}?{query}"


__all__ = ["attach_cards", "registry_url"]
