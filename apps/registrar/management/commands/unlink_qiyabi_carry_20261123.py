"""``unlink_qiyabi_carry_20261123`` — MR-000675: qiyabi 2536 MRK — 536 MRK əyani jurnalından gələn q/b köçürməsi ayrılır.

Qaydalar: :mod:`apps.registrar.carry_unlink_2026_11_23` (sabit id-lər). DEFOLT DRY-RUN. Hər qaçışın ``batch``
id-si var; ``--undo --batch <id>`` yalnız həmin qaçışı geri qaytarır. DB işi ``relocate_twin_enrollment.run_plan``-dadır
(``rls_worker_atomic()`` + ``bypass_rls()`` + RLS konteksti). Stdout-a YALNIZ saylar; gözlənilməz xəta
``CommandError: carry_unlink_failed_<sinif>_<mətn>``.
"""

from __future__ import annotations

import re

from django.core.management.base import BaseCommand, CommandError

from ... import carry_unlink_2026_11_23 as fixer
from .relocate_twin_enrollment import run_plan

PREFIX = "carry_unlink:"
_BATCH = re.compile(r"^cunlink-\d{8}-\d{6}-[0-9a-f]{4}$")


def failure_code(exc: Exception) -> str:
    slug = re.sub(r"[^a-z0-9_]+", "_", f"{type(exc).__name__}_{exc}".lower()).strip("_")
    return f"carry_unlink_failed_{slug}"[:120]


class Command(BaseCommand):
    help = "MR-000675: qiyabi 2536 MRK — 536 MRK əyani jurnalından gələn «əvvəlki jurnal» köçürməsi ayrılır; defolt dry-run."

    def add_arguments(self, parser):
        parser.add_argument("--org", required=True, help="Təşkilatın slug-ı (məs. qku)")
        parser.add_argument("--actor", required=True, help="Aktiv superadmin istifadəçi adı (audit müəllifi)")
        parser.add_argument("--apply", action="store_true", help="Faktiki yaz (defolt: dry-run)")
        parser.add_argument("--batch", default="", help="Qaçış id-si (cunlink-…); --undo üçün məcburi")
        parser.add_argument("--undo", action="store_true", help="--batch qaçışını geri qaytar")

    def plan(self):
        """Ayırma planı; ``None`` → MR-000675 (alt əmrlər öz planını qaytarır)."""
        return None

    def handle(self, *args, **options):
        batch = str(options["batch"] or "").strip()
        if batch and not _BATCH.match(batch):
            raise CommandError("carry_unlink_batch_invalid")
        if options["undo"] and not batch:
            raise CommandError("carry_unlink_undo_needs_batch")
        used = {}

        def runner(organization, actor, counts):
            if options["undo"]:
                fixer.undo(organization=organization, actor=actor, counts=counts, batch=batch, plan=self.plan())
            else:
                used["batch"] = fixer.run(
                    organization=organization, actor=actor, counts=counts, batch=batch, plan=self.plan()
                )

        try:
            run_plan(self, options=options, prefix=PREFIX, runner=runner)
        except CommandError:
            raise
        except Exception as exc:  # noqa: BLE001 — prod-data-ops yalnız CommandError kodunu göstərir
            raise CommandError(failure_code(exc)) from None
        if used.get("batch") and options["apply"] and not options["undo"]:
            self.stdout.write(f"{PREFIX} batch={used['batch']}")
