"""Sertifikatı seriya nömrəsinə görə ləğv edir (birdəfəlik, səbəb məcburi) və yeni ləğv siyahısı buraxır."""

from ...models import CertificateKind
from ...services import authority, notify
from ._base import SignatureCentreCommand


class Command(SignatureCentreCommand):
    help = "Sertifikatı ləğv edir (geri qaytarılmır)."

    def add_arguments(self, parser):
        super().add_arguments(parser)
        parser.add_argument("--serial", required=True, help="Sertifikatın seriya nömrəsi")
        parser.add_argument("--reason", required=True, help="Səbəb (ən azı 20 simvol)")

    def run(self, organization, options):
        row = authority.revoke_certificate(
            organization=organization, serial=options["serial"], reason=options["reason"]
        )
        if row.kind == CertificateKind.PERSON:
            notify.signature_revoked(row)
        self.ok(f"Ləğv edildi: {row.serial}")
