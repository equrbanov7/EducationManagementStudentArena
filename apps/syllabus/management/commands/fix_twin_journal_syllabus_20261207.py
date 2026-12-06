"""``fix_twin_journal_syllabus_20261207`` — 233 KE az «Optimallaşdırma üsulları»: dosye boş əkizdən əsl jurnala.

Qaydalar: :mod:`apps.syllabus.services.twin_journal_syllabus_fix_2026_12_07`. DEFOLT DRY-RUN;
``--undo --batch <twinsyl-…>`` geri qaytarır. Stdout-a YALNIZ saylar (``twinsyl: açar=n``); imtina
``CommandError: twinsyl_refused_<kod>``.
"""

from __future__ import annotations

import re
from collections import Counter

from django.apps import apps as django_apps
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from core.rls import apply_rls_request_context, bypass_rls
from core.rls_pooling import rls_worker_atomic

from ...services import twin_journal_syllabus_fix_2026_12_07 as fixer

PREFIX = "twinsyl:"
_BATCH = re.compile(r"^twinsyl-\d{8}-\d{6}-[0-9a-f]{4}$")


def run_plan(command, *, options, prefix: str, runner) -> None:
    """Organization + RLS konteksti + bir tranzaksiya (dry-run-da geri qaytarılır) + saylar sətri."""
    actor = get_user_model().objects.filter(username=options["actor"], is_active=True, is_superuser=True).first()
    if actor is None:
        raise CommandError("actor_must_be_active_superuser")
    Organization = django_apps.get_model("organizations", "Organization")
    counts = Counter()
    with rls_worker_atomic(), bypass_rls():
        organization = Organization.objects.filter(slug=str(options["org"]).strip()).first()
        if organization is None:
            raise CommandError("twinsyl_organization_unknown")
        apply_rls_request_context(user_id=actor.pk, org_id=organization.pk)
        with transaction.atomic():
            runner(organization, actor, counts)
            if not options["apply"]:
                transaction.set_rollback(True)
    command.stdout.write(f"{prefix} mode={'apply' if options['apply'] else 'dry_run'}")
    command.stdout.write(prefix + " " + " ".join(f"{key}={value}" for key, value in sorted(counts.items())))


def failure_code(exc: Exception) -> str:
    slug = re.sub(r"[^a-z_]+", "_", f"{type(exc).__name__}_{exc}".lower()).strip("_")
    return f"twinsyl_failed_{slug}"[:120]


class Command(BaseCommand):
    help = "233 KE az «Optimallaşdırma üsulları»: dosye əsl jurnala, boş əkiz jurnal ləğv; defolt dry-run."

    def add_arguments(self, parser):
        parser.add_argument("--org", required=True, help="Təşkilatın slug-ı (məs. qku)")
        parser.add_argument("--actor", required=True, help="Aktiv superadmin istifadəçi adı (audit müəllifi)")
        parser.add_argument("--apply", action="store_true", help="Faktiki yaz (defolt: dry-run)")
        parser.add_argument("--batch", default="", help="Qaçış id-si (twinsyl-…); --undo üçün məcburi")
        parser.add_argument("--undo", action="store_true", help="--batch qaçışını geri qaytar")

    def handle(self, *args, **options):
        batch = str(options["batch"] or "").strip()
        if batch and not _BATCH.match(batch):
            raise CommandError("twinsyl_batch_invalid")
        if options["undo"] and not batch:
            raise CommandError("twinsyl_undo_needs_batch")
        used = {}

        def runner(organization, actor, counts):
            try:
                if options["undo"]:
                    fixer.undo(organization=organization, actor=actor, counts=counts, batch=batch)
                else:
                    used["batch"] = fixer.run(organization=organization, actor=actor, counts=counts)
            except fixer.Refused:
                line = " ".join(f"{key}={value}" for key, value in sorted(counts.items()) if value)
                if line:
                    self.stdout.write(f"{PREFIX} {line}")
                raise

        try:
            run_plan(self, options=options, prefix=PREFIX, runner=runner)
        except CommandError:
            raise
        except fixer.Refused as exc:
            raise CommandError(f"twinsyl_refused_{exc.code}") from None
        except Exception as exc:  # noqa: BLE001 — prod-data-ops shows only the CommandError code
            raise CommandError(failure_code(exc)) from None
        if used.get("batch") and options["apply"] and not options["undo"]:
            self.stdout.write(f"{PREFIX} batch={used['batch']}")
