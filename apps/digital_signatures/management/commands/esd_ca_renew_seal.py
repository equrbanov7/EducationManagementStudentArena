"""Qurumun elektron möhür sertifikatını yeniləyir (yeni açar). Köhnə imzalar etibarlı qalır."""

from ...services import authority
from ._base import SignatureCentreCommand, add_base_url_argument


class Command(SignatureCentreCommand):
    help = "Qurumun elektron möhür sertifikatını yeniləyir."

    def add_arguments(self, parser):
        super().add_arguments(parser)
        add_base_url_argument(parser)

    def run(self, organization, options):
        seal = authority.renew_seal(organization=organization, base_url=options["public_base_url"])
        self.ok(f"Yeni möhür sertifikatı: {seal.serial} — {seal.not_after:%d.%m.%Y} tarixinədək")
