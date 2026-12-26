"""İstinadsız ESD fayllarını göstərir; ``--delete`` ilə silir (yalnız bir gündən köhnələri).

İstifadə::

    python manage.py esd_orphan_files            # yalnız siyahı
    python manage.py esd_orphan_files --delete
"""

from __future__ import annotations

from django.core.management.base import BaseCommand

from apps.esd.services.orphans import delete_orphan, find_orphans
from core.rls import bypass_rls


class Command(BaseCommand):
    help = "Heç bir sənədin istinad etmədiyi, bir gündən köhnə ESD fayllarını göstərir və ya silir."

    def add_arguments(self, parser):
        parser.add_argument("--delete", action="store_true", help="Tapılan faylları sil (susmaya görə yalnız siyahı).")

    def handle(self, *args, **options):
        with bypass_rls():
            orphans = find_orphans()
            deleted = 0
            for orphan in orphans:
                self.stdout.write(f"{orphan.modified:%Y-%m-%d %H:%M}  {orphan.size:>10}  {orphan.name}")
                if options["delete"]:
                    deleted += int(delete_orphan(orphan))
        self.stdout.write(f"İstinadsız fayl: {len(orphans)}; silindi: {deleted}")
