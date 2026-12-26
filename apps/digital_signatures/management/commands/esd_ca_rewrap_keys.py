"""Serverdə saxlanan açarları aktiv master açarla (``ESD_CA_ACTIVE_KEY_ID``) yenidən şifrləyir."""

from ...services import authority
from ._base import SignatureCentreCommand


class Command(SignatureCentreCommand):
    help = "İmza mərkəzinin saxlanan açarlarını aktiv master açara keçirir."

    def run(self, organization, options):
        self.ok(f"Yenidən şifrlənən açar sayı: {authority.rewrap_keys(organization=organization)}")
