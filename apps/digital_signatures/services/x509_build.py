"""X.509 v3 sertifikatlarının və ləğv siyahılarının qurulması (bazaya toxunmayan təmiz funksiyalar).

ECDSA: kök P-384/SHA-384, buraxan mərkəz və son sertifikatlar P-256/SHA-256.
"""

from __future__ import annotations

import datetime as dt

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID, ObjectIdentifier

ROOT_DAYS = 3652
ISSUING_DAYS = 1096
SEAL_DAYS = 365
PERSON_DAYS = 365
#: Kiçik saat fərqinə görə yeni sertifikat dərhal «hələ qüvvədə deyil» sayılmasın.
CLOCK_SKEW = dt.timedelta(minutes=5)

#: RFC 9336 «document signing», Adobe-nin sənəd imzası təyinatı və ``emailProtection`` — sonuncusuz LibreOffice /
#: Okular / pdfsig (NSS) sertifikatı «bu iş üçün deyil» deyə rədd edir.
_DOCUMENT_SIGNING_USAGES = (
    ObjectIdentifier("1.3.6.1.5.5.7.3.36"),
    ObjectIdentifier("1.2.840.113583.1.1.5"),
    ExtendedKeyUsageOID.EMAIL_PROTECTION,
)
_MAX_NAME_BYTES = 64  # X.520 ub-common-name


def _fit(text: str, limit: int = _MAX_NAME_BYTES) -> str:
    text = " ".join(str(text or "").split())
    return text.encode()[:limit].decode(errors="ignore").strip()


def subject_name(organization_name: str, role: str) -> x509.Name:
    """``CN=<təşkilat> — <rol>`` (rol heç vaxt kəsilmir, uzun təşkilat adı kəsilir), ``O``, ``C=AZ``."""
    suffix = f" — {role}"
    common = _fit(organization_name, _MAX_NAME_BYTES - len(suffix.encode())) + suffix
    return x509.Name(
        [
            x509.NameAttribute(NameOID.COUNTRY_NAME, "AZ"),
            x509.NameAttribute(NameOID.ORGANIZATION_NAME, _fit(organization_name) or "—"),
            x509.NameAttribute(NameOID.COMMON_NAME, common),
        ]
    )


def serial_hex(serial: int) -> str:
    return format(serial, "x")


def fingerprint(public_key) -> str:
    """Açıq açarın (SubjectPublicKeyInfo DER) SHA-256-sı."""
    digest = hashes.Hash(hashes.SHA256())
    digest.update(public_key.public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo))
    return digest.finalize().hex()


def public_key_of(certificate_pem: str):
    return x509.load_pem_x509_certificate(certificate_pem.encode()).public_key()


def to_pem(certificate: x509.Certificate) -> str:
    return certificate.public_bytes(serialization.Encoding.PEM).decode()


def _key_usage(*, ca: bool) -> x509.KeyUsage:
    return x509.KeyUsage(
        digital_signature=not ca,
        content_commitment=not ca,
        key_encipherment=False,
        data_encipherment=False,
        key_agreement=False,
        key_cert_sign=ca,
        crl_sign=ca,
        encipher_only=False,
        decipher_only=False,
    )


def _crl_distribution(url: str) -> x509.CRLDistributionPoints:
    return x509.CRLDistributionPoints(
        [
            x509.DistributionPoint(
                full_name=[x509.UniformResourceIdentifier(url)], relative_name=None, reasons=None, crl_issuer=None
            )
        ]
    )


def _builder(*, subject, issuer, public_key, issuer_public_key, now, days, not_after_limit=None):
    not_before = now.replace(microsecond=0) - CLOCK_SKEW
    not_after = not_before + dt.timedelta(days=days)
    if not_after_limit is not None:
        not_after = min(not_after, not_after_limit)
    return (
        x509.CertificateBuilder()
        .subject_name(subject)
        .issuer_name(issuer)
        .public_key(public_key)
        .serial_number(x509.random_serial_number())
        .not_valid_before(not_before)
        .not_valid_after(not_after)
        .add_extension(x509.SubjectKeyIdentifier.from_public_key(public_key), critical=False)
        .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(issuer_public_key), critical=False)
    )


def build_root(*, organization_name: str, now: dt.datetime):
    key = ec.generate_private_key(ec.SECP384R1())
    name = subject_name(organization_name, "Kök mərkəz")
    certificate = (
        _builder(
            subject=name,
            issuer=name,
            public_key=key.public_key(),
            issuer_public_key=key.public_key(),
            now=now,
            days=ROOT_DAYS,
        )
        .add_extension(x509.BasicConstraints(ca=True, path_length=1), critical=True)
        .add_extension(_key_usage(ca=True), critical=True)
        .sign(key, hashes.SHA384())
    )
    return certificate, key


def build_issuing(*, organization_name: str, generation: int, root, root_key, crl_url: str, now: dt.datetime):
    key = ec.generate_private_key(ec.SECP256R1())
    certificate = (
        _builder(
            subject=subject_name(organization_name, f"İmza mərkəzi {generation}"),
            issuer=root.subject,
            public_key=key.public_key(),
            issuer_public_key=root_key.public_key(),
            now=now,
            days=ISSUING_DAYS,
            not_after_limit=root.not_valid_after_utc,
        )
        .add_extension(x509.BasicConstraints(ca=True, path_length=0), critical=True)
        .add_extension(_key_usage(ca=True), critical=True)
        .add_extension(_crl_distribution(crl_url), critical=False)
        .sign(root_key, hashes.SHA384())
    )
    return certificate, key


def build_seal(*, organization_name: str, issuer, issuer_key, crl_url: str, now: dt.datetime):
    key = ec.generate_private_key(ec.SECP256R1())
    certificate = (
        _builder(
            subject=subject_name(organization_name, "Elektron möhür"),
            issuer=issuer.subject,
            public_key=key.public_key(),
            issuer_public_key=issuer_key.public_key(),
            now=now,
            days=SEAL_DAYS,
            not_after_limit=issuer.not_valid_after_utc,
        )
        .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
        .add_extension(_key_usage(ca=False), critical=True)
        .add_extension(x509.ExtendedKeyUsage(_DOCUMENT_SIGNING_USAGES), critical=False)
        .add_extension(_crl_distribution(crl_url), critical=False)
        .sign(issuer_key, hashes.SHA256())
    )
    return certificate, key


def build_person(
    *, organization_name: str, full_name: str, public_key, issuer, issuer_key, crl_url: str, now: dt.datetime
) -> x509.Certificate:
    """Şəxsin sertifikatı: ad + təşkilat. Vəzifə yazılmır (dəyişir). Gizli açar burada YOXDUR — brauzerdədir."""
    subject = x509.Name(
        [
            x509.NameAttribute(NameOID.COUNTRY_NAME, "AZ"),
            x509.NameAttribute(NameOID.ORGANIZATION_NAME, _fit(organization_name) or "—"),
            x509.NameAttribute(NameOID.COMMON_NAME, _fit(full_name)),
        ]
    )
    return (
        _builder(
            subject=subject,
            issuer=issuer.subject,
            public_key=public_key,
            issuer_public_key=issuer_key.public_key(),
            now=now,
            days=PERSON_DAYS,
            not_after_limit=issuer.not_valid_after_utc,
        )
        .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
        .add_extension(_key_usage(ca=False), critical=True)
        .add_extension(x509.ExtendedKeyUsage(_DOCUMENT_SIGNING_USAGES), critical=False)
        .add_extension(_crl_distribution(crl_url), critical=False)
        .sign(issuer_key, hashes.SHA256())
    )


def build_crl(*, issuer, issuer_key, number: int, revoked, this_update: dt.datetime, next_update: dt.datetime) -> bytes:
    """``revoked`` — ``(seriya hex, ləğv anı)`` cütləri. Səbəb mətni daxili məlumatdır, siyahıya düşmür."""
    builder = (
        x509.CertificateRevocationListBuilder()
        .issuer_name(issuer.subject)
        .last_update(this_update)
        .next_update(next_update)
        .add_extension(x509.CRLNumber(number), critical=False)
        .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(issuer_key.public_key()), critical=False)
    )
    for serial, revoked_at in revoked:
        builder = builder.add_revoked_certificate(
            x509.RevokedCertificateBuilder().serial_number(int(serial, 16)).revocation_date(revoked_at).build()
        )
    algorithm = hashes.SHA384() if issuer_key.curve.key_size == 384 else hashes.SHA256()
    return builder.sign(issuer_key, algorithm).public_bytes(serialization.Encoding.DER)


__all__ = [
    "build_crl",
    "build_issuing",
    "build_person",
    "build_root",
    "build_seal",
    "fingerprint",
    "public_key_of",
    "serial_hex",
    "to_pem",
]
