"""``passive_autofill`` — rəsmi saata qədər «Passiv» dərslərin avto-doldurulması, əl ilə / toplu (sahib 2026-12-05).

Adi axında doldurma ÖZÜ işləyir (dərs yazılanda və rəsmi saat dəyişəndə — :mod:`apps.registrar.passive_autofill`).
Bu əmr: önizləmə (defolt dry-run — nə əlavə / silinəcək, tarix + saat ilə) və toplu tətbiq (``--apply``).

* ``--org`` təşkilatın slug-ı və ya ``all``; ``--offering`` (təkrarlana bilər) — yalnız bu jurnallar.
* Namizədlər: rəsmi saatı yazılmış plan sətirlərinin (fənn + semestr + qrup) açılışları və rəsmi saatı yazılmış
  intensiv sətirlərin öz jurnalları (sahib 2026-12-06).
* Stdout: ``passive_autofill: açar=dəyər`` sayları; ``-v 2`` — jurnal üzrə sətirlər.
"""

from __future__ import annotations

from collections import Counter

from django.apps import apps as django_apps
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.db.models import Q

from core.rls import bypass_rls
from core.rls_pooling import rls_worker_atomic

from ...models import CourseFormat, CourseOffering
from ...passive_autofill import apply_offering

PREFIX = "passive_autofill:"
_OFFICIAL = Q(official_lecture_hours__gt=0) | Q(official_seminar_hours__gt=0) | Q(official_lab_hours__gt=0)


def candidate_offerings(organization, offering_ids=()):
    queryset = CourseOffering.objects.filter(organization=organization, is_active=True).filter(
        Q(group__isnull=False) | Q(course_format=CourseFormat.INTENSIVE)
    )
    if offering_ids:
        return queryset.filter(pk__in=offering_ids)
    Row = django_apps.get_model("workload", "TeachingTaskRow")
    intensive = Row.objects.filter(_OFFICIAL, organization=organization, intensive_offering__isnull=False).values(
        "intensive_offering_id"
    )
    keys = set(
        Row.objects.filter(_OFFICIAL, organization=organization, subject__isnull=False, period__isnull=False)
        .values_list("subject_id", "period_id", "groups__id")
        .distinct()
    )
    match = Q(pk__in=intensive)
    for subject_id, period_id, group_id in keys:
        if group_id:
            match |= Q(subject_id=subject_id, period_id=period_id, group_id=group_id)
    return queryset.filter(match)


class Command(BaseCommand):
    help = "Sahib 2026-12-05: rəsmi saata qədər passiv dərsləri doldurur (defolt dry-run, --apply yazır)."

    def add_arguments(self, parser):
        parser.add_argument("--org", required=True, help="Təşkilatın slug-ı (məs. qku) və ya «all»")
        parser.add_argument("--offering", action="append", default=[], help="Yalnız bu açılış(lar) — UUID")
        parser.add_argument("--apply", action="store_true", help="Faktiki yaz (defolt: dry-run)")

    def handle(self, *args, **options):
        mode = "apply" if options["apply"] else "dry_run"
        Organization = django_apps.get_model("organizations", "Organization")
        verbose = int(options.get("verbosity") or 1) >= 2
        with rls_worker_atomic(), bypass_rls():
            organizations = Organization.objects.order_by("slug")
            if options["org"] != "all":
                organizations = organizations.filter(slug=options["org"])
            organizations = list(organizations)
            if not organizations:
                raise CommandError("passive_autofill_organization_unknown")
            for organization in organizations:
                counts = Counter()
                for offering in candidate_offerings(organization, options["offering"]).select_related(
                    "period", "organization", "group", "subject"
                ):
                    counts["offerings"] += 1
                    try:
                        with transaction.atomic():
                            report = apply_offering(offering, dry_run=not options["apply"], trigger="command")
                    except Exception as exc:  # noqa: BLE001 — bir jurnalın xətası digərlərini dayandırmır
                        counts["failed"] += 1
                        self.stdout.write(f"{PREFIX} failed offering={offering.pk} error={type(exc).__name__}")
                        continue
                    if report["skipped"]:
                        counts[f"skipped_{report['skipped']}"] += 1
                        continue
                    for entry in report["kinds"]:
                        counts["lessons_added"] += len(entry["add"])
                        counts["hours_added"] += sum(item[3] for item in entry["add"])
                        counts["lessons_removed"] += len(entry["remove"])
                        counts["hours_unplaced"] += int(entry.get("unplaced") or 0)
                        if verbose and (entry["add"] or entry["remove"]):
                            dates = ",".join(f"{day:%d.%m}@{start:%H:%M}" for day, start, _e, _h in entry["add"])
                            self.stdout.write(
                                f"{PREFIX} offering={offering.pk} group={getattr(offering.group, 'name', 'intensiv')} "
                                f"subject={offering.subject.name} kind={entry['kind']} official={entry['official']} "
                                f"counted={entry['counted']} target={entry['target']} add=[{dates}] "
                                f"remove={len(entry['remove'])}"
                            )
                summary = " ".join(f"{key}={counts[key]}" for key in sorted(counts))
                self.stdout.write(f"{PREFIX} org={organization.slug} mode={mode} {summary}")
