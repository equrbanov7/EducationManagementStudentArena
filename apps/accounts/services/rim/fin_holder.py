"""RİM: FİN-in hazırkı sahibi — kim daşıyır, RİM onu görə / ona toxuna bilərmi (sahib 2026-12-02).

Hal: müəllim profil tamamlamada FİN-ini yaza bilmir («Bu FİN kod başqa hesabda qeydə alınıb»); FİN başqa adlı,
TƏŞKİLAT ÜZVLÜYÜ OLMAYAN hesabdadır — RİM axtarışı üzvlüklə məhdud olduğundan görünmürdü. Sahib: «FİN üzrə
axtarıram, çıxmır … həll edə bilməyim üçün nə isə düzəlt».

Bu modul üç şeyi verir:

* :func:`fin_holders` — FİN-i daşıyan DİGƏR profillər (RİM redaktəsinin toqquşma qaydası ilə eyni);
* :func:`holder_gate` — RİM aktoru həmin hesaba (kartına / FİN köçürməsinə) çata bilərmi. Qayda
  ``policy.assert_can_manage`` + ``assert_no_foreign_authority``-dir; YEGANƏ genişlənmə — **üzvlüksüz hesab**
  (heç bir təşkilatda aktiv üzvlüyü yoxdur, başqa təşkilatda izi yoxdur): onun tenant-ı yoxdur, RİM onu yalnız
  FİN üzrə tapır. Superuser / Django staff / təşkilat sahibi / yüksək rütbə yenə toxunulmazdır;
* :func:`holder_summary` — 409 cavabında və axtarışda göstərilən qısa kart (id, ad, istifadəçi adı, status,
  rollar, təşkilat). YALNIZ ``user.edit`` daşıyan RİM aktoruna — FİN redaktə edə bilən eyni açar.

FİN log-a yazılmır; bu modul heç nə yazmır.
"""

from __future__ import annotations

import re

from django.contrib.auth import get_user_model
from django.db.models import Max
from django.utils.translation import pgettext

from core.person_names import person_label

from .policy import (
    PERM_EDIT,
    RimAccessError,
    RimActor,
    assert_can_manage,
    assert_no_foreign_authority,
)

User = get_user_model()
_CTX = "accounts.rim.fin_move"

#: «FİN-i bu hesaba köçür» səbəbinin minimum uzunluğu (sahib 2026-12-02: «səbəb məcburidir, ≥ 10 simvol»).
MIN_MOVE_REASON = 10

#: Axtarış sorğusu «dəqiq FİN»dirmi: 7 hərf/rəqəm, ən azı bir rəqəm (7 hərfli ad — «Ramazan» — FİN sayılmır).
_FIN_QUERY = re.compile(r"^(?=.*[0-9])[A-Za-z0-9]{7}$")


def fin_from_query(query) -> str:
    """Axtarış sorğusu dəqiq FİN-dirsə onun kanonik (böyük hərf) forması, əks halda ``""``."""
    text = "".join(str(query or "").split())
    return text.upper() if _FIN_QUERY.match(text) else ""


def fin_holders(fin: str, profile=None) -> list:
    """FİN-i daşıyan DİGƏR profillər (``select_related('user')``). Bağlı cüt (shared_fin) hədəfin özüdürsə sayılmır."""
    from apps.accounts.models import UserProfile

    if not fin:
        return []
    queryset = UserProfile.objects.filter(fin__iexact=fin).select_related("user", "organization")
    if profile is not None:
        queryset = queryset.exclude(pk=profile.pk)
        if profile.fin_shared_with_id:
            queryset = queryset.exclude(user_id=profile.fin_shared_with_id)
        queryset = queryset.exclude(fin_shared_with_id=profile.user_id)
    return list(queryset.order_by("fin_shared_with_id", "pk"))


def _membership_rows(user) -> list:
    """Hesabın BÜTÜN təşkilatlardakı üzvlük izləri (RLS bypass — yalnız say/səviyyə oxunur, sətir qayıtmır)."""
    from apps.organizations.models import Membership
    from core.rls import bypass_rls

    with bypass_rls():
        return list(Membership.objects.filter(user=user).values("organization_id", "is_active", "role__level"))


def is_orphan_for(actor: RimActor, user) -> bool:
    """Heç bir təşkilatda aktiv üzvlüyü yoxdur və başqa təşkilatda izi yoxdur (aktorun təşkilatında köhnə iz ola bilər)."""
    org_id = getattr(actor.organization, "pk", None)
    rows = _membership_rows(user)
    return not any(row["is_active"] or row["organization_id"] != org_id for row in rows)


def holder_gate(actor: RimActor, user) -> None:
    """Aktor bu FİN sahibinin kartına / FİN-inə çata bilmirsə ``RimAccessError``."""
    try:
        assert_can_manage(actor, user)
    except RimAccessError as exc:
        if exc.reason_code != "target_outside_organization" or not is_orphan_for(actor, user):
            raise
        # Üzvlüksüz hesab: tenant-ı yoxdur. Aktorun təşkilatındakı köhnə izlər üzrə rütbə yenə yoxlanır.
        from apps.organizations.models import Membership

        top = (
            Membership.objects.filter(user=user, organization=actor.organization)
            .aggregate(top=Max("role__level"))
            .get("top")
        )
        if int(top or 0) >= actor.level:
            raise RimAccessError(
                "target_rank_too_high",
                "Özünüzlə eyni və ya daha yüksək səlahiyyətli hesabı idarə edə bilməzsiniz.",
            ) from exc
    assert_no_foreign_authority(actor, user)


def holder_reachable(actor: RimActor, user) -> bool:
    if user is None or not actor.has(PERM_EDIT):
        return False
    try:
        holder_gate(actor, user)
    except RimAccessError:
        return False
    return True


def is_linked(profile) -> bool:
    """Profil bağlı FİN cütünün (tələbə ↔ işçi, ``accounts.shared_fin``) üzvüdürmü."""
    from apps.accounts.models import UserProfile

    if profile is None:
        return False
    if profile.fin_shared_with_id:
        return True
    return UserProfile.objects.filter(fin_shared_with_id=profile.user_id).exists()


def account_flags(actor: RimActor, user) -> list:
    """Axtarış nişanı üçün vəziyyət açarları: ``no_membership`` / ``deleted`` / ``archived`` / ``blocked``."""
    from .search import STATUS_ACTIVE, account_status

    flags = []
    org_id = getattr(actor.organization, "pk", None)
    rows = _membership_rows(user)
    if not any(row["is_active"] and (org_id is None or row["organization_id"] == org_id) for row in rows):
        flags.append("no_membership")
    status = account_status(user)
    if status != STATUS_ACTIVE:
        flags.append(status)
    return flags


def _roles(user) -> list:
    from apps.organizations.models import Membership
    from core.rls import bypass_rls
    from core.staff_position import visible_role_label

    with bypass_rls():
        rows = list(
            Membership.objects.filter(user=user, is_active=True)
            .select_related("role", "organization")
            .order_by("-role__level", "role__name")
        )
    return [visible_role_label(row.role.name, row.role.display_name) for row in rows]


def holder_summary(actor: RimActor, profile) -> dict:
    """409 / axtarış üçün sahibin qısa kartı. Çatmaq olmayan hesab üçün yalnız ümumi mesaj (ad yox)."""
    from .search import account_status

    user = profile.user
    if not holder_reachable(actor, user):
        return {
            "visible": False,
            "can_move": False,
            "message": pgettext(
                _CTX,
                "Bu FİN sizin idarə etmədiyiniz hesabdadır (başqa təşkilat və ya yüksək səlahiyyət). "
                "Superadmin-ə müraciət edin.",
            ),
        }
    linked = is_linked(profile)
    summary = {
        "visible": True,
        "user_id": user.pk,
        "full_name": person_label(user),
        "username": user.username,
        "status": account_status(user),
        "flags": account_flags(actor, user),
        "roles": _roles(user),
        "organization": getattr(getattr(profile, "organization", None), "name", "") or "",
        "linked": linked,
        "can_move": not linked,
        "min_reason": MIN_MOVE_REASON,
        "message": "",
    }
    if linked:
        summary["message"] = pgettext(
            _CTX,
            "Bu FİN bağlı hesab cütündədir (eyni şəxsin tələbə və işçi hesabı). Köçürmə bağı pozardı — "
            "superadmin-ə müraciət edin.",
        )
    return summary


__all__ = [
    "MIN_MOVE_REASON",
    "account_flags",
    "fin_from_query",
    "fin_holders",
    "holder_gate",
    "holder_reachable",
    "holder_summary",
    "is_linked",
    "is_orphan_for",
]
