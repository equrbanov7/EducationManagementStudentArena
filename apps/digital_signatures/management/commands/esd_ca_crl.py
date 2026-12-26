"""Təzə ləğv siyahısı buraxır. Siyahı 30 gün keçərlidir — həftədə bir dəfə işlədilməlidir."""

from ...services.crl import issue_organization_crls
from ._base import SignatureCentreCommand


class Command(SignatureCentreCommand):
    help = "Təşkilatın buraxan mərkəzləri üçün təzə ləğv siyahısı (CRL) buraxır."

    def run(self, organization, options):
        for row in issue_organization_crls(organization=organization):
            self.ok(
                f"Ləğv siyahısı #{row.number}: {row.entry_count} sertifikat, {row.next_update:%d.%m.%Y} tarixinədək"
            )
