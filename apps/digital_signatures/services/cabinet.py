"""«Mənim elektron imzam» bölməsinin məlumatı — yalnız istifadəçinin ÖZ sətirləri."""

from __future__ import annotations

import datetime as dt
from pathlib import Path

from django.utils import timezone
from django.utils.translation import pgettext

from ..models import OPEN_STATUSES, EnrolmentStatus, PersonalSignatureRequest, PersonSignature
from . import access, enrolment
from .identity import has_confirmed_device
from .labels import CERTIFICATE_STATES, cause_label
from .tenant import organization_context

SAMPLE_REFERENCE = "esign:sample"
_SAMPLE = Path(__file__).resolve().parent.parent / "assets" / "numune.pdf"
_LAST_SIGNATURES = 50


def sample_pdf() -> bytes:
    return _SAMPLE.read_bytes()


def certificate_state(row, now: dt.datetime) -> str:
    state = str(row.status_at(now))
    if state == "active" and row.not_after - now <= enrolment.RENEW_BEFORE:
        return "expiring"
    return state


def certificate_view(row, now: dt.datetime) -> dict:
    state = certificate_state(row, now)
    tone, label = CERTIFICATE_STATES[state]
    request = getattr(row, "enrolment", None)
    return {
        "row": row,
        "state": state,
        "tone": tone,
        "label": label,
        "cause": cause_label(row.revocation_cause or row.suspension_cause),
        "checked_by": request.id_checked_by_name if request else "",
        "approved_by": request.approved_by_name if request else "",
        "days_left": max(0, (row.not_after - now).days),
    }


def _steps(request) -> list[dict]:
    checked = request.status == EnrolmentStatus.ID_CHECKED
    return [
        {
            "label": pgettext("esign.cabinet", "Müraciət göndərildi"),
            "note": timezone.localtime(request.created_at).strftime("%d.%m.%Y %H:%M"),
            "state": "done",
        },
        {
            "label": pgettext("esign.cabinet", "Şəxsiyyət vəsiqəsi yoxlanılır"),
            "note": request.id_checked_by_name,
            "state": "done" if checked else "current",
        },
        {
            "label": pgettext("esign.cabinet", "Vəzifə təsdiqlənir"),
            "note": "",
            "state": "current" if checked else "todo",
        },
    ]


def own_panel(request) -> dict:
    user, organization = request.user, getattr(request, "organization", None)
    if not access.is_staff_member(user, organization):
        return {"has_access": False}
    now = timezone.now()
    with organization_context(organization):
        requests = PersonalSignatureRequest.objects.filter(organization=organization, applicant=user)
        open_request = requests.filter(status__in=OPEN_STATUSES).first()
        latest = requests.exclude(status=EnrolmentStatus.WITHDRAWN).first()
        certificate = enrolment.person_certificates(user, organization).select_related("issuer", "enrolment").first()
        usable = enrolment.usable_certificate(user, organization, moment=now)
        signatures = list(
            PersonSignature.objects.filter(organization=organization, signer=user).select_related("certificate")[
                :_LAST_SIGNATURES
            ]
        )
        may_enrol = enrolment.may_enrol(user, organization)
        ready = enrolment.centre_is_ready(organization)
    return {
        "has_access": True,
        "read_only": access.is_read_only(request),
        "centre_ready": ready,
        "has_device": has_confirmed_device(user),
        "open_request": open_request,
        "steps": _steps(open_request) if open_request else [],
        "refused": latest if latest is not None and latest.status == EnrolmentStatus.REFUSED else None,
        "certificate": certificate_view(certificate, now) if certificate else None,
        "usable": usable is not None,
        "may_enrol": may_enrol,
        "signatures": [
            {"row": row, "is_sample": row.reference == SAMPLE_REFERENCE, "serial": row.certificate.serial}
            for row in signatures
        ],
        "signature_limit": _LAST_SIGNATURES,
        "own_words": " ".join([user.get_full_name() or "", user.get_username() or "", organization.name or ""]),
        "today": timezone.localdate(),
    }


__all__ = ["SAMPLE_REFERENCE", "certificate_state", "certificate_view", "own_panel", "sample_pdf"]
