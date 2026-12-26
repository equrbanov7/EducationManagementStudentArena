"""Ləğv siyahısının (CRL) buraxılışı. Sistem daxilində həqiqət bazadakı statusdur; bu, kənar proqramlar üçündür."""

from __future__ import annotations

import datetime as dt

from django.db.models import Max
from django.utils import timezone

from cryptography import x509

from core.audit import log_action
from core.constants import AuditAction

from ..models import AuthorityKind, AuthorityStatus, CertificateAuthority, RevocationList, SigningCertificate
from . import keyvault, x509_build
from .errors import AuthorityError
from .tenant import organization_context

CRL_LIFETIME = dt.timedelta(days=30)


def _revoked_entries(authority: CertificateAuthority) -> list[tuple[str, dt.datetime]]:
    if authority.kind == AuthorityKind.ROOT:
        rows = CertificateAuthority.objects.filter(parent=authority, status=AuthorityStatus.REVOKED)
    else:
        rows = SigningCertificate.objects.filter(issuer=authority, revoked_at__isnull=False)
    return list(rows.order_by("revoked_at", "serial").values_list("serial", "revoked_at"))


def store_crl(authority: CertificateAuthority, private_key, *, now=None, lifetime=CRL_LIFETIME) -> RevocationList:
    """Verilən açarla siyahını imzalayıb saxlayır. Tenant konteksti və kilid çağırandadır."""
    now = (now or timezone.now()).replace(microsecond=0)
    number = (RevocationList.objects.filter(authority=authority).aggregate(last=Max("number"))["last"] or 0) + 1
    entries = _revoked_entries(authority)
    der = x509_build.build_crl(
        issuer=x509.load_pem_x509_certificate(authority.certificate_pem.encode()),
        issuer_key=private_key,
        number=number,
        revoked=entries,
        this_update=now,
        next_update=now + lifetime,
    )
    row = RevocationList.objects.create(
        organization_id=authority.organization_id,
        authority=authority,
        number=number,
        this_update=now,
        next_update=now + lifetime,
        entry_count=len(entries),
        der=der,
    )
    log_action(
        AuditAction.CREATE,
        organization=authority.organization,
        resource_type="digital_signatures.crl",
        resource_id=str(row.pk),
        resource_repr=str(row)[:200],
        reason="Ləğv siyahısı buraxıldı.",
        new_values={"authority": authority.serial, "number": number, "entries": len(entries)},
    )
    return row


def issue_crl(authority: CertificateAuthority, *, now=None) -> RevocationList:
    return store_crl(authority, keyvault.load_private_key(authority), now=now)


def issue_organization_crls(*, organization, now=None) -> list[RevocationList]:
    """Açarı serverdə olan hər buraxan mərkəz (əvəz olunmuşlar daxil) üçün təzə siyahı."""
    with organization_context(organization):
        authorities = list(
            CertificateAuthority.objects.select_for_update(of=("self",))
            .select_related("organization")
            .filter(organization=organization, kind=AuthorityKind.ISSUING, key_wrap="server")
            .order_by("pk")
        )
        if not authorities:
            raise AuthorityError("Bu təşkilatın imza mərkəzi qurulmayıb.")
        return [issue_crl(authority, now=now) for authority in authorities]


__all__ = ["CRL_LIFETIME", "issue_crl", "issue_organization_crls", "store_crl"]
