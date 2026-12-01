"""``enroll_mr1024_vergitutma_20261201`` — MR-001024: iki əcnəbi tələbə YALNIZ 533MU «Vergitutmanın auditi» jurnalına.

Qaydalar: :mod:`apps.registrar.mr1024_vergitutma_2026_12_01` (sabit id-lər; köhnə 0055 / (A) jurnalının xanaları və
Midterm balı surət kimi). DEFOLT DRY-RUN; ``--undo --batch <mr1024-…>`` geri qaytarır. DB işi
``relocate_twin_enrollment.run_plan``-dadır (``rls_worker_atomic()`` + ``bypass_rls()`` + RLS konteksti). Stdout-a
YALNIZ saylar (``mr1024: açar=say``); rədd ``CommandError: vergitutma_refused_<kod>``, gözlənilməz xəta
``vergitutma_failed_<sinif>_<mətn>`` (kod hərflə başlayır — workflow ``CommandError: [a-z_]+`` tutur).
"""

from __future__ import annotations

import re

from django.core.management.base import BaseCommand, CommandError

from ... import mr1024_vergitutma_2026_12_01 as fixer
from .relocate_twin_enrollment import run_plan

PREFIX = "mr1024:"
_BATCH = re.compile(r"^mr1024-\d{8}-\d{6}-[0-9a-f]{4}$")


def failure_code(exc: Exception) -> str:
    slug = re.sub(r"[^a-z0-9_]+", "_", f"{type(exc).__name__}_{exc}".lower()).strip("_")
    return f"vergitutma_failed_{slug}"[:120]


class Command(BaseCommand):
    help = "MR-001024: Aziza Alimova və Gulmira Rajapova yalnız 533MU «Vergitutmanın auditi» jurnalına; defolt dry-run."

    def add_arguments(self, parser):
        parser.add_argument("--org", required=True, help="Təşkilatın slug-ı (məs. qku)")
        parser.add_argument("--actor", required=True, help="Aktiv superadmin istifadəçi adı (audit müəllifi)")
        parser.add_argument("--apply", action="store_true", help="Faktiki yaz (defolt: dry-run)")
        parser.add_argument("--batch", default="", help="Qaçış id-si (mr1024-…); --undo üçün məcburi")
        parser.add_argument("--undo", action="store_true", help="--batch qaçışını geri qaytar")

    def handle(self, *args, **options):
        batch = str(options["batch"] or "").strip()
        if batch and not _BATCH.match(batch):
            raise CommandError("vergitutma_batch_invalid")
        if options["undo"] and not batch:
            raise CommandError("vergitutma_undo_needs_batch")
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
        except fixer.Refused as exc:
            raise CommandError(f"vergitutma_refused_{exc.code}") from None
        except Exception as exc:  # noqa: BLE001 — prod-data-ops yalnız CommandError kodunu göstərir
            raise CommandError(failure_code(exc)) from None
        if used.get("batch") and options["apply"] and not options["undo"]:
            self.stdout.write(f"{PREFIX} batch={used['batch']}")
