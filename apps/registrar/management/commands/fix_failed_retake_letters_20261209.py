"""``fix_failed_retake_letters_20261209`` — kəsilmiş 25 % nəticəsinin SAXLANMIŞ hərfini «F»-ə düzəldir (2026-12-09).

Sahib 2026-12-09: «F qalmalıdı, 17 yığmıyıbsa imtahanda F-di bu» — kəsilmiş nəticənin hərfi yekun balından asılı
olmayaraq kəsilmə bandıdır (:func:`apps.registrar.grading_scale.result_letter`). Hərf ekranlarda saxlanmır, hər dəfə
hesablanır — kod düzəlişi bəsdir. YEGANƏ saxlanan hərf ``RetakeApplication.result_letter``-dir (25 % nəticəsi
yazılanda ``compute_final_result``-dan köçürülür, «Təkrar imtahan» tarixçəsində görünür): əvvəl imtahanı minimumdan
aşağı, yekunu isə ≥ 51 olan kəsilmiş nəticədə orada «E» və s. qalırdı.

Yalnız ``result_passed=False`` və hərfi kəsilmə bandından fərqli (boş deyil) sətirlərin HƏRFİ yazılır — bal, yekun,
status toxunulmur. DEFOLT DRY-RUN; idempotent (ikinci qaçışda ``fixed=0``). ``exam_below_min`` — məlumat üçün:
əsas imtahan balı sxemin minimumundan aşağı olan, tamamlanmış 25 %-i olmayan yekunlar (ekranda artıq «F» görünür).
"""

from __future__ import annotations

from collections import Counter

from django.apps import apps as django_apps
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.db.models import F

from core.audit import log_action
from core.constants import AuditAction
from core.rls import apply_rls_request_context, bypass_rls
from core.rls_pooling import rls_worker_atomic

from ... import grading_scale
from ...models import FinalGrade, ResitStatus, RetakeApplication
from .relocate_twin_enrollment import superadmin

PREFIX = "failed_retake_letters:"
REASON = "Kəsilmiş 25 % nəticəsinin hərfi kəsilmə bandına düzəldildi — imtahan minimumu qaydası (sahib 2026-12-09)"


class Command(BaseCommand):
    help = "Kəsilmiş təkrar imtahan nəticəsinin saxlanmış hərfini «F»-ə düzəldir (defolt dry-run)."

    def add_arguments(self, parser):
        parser.add_argument("--org", required=True, help="Təşkilatın slug-ı (məs. qku)")
        parser.add_argument("--actor", required=True, help="Aktiv superadmin istifadəçi adı (audit müəllifi)")
        parser.add_argument("--apply", action="store_true", help="Faktiki yaz (defolt: dry-run)")

    def handle(self, *args, **options):
        actor = superadmin(options["actor"])
        Organization = django_apps.get_model("organizations", "Organization")
        counts = Counter()
        with rls_worker_atomic(), bypass_rls():
            organization = Organization.objects.filter(slug=str(options["org"]).strip()).first()
            if organization is None:
                raise CommandError("failed_retake_letters_organization_unknown")
            apply_rls_request_context(user_id=actor.pk, org_id=organization.pk)
            with transaction.atomic():
                self._run(organization, actor, counts)
                if not options["apply"]:
                    transaction.set_rollback(True)
        self.stdout.write(f"{PREFIX} mode={'apply' if options['apply'] else 'dry_run'}")
        keys = sorted(counts)
        self.stdout.write(PREFIX + " " + " ".join(f"{key}={counts[key]}" for key in keys))

    def _run(self, organization, actor, counts) -> None:
        failing = grading_scale.failing_letter(organization)[0]
        wrong = (
            RetakeApplication.objects.filter(organization=organization, result_passed=False)
            .exclude(result_letter="")
            .exclude(result_letter=failing)
        )
        rows = list(wrong.values_list("pk", "result_letter"))
        counts["fixed"] = len(rows)
        for _pk, letter in rows:
            counts[f"was_{letter}"] += 1
        counts["exam_below_min"] = (
            FinalGrade.objects.filter(
                organization=organization,
                exam_score__isnull=False,
                exam_score__lt=F("enrollment__offering__assessment_scheme__min_final_exam_score"),
            )
            .exclude(
                enrollment__resit_records__status=ResitStatus.COMPLETED,
                enrollment__resit_records__resit_score__isnull=False,
            )
            .count()
        )
        if not rows:
            return
        RetakeApplication.objects.filter(pk__in=[pk for pk, _letter in rows]).update(result_letter=failing)
        log_action(
            action=AuditAction.UPDATE,
            user=actor,
            organization=organization,
            old_values={"result_letter": {str(pk): letter for pk, letter in rows}},
            new_values={"result_letter": failing},
            reason=REASON,
            resource_type="registrar.RetakeApplication",
            resource_id="fix_failed_retake_letters_20261209",
            resource_repr="Təkrar imtahan nəticəsinin hərfi (kəsilmiş)",
        )
