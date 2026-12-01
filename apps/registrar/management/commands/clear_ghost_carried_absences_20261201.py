"""``clear_ghost_carried_absences_20261201`` — sahib 2026-12-01: «əvvəlki jurnal»dan gələn xəyali q/b-lər silinir.

Qaydalar: :mod:`apps.registrar.ghost_carry_2026_12_01` (təşkilat üzrə, cari semestr). DEFOLT DRY-RUN (eyni kod,
geri qaytarılır). ``--offering <uuid>`` — yalnız bir cari jurnal; ``--detail`` — hər cari jurnal üçün id + say.
``--apply`` çap edir ``batch=ghostcarry-…``; ``--batch <id>`` həmin qaçışı geri qaytarır (``--apply`` ilə yazır).
DB işi ``relocate_twin_enrollment.run_plan``-dadır (``rls_worker_atomic()`` + ``bypass_rls()`` + RLS konteksti).
Stdout-a YALNIZ saylar və id-lər; gözlənilməz xəta ``CommandError: ghost_carry_failed_<sinif>_<mətn>``.
"""

from __future__ import annotations

import re
import uuid

from django.core.management.base import BaseCommand, CommandError

from ... import ghost_carry_2026_12_01 as fixer
from .relocate_twin_enrollment import run_plan

PREFIX = "ghost_carry:"
_BATCH = re.compile(fixer.BATCH_PATTERN)


def failure_code(exc: Exception) -> str:
    slug = re.sub(r"[^a-z0-9_]+", "_", f"{type(exc).__name__}_{exc}".lower()).strip("_")
    return f"ghost_carry_failed_{slug}"[:120]


def _offering(raw) -> str:
    value = str(raw or "").strip()
    if not value:
        return ""
    try:
        return str(uuid.UUID(value))
    except ValueError:
        raise CommandError("ghost_carry_offering_invalid") from None


class Command(BaseCommand):
    help = "Sahib 2026-12-01: cari jurnalda iştirak edərkən əvvəlki (əkiz) jurnalda yazılmış q/b-lər silinir; defolt dry-run."

    def add_arguments(self, parser):
        parser.add_argument("--org", required=True, help="Təşkilatın slug-ı (məs. qku)")
        parser.add_argument("--actor", required=True, help="Aktiv superadmin istifadəçi adı (audit müəllifi)")
        parser.add_argument("--apply", action="store_true", help="Faktiki yaz (defolt: dry-run)")
        parser.add_argument("--offering", default="", help="Yalnız bu cari jurnal (açılışın UUID-i)")
        parser.add_argument("--detail", action="store_true", help="Hər cari jurnal üçün id + say")
        parser.add_argument("--batch", default="", help="Geri qaytarılacaq qaçış (ghostcarry-…)")

    def handle(self, *args, **options):
        batch = str(options["batch"] or "").strip()
        if batch and not _BATCH.match(batch):
            raise CommandError("ghost_carry_batch_invalid")
        offering = _offering(options["offering"])
        if batch and offering:
            raise CommandError("ghost_carry_batch_with_offering")
        used: dict = {}

        def runner(organization, actor, counts):
            if batch:
                fixer.undo(organization=organization, actor=actor, counts=counts, batch=batch)
                return
            ghosts = fixer.find(organization=organization, counts=counts, offering=offering or None)
            used["detail"] = fixer.per_offering(ghosts)
            if options["apply"]:
                used["batch"] = fixer.run(organization=organization, actor=actor, counts=counts, ghosts=ghosts)
            elif not ghosts:
                counts["nothing_to_clear"] += 1

        try:
            run_plan(self, options=options, prefix=PREFIX, runner=runner)
        except CommandError:
            raise
        except Exception as exc:  # noqa: BLE001 — prod-data-ops yalnız CommandError kodunu göstərir
            raise CommandError(failure_code(exc)) from None
        if options["detail"]:
            for offering_id, (count, hours) in sorted(used.get("detail", {}).items(), key=lambda item: str(item[0])):
                self.stdout.write(f"{PREFIX} offering={offering_id} ghost={count} hours={hours}")
        if used.get("batch") and options["apply"]:
            self.stdout.write(f"{PREFIX} batch={used['batch']}")
