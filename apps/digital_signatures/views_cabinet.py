"""``/elektron-imza/kabinet/…`` — «Mənim elektron imzam» və «Elektron imza mərkəzi» üçün JSON POST ucları.

İmzanın parolu heç bir uca GƏLMİR: brauzer yalnız şifrli açarı, açıq açarı və imzaları göndərir. ``password`` sahəsi
hər yerdə HESAB paroludur.
"""

from __future__ import annotations

import base64
import datetime as dt
import functools
import json

from django.http import JsonResponse
from django.utils import timezone
from django.utils.dateparse import parse_date
from django.utils.translation import pgettext
from django.views.decorators.cache import never_cache
from django.views.decorators.debug import sensitive_variables
from django.views.decorators.http import require_POST

from core.write_rate_limit import score_write_rate_limited

from .services import access, approval, browser_keys, enrolment
from .services.cabinet import SAMPLE_REFERENCE, sample_pdf
from .services.errors import PersonalSignatureError
from .services.identity import confirm_identity
from .services.personal_signing import complete_person_signature, prepare_person_signature

_MAX_JSON_BYTES = 20_000
_STATUS = {"not_found": 404, "conflict": 409, "permission": 403, "limit": 429, "setup": 409}


def _error(message, *, status: int, code: str) -> JsonResponse:
    return JsonResponse({"ok": False, "errors": {"__all__": [str(message)], "code": [code]}}, status=status)


def _body(request) -> dict:
    try:
        if len(request.body) > _MAX_JSON_BYTES:
            raise ValueError
        data = json.loads(request.body or b"{}")
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise PersonalSignatureError("field.body", pgettext("esign.error", "Sorğunun məzmunu oxunmur."))
    return data


def _text(data: dict, name: str) -> str:
    value = data.get(name)
    return value if isinstance(value, str) else ""


def _day_start(data: dict, name: str) -> dt.datetime | None:
    """``2026-01-31`` → həmin günün əvvəli (yerli saatla); boş → ``None``."""
    text = _text(data, name).strip()
    if not text:
        return None
    try:
        day = parse_date(text)
        if day is not None:
            return timezone.make_aware(dt.datetime.combine(day, dt.time.min))
    except (ValueError, OverflowError):
        pass
    raise PersonalSignatureError("field.date", pgettext("esign.error", "Tarix düzgün deyil."))


def _endpoint(view):
    @functools.wraps(view)
    def wrapper(request, *args, **kwargs):
        user, organization = request.user, getattr(request, "organization", None)
        if not user.is_authenticated or organization is None:
            message = pgettext("esign.error", "Giriş tələb olunur.")
            return _error(message, status=403, code="permission.login")
        if access.is_read_only(request):
            message = pgettext("esign.error", "Başqasının adından baxış rejimində dəyişiklik mümkün deyil.")
            return _error(message, status=403, code="permission.view_as")
        try:
            payload = view(request, _body(request), *args, organization=organization, **kwargs)
        except PersonalSignatureError as exc:
            return _error(exc, status=_STATUS.get(exc.code.partition(".")[0], 400), code=exc.code)
        return JsonResponse({"ok": True, **(payload or {})})

    return never_cache(require_POST(score_write_rate_limited("esign_write")(wrapper)))


@sensitive_variables("data")
def _confirmed(request, data, organization, reference):
    return confirm_identity(
        request,
        user=request.user,
        organization=organization,
        reference=reference,
        password=_text(data, "password"),
        code=_text(data, "code").strip(),
    )


def _challenge(row) -> dict:
    return {"id": str(row.pk), "nonce": row.nonce, "purpose": str(row.purpose)}


def _key_fields(data: dict) -> dict:
    return {
        "challenge_id": _text(data, "challenge"),
        "key_blob": data.get("key_blob"),
        "key_params": data.get("key_params"),
        "signature": data.get("signature"),
    }


# ── Öz imzam ────────────────────────────────────────────────────────────────


@_endpoint
def enrol_start(request, data, *, organization):
    proof = _confirmed(request, data, organization, enrolment.ENROL_REFERENCE)
    return {
        "challenge": _challenge(enrolment.start_enrolment(user=request.user, organization=organization, proof=proof))
    }


@_endpoint
def enrol_finish(request, data, *, organization):
    enrolment.submit_enrolment(
        user=request.user,
        organization=organization,
        public_key=data.get("public_key"),
        request=request,
        **_key_fields(data),
    )


@_endpoint
def enrol_withdraw(request, data, *, organization):
    enrolment.withdraw_request(user=request.user, organization=organization, request=request)


@_endpoint
def password_start(request, data, *, organization):
    proof = _confirmed(request, data, organization, enrolment.PASSWORD_REFERENCE)
    challenge, row = enrolment.start_password_change(user=request.user, organization=organization, proof=proof)
    return {
        "challenge": _challenge(challenge),
        "key": {
            "blob": browser_keys.b64(bytes(row.key_blob)),
            "params": row.key_params,
            "fingerprint": row.public_key_fingerprint,
        },
    }


@_endpoint
def password_finish(request, data, *, organization):
    enrolment.finish_password_change(user=request.user, organization=organization, request=request, **_key_fields(data))


@_endpoint
def suspend(request, data, *, organization):
    enrolment.suspend_own(
        user=request.user,
        organization=organization,
        cause=_text(data, "cause"),
        suspected_from=_day_start(data, "suspected_from"),
        request=request,
    )


@_endpoint
def sample_start(request, data, *, organization):
    proof = _confirmed(request, data, organization, SAMPLE_REFERENCE)
    prepared = prepare_person_signature(
        pdf_bytes=sample_pdf(),
        organization=organization,
        user=request.user,
        reference=SAMPLE_REFERENCE,
        proof=proof,
        reason=pgettext("esign.cabinet", "Nümunə sənəd"),
        request=request,
    )
    return {"prepared": prepared.for_browser()}


@_endpoint
def sample_finish(request, data, *, organization):
    """Fasad hazır faylı özü yoxlayır: cavab gəlibsə, imza etibarlıdır."""
    result = complete_person_signature(
        transaction_id=_text(data, "transaction"),
        pdf_bytes=sample_pdf(),
        organization=organization,
        user=request.user,
        reference=SAMPLE_REFERENCE,
        signature=data.get("signature"),
        request=request,
    )
    return {
        "pdf": base64.b64encode(result.pdf_bytes).decode(),
        "signer": result.signer_name,
        "signed_at": timezone.localtime(result.signed_at).strftime("%d.%m.%Y %H:%M"),
        "serial": result.certificate_serial,
    }


# ── Mərkəz ──────────────────────────────────────────────────────────────────


@_endpoint
def request_check(request, data, request_id, *, organization):
    approval.confirm_identity_document(
        organization=organization,
        request_id=request_id,
        actor=request.user,
        code=_text(data, "compare_code"),
        request=request,
    )


@_endpoint
def request_approve(request, data, request_id, *, organization):
    approval.approve_and_issue(
        organization=organization,
        request_id=request_id,
        actor=request.user,
        code=_text(data, "compare_code"),
        request=request,
    )


@_endpoint
def request_refuse(request, data, request_id, *, organization):
    approval.refuse_request(
        organization=organization,
        request_id=request_id,
        actor=request.user,
        reason=_text(data, "reason"),
        request=request,
    )


@_endpoint
def certificate_revoke(request, data, certificate_id, *, organization):
    approval.revoke_person_certificate(
        organization=organization,
        certificate_id=certificate_id,
        actor=request.user,
        cause=_text(data, "cause"),
        reason=_text(data, "reason"),
        compromised_from=_day_start(data, "compromised_from"),
        request=request,
    )
