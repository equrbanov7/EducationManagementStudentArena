"""Oflayn kök açarla yeni buraxan mərkəz və yeni möhür yaradır.

Planlı yeniləmədə köhnə mərkəzin verdiyi sertifikatlar qüvvədə qalır. Serverin açarları ələ keçibsə
``--revoke-previous "səbəb"`` verin: köhnə mərkəzlər və verdikləri bütün sertifikatlar ləğv olunur.
"""

from ...services import authority
from ...services.root_key import read_root_key
from ._base import SignatureCentreCommand, add_base_url_argument, ask_passphrase


class Command(SignatureCentreCommand):
    help = "Oflayn kök açarla yeni buraxan mərkəz və elektron möhür yaradır."

    def add_arguments(self, parser):
        super().add_arguments(parser)
        parser.add_argument("--root-key", required=True, help="Kök açarın şifrlənmiş faylı (USB-dən)")
        parser.add_argument("--revoke-previous", default="", metavar="SƏBƏB", help="Köhnə mərkəzləri ləğv et")
        add_base_url_argument(parser)

    def run(self, organization, options):
        result = authority.reissue_issuing(
            organization=organization,
            root_key=read_root_key(options["root_key"], ask_passphrase("Kök açarın parolu")),
            base_url=options["public_base_url"],
            revoke_reason=options["revoke_previous"],
        )
        self.ok(f"Yeni buraxan mərkəz: {result.issuing.serial} — {result.issuing.not_after:%d.%m.%Y} tarixinədək")
        self.ok(f"Yeni möhür: {result.seal.serial} — {result.seal.not_after:%d.%m.%Y} tarixinədək")
