"""``fix_syllabus_hours_mr1401_20261210`` — MR-001401 «Müəssisənin iqtisadiyyatı» sillabusları 30 + 15 saata.

Qayda: :mod:`apps.registrar.syllabus_hours_mr1401_2026_12_10`. DEFOLT DRY-RUN; ``--undo --batch <syl1401-…>`` geri
qaytarır. Stdout-a YALNIZ saylar (``syl1401: açar=n``); gözlənilməz xəta ``CommandError: syl1401_failed_<…>``.
"""

from __future__ import annotations

import re

from django.core.management.base import BaseCommand, CommandError

from ... import syllabus_hours_mr1401_2026_12_10 as fixer
from .relocate_twin_enrollment import run_plan

PREFIX = "syl1401:"
_BATCH = re.compile(r"^syl1401-\d{8}-\d{6}-[0-9a-f]{4}$")


def failure_code(exc: Exception) -> str:
    slug = re.sub(r"[^a-z0-9_]+", "_", f"{type(exc).__name__}_{exc}".lower()).strip("_")
    return f"syl1401_failed_{slug}"[:120]


class Command(BaseCommand):
    help = "MR-001401: «Müəssisənin iqtisadiyyatı» (536 MRK/Bİ1/Bİ2) sillabusları 30 + 15 saata; defolt dry-run."

    def add_arguments(self, parser):
        parser.add_argument("--org", required=True, help="Təşkilatın slug-ı (məs. qku)")
        parser.add_argument("--actor", required=True, help="Aktiv superadmin istifadəçi adı (audit müəllifi)")
        parser.add_argument("--apply", action="store_true", help="Faktiki yaz (defolt: dry-run)")
        parser.add_argument("--batch", default="", help="Qaçış id-si (syl1401-…); --undo üçün məcburi")
        parser.add_argument("--undo", action="store_true", help="--batch qaçışını geri qaytar")

    def handle(self, *args, **options):
        batch = str(options["batch"] or "").strip()
        if batch and not _BATCH.match(batch):
            raise CommandError("syl1401_batch_invalid")
        if options["undo"] and not batch:
            raise CommandError("syl1401_undo_needs_batch")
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
