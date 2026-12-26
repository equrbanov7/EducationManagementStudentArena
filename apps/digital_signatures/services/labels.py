"""İmza bölmələrinin istifadəçi mətnləri (vəziyyət və səbəb adları)."""

from __future__ import annotations

from django.utils.translation import pgettext_lazy

from ..models import RevocationCause

CAUSES = {
    RevocationCause.LEFT.value: pgettext_lazy("esign.cause", "İşdən ayrılıb"),
    RevocationCause.POSITION_CHANGED.value: pgettext_lazy("esign.cause", "Vəzifəsi dəyişib"),
    RevocationCause.PASSWORD_LOST.value: pgettext_lazy("esign.cause", "İmza parolu unudulub"),
    RevocationCause.RENEWED.value: pgettext_lazy("esign.cause", "Yeni imza ilə əvəz olunub"),
    RevocationCause.MISUSE.value: pgettext_lazy("esign.cause", "Başqası istifadə edə bilərdi"),
}

#: vəziyyət → (nişanın rəngi, mətn)
CERTIFICATE_STATES = {
    "active": ("success", pgettext_lazy("esign.state", "Qüvvədədir")),
    "expiring": ("warning", pgettext_lazy("esign.state", "Müddəti bitir")),
    "suspended": ("warning", pgettext_lazy("esign.state", "Dayandırılıb")),
    "revoked": ("danger", pgettext_lazy("esign.state", "Ləğv edilib")),
    "expired": ("muted", pgettext_lazy("esign.state", "Müddəti bitib")),
}


def cause_label(cause) -> str:
    return CAUSES.get(str(cause or ""), "")


__all__ = ["CAUSES", "CERTIFICATE_STATES", "cause_label"]
