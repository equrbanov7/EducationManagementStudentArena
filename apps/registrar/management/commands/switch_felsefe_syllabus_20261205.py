"""``switch_felsefe_syllabus_20261205`` — MR-001175: Fəlsəfə jurnalları 2026/2027 sillabusuna, köhnəsi passiv.

Qaydalar: :mod:`apps.registrar.felsefe_syllabus_switch_2026_12_05` (hamısı və ya heç biri; semestr / müəllim / saat
uyğun gəlməsə heç nə yazılmır; yazıdan sonra hər jurnalın seçimi yoxlanır). DEFOLT DRY-RUN. Hər qaçışın
``batch`` id-si var; ``--undo --batch <id>`` yalnız həmin qaçışı geri qaytarır. DB işi
``relocate_twin_enrollment.run_plan``-dadır. Stdout-a YALNIZ saylar (``syllabus_switch: açar=say …``); gözlənilməz xəta
``CommandError: syllabus_switch_failed_<sinif>_<mətn>``.
"""

from __future__ import annotations

import re

from django.core.management.base import BaseCommand, CommandError

from ... import felsefe_syllabus_switch_2026_12_05 as fixer
from .relocate_twin_enrollment import run_plan

PREFIX = "syllabus_switch:"
_BATCH = re.compile(r"^sylsw-\d{8}-\d{6}-[0-9a-f]{4}$")


def failure_code(exc: Exception) -> str:
    slug = re.sub(r"[^a-z0-9_]+", "_", f"{type(exc).__name__}_{exc}".lower()).strip("_")
    return f"syllabus_switch_failed_{slug}"[:120]


class Command(BaseCommand):
    help = "MR-001175: Fəlsəfə jurnalları 2026/2027 sillabusuna keçir (hamısı və ya heç biri); defolt dry-run."

    def add_arguments(self, parser):
        parser.add_argument("--org", required=True, help="Təşkilatın slug-ı (məs. qku)")
        parser.add_argument("--actor", required=True, help="Aktiv superadmin istifadəçi adı (audit müəllifi)")
        parser.add_argument("--apply", action="store_true", help="Faktiki yaz (defolt: dry-run)")
        parser.add_argument("--batch", default="", help="Qaçış id-si (sylsw-…); --undo üçün məcburi")
        parser.add_argument("--undo", action="store_true", help="--batch qaçışını geri qaytar")

    def handle(self, *args, **options):
        batch = str(options["batch"] or "").strip()
        if batch and not _BATCH.match(batch):
            raise CommandError("syllabus_switch_batch_invalid")
        if options["undo"] and not batch:
            raise CommandError("syllabus_switch_undo_needs_batch")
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
