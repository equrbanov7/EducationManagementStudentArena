"""Siyahı və sənəd səhifəsinin ortaq göstəriciləri."""

from __future__ import annotations

from django.utils import timezone

from ..constants import FINAL_STATUSES, DocumentStatus

STATUS_TONES = {
    DocumentStatus.DRAFT.value: "neutral",
    DocumentStatus.IN_ROUTE.value: "info",
    DocumentStatus.SIGNED.value: "primary",
    DocumentStatus.REGISTERED.value: "success",
    DocumentStatus.IN_EXECUTION.value: "info",
    DocumentStatus.CLOSED.value: "muted",
    DocumentStatus.RETURNED.value: "warning",
    DocumentStatus.REJECTED.value: "danger",
    DocumentStatus.CANCELLED.value: "muted",
}


def is_overdue(due_date, status) -> bool:
    return bool(due_date and due_date < timezone.localdate() and status not in FINAL_STATUSES)


__all__ = ["STATUS_TONES", "is_overdue"]
