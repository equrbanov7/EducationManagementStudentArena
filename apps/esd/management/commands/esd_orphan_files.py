"""İstinadsız ESD fayllarını göstərir; ``--delete`` ilə silir (yalnız bir gündən köhnələri).

İstifadə::

    python manage.py esd_orphan_files            # yalnız siyahı
    python manage.py esd_orphan_files --delete
"""

from __future__ import annotations

from django.core.management.base import BaseCommand, CommandError

from apps.esd.services.orphans import any_reference, delete_orphan, find_orphans
from core.rls import bypass_rls
from core.rls_pooling import rls_worker_atomic


class Command(BaseCommand):
    help = "Heç bir sənədin istinad etmədiyi, bir gündən köhnə ESD fayllarını göstərir və ya silir."

    def add_arguments(self, parser):
        parser.add_argument("--delete", action="store_true", help="Tapılan faylları sil (susmaya görə yalnız siyahı).")

    def handle(self, *args, **options):
        # Tranzaksiya olmasa, bağlantı hovuzunda RLS açılışı başqa bağlantıya düşə bilər — istifadə olunan fayl
        # istinadsız görünüb silinərdi.
        with rls_worker_atomic(), bypass_rls():
            orphans = find_orphans()
            if options["delete"] and orphans and not any_reference():
                raise CommandError("Bazada heç bir ESD faylı görünmür — silmə dayandırıldı. Bağlantını yoxlayın.")
            deleted = 0
            for orphan in orphans:
                self.stdout.write(f"{orphan.modified:%Y-%m-%d %H:%M}  {orphan.size:>10}  {orphan.name}")
                if options["delete"]:
                    deleted += int(delete_orphan(orphan))
        self.stdout.write(f"İstinadsız fayl: {len(orphans)}; silindi: {deleted}")
