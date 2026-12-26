"""Şəxsi elektron imzası olan şəxslər və brauzerin gördüyü işin qarşılığı (``digital_signatures`` testlərindən)."""

from __future__ import annotations

import base64

from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone

from apps.accounts import totp
from apps.accounts.totp_models import TOTPDevice
from apps.digital_signatures.services import authority
from apps.digital_signatures.tests.people import issue_signature
from apps.digital_signatures.tests.world import make_centre, make_pdf
from apps.esd.constants import StepAction

from .factories import PASSWORD, key

REVOKED = "Şəxs işdən ayrılıb, əmr imzalanıb."


class Signers:
    """``Scene`` ilə birlikdə işlənir."""

    def open_centre(self):
        make_centre(self.org)
        self.checker = self.person("checker", ["esign.issue"])
        self.issuer = self.person("issuer", ["esign.approve", "esign.revoke"])
        self.keys, self.certificates, self.secrets = {}, {}, {}

    def give_signature(self, *users):
        for user in users:
            secret = totp.generate_secret()
            TOTPDevice.objects.create(
                user=user, secret_encrypted=totp.encrypt_secret(secret), confirmed_at=timezone.now()
            )
            certificate, private = issue_signature(user, self.org, self.checker, self.issuer)
            self.certificates[user.pk], self.keys[user.pk], self.secrets[user.pk] = certificate, private, secret

    def revoke(self, user):
        authority.revoke_certificate(
            organization=self.org, serial=self.certificates[user.pk].serial, reason=REVOKED, actor=self.issuer
        )

    def code(self, user):
        TOTPDevice.objects.filter(user=user).update(last_used_step=0)  # növbəti 30 saniyəni gözləmirik
        return totp.code_at(self.secrets[user.pk])

    def real_document(self, *steps, **options):
        options.setdefault("upload", SimpleUploadedFile("əmr.pdf", make_pdf(), content_type="application/pdf"))
        return self.submitted(*steps, **options)

    def prepare(self, document, user, *, status=200, idempotency_key=None, step=None, **options):
        data = {"idempotency_key": idempotency_key or key(), "password": PASSWORD}
        data["code"] = options.pop("code") if "code" in options else self.code(user)
        data.update(options.pop("data", {}))
        step = step or self.step(document, user, StepAction.SIGN)
        return self.json(self.call(user, "step_sign_prepare", step.pk, data=data, **options), status)

    def answer(self, prepared, user, **extra):
        """Brauzerin ``step_decide``-ə göndərdiyi."""
        return {
            "decision": "sign",
            "transaction": prepared["transaction"],
            "base": prepared["base"],
            "signature": self.keys[user.pk].sign(base64.b64decode(prepared["to_sign"])),
            **extra,
        }

    def send(self, document, user, data, *, status=200, step=None, **options):
        step = step or self.step(document, user, StepAction.SIGN)
        data = {"idempotency_key": key(), **data}
        reply = self.json(self.call(user, "step_decide", step.pk, data=data, **options), status)
        document.refresh_from_db()
        return reply

    def sign(self, document, user):
        return self.send(document, user, self.answer(self.prepare(document, user)["prepared"], user))
