"""Publik sertifikat və ləğv siyahısı faylları (Adobe, LibreOffice və s. üçün).

Yalnız sertifikat mərkəzlərinin AÇIQ hissəsi verilir; şəxslərin / möhürün sertifikatları siyahılanmır.
Yanlış təşkilat, seriya və ya qurulmamış mərkəz — eyni 404.
"""

from __future__ import annotations

from django.http import Http404, HttpResponse
from django.views.decorators.http import require_safe

from cryptography import x509
from cryptography.hazmat.primitives import serialization

from .models import AuthorityStatus, CertificateAuthority, RevocationList
from .services.tenant import organization_context

_CERTIFICATE_MAX_AGE = 3600
_CRL_MAX_AGE = 300


def _file(content: bytes, content_type: str, filename: str, max_age: int) -> HttpResponse:
    response = HttpResponse(content, content_type=content_type)
    response["Content-Disposition"] = f'attachment; filename="{filename}"'
    response["Cache-Control"] = f"public, max-age={max_age}"
    response["X-Content-Type-Options"] = "nosniff"
    response["X-Robots-Tag"] = "noindex"
    return response


@require_safe
def chain(request, organization_id):
    """Kök + ləğv edilməmiş buraxan mərkəzlər — bir PEM faylında."""
    with organization_context(organization_id):
        certificates = list(
            CertificateAuthority.objects.filter(organization_id=organization_id)
            .exclude(status=AuthorityStatus.REVOKED)
            .order_by("-kind", "generation")  # «root» > «issuing»
            .values_list("certificate_pem", flat=True)
        )
    if not certificates:
        raise Http404
    return _file("".join(certificates).encode(), "application/x-pem-file", "zencir.pem", _CERTIFICATE_MAX_AGE)


@require_safe
def authority_certificate(request, organization_id, serial):
    with organization_context(organization_id):
        pem = (
            CertificateAuthority.objects.filter(organization_id=organization_id, serial=serial)
            .values_list("certificate_pem", flat=True)
            .first()
        )
    if pem is None:
        raise Http404
    der = x509.load_pem_x509_certificate(pem.encode()).public_bytes(serialization.Encoding.DER)
    return _file(der, "application/pkix-cert", f"{serial}.cer", _CERTIFICATE_MAX_AGE)


@require_safe
def revocation_list(request, organization_id, serial):
    with organization_context(organization_id):
        der = (
            RevocationList.objects.filter(organization_id=organization_id, authority__serial=serial)
            .order_by("-number")
            .values_list("der", flat=True)
            .first()
        )
    if der is None:
        raise Http404
    return _file(bytes(der), "application/pkix-crl", f"{serial}.crl", _CRL_MAX_AGE)


__all__ = ["authority_certificate", "chain", "revocation_list"]
