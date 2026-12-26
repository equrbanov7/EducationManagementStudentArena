"""Sertifikat mərkəzinin həyat dövrü: qurulma, möhürün yenilənməsi, buraxan mərkəzin yenilənməsi, ləğv.

Hər əməliyyat bir tranzaksiyadır və audit sətri EYNİ tranzaksiyada yazılır: audit alınmasa əməliyyat da olmur.
Səlahiyyəti çağıran yoxlayır (bu mərhələdə yalnız serverdəki idarəetmə əmrləri çağırır).
"""

from __future__ import annotations

import datetime as dt
from dataclasses import dataclass
from urllib.parse import urlsplit

from django.conf import settings
from django.urls import reverse
from django.utils import timezone

from cryptography import x509

from core.audit import log_action
from core.constants import AuditAction

from ..models import (
    AuthorityKind,
    AuthorityStatus,
    CertificateAuthority,
    CertificateKind,
    CertificateStatus,
    KeyWrap,
    SigningCertificate,
)
from . import keyvault, x509_build
from .crl import issue_crl, store_crl
from .errors import AuthorityError
from .tenant import organization_context

MIN_REVOKE_REASON = 20
MAX_REVOKE_REASON = 1000
#: Kök yalnız «mərasimdə» (USB ilə) imzalayır, ona görə onun ləğv siyahısı buraxan mərkəz qədər yaşayır.
ROOT_CRL_LIFETIME = dt.timedelta(days=x509_build.ISSUING_DAYS)
AUDIT_AUTHORITY = "digital_signatures.authority"
AUDIT_CERTIFICATE = "digital_signatures.certificate"


@dataclass(frozen=True)
class AuthoritySet:
    root: CertificateAuthority
    issuing: CertificateAuthority
    seal: SigningCertificate


def public_base_url() -> str:
    """Sertifikata yazılan ünvanın kökü (sənəd yoxlamasının ünvanı ilə eyni ayarlar)."""
    base = getattr(settings, "DOCUMENT_VERIFY_BASE_URL", "") or getattr(settings, "SITE_URL", "") or ""
    return str(base).strip().rstrip("/")


def _validated_base(base_url: str | None) -> str:
    base = (base_url or public_base_url()).strip().rstrip("/")
    parts = urlsplit(base)
    if parts.scheme not in {"http", "https"} or not parts.hostname:
        raise AuthorityError("Publik ünvan verilməyib (DOCUMENT_VERIFY_BASE_URL və ya --public-base-url).")
    production = getattr(settings, "MANAGEMENT_COMMAND_ENVIRONMENT", "") == "production"
    if production and (parts.hostname == "localhost" or parts.hostname.startswith("127.")):
        raise AuthorityError("Publik ünvan loopback-dir — sertifikata illərlə qalacaq səhv ünvan yazılardı.")
    return base


def _crl_url(base: str, organization, authority_certificate: x509.Certificate) -> str:
    serial = x509_build.serial_hex(authority_certificate.serial_number)
    return base + reverse("digital_signatures:crl", args=[organization.pk, serial])


def _certificate_columns(certificate: x509.Certificate) -> dict:
    return {
        "certificate_pem": x509_build.to_pem(certificate),
        "serial": x509_build.serial_hex(certificate.serial_number),
        "subject": certificate.subject.rfc4514_string()[:500],
        "public_key_fingerprint": x509_build.fingerprint(certificate.public_key()),
        "not_before": certificate.not_valid_before_utc,
        "not_after": certificate.not_valid_after_utc,
    }


def load_certificate(row) -> x509.Certificate:
    return x509.load_pem_x509_certificate(row.certificate_pem.encode())


def _user(actor):
    return actor if getattr(actor, "pk", None) else None


def _audit(action, row, *, resource_type, actor, reason, extra=None) -> None:
    log_action(
        action,
        user=_user(actor),
        organization=row.organization,
        resource_type=resource_type,
        resource_id=str(row.pk),
        resource_repr=str(row)[:200],
        reason=reason,
        new_values={"serial": row.serial, "kind": row.kind, "status": row.status, **(extra or {})},
    )


def _create_issuing(*, organization, root_row, root_certificate, root_key, generation, base, actor, now):
    certificate, key = x509_build.build_issuing(
        organization_name=organization.name,
        generation=generation,
        root=root_certificate,
        root_key=root_key,
        crl_url=_crl_url(base, organization, root_certificate),
        now=now,
    )
    row = CertificateAuthority(
        organization=organization,
        kind=AuthorityKind.ISSUING,
        parent=root_row,
        generation=generation,
        created_by=_user(actor),
        **_certificate_columns(certificate),
    )
    keyvault.protect_private_key(row, key)
    row.save(force_insert=True)
    _audit(
        AuditAction.CREATE, row, resource_type=AUDIT_AUTHORITY, actor=actor, reason="Buraxan imza mərkəzi yaradıldı."
    )
    issue_crl(row, now=now)
    return row


def _create_seal(*, organization, issuing, base, actor, now) -> SigningCertificate:
    issuer_certificate = load_certificate(issuing)
    if issuer_certificate.not_valid_after_utc <= now:
        raise AuthorityError("Buraxan mərkəzin müddəti bitib — əvvəlcə onu kök açarla yeniləyin.")
    certificate, key = x509_build.build_seal(
        organization_name=organization.name,
        issuer=issuer_certificate,
        issuer_key=keyvault.load_private_key(issuing),
        crl_url=_crl_url(base, organization, issuer_certificate),
        now=now,
    )
    # Köhnə möhür sertifikatı yoxlama üçün qüvvədə qalır, amma açarı silinir — imza ata bilən yalnız yenisidir.
    for previous in SigningCertificate.objects.filter(
        organization=organization, kind=CertificateKind.ORGANIZATION_SEAL
    ).exclude(key_wrap="none"):
        keyvault.destroy_key(previous)
        previous.save(update_fields=list(keyvault.KEY_FIELDS))
    row = SigningCertificate(
        organization=organization,
        kind=CertificateKind.ORGANIZATION_SEAL,
        issuer=issuing,
        created_by=_user(actor),
        **_certificate_columns(certificate),
    )
    keyvault.protect_private_key(row, key)
    row.save(force_insert=True)
    _audit(
        AuditAction.CREATE,
        row,
        resource_type=AUDIT_CERTIFICATE,
        actor=actor,
        reason="Qurumun elektron möhür sertifikatı buraxıldı.",
    )
    return row


def _locked_authorities(organization) -> list[CertificateAuthority]:
    """Təşkilatın bütün mərkəzləri, sətir kilidi ilə — paralel iki əmr növbə ilə gedir."""
    return list(CertificateAuthority.objects.select_for_update().filter(organization=organization).order_by("pk"))


def _active_issuing(rows) -> CertificateAuthority:
    for row in rows:
        if row.kind == AuthorityKind.ISSUING and row.status == AuthorityStatus.ACTIVE:
            return row
    raise AuthorityError("Təşkilatın aktiv buraxan mərkəzi yoxdur.")


def bootstrap(*, organization, store_root_key, actor=None, base_url=None, now=None) -> AuthoritySet:
    """Kök + buraxan mərkəz + qurum möhürü. ``store_root_key(key)`` kök açarı ÇÖLƏ yazır (bazaya düşmür).

    ``store_root_key`` tranzaksiyanın sonunda çağırılır: yazı alınmasa heç bir sətir qalmır.
    """
    base = _validated_base(base_url)
    now = now or timezone.now()
    with organization_context(organization):
        # Hələ mərkəz sətri yoxdur ki kilidlənsin; paralel ikinci əmri `dsig_ca_one_root` dayandırır.
        if CertificateAuthority.objects.filter(organization=organization).exists():
            raise AuthorityError("Bu təşkilatın imza mərkəzi artıq qurulub.")
        root_certificate, root_key = x509_build.build_root(organization_name=organization.name, now=now)
        root = CertificateAuthority(
            organization=organization,
            kind=AuthorityKind.ROOT,
            created_by=_user(actor),
            **_certificate_columns(root_certificate),
        )
        root.save(force_insert=True)
        _audit(
            AuditAction.CREATE, root, resource_type=AUDIT_AUTHORITY, actor=actor, reason="Kök imza mərkəzi yaradıldı."
        )
        issuing = _create_issuing(
            organization=organization,
            root_row=root,
            root_certificate=root_certificate,
            root_key=root_key,
            generation=1,
            base=base,
            actor=actor,
            now=now,
        )
        store_crl(root, root_key, now=now, lifetime=ROOT_CRL_LIFETIME)
        seal = _create_seal(organization=organization, issuing=issuing, base=base, actor=actor, now=now)
        store_root_key(root_key)
    return AuthoritySet(root=root, issuing=issuing, seal=seal)


def renew_seal(*, organization, actor=None, base_url=None, now=None) -> SigningCertificate:
    """Yeni möhür sertifikatı + yeni açar. Əvvəlki sənədlərin imzaları etibarlı qalır."""
    base = _validated_base(base_url)
    now = now or timezone.now()
    with organization_context(organization):
        issuing = _active_issuing(_locked_authorities(organization))
        return _create_seal(organization=organization, issuing=issuing, base=base, actor=actor, now=now)


def reissue_issuing(
    *, organization, root_key, actor=None, base_url=None, revoke_reason: str = "", now=None
) -> AuthoritySet:
    """Oflayn kök açarla yeni buraxan mərkəz və yeni möhür.

    ``revoke_reason`` verilsə köhnə mərkəzlər LƏĞV olunur (açar ələ keçib) və verdikləri bütün sertifikatlar
    etibarını itirir; verilməsə köhnə mərkəz «əvəz olunub» olur, sertifikatları müddətinə qədər qüvvədə qalır.
    """
    base = _validated_base(base_url)
    now = now or timezone.now()
    reason = _clean_reason(revoke_reason) if revoke_reason else ""
    with organization_context(organization):
        rows = _locked_authorities(organization)
        root = next((row for row in rows if row.kind == AuthorityKind.ROOT), None)
        if root is None:
            raise AuthorityError("Bu təşkilatın imza mərkəzi qurulmayıb.")
        if x509_build.fingerprint(root_key.public_key()) != root.public_key_fingerprint:
            raise AuthorityError("Verilən kök açar bu təşkilatın kök sertifikatına aid deyil.")
        generation = max((row.generation for row in rows if row.kind == AuthorityKind.ISSUING), default=0) + 1
        for previous in rows:
            # Ələ keçmə halında əvvəl əvəz olunmuş mərkəzlər də ləğv olunur: açarları eyni serverdə idi.
            replaceable = {AuthorityStatus.ACTIVE, AuthorityStatus.RETIRED} if reason else {AuthorityStatus.ACTIVE}
            if previous.kind != AuthorityKind.ISSUING or previous.status not in replaceable:
                continue
            fields = ["status"]
            if reason:
                previous.status = AuthorityStatus.REVOKED
                previous.revoked_at, previous.revoke_reason = now, reason
                keyvault.destroy_key(previous)
                fields += ["revoked_at", "revoke_reason", *keyvault.KEY_FIELDS]
            else:
                previous.status = AuthorityStatus.RETIRED
            previous.save(update_fields=fields)
            _audit(
                AuditAction.UPDATE,
                previous,
                resource_type=AUDIT_AUTHORITY,
                actor=actor,
                reason=reason or "Buraxan imza mərkəzi yenisi ilə əvəz olundu.",
            )
        issuing = _create_issuing(
            organization=organization,
            root_row=root,
            root_certificate=load_certificate(root),
            root_key=root_key,
            generation=generation,
            base=base,
            actor=actor,
            now=now,
        )
        store_crl(root, root_key, now=now, lifetime=ROOT_CRL_LIFETIME)
        seal = _create_seal(organization=organization, issuing=issuing, base=base, actor=actor, now=now)
    return AuthoritySet(root=root, issuing=issuing, seal=seal)


def _clean_reason(reason: str) -> str:
    text = " ".join(str(reason or "").split())
    if len(text) < MIN_REVOKE_REASON:
        raise AuthorityError(f"Səbəb ən azı {MIN_REVOKE_REASON} simvol olmalıdır.")
    return text[:MAX_REVOKE_REASON]


def issue_person_certificate(*, organization, applicant, full_name, public_key, key_blob, key_params, actor, now):
    """Təsdiqlənmiş müraciətin sertifikatı. Kilidlər və iki nəfər qaydası ``services.approval``-dadır (DB də yoxlayır)."""
    issuing = _active_issuing(_locked_authorities(organization))
    issuer_certificate = load_certificate(issuing)
    if issuer_certificate.not_valid_after_utc <= now:
        raise AuthorityError("Buraxan mərkəzin müddəti bitib — əvvəlcə onu kök açarla yeniləyin.")
    certificate = x509_build.build_person(
        organization_name=organization.name,
        full_name=full_name,
        public_key=public_key,
        issuer=issuer_certificate,
        issuer_key=keyvault.load_private_key(issuing),
        crl_url=_crl_url(_validated_base(None), organization, issuer_certificate),
        now=now,
    )
    row = SigningCertificate(
        organization=organization,
        kind=CertificateKind.PERSON,
        owner=applicant,
        issuer=issuing,
        created_by=_user(actor),
        key_blob=key_blob,
        key_wrap=KeyWrap.PASSPHRASE,
        key_params=key_params,
        **_certificate_columns(certificate),
    )
    row.save(force_insert=True)
    _audit(
        AuditAction.CREATE,
        row,
        resource_type=AUDIT_CERTIFICATE,
        actor=actor,
        reason="Şəxsi imza sertifikatı buraxıldı.",
    )
    return row


def revoke_certificate(
    *,
    organization,
    serial: str,
    reason: str,
    actor=None,
    now=None,
    revocation_type: str = "",
    cause: str = "",
    compromised_from: dt.datetime | None = None,
) -> SigningCertificate:
    """Sertifikatı birdəfəlik ləğv edir (dərhal qüvvəyə minir) və yeni ləğv siyahısı buraxır.

    ``revocation_type`` / ``cause`` / ``compromised_from`` yalnız şəxsi sertifikata aiddir. Növ verilməsə qayda
    sərtdir: həmin sertifikatla atılmış heç bir imza etibarlı sayılmır.
    """
    text = _clean_reason(reason)
    now = now or timezone.now()
    with organization_context(organization):
        # Siyahının nömrəsi mərkəzin sətir kilidi ilə artır — kilid sırası hər yerdə mərkəz → sertifikat.
        _locked_authorities(organization)
        row = (
            SigningCertificate.objects.select_for_update(of=("self",))
            .select_related("issuer")
            .filter(organization=organization, serial=str(serial or "").strip().lower())
            .first()
        )
        if row is None:
            raise AuthorityError("Bu seriya nömrəli sertifikat tapılmadı.")
        if row.status == CertificateStatus.REVOKED:
            raise AuthorityError("Bu sertifikat artıq ləğv edilib.")
        if (revocation_type or cause or compromised_from) and row.kind != CertificateKind.PERSON:
            raise AuthorityError("Ləğvin növü yalnız şəxsi sertifikat üçün göstərilir.")
        row.status = CertificateStatus.REVOKED
        row.revoked_at, row.revoked_by, row.revoke_reason = now, _user(actor), text
        row.revocation_type, row.revocation_cause, row.compromised_from = revocation_type, cause, compromised_from
        keyvault.destroy_key(row)
        row.save(
            update_fields=[
                "status",
                "revoked_at",
                "revoked_by",
                "revoke_reason",
                "revocation_type",
                "revocation_cause",
                "compromised_from",
                *keyvault.KEY_FIELDS,
            ]
        )
        extra = {}
        if revocation_type:
            since = compromised_from.isoformat() if compromised_from else None
            extra = {"revocation_type": revocation_type, "cause": cause, "compromised_from": since}
        _audit(AuditAction.UPDATE, row, resource_type=AUDIT_CERTIFICATE, actor=actor, reason=text, extra=extra)
        if row.issuer.has_key:
            issue_crl(row.issuer, now=now)
    return row


def rewrap_keys(*, organization, actor=None) -> int:
    """Təşkilatın serverdəki bütün açarlarını aktiv master açara keçirir → dəyişən sətir sayı."""
    changed = 0
    with organization_context(organization):
        rows = [
            *_locked_authorities(organization),
            *SigningCertificate.objects.select_for_update().filter(organization=organization),
        ]
        for row in rows:
            if row.key_wrap != "server" or not keyvault.rewrap(row):
                continue
            row.save(update_fields=list(keyvault.KEY_FIELDS))
            changed += 1
            _audit(
                AuditAction.UPDATE,
                row,
                resource_type=AUDIT_AUTHORITY if isinstance(row, CertificateAuthority) else AUDIT_CERTIFICATE,
                actor=actor,
                reason="Saxlanan açar yeni master açarla şifrləndi.",
                extra={"key_id": row.key_params.get("key_id")},
            )
    return changed


__all__ = [
    "AuthoritySet",
    "bootstrap",
    "issue_person_certificate",
    "load_certificate",
    "reissue_issuing",
    "renew_seal",
    "revoke_certificate",
    "rewrap_keys",
]
