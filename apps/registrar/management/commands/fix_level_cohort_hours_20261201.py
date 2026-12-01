"""``fix_level_cohort_hours_20261201`` — MR-001010 (P-11 pre-intermediate səviyyə jurnalı 210 → 105 saat).
Qaydalar: :mod:`apps.registrar.level_cohort_hours_2026_12_01`. DEFOLT DRY-RUN;
``--undo --batch <lvlhrs-…>`` geri qaytarır. Stdout-a YALNIZ saylar.
"""

from __future__ import annotations

import re

from django.core.management.base import BaseCommand, CommandError

from ... import level_cohort_hours_2026_12_01 as fixer
from .relocate_twin_enrollment import run_plan

PREFIX = "level_hours:"
_BATCH = re.compile(r"^lvlhrs-\d{8}-\d{6}-[0-9a-f]{4}$")


def failure_code(exc: Exception) -> str:
    slug = re.sub(r"[^a-z0-9_]+", "_", f"{type(exc).__name__}_{exc}".lower()).strip("_")
    return f"level_hours_failed_{slug}"[:120]


class Command(BaseCommand):
    help = "MR-001010: səviyyə jurnalının saatı 210 → 105 (sabit id); defolt dry-run."

    def add_arguments(self, parser):
        parser.add_argument("--org", required=True, help="Təşkilatın slug-ı (məs. qku)")
        parser.add_argument("--actor", required=True, help="Aktiv superadmin istifadəçi adı (audit müəllifi)")
        parser.add_argument("--apply", action="store_true", help="Faktiki yaz (defolt: dry-run)")
        parser.add_argument("--reason", default=fixer.REASON, help="Audit səbəbi (defolt: MR-001010 mətni)")
        parser.add_argument("--batch", default="", help="Qaçış id-si (lvlhrs-…); --undo üçün məcburi")
        parser.add_argument("--undo", action="store_true", help="--batch qaçışını geri qaytar")

    def handle(self, *args, **options):
        batch = str(options["batch"] or "").strip()
        reason = " ".join(str(options["reason"] or "").split())
        if batch and not _BATCH.match(batch):
            raise CommandError("level_hours_batch_invalid")
        if options["undo"] and not batch:
            raise CommandError("level_hours_undo_needs_batch")
        if not 3 <= len(reason) <= 500:
            raise CommandError("level_hours_reason_invalid")
        used = {}

        def runner(organization, actor, counts):
            if options["undo"]:
                fixer.undo(organization=organization, actor=actor, counts=counts, batch=batch)
            else:
                used["batch"] = fixer.run(
                    organization=organization, actor=actor, counts=counts, batch=batch, reason=reason
                )

        try:
            run_plan(self, options=options, prefix=PREFIX, runner=runner)
        except CommandError:
            raise
        except Exception as exc:  # noqa: BLE001 — prod-data-ops yalnız CommandError kodunu göstərir
            raise CommandError(failure_code(exc)) from None
        if used.get("batch") and options["apply"] and not options["undo"]:
            self.stdout.write(f"{PREFIX} batch={used['batch']}")
