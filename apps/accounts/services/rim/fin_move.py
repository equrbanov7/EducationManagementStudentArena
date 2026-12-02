"""RİM: «FİN-i bu hesaba köçür» (sahib 2026-12-02: «FİN başqa hesabdadırsa göstər, bu hesaba bağla»).

Şəxs şəxsiyyət vəsiqəsi ilə FİN-in ona aid olduğunu sübut edib, amma FİN başqa (adətən üzvlüksüz, köhnə) hesabda
qeydə alınıb. RİM operatoru (``user.edit``) hədəf hesabın kartında FİN-i yazır → 409 cavabında sahibi görür →
səbəb (≥ 10 simvol) + təsdiq ilə FİN-i köçürür:

* BİR tranzaksiyada: sahibin FİN-i silinir (``NULL``), hədəfə yazılır. Sıra vacibdir — əsas-unikal indeks
  (``accounts_userprofile_fin_primary_uniq``) hər SQL ifadəsində yoxlanır;
* hər iki profil sətri ``select_for_update`` ilə kilidlənir, toqquşma kilid altında YENİDƏN hesablanır;
* hədəfin FİN-i RİM tərəfindən sənədlə təsdiqlənib → ``fin_self_reported=False``;
* **bağlı cüt** (``fin_shared_with``, tələbə ↔ işçi) — İMTİNA. Bağ hər iki hesab sahibinin bir dəfəlik razılığı ilə
  qurulub; bir tərəfdən FİN çəkmək heyət qapısını (``self_conflict``) və DB trigger-ini (0121) yarımçıq bağla
  qoyardı. Ayırmaq ayrıca, şüurlu qərardır — avtomatik edilmir;
* audit HƏR İKİ hesaba yazılır: istifadəçi id-ləri + FİN-in HMAC izi (FİN-in özü YOX — açıq repo / geniş audit
  baxışı üçün); sahibə avtomatik bildiriş GETMİR (sahibin göstərişi). Növbəti girişdə sahibdən profil tamamlama
  qapısı öz FİN-ini istəyəcək.
"""

from __future__ import annotations

import hashlib
import hmac
import logging

from django.conf import settings
from django.db import transaction
from django.utils.translation import pgettext

from apps.audit.public import log_action
from core.constants import AuditAction

from . import fin_holder
from .policy import (
    PERM_EDIT,
    RimAccessError,
    RimActor,
    assert_can_manage,
    assert_no_foreign_authority,
    require_permission,
)

logger = logging.getLogger(__name__)
_CTX = "accounts.rim.fin_move"

MIN_MOVE_REASON = fin_holder.MIN_MOVE_REASON
MAX_MOVE_REASON = 500
OPERATION = "fin_move"


def fin_fingerprint(fin: str) -> str:
    """FİN-in audit izi — açar ilə HMAC (FİN geri çıxarılmır, eyni FİN eyni iz verir)."""
    key = str(getattr(settings, "SECRET_KEY", "")).encode("utf-8")
    return hmac.new(key, str(fin or "").upper().encode("utf-8"), hashlib.sha256).hexdigest()[:16]


def _clean_fin(raw) -> str:
    from .profile_edit import _clean_value, _validate

    fin = _validate("fin", _clean_value("fin", raw))
    if not fin:
        raise RimAccessError("invalid_fin", pgettext(_CTX, "FİN yazılmalıdır."), status=400)
    return fin


def _clean_reason(raw) -> str:
    reason = " ".join(str(raw or "").split())[:MAX_MOVE_REASON]
    if len(reason) < MIN_MOVE_REASON:
        raise RimAccessError(
            "reason_too_short",
            pgettext(_CTX, "Səbəb ən azı %(min)s simvol olmalıdır.") % {"min": MIN_MOVE_REASON},
            status=400,
        )
    return reason


def _target_profile(target_user):
    from apps.accounts.models import UserProfile

    profile, _created = UserProfile.objects.get_or_create(user=target_user)
    return UserProfile.objects.select_for_update().get(pk=profile.pk)


def move_fin(actor: RimActor, target_user, *, fin, reason, request=None) -> dict:
    """FİN-i sahibindən ``target_user``-ə köçürür. Nəticə: ``{"from_user_id", "to_user_id"}``."""
    require_permission(actor, PERM_EDIT)
    assert_can_manage(actor, target_user)
    assert_no_foreign_authority(actor, target_user)
    fin = _clean_fin(fin)
    reason = _clean_reason(reason)

    with transaction.atomic():
        profile = _target_profile(target_user)
        if fin_holder.is_linked(profile):
            raise RimAccessError(
                "fin_target_linked",
                pgettext(
                    _CTX, "Bu hesab bağlı FİN cütündədir — FİN köçürmə burada aparılmır. Superadmin-ə müraciət edin."
                ),
                status=409,
            )
        holders = fin_holder.fin_holders(fin, profile)
        if not holders:
            raise RimAccessError(
                "fin_not_taken",
                pgettext(_CTX, "Bu FİN artıq heç bir hesabda deyil — adi qaydada «Yadda saxla» ilə yazın."),
                status=409,
            )
        if len(holders) > 1 or any(fin_holder.is_linked(row) for row in holders):
            raise RimAccessError(
                "fin_holder_linked",
                pgettext(
                    _CTX,
                    "Bu FİN bağlı hesab cütündədir (eyni şəxsin tələbə və işçi hesabı). Köçürmə bağı pozardı — "
                    "superadmin-ə müraciət edin.",
                ),
                status=409,
            )
        from apps.accounts.models import UserProfile

        holder = UserProfile.objects.select_for_update().select_related("user").get(pk=holders[0].pk)
        fin_holder.holder_gate(actor, holder.user)

        # Əvvəl sahibdən silinir (unikal indeks hər ifadədə yoxlanır), sonra hədəfə yazılır.
        holder.fin = None
        holder.fin_self_reported = False
        holder.save(update_fields=["fin", "fin_self_reported", "updated_at"])
        profile.fin = fin
        profile.fin_self_reported = False
        profile.save(update_fields=["fin", "fin_self_reported", "updated_at"])

        marker = fin_fingerprint(fin)
        for subject, role in ((target_user, "to"), (holder.user, "from")):
            log_action(
                action=AuditAction.UPDATE,
                user=actor.user,
                organization=actor.organization,
                obj=subject,
                reason=f"RİM: FİN köçürmə ({role}). Səbəb: {reason[:300]}",
                changes={
                    "operation": OPERATION,
                    "side": role,
                    "from_user_id": str(holder.user_id),
                    "to_user_id": str(target_user.pk),
                    "fin_fingerprint": marker,
                    "fields": ["fin"],
                    "reason_text": reason[:300],
                },
                request=request,
                resource_type="User",
                resource_id=str(subject.pk),
                resource_repr=subject.username,
            )

    logger.info(
        "RİM: FİN moved by actor=%s from user=%s to user=%s",
        getattr(actor.user, "pk", None),
        holder.user_id,
        target_user.pk,
    )
    return {"from_user_id": holder.user_id, "to_user_id": target_user.pk}


__all__ = ["MIN_MOVE_REASON", "OPERATION", "fin_fingerprint", "move_fin"]
