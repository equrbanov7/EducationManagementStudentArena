"""``restore_wiped_scores_20261202`` — köhnə jurnal vərəqinin toplu yazısı ilə silinmiş seminar/lab ballarını qaytarır.

Qaydalar: :mod:`apps.registrar.wiped_scores_restore_2026_12_02` (audit izindən, ehtiyatlı). DEFOLT DRY-RUN (eyni kod,
geri qaytarılır). Hər qaçışın ``batch`` id-si var; ``--undo --batch <id>`` yalnız həmin qaçışın xanalarını geri
qaytarır. DB işi ``relocate_twin_enrollment.run_plan``-dadır (``rls_worker_atomic()`` + ``bypass_rls()`` + RLS
konteksti). Stdout-a YALNIZ saylar və ``offering=<id> date=<tarix> …`` sətirləri (şəxs adı / FİN yox); gözlənilməz
xəta ``CommandError: wipedfix_failed_<sinif>_<mətn>``.
"""

from __future__ import annotations

import re

from django.core.management.base import BaseCommand, CommandError

from ... import wiped_scores_restore_2026_12_02 as fixer
from .relocate_twin_enrollment import run_plan

PREFIX = "wipedfix:"
_BATCH = re.compile(r"^wipedfix-\d{8}-\d{6}-[0-9a-f]{4}$")


def failure_code(exc: Exception) -> str:
    slug = re.sub(r"[^a-z0-9_]+", "_", f"{type(exc).__name__}_{exc}".lower()).strip("_")
    return f"wipedfix_failed_{slug}"[:120]


class Command(BaseCommand):
    help = "Köhnə vərəqlə silinmiş jurnal ballarını audit izindən qaytarır (cari dövr); defolt dry-run."

    def add_arguments(self, parser):
        parser.add_argument("--org", required=True, help="Təşkilatın slug-ı (məs. qku)")
        parser.add_argument("--actor", required=True, help="Aktiv superadmin istifadəçi adı (audit müəllifi)")
        parser.add_argument("--apply", action="store_true", help="Faktiki yaz (defolt: dry-run)")
        parser.add_argument("--batch", default="", help="Qaçış id-si (wipedfix-…); --undo üçün məcburi")
        parser.add_argument("--undo", action="store_true", help="--batch qaçışını geri qaytar")

    def handle(self, *args, **options):
        batch = str(options["batch"] or "").strip()
        if batch and not _BATCH.match(batch):
            raise CommandError("wipedfix_batch_invalid")
        if options["undo"] and not batch:
            raise CommandError("wipedfix_undo_needs_batch")
        used = {}
        details: list = []

        def runner(organization, actor, counts):
            if options["undo"]:
                fixer.undo(organization=organization, actor=actor, counts=counts, batch=batch)
            else:
                used["batch"] = fixer.run(
                    organization=organization, actor=actor, counts=counts, batch=batch, details=details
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
