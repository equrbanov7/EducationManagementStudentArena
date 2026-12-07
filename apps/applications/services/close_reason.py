"""«Müraciəti bağla» — səbəbi MƏCBURİ olan bağlanma (sahib 2026-12-08).

Sahib: «burda müraciəti bağla deyə xana olsun, vurandan sonra səbəbi yazılsın niyə
bağlanıldı». Əməli həm müraciət sahibi, həm də bu gün müraciətə qərar verə bilən emalçı
(cari şöbə, RİM, superuser — ``access.can_act``) edə bilər. Status ``closed`` olur
(yeni status YOXDUR), səbəb isə ``CLOSED`` hadisəsinin mətni kimi yazışmada müəllif və
vaxtla görünür. Audit + qarşı tərəfə bildiriş mövcud bağlanma yolları ilə eynidir.
"""

from __future__ import annotations

from django.db import transaction
from django.utils import timezone
from django.utils.translation import pgettext

from ..constants import EventKind
from ..state_machine import Action, TransitionDenied, ensure_allowed
from . import access, notify
from .action_lock import refresh_for_action

#: ``TransitionDenied`` mətnlərinin konteksti (``state_machine._CTX`` ilə eyni).
_CTX = "applications.transition"


@transaction.atomic
def close_with_reason(*, application, user, reason: str = "", request=None):
    """Açıq müraciəti səbəb yazmaqla bağlayır — sahib və ya qərar hüququ olan emalçı."""
    from . import workflow

    refresh_for_action(application)
    is_sender = access.is_sender(user, application)
    is_handler = access.can_act(user, application)
    if not (is_sender or is_handler):
        raise TransitionDenied("permission.denied", pgettext(_CTX, "Bu müraciəti bağlaya bilməzsiniz."))
    rule = ensure_allowed(action=Action.CLOSE_WITH_REASON, status=application.status, text=reason)
    reason = (reason or "").strip()
    responder = workflow._ResponderAct(user, application) if is_handler and not is_sender else None
    old = application.status
    application.status = rule.target
    application.closed_at = timezone.now()
    workflow._touch(application, ["status", "closed_at"])
    event = workflow._write_event(application, kind=EventKind.CLOSED, actor=user, text=reason, old=old)
    notify.audit(
        application,
        action=notify.AUDIT_UPDATE,
        actor=user,
        event_kind=EventKind.CLOSED,
        reason=reason,
        changes={
            "status": [old, application.status],
            "operation": Action.CLOSE_WITH_REASON,
            "closed_by": "sender" if is_sender else "handler",
            **(responder.audit_changes() if responder else {}),
        },
        request=request,
    )
    title = f"{application.number} bağlandı"
    if is_sender:
        notify.notify_current_unit(application, title=title, message=reason[:200])
    else:
        notify.notify_sender(application, title=title, message=reason[:400])
        workflow._notify_responder_watchers(application, responder, text=reason)
    watchers = [person for person in notify.watcher_recipients(application) if person.pk != user.pk]
    notify.notify_users(application, watchers, title=title, message=reason[:200])
    return event


__all__ = ["close_with_reason"]
