"""Müraciət state maşını — README §3.4-ün genişləndirilmiş kod qarşılığı.

```
submitted ──baxış──▶ in_review ──┬── resolve ──▶ resolved ──(təsdiq / 5 iş günü)──▶ closed
     │                           │                    └── reopen (səbəb, yalnız sahib) ──▶ in_review
     │                           ├── reject (səbəb) ──▶ rejected            [terminal]
     │                           ├── request_info ──▶ waiting_info ──provide_info──▶ in_review
     │                           ├── return_for_correction (səbəb) ──▶ returned ──resubmit──▶ submitted
     │                           ├── assign ──▶ assigned
     │                           └── forward (qeyd ≥10) ──▶ forwarded  (cari şöbə DƏYİŞİR)
     ├── cancel (yalnız sahib, açıq ikən) ──▶ cancelled                     [terminal]
     └── close_with_reason (sahib VƏ ya emalçı, açıq ikən, səbəb) ──▶ closed [terminal]
```

Bu modul YALNIZ qaydaları saxlayır — DB yazısı ``services.workflow``-dadır.
FAIL-CLOSED: naməlum əməl, yanlış mənbə status, səbəbsiz rədd/qaytarma,
səlahiyyətsiz aktor — hamısı ``TransitionDenied`` ilə dayanır.
"""

from __future__ import annotations

from dataclasses import dataclass

from django.utils.translation import pgettext

from .constants import (
    HANDLER_ACTION_SOURCES,
    MAX_CLOSE_REASON_LENGTH,
    MIN_NOTE_LENGTH,
    OPEN_STATUSES,
    ApplicationStatus,
)

#: ``TransitionDenied`` mətnlərinin tərcümə konteksti (``services.submit`` / ``services.workflow`` eyni
#: literalı işlədir — i18n skaneri yalnız modulun öz string sabitini həll edir).
_CTX = "applications.transition"


class TransitionDenied(Exception):
    """Keçid qadağandır. ``code`` maşın-oxunaqlı səbəbdir (UI mətni üçün açar; SABİTDİR).

    ``message`` istifadəçiyə göstərilən mətndir — atılan yerdə ``pgettext("applications.transition", …)``
    ilə aktiv dilə çevrilir (Elanlardan müraciət en/ru/tr istifadəçiyə də onu göstərir).
    Müqayisə / məntiq üçün HƏMİŞƏ ``code`` işlədilir, mətn yox.
    """

    def __init__(self, code: str, message: str = "", params: dict | None = None):
        super().__init__(code, message, params)
        self.code = code
        self.params = params or {}

    def __str__(self) -> str:
        return self.args[1] or self.code


class Action:
    """Əməl adları — servis API-si, hadisə növü və audit eyni sətirləri işlədir."""

    MARK_SEEN = "mark_seen"
    ADD_COMMENT = "add_comment"
    ASSIGN = "assign"
    FORWARD = "forward"
    REQUEST_INFO = "request_info"
    PROVIDE_INFO = "provide_info"
    RETURN_FOR_CORRECTION = "return_for_correction"
    RESUBMIT = "resubmit"
    RESOLVE = "resolve"
    REJECT = "reject"
    REOPEN = "reopen"
    CLOSE = "close"
    CLOSE_WAITING = "close_waiting"
    CANCEL = "cancel"
    #: Sahib 2026-12-08: «müraciəti bağla» — səbəb MƏCBURİ, yazışmada görünür.
    CLOSE_WITH_REASON = "close_with_reason"


#: Əməli kim edir: ``handler`` (cari şöbə) | ``sender`` (müraciət sahibi).
ACTOR_HANDLER = "handler"
ACTOR_SENDER = "sender"
#: Həm müraciət sahibi, həm də qərar hüququ olan emalçı (``access.can_act``).
ACTOR_ANY = "any"


@dataclass(frozen=True)
class ActionRule:
    name: str
    sources: frozenset
    #: ``None`` = status dəyişmir (yalnız qeyd yazılır).
    target: str | None
    actor: str
    reason_required: bool = False
    #: Əməl mətni (qeyd/səbəb) ən azı neçə simvol olmalıdır.
    min_text_length: int = 0
    #: Əməl mətninin yuxarı həddi (0 = məhdudiyyət yoxdur).
    max_text_length: int = 0


_HANDLER_SOURCES = frozenset(HANDLER_ACTION_SOURCES)
_COMMENT_SOURCES = frozenset(OPEN_STATUSES)

RULES = {
    Action.MARK_SEEN: ActionRule(
        name=Action.MARK_SEEN,
        sources=frozenset({ApplicationStatus.SUBMITTED.value}),
        target=ApplicationStatus.IN_REVIEW.value,
        actor=ACTOR_HANDLER,
    ),
    Action.ADD_COMMENT: ActionRule(
        name=Action.ADD_COMMENT,
        sources=_COMMENT_SOURCES,
        target=None,
        actor=ACTOR_HANDLER,
        min_text_length=1,
    ),
    Action.ASSIGN: ActionRule(
        name=Action.ASSIGN,
        sources=_HANDLER_SOURCES,
        target=ApplicationStatus.ASSIGNED.value,
        actor=ACTOR_HANDLER,
    ),
    Action.FORWARD: ActionRule(
        name=Action.FORWARD,
        sources=_HANDLER_SOURCES,
        target=ApplicationStatus.FORWARDED.value,
        actor=ACTOR_HANDLER,
        reason_required=True,
        min_text_length=10,
    ),
    Action.REQUEST_INFO: ActionRule(
        name=Action.REQUEST_INFO,
        sources=_HANDLER_SOURCES,
        target=ApplicationStatus.WAITING_INFO.value,
        actor=ACTOR_HANDLER,
        reason_required=True,
        min_text_length=10,
    ),
    Action.PROVIDE_INFO: ActionRule(
        name=Action.PROVIDE_INFO,
        sources=frozenset({ApplicationStatus.WAITING_INFO.value}),
        target=ApplicationStatus.IN_REVIEW.value,
        actor=ACTOR_SENDER,
        reason_required=True,
        min_text_length=10,
    ),
    Action.RETURN_FOR_CORRECTION: ActionRule(
        name=Action.RETURN_FOR_CORRECTION,
        sources=_HANDLER_SOURCES,
        target=ApplicationStatus.RETURNED.value,
        actor=ACTOR_HANDLER,
        reason_required=True,
        min_text_length=10,
    ),
    Action.RESUBMIT: ActionRule(
        name=Action.RESUBMIT,
        sources=frozenset({ApplicationStatus.RETURNED.value}),
        target=ApplicationStatus.SUBMITTED.value,
        actor=ACTOR_SENDER,
    ),
    #: Sahib 2026-11-19: «müraciəti bağlamaq həmişə aktiv olsun, cavab yazmadan da» — cavab mətni İXTİYARİDİR.
    Action.RESOLVE: ActionRule(
        name=Action.RESOLVE,
        sources=_HANDLER_SOURCES,
        target=ApplicationStatus.RESOLVED.value,
        actor=ACTOR_HANDLER,
    ),
    Action.REJECT: ActionRule(
        name=Action.REJECT,
        sources=_HANDLER_SOURCES,
        target=ApplicationStatus.REJECTED.value,
        actor=ACTOR_HANDLER,
        reason_required=True,
        min_text_length=10,
    ),
    #: «Razı deyiləm» — cavab müraciəti həll etmirsə sahibin YEGANƏ alternativi
    #: eyni mövzuda YENİ müraciət açmaq idi (nömrə qopur, yazışma itir). Bu qayda
    #: müraciəti öz nömrəsi altında EYNİ şöbəyə qaytarır; səbəb məcburidir, çünki
    #: emalçı nəyin çatışmadığını bilməlidir.
    Action.REOPEN: ActionRule(
        name=Action.REOPEN,
        sources=frozenset({ApplicationStatus.RESOLVED.value}),
        target=ApplicationStatus.IN_REVIEW.value,
        actor=ACTOR_SENDER,
        reason_required=True,
        min_text_length=10,
    ),
    Action.CLOSE: ActionRule(
        name=Action.CLOSE,
        sources=frozenset({ApplicationStatus.RESOLVED.value}),
        target=ApplicationStatus.CLOSED.value,
        actor=ACTOR_SENDER,
    ),
    Action.CLOSE_WAITING: ActionRule(
        name=Action.CLOSE_WAITING,
        sources=frozenset({ApplicationStatus.WAITING_INFO.value}),
        target=ApplicationStatus.CLOSED.value,
        actor=ACTOR_HANDLER,
    ),
    Action.CANCEL: ActionRule(
        name=Action.CANCEL,
        sources=frozenset(OPEN_STATUSES),
        target=ApplicationStatus.CANCELLED.value,
        actor=ACTOR_SENDER,
    ),
    Action.CLOSE_WITH_REASON: ActionRule(
        name=Action.CLOSE_WITH_REASON,
        sources=frozenset(OPEN_STATUSES),
        target=ApplicationStatus.CLOSED.value,
        actor=ACTOR_ANY,
        reason_required=True,
        min_text_length=MIN_NOTE_LENGTH,
        max_text_length=MAX_CLOSE_REASON_LENGTH,
    ),
}

#: Emalçının cavab qutusundakı əməllər (UI düymələri) — sıralama dizayn §4.7.
HANDLER_ACTIONS = (
    Action.RESOLVE,
    Action.REQUEST_INFO,
    Action.CLOSE_WAITING,
    Action.FORWARD,
    Action.RETURN_FOR_CORRECTION,
    Action.REJECT,
    Action.ASSIGN,
    Action.ADD_COMMENT,
    Action.MARK_SEEN,
)
SENDER_ACTIONS = (Action.PROVIDE_INFO, Action.RESUBMIT, Action.CLOSE, Action.REOPEN, Action.CANCEL)
SHARED_ACTIONS = (Action.CLOSE_WITH_REASON,)


def rule_for(action: str) -> ActionRule:
    rule = RULES.get(action)
    if rule is None:
        raise TransitionDenied(
            "transition.unknown", pgettext(_CTX, "Naməlum əməl: %(action)s") % {"action": action}, {"action": action}
        )
    return rule


def ensure_allowed(*, action: str, status: str, text: str = "") -> ActionRule:
    """Qaydanı yoxlayır və qaytarır; pozuntuda ``TransitionDenied`` atır.

    İCAZƏ yoxlanışı burada DEYİL (servis qatındadır) — bu funksiya yalnız
    status maşınının strukturunu qoruyur.
    """
    rule = rule_for(action)
    if status not in rule.sources:
        raise TransitionDenied(
            "transition.invalid_source",
            pgettext(_CTX, "«%(action)s» əməli «%(status)s» statusundan mümkün deyil.")
            % {"action": action, "status": status},
            {"action": action, "status": status},
        )
    cleaned = (text or "").strip()
    if rule.reason_required and not cleaned:
        raise TransitionDenied(
            "transition.reason_required",
            pgettext(_CTX, "Bu əməl üçün mətn məcburidir."),
            {"action": action},
        )
    if rule.min_text_length and len(cleaned) < rule.min_text_length:
        raise TransitionDenied(
            "transition.text_too_short",
            pgettext(_CTX, "Mətn ən azı %(n)s simvol olmalıdır.") % {"n": rule.min_text_length},
            {"action": action, "min_length": rule.min_text_length},
        )
    if rule.max_text_length and len(cleaned) > rule.max_text_length:
        raise TransitionDenied(
            "transition.text_too_long",
            pgettext(_CTX, "Mətn ən çoxu %(n)s simvol ola bilər.") % {"n": rule.max_text_length},
            {"action": action, "max_length": rule.max_text_length},
        )
    return rule


def available_actions(*, status: str, is_handler: bool, is_sender: bool) -> tuple:
    """Bu status + bu aktor üçün mümkün əməllər (UI ``allowed_actions``)."""
    actions = []
    for name in HANDLER_ACTIONS + SENDER_ACTIONS + SHARED_ACTIONS:
        rule = RULES[name]
        if status not in rule.sources:
            continue
        if rule.actor == ACTOR_ANY and not (is_handler or is_sender):
            continue
        if rule.actor == ACTOR_HANDLER and not is_handler:
            continue
        if rule.actor == ACTOR_SENDER and not is_sender:
            continue
        actions.append(name)
    return tuple(actions)


__all__ = [
    "ACTOR_ANY",
    "ACTOR_HANDLER",
    "ACTOR_SENDER",
    "Action",
    "ActionRule",
    "HANDLER_ACTIONS",
    "RULES",
    "SENDER_ACTIONS",
    "SHARED_ACTIONS",
    "TransitionDenied",
    "available_actions",
    "ensure_allowed",
    "rule_for",
]
