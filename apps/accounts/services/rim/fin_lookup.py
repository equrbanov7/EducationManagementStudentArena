"""RİM axtarışı + kart: dəqiq FİN üzrə tapılan hesab (sahib 2026-12-02: «FİN üzrə search edirəm, çıxmır»).

Adi RİM axtarışı aktorun idarə sahəsi ilə (``policy.manageable_users_queryset`` — təşkilat üzvlüyü) məhduddur və
status tabı ilə süzülür. Dəqiq FİN sorğusunda (7 hərf/rəqəm) isə sahib HƏMİŞƏ göstərilir — üzvlüksüz, silinmiş,
arxivdəki, bloklanmış hesab da, istənilən status tabında — «FİN üzrə tapıldı» nişanı ilə. Şərtlər:

* aktor ``user.edit`` daşıyır (FİN redaktə edə bilən eyni açar);
* hesab ``fin_holder.holder_gate``-dən keçir (idarə sahəsi və ya üzvlüksüz hesab; superuser / staff / təşkilat
  sahibi / yüksək rütbə / başqa təşkilat YOX).

Kart (``rim_user_detail``) belə hesab üçün də açılır (:func:`card_target`) — yalnız FİN-i olan və qapıdan keçən
hesab; əməliyyat düymələri adi ``assert_can_manage`` qaydası ilə hesablanır (üzvlüksüz hesabda bağlıdır) — həll
yolu hədəf hesabın kartındakı «FİN-i bu hesaba köçür»dür.
"""

from __future__ import annotations

from django.contrib.auth import get_user_model

from .fin_holder import account_flags, fin_from_query, holder_reachable
from .policy import PERM_EDIT, RimActor

User = get_user_model()


def _users_with_fin(fin: str):
    return (
        User.objects.select_related("profile", "profile__organization")
        .filter(profile__fin__iexact=fin)
        .exclude(is_superuser=True)
        .order_by("pk")
    )


def fin_matches(actor: RimActor, query, results: list) -> dict:
    """Dəqiq FİN sorğusu → ``{user_id: flags}``; nəticədə olmayan sahib(lər) ``results``-in ƏVVƏLİNƏ əlavə olunur."""
    fin = fin_from_query(query)
    if not fin or not actor.has(PERM_EDIT):
        return {}
    shown = {user.pk: user for user in results}
    found: dict = {}
    extra = []
    for user in _users_with_fin(fin)[:5]:
        if user.pk == getattr(actor.user, "pk", None):
            continue
        if user.pk not in shown and not holder_reachable(actor, user):
            continue
        found[user.pk] = account_flags(actor, user)
        if user.pk not in shown:
            extra.append(user)
    results[:0] = extra
    return found


def card_target(actor: RimActor, user_id):
    """İdarə sahəsindən kənar, amma FİN üzrə çatıla bilən hesab (kart üçün) və ya ``None``."""
    if not actor.has(PERM_EDIT):
        return None
    try:
        user = User.objects.select_related("profile", "profile__organization").filter(pk=user_id).first()
    except (TypeError, ValueError):
        return None
    if user is None or user.is_superuser or not (getattr(getattr(user, "profile", None), "fin", "") or ""):
        return None
    return user if holder_reachable(actor, user) else None


__all__ = ["card_target", "fin_matches"]
