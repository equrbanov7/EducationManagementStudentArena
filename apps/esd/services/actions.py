"""Bu şəxsin İNDİ edə biləcəkləri — düymələrin yeganə mənbəyi (brauzer heç nə təxmin etmir).

Servislərin öz yoxlamaları əsasdır; bura yalnız eyni qaydaların oxunuşudur. ``document`` — ``access.visible_documents
(shown=True)`` nəticəsi. Yalnız köhnə versiyanı görən və baxış rejimində olan şəxsə heç nə açılmır.
"""

from __future__ import annotations

from .. import access
from ..constants import EDITABLE_STATUSES, DocumentStatus, SignatureMethod, StepAction, StepStatus
from ..state_machine import can_transition
from . import personal_signature, signed_copies, university_seal
from .reassign import can_reassign
from .workflow import REFUSABLE

_OPEN = (StepStatus.PENDING, StepStatus.ACTIVE)


class Actions:
    """Bir sənəd və bir baxan üçün; icazələr bir dəfə hesablanır."""

    def __init__(self, document, user, request=None):
        self.document, self.user = document, user
        self.usable = bool(document.esd_whole) and not access.is_read_only(request)
        self.staff = self.usable and access.is_staff_member(user, document.organization)
        self.registrar = self.usable and access.can_register(user, document)
        self.manager = access.can_manage(user, document.organization, request)
        self._reassign = self.usable and can_reassign(user, document)

    def decisions(self, step) -> list[str]:
        """Növbədə olan öz addımı üçün: əməlin özü, üstəlik qaytarma və rədd (``step_decide``-in ``decision``-u)."""
        document = self.document
        mine = step.assignee_id == self.user.pk and step.version_id == document.current_version_id
        if not (self.staff and mine and step.status == StepStatus.ACTIVE):
            return []
        found = []
        if step.action != StepAction.REGISTER or (
            self.registrar and can_transition(document.status, DocumentStatus.REGISTERED)
        ):
            found.append(str(step.action))
        if step.action in REFUSABLE:
            found += [
                name
                for name, status in (("return", DocumentStatus.RETURNED), ("reject", DocumentStatus.REJECTED))
                if can_transition(document.status, status)
            ]
        return found

    def sign_method(self) -> str:
        """Növbədə olan öz imza addımı necə tamamlanır: ``personal`` (məcburi) və ya ``account``."""
        personal = personal_signature.required(self.user, self.document.organization)
        return (SignatureMethod.PERSONAL if personal else SignatureMethod.ACCOUNT).value

    def may_reassign(self, step) -> bool:
        return self._reassign and step.status in _OPEN and step.version_id == self.document.current_version_id

    def for_document(self, steps) -> dict[str, bool]:
        """``steps`` — baxanın gördüyü addımlar."""
        document = self.document
        current = [step for step in steps if step.version_id == document.current_version_id]
        editable = self.staff and document.esd_own and document.status in EDITABLE_STATUSES
        finished = bool(current) and not any(step.status in _OPEN for step in current)
        registrar_cancels = self.registrar and document.status != DocumentStatus.DRAFT
        return {
            "edit": editable,
            "submit": editable and bool(current) and access.can_create(self.user, document.organization),
            "register": self.registrar
            and finished
            and not document.registration_number
            and can_transition(document.status, DocumentStatus.REGISTERED),
            "seal": self.registrar
            and university_seal.expected(document, document.current_version)
            and not signed_copies.is_sealed(document.current_version),
            "close": self.registrar and finished and can_transition(document.status, DocumentStatus.CLOSED),
            "cancel": (editable or registrar_cancels) and can_transition(document.status, DocumentStatus.CANCELLED),
            "verify": self.manager,
        }


__all__ = ["Actions"]
