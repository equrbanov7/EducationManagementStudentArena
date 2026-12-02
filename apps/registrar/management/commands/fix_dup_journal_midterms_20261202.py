"""``fix_dup_journal_midterms_20261202`` — ləğv olunmuş təkrar jurnalda qalmış tələbələr: Midterm əsl jurnala + çıxarma.

Tapıcı :mod:`apps.registrar.dup_journal_midterms_2026_12_02`, yazı :mod:`apps.registrar.dup_journal_midterms_move_2026_12_02`.
DEFOLT DRY-RUN; bayraqsız qaçış YALNIZ tapır (cüt başına bir ``dupjm:`` sətri — açılış id-ləri + saylar, ad yoxdur).
Yazı açıq seçimlə: ``--pairs src:dst[,…]`` və ya ``--auto`` (yalnız qüsursuz, datalı, ``subject``/``name`` uyğun cütlər).
Hər qaçışın ``batch`` id-si (``dupmid-…``) var; ``--undo --batch <id>`` yalnız həmin qaçışı geri qaytarır. DB işi
``relocate_twin_enrollment.run_plan``-dadır (``rls_worker_atomic()`` + ``bypass_rls()`` + RLS konteksti); gözlənilməz
xəta ``CommandError: dupjm_failed_<sinif>_<mətn>``.
"""

from __future__ import annotations

import re

from django.core.management.base import BaseCommand, CommandError

from ... import dup_journal_midterms_2026_12_02 as finder
from ... import dup_journal_midterms_move_2026_12_02 as mover
from .relocate_twin_enrollment import run_plan

PREFIX = "dupjm:"
_BATCH = re.compile(r"^dupmid-\d{8}-\d{6}-[0-9a-f]{4}$")
_ROW_KEYS = ("src", "dst", "match", "problem", "students", "with_data", "midterms", "no_target", "ambiguous")


def failure_code(exc: Exception) -> str:
    slug = re.sub(r"[^a-z0-9_]+", "_", f"{type(exc).__name__}_{exc}".lower()).strip("_")
    return f"dupjm_failed_{slug}"[:120]


def row_line(row: dict) -> str:
    """Tapıntı sətri — workflow süzgəci ``açar=[0-9a-z_-]+`` qəbul edir (boş dəyər → ``none``)."""
    return (
        PREFIX
        + " "
        + " ".join(f"{key}={row.get(key) or ('0' if key in _ROW_KEYS[4:] else 'none')}" for key in _ROW_KEYS)
    )


class Command(BaseCommand):
    help = (
        "Ləğv olunmuş təkrar jurnal: Midterm əsl jurnala (yalnız boş yerə) + tələbə təkrardan «Fəndən azad»; "
        "defolt dry-run, bayraqsız — yalnız tapıntı."
    )

    def add_arguments(self, parser):
        parser.add_argument("--org", required=True, help="Təşkilatın slug-ı (məs. qku)")
        parser.add_argument("--actor", required=True, help="Aktiv superadmin istifadəçi adı (audit müəllifi)")
        parser.add_argument("--apply", action="store_true", help="Faktiki yaz (defolt: dry-run)")
        parser.add_argument("--pairs", default="", help="Köçürüləcək cütlər: təkrar_id:əsl_id[,…]")
        parser.add_argument("--auto", action="store_true", help="Tapıcının qüsursuz cütlərini köçür")
        parser.add_argument("--batch", default="", help="Qaçış id-si (dupmid-…); --undo üçün məcburi")
        parser.add_argument("--undo", action="store_true", help="--batch qaçışını geri qaytar")

    def handle(self, *args, **options):
        batch = str(options["batch"] or "").strip()
        if batch and not _BATCH.match(batch):
            raise CommandError("dupjm_batch_invalid")
        if options["undo"] and not batch:
            raise CommandError("dupjm_undo_needs_batch")
        if options["pairs"] and options["auto"]:
            raise CommandError("dupjm_pairs_or_auto")
        try:
            explicit = finder.parse_pairs(options["pairs"])
        except ValueError:
            raise CommandError("dupjm_pairs_invalid") from None
        moving = bool(explicit or options["auto"])
        if options["apply"] and not (moving or options["undo"]):
            raise CommandError("dupjm_apply_needs_pairs")
        used, lines = {}, []

        def runner(organization, actor, counts):
            if options["undo"]:
                mover.undo(organization=organization, actor=actor, counts=counts, batch=batch)
                return
            rows = finder.find(organization)
            counts["sources_found"] += len(rows)
            counts["sources_with_data"] += sum(1 for row in rows if row["with_data"])
            lines.extend(row_line(row) for row in rows)
            pairs = explicit or (finder.auto_pairs(rows) if options["auto"] else [])
            counts["pairs_selected"] += len(pairs)
            if moving:
                used["batch"] = mover.run(
                    organization=organization, actor=actor, counts=counts, batch=batch, pairs=pairs
                )

        try:
            run_plan(self, options=options, prefix=PREFIX, runner=runner)
        except CommandError:
            raise
        except Exception as exc:  # noqa: BLE001 — prod-data-ops yalnız CommandError kodunu göstərir
            raise CommandError(failure_code(exc)) from None
        for line in lines[:60]:
            self.stdout.write(line)
        if used.get("batch") and options["apply"] and not options["undo"]:
            self.stdout.write(f"{PREFIX} batch={used['batch']}")
