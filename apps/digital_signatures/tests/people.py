"""Şəxsi imza testlərinin qurucuları: heyət üzvləri və brauzerin gördüyü işin Python qarşılığı."""

from __future__ import annotations

import base64
import os
from dataclasses import dataclass

from django.utils import timezone

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature

from apps.digital_signatures.services import approval, browser_keys, enrolment, identity
from apps.organizations.models import Membership, Role
from core.constants import RoleScopeType
from core.rls import bypass_rls

from .world import make_user

CENTRE_REASON = "Şəxs işdən ayrılıb, əmr imzalanıb."


def add_member(
    organization,
    username,
    *,
    level=60,
    permissions=(),
    scope=RoleScopeType.ORGANIZATION,
    first="Aysel",
    last="Məmmədova",
):
    user = make_user(username)
    user.first_name, user.last_name = first, last
    user.save(update_fields=["first_name", "last_name"])
    with bypass_rls():
        role = Role.objects.create(
            organization=organization,
            name=f"role_{username}",
            display_name="Şöbə müdiri",
            level=level,
            scope_type=scope,
            permissions=list(permissions),
        )
        Membership.objects.create(user=user, organization=organization, role=role, is_active=True)
    return user


def proof_for(user, reference, *, issued_at=None, method=identity.METHOD):
    return identity.SigningProof(str(user.pk), reference, method, issued_at or timezone.now())


@dataclass
class BrowserKey:
    """Brauzerdəki açar. Şifrli nüsxə burada sadəcə təsadüfi baytlardır — server onu onsuz da aça bilmir."""

    private: ec.EllipticCurvePrivateKey
    blob: bytes

    @classmethod
    def create(cls):
        return cls(ec.generate_private_key(ec.SECP256R1()), os.urandom(154))

    @property
    def spki(self) -> bytes:
        return self.private.public_key().public_bytes(
            serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo
        )

    def sign(self, message: bytes) -> str:
        r, s = decode_dss_signature(self.private.sign(message, ec.ECDSA(hashes.SHA256())))
        return base64.b64encode(r.to_bytes(32, "big") + s.to_bytes(32, "big")).decode()

    def payload(self, challenge) -> dict:
        return {
            "challenge_id": challenge.pk,
            "key_blob": base64.b64encode(self.blob).decode(),
            "key_params": key_params(),
            "signature": self.sign(browser_keys.possession_message(challenge, spki=self.spki, blob=self.blob)),
        }


def key_params(**extra) -> dict:
    return {
        "alg": "A256GCM",
        "kdf": "PBKDF2-SHA256",
        "iterations": 600_000,
        "salt": base64.b64encode(os.urandom(16)).decode(),
        "iv": base64.b64encode(os.urandom(12)).decode(),
        **extra,
    }


def request_signature(user, organization, key=None):
    key = key or BrowserKey.create()
    challenge = enrolment.start_enrolment(
        user=user, organization=organization, proof=proof_for(user, enrolment.ENROL_REFERENCE)
    )
    row = enrolment.submit_enrolment(
        user=user,
        organization=organization,
        public_key=base64.b64encode(key.spki).decode(),
        **key.payload(challenge),
    )
    return row, key


def issue_signature(user, organization, checker, approver, key=None):
    """Müraciət → iki təsdiq → ``(sertifikat, açar)``."""
    row, key = request_signature(user, organization, key)
    approval.confirm_identity_document(
        organization=organization, request_id=row.pk, actor=checker, code=row.compare_code
    )
    row = approval.approve_and_issue(
        organization=organization, request_id=row.pk, actor=approver, code=row.compare_code
    )
    return row.certificate, key
