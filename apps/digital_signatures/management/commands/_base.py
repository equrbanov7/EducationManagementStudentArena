"""İmza mərkəzi əmrlərinin ortaq hissəsi: təşkilatın tapılması və parolun ekranda görünmədən soruşulması."""

from __future__ import annotations

import getpass

from django.apps import apps as django_apps
from django.core.management.base import BaseCommand, CommandError

from core.rls_pooling import rls_worker_atomic

from ...services.errors import DigitalSignatureError


class SignatureCentreCommand(BaseCommand):
    """``run(organization, options)`` yazılır; gözlənilən xətalar ``CommandError`` olur."""

    def add_arguments(self, parser):
        parser.add_argument("--organization", required=True, help="Təşkilatın slug-ı (məs. qku)")

    def handle(self, *args, **options):
        organization = (
            django_apps.get_model("organizations", "Organization").objects.filter(slug=options["organization"]).first()
        )
        if organization is None:
            raise CommandError(f"Təşkilat tapılmadı: {options['organization']}")
        try:
            with rls_worker_atomic():
                self.run(organization, options)
        except DigitalSignatureError as exc:
            raise CommandError(str(exc)) from None

    def run(self, organization, options):
        raise NotImplementedError

    def ok(self, message: str) -> None:
        self.stdout.write(self.style.SUCCESS(message))


def add_base_url_argument(parser) -> None:
    parser.add_argument(
        "--public-base-url",
        default="",
        help="Ləğv siyahısı ünvanının kökü (defolt: DOCUMENT_VERIFY_BASE_URL, sonra SITE_URL)",
    )


def ask_passphrase(prompt: str, *, confirm: bool = False) -> str:
    """Parol arqument və ya mühit dəyişəni kimi QƏSDƏN qəbul edilmir (shell tarixçəsində qalmasın)."""
    value = getpass.getpass(f"{prompt}: ")
    if confirm and getpass.getpass(f"{prompt} (təkrar): ") != value:
        raise CommandError("Parollar eyni deyil.")
    return value


__all__ = ["SignatureCentreCommand", "add_base_url_argument", "ask_passphrase"]
