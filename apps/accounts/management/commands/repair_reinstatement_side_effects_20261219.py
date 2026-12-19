"""Yarımçıq qalmış «Bərpa» əmrlərinin ardını tamamlamaq (QA 2026-12-19, sahib: «Bərpa əmrində nə error varsa … düzəlt»).

Hal. ``create_movement`` (``apps/accounts/services/people/movements.py``) PR #772-yə qədər tranzaksiyasız idi, prod-da
``ATOMIC_REQUESTS`` söndürülüdür (``RLS_TRANSACTION_SCOPED=False``). Bərpa əmrində registrar əməli (status + qrup +
qeydiyyatlar) və audit YAZILIRDI, sonra ``restore_student_role`` (``select_for_update``) tranzaksiyadan kənarda
``TransactionManagementError`` verirdi → istifadəçi 500 görürdü, iki addım isə heç işləmirdi:

1. «Məzun / arxiv» (``alumni``) üzvlüyü «Tələbə»yə qayıtmırdı — tələbə kabinetində jurnal / imtahan bölmələri yox idi;
2. tələbə öz qrupunun cari semestr jurnallarına salınmırdı.

Bu əmr həmin əmrləri tapır (``kind=reinstatement``, ``--since``-dən) və qeydi indi də «oxuyur» olan hər tələbə üçün o iki
addımı EYNİ servislərlə təkrarlayır (ikisi də idempotentdir). Audit aktoru — əmri yazan əməkdaş. Təkrar yazılmış əmr
(500-dən sonra yenidən göndərilib) yalnız SAYILIR — əmr sənəddir, silinmir.

Defolt dry-run (hər şey geri qaytarılır). Çıxış: yalnız saylar (``reinstate_fix:``), ad / FİN çap olunmur.
"""

from __future__ import annotations

from collections import Counter
from datetime import date

from django.apps import apps as django_apps
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from core.rls import bypass_rls
from core.rls_pooling import rls_worker_atomic

PREFIX = "reinstate_fix:"
#: Rol qaytarılması (``select_for_update`` — tranzaksiyasız 500-ün səbəbi) 2026-12-09-da əlavə olunub.
DEFAULT_SINCE = "2026-12-09"


def failure_code(exc) -> str:
    text = "".join(ch if ch.isalnum() else "_" for ch in f"{type(exc).__name__}_{exc}".lower())
    return ("reinstate_fix_failed_" + "_".join(part for part in text.split("_") if part))[:120]


class Command(BaseCommand):
    help = "Yarımçıq bərpa əmrlərinin rolunu + jurnallarını tamamlayır. Default dry-run."

    def add_arguments(self, parser):
        parser.add_argument("--org", default="qku")
        parser.add_argument("--since", default=DEFAULT_SINCE)
        parser.add_argument("--apply", action="store_true")

    def handle(self, *args, **options):
        try:
            since = date.fromisoformat(str(options["since"]))
        except ValueError:
            raise CommandError("since_invalid")
        Organization = django_apps.get_model("organizations", "Organization")
        counts = Counter()
        with bypass_rls():
            organization = Organization.objects.filter(slug=options["org"]).first()
            if organization is None:
                raise CommandError("org_not_found")
            try:
                with transaction.atomic(), rls_worker_atomic():
                    self._run(organization, since, counts)
                    if not options["apply"]:
                        transaction.set_rollback(True)
            except CommandError:
                raise
            except Exception as exc:  # noqa: BLE001 — loga yalnız təmiz kod (prod-data-ops)
                raise CommandError(failure_code(exc)) from exc
        mode = "apply" if options["apply"] else "dry_run"
        body = " ".join(f"{key}={value}" for key, value in sorted(counts.items()))
        self.stdout.write(f"{PREFIX} {mode} {body}".rstrip())

    def _run(self, organization, since, counts) -> None:
        from apps.accounts.services.reinstate_role import ALREADY_STUDENT, SWITCHED, restore_student_role
        from apps.registrar.public import student_group_journals

        Movement = django_apps.get_model("registrar", "StudentMovement")
        movements = (
            Movement.objects.filter(organization=organization, kind="reinstatement", created_at__date__gte=since)
            .select_related("record", "actor")
            .order_by("record_id", "created_at")
        )
        latest = {}
        per_record = Counter()
        for movement in movements:
            per_record[movement.record_id] += 1
            latest[movement.record_id] = movement
        counts["orders"] = sum(per_record.values())
        counts["records"] = len(latest)
        counts["duplicate_orders"] = sum(n - 1 for n in per_record.values() if n > 1)
        for movement in latest.values():
            record = movement.record
            if not record.is_active or record.status != "enrolled":
                counts["record_moved_on_skipped"] += 1
                continue
            role = restore_student_role(user=record.student, organization=organization, actor=movement.actor)
            counts[
                (
                    "role_restored"
                    if role.code == SWITCHED
                    else "role_ok" if role.code == ALREADY_STUDENT else "role_other"
                )
            ] += 1
            journal_counts = Counter()
            student_group_journals.sync_student(
                organization=organization, actor=movement.actor, student_id=record.student_id, counts=journal_counts
            )
            added = journal_counts["enrollments_added"]
            counts["enrollments_added"] += added
            counts["students_journals_fixed" if added else "students_journals_ok"] += 1
