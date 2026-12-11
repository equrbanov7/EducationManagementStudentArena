"""``return_own_journal_mr1471_20261211`` — MR-001471: tələbə 136 Sİ ing jurnalından 136 Si-2 jurnalına qaytarılır.

Qaydalar: :mod:`apps.registrar.journal_return_2026_12_11_mr1471` (sabit id-lər). DEFOLT DRY-RUN. ``--undo --batch <id>``
yalnız həmin qaçışı geri qaytarır. DB işi ``relocate_twin_enrollment.run_plan``-dadır. Stdout-a YALNIZ saylar
(``journal_return: açar=say …``); gözlənilməz xəta ``CommandError: journal_return_failed_<sinif>_<mətn>``.
"""

from __future__ import annotations

import re

from django.core.management.base import BaseCommand, CommandError

from ... import journal_return_2026_12_11_mr1471 as fixer
from .relocate_twin_enrollment import run_plan

PREFIX = "journal_return:"
_BATCH = re.compile(r"^jret-\d{8}-\d{6}-[0-9a-f]{4}$")


def failure_code(exc: Exception) -> str:
    slug = re.sub(r"[^a-z0-9_]+", "_", f"{type(exc).__name__}_{exc}".lower()).strip("_")
    return f"journal_return_failed_{slug}"[:120]


class Command(BaseCommand):
    help = "MR-001471: 136 Si-2 tələbəsi 136 Sİ ing jurnalından öz qrupunun jurnalına qaytarılır; defolt dry-run."

    def add_arguments(self, parser):
        parser.add_argument("--org", required=True, help="Təşkilatın slug-ı (məs. qku)")
        parser.add_argument("--actor", required=True, help="Aktiv superadmin istifadəçi adı (audit müəllifi)")
        parser.add_argument("--apply", action="store_true", help="Faktiki yaz (defolt: dry-run)")
        parser.add_argument("--batch", default="", help="Qaçış id-si (jret-…); --undo üçün məcburi")
        parser.add_argument("--undo", action="store_true", help="--batch qaçışını geri qaytar")

    def handle(self, *args, **options):
        batch = str(options["batch"] or "").strip()
        if batch and not _BATCH.match(batch):
            raise CommandError("journal_return_batch_invalid")
        if options["undo"] and not batch:
            raise CommandError("journal_return_undo_needs_batch")
        used = {}

        def runner(organization, actor, counts):
            if options["undo"]:
                fixer.undo(organization=organization, actor=actor, counts=counts, batch=batch)
            else:
                used["batch"] = fixer.run(organization=organization, actor=actor, counts=counts, batch=batch)

        try:
            run_plan(self, options=options, prefix=PREFIX, runner=runner)
        except CommandError:
            raise
        except Exception as exc:  # noqa: BLE001 — prod-data-ops yalnız CommandError kodunu göstərir
            raise CommandError(failure_code(exc)) from None
        if used.get("batch") and options["apply"] and not options["undo"]:
            self.stdout.write(f"{PREFIX} batch={used['batch']}")
