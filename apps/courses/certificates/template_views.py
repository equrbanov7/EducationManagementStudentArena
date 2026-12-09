"""Sertifikat mətnlərinin redaktoru — ``/courses/certificate/texts/`` (sahib 2026-12-05).

Sahib: «sertifikatın üzərini yazmaq, redaktə etmək üçün yer yoxdur — hazırla, hardansa edə bilim, görünən olsun».
Kim: ``course_certificate.manage`` açarı (bu gün RİM). Solda forma, sağda canlı önizləmə (eyni vərəq partial-ı,
``certificate_texts.js`` yazdıqca yeniləyir). Saxlanma: ``texts.save_overrides`` (təşkilatın ``settings``-i) + audit.
Dəyişiklik YALNIZ bundan sonra veriləcək sertifikatlara təsir edir — verilmişlər öz snapshot-unu saxlayır.
"""

from __future__ import annotations

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.db import transaction
from django.http import Http404
from django.shortcuts import redirect, render
from django.utils.translation import pgettext
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods

from core.tenancy import get_request_organization

from . import texts as cert_texts
from .access import can_manage_certificates
from .switch import certificates_enabled
from .views import sample_context

_CTX = "courses.certificate.texts"


def _labels() -> dict:
    return {
        "brand": pgettext(_CTX, "Qısa ad (WCU)"),
        "org_line": pgettext(_CTX, "Təşkilatın adı"),
        "title": pgettext(_CTX, "Başlıq"),
        "subtitle": pgettext(_CTX, "Alt başlıq"),
        "lead": pgettext(_CTX, "Giriş cümləsi"),
        "body": pgettext(_CTX, "Əsas mətn"),
        "credential_label": pgettext(_CTX, "İxtisas sözü"),
        "date_label": pgettext(_CTX, "Tarix imzası"),
        "teacher_label": pgettext(_CTX, "Müəllim imzası"),
        "signer_name": pgettext(_CTX, "İkinci imza — ad"),
        "signer_label": pgettext(_CTX, "İkinci imza — vəzifə"),
        "seal_text": pgettext(_CTX, "Möhürdəki söz"),
        "verify_label": pgettext(_CTX, "QR üstündəki yazı"),
    }


_GROUPS = (
    ("head", ("brand", "org_line", "title", "subtitle")),
    ("body", ("lead", "body", "credential_label")),
    ("foot", ("date_label", "teacher_label", "signer_name", "signer_label", "seal_text", "verify_label")),
)


def _group_titles() -> dict:
    return {
        "head": pgettext(_CTX, "Başlıq hissəsi"),
        "body": pgettext(_CTX, "Əsas mətn"),
        "foot": pgettext(_CTX, "İmzalar, möhür və QR"),
    }


def _form_groups(organization, values: dict, errors: dict) -> list[dict]:
    labels, titles = _labels(), _group_titles()
    by_key = {field.key: field for field in cert_texts.FIELDS}
    org_name = getattr(organization, "name", "") or ""
    groups = []
    for slug, keys in _GROUPS:
        fields = []
        for key in keys:
            field = by_key[key]
            default = field.default or (org_name if key == "org_line" else "")
            fields.append(
                {
                    "key": key,
                    "label": labels[key],
                    "value": values.get(key, ""),
                    "default": default,
                    "max_length": field.max_length,
                    "multiline": field.multiline,
                    "error": errors.get(key),
                }
            )
        groups.append({"slug": slug, "title": titles[slug], "fields": fields})
    return groups


def _audit(request, organization, overrides: dict, *, reset: bool) -> None:
    from core.audit import log_action
    from core.constants import AuditAction

    log_action(
        action=AuditAction.UPDATE,
        user=request.user,
        organization=organization,
        resource_type="courses.certificate_texts",
        resource_id=str(organization.pk),
        resource_repr=pgettext(_CTX, "Sertifikat mətnləri"),
        new_values={"overrides": overrides, "reset": reset},
        request=request,
    )


@never_cache
@login_required
@require_http_methods(["GET", "POST"])
def certificate_texts(request):
    organization = get_request_organization(request)
    if organization is None or not can_manage_certificates(request) or not certificates_enabled():
        raise Http404
    errors: dict = {}
    if request.method == "POST":
        reset = request.POST.get("action") == "reset"
        overrides, errors = ({}, {}) if reset else cert_texts.clean_submission(request.POST)
        if not errors:
            with transaction.atomic():
                cert_texts.save_overrides(organization, overrides)
                _audit(request, organization, overrides, reset=reset)
            messages.success(
                request,
                (
                    pgettext(_CTX, "Defolt mətnlər bərpa olundu.")
                    if reset
                    else pgettext(_CTX, "Sertifikat mətnləri yadda saxlanıldı. Yeni sertifikatlar bu mətnlə veriləcək.")
                ),
            )
            return redirect("courses:certificate_texts")
        values = {field.key: str(request.POST.get(field.key, "")) for field in cert_texts.FIELDS}
    else:
        current = cert_texts.resolve(organization)
        overrides = cert_texts.overrides_for(organization)
        values = {field.key: current[field.key] for field in cert_texts.FIELDS}
        if "org_line" not in overrides:
            values["org_line"] = ""  # boş = təşkilatın adı (placeholder göstərir)
    context = sample_context(request)
    context.update(
        {
            "groups": _form_groups(organization, values, errors),
            "has_errors": bool(errors),
            "is_customized": bool(cert_texts.overrides_for(organization)),
        }
    )
    return render(request, "courses/certificate_texts.html", context)


__all__ = ["certificate_texts"]
