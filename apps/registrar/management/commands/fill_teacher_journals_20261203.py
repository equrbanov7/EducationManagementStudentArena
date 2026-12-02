"""``fill_teacher_journals_20261203`` — müəllimin cari semestr jurnallarını dərs cədvəlinə görə doldurur.

Qaydalar: :mod:`apps.registrar.teacher_journal_fill_2026_12_03` (yalnız «cədvəldə var, qeydə alınmayıb» slotları; daimi
qayıb → qb, qalanlar → iə; bal yazılmır). DEFOLT DRY-RUN (eyni kod, geri qaytarılır). ``--teacher`` — müəllimin istifadəçi
id-si. Hər qaçışın ``batch`` id-si var; ``--undo --batch <id>`` həmin qaçışın dərslərini (bal yazılmamışsa) silir. Stdout-a
YALNIZ saylar və ``offering=<id> …`` sətirləri (şəxs adı / FİN yox); gözlənilməz xəta ``CommandError: tjfill_failed_<…>``.
"""

from __future__ import annotations

import re

from django.core.management.base import BaseCommand, CommandError

from ... import teacher_journal_fill_2026_12_03 as filler
from .relocate_twin_enrollment import run_plan

PREFIX = "tjfill:"
_BATCH = re.compile(r"^tjfill-\d{8}-\d{6}-[0-9a-f]{4}$")


def failure_code(exc: Exception) -> str:
    slug = re.sub(r"[^a-z0-9_]+", "_", f"{type(exc).__name__}_{exc}".lower()).strip("_")
    return f"tjfill_failed_{slug}"[:120]


class Command(BaseCommand):
    help = (
        "Müəllimin jurnallarını dərs cədvəlinə görə doldurur (daimi qayıb → qb, qalan → iə; bal yox); defolt dry-run."
    )

    def add_arguments(self, parser):
        parser.add_argument("--org", required=True, help="Təşkilatın slug-ı (məs. qku)")
        parser.add_argument("--actor", required=True, help="Aktiv superadmin istifadəçi adı (audit müəllifi)")
        parser.add_argument("--teacher", type=int, default=0, help="Müəllimin istifadəçi id-si")
        parser.add_argument("--apply", action="store_true", help="Faktiki yaz (defolt: dry-run)")
        parser.add_argument("--batch", default="", help="Qaçış id-si (tjfill-…); --undo üçün məcburi")
        parser.add_argument("--undo", action="store_true", help="--batch qaçışını geri qaytar")

    def handle(self, *args, **options):
        batch = str(options["batch"] or "").strip()
        if batch and not _BATCH.match(batch):
            raise CommandError("tjfill_batch_invalid")
        if options["undo"] and not batch:
            raise CommandError("tjfill_undo_needs_batch")
        if not options["undo"] and int(options["teacher"] or 0) <= 0:
            raise CommandError("tjfill_teacher_required")
        used = {}
        details: list = []

        def runner(organization, actor, counts):
            if options["undo"]:
                filler.undo(organization=organization, actor=actor, counts=counts, batch=batch)
            else:
                used["batch"] = filler.run(
                    organization=organization,
                    actor=actor,
                    teacher_id=int(options["teacher"]),
                    counts=counts,
                    batch=batch,
                    details=details,
                )

        try:
            run_plan(self, options=options, prefix=PREFIX, runner=runner)
        except CommandError:
            raise
        except Exception as exc:  # noqa: BLE001 — prod-data-ops yalnız CommandError kodunu göstərir
            raise CommandError(failure_code(exc)) from None
        for line in details:
            self.stdout.write(f"{PREFIX} {line}")
        if used.get("batch") and options["apply"] and not options["undo"]:
            self.stdout.write(f"{PREFIX} batch={used['batch']}")
