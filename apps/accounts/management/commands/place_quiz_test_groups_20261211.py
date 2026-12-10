"""Test qruplarını (``TestQrup``, ``testqrupaz``) fakültə + ixtisasa bağlayır (sahib 2026-12-11, MÜVƏQQƏTİ).

Sahib: «test user 2 qrupum var, onların ixtisas və fakültə yarat. Bəziləri Filologiyada oxusun, bəziləri
Rəqəmsal texnologiyalar məktəbinin tələbəsi olsun».

* hər qrup üçün fakültənin altında ``Test ixtisas (müvəqqəti) — …`` SPECIALTY vahidi (``settings`` işarəli);
* qrup həmin ixtisasın altına keçir (yol / səviyyə ``OrgUnit.save`` ilə yenilənir);
* qrupun test proqramı (``Program``) bu ixtisasa bağlanır və adı «Test ixtisas — <fakültə>» olur.

``--undo`` hamısını geri qaytarır: qruplar kökə, proqram əvvəlki adına, test ixtisasları silinir.
Yalnız quiz test qrupları (işarə ilə) — real qrup / tələbə toxunulmur. Çıxış: yalnız saylar.
"""

from __future__ import annotations

from collections import Counter

from django.apps import apps as django_apps
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.accounts import quiz_test_accounts as spec_en
from apps.accounts import quiz_test_accounts_az as spec_az
from core.constants import OrgUnitType
from core.rls import bypass_rls

PREFIX = "quiz_place:"
MARKER = "quiz_test_place_20261211"
#: (spec, fakültə adında axtarılan söz, ixtisas adı)
PLAN = (
    (spec_az, "filologiya", "Test ixtisas (müvəqqəti) — Filologiya"),
    (spec_en, "rəqəmsal texnologiyalar", "Test ixtisas (müvəqqəti) — Rəqəmsal texnologiyalar"),
)


class Command(BaseCommand):
    help = "Quiz test qruplarını fakültə + ixtisasa bağlayır (--undo geri qaytarır). Default dry-run."

    def add_arguments(self, parser):
        parser.add_argument("--org", default="qku")
        parser.add_argument("--apply", action="store_true")
        parser.add_argument("--undo", action="store_true")

    def handle(self, *args, **options):
        Organization = django_apps.get_model("organizations", "Organization")
        with bypass_rls():
            organization = Organization.objects.filter(slug=options["org"]).first()
            if organization is None:
                raise CommandError("org_not_found")
            counts = Counter()
            with transaction.atomic():
                if options["undo"]:
                    self._undo(organization, counts)
                else:
                    self._place(organization, counts)
                if not options["apply"]:
                    transaction.set_rollback(True)
        mode = "apply" if options["apply"] else "dry_run"
        body = " ".join(f"{key}={value}" for key, value in sorted(counts.items()))
        self.stdout.write(f"{PREFIX} {mode} {'undo ' if options['undo'] else ''}{body}".rstrip())

    @staticmethod
    def _models():
        return django_apps.get_model("organizations", "OrgUnit"), django_apps.get_model("registrar", "Program")

    def _group(self, organization, spec):
        OrgUnit, _ = self._models()
        return (
            OrgUnit.objects.filter(organization=organization, unit_type=OrgUnitType.GROUP, name__iexact=spec.GROUP_NAME)
            .filter(settings__has_key=spec.GROUP_MARKER_KEY)
            .first()
        )

    def _place(self, organization, counts):
        OrgUnit, Program = self._models()
        for spec, faculty_word, specialty_name in PLAN:
            group = self._group(organization, spec)
            if group is None:
                counts["group_missing"] += 1
                continue
            faculties = list(
                OrgUnit.objects.filter(
                    organization=organization,
                    is_active=True,
                    unit_type__in=(OrgUnitType.FACULTY, OrgUnitType.DEANERY),
                    name__icontains=faculty_word,
                )
            )
            if len(faculties) != 1:
                counts[f"faculty_matches_{len(faculties)}"] += 1
                continue
            faculty = faculties[0]
            specialty = OrgUnit.objects.filter(
                organization=organization, parent=faculty, **{f"settings__{MARKER}": spec.GROUP_NAME}
            ).first()
            if specialty is None:
                specialty = OrgUnit(
                    organization=organization,
                    parent=faculty,
                    unit_type=OrgUnitType.SPECIALTY,
                    name=specialty_name,
                    slug=f"quiz-test-spec-{spec.GROUP_NAME.lower()}",
                    settings={MARKER: spec.GROUP_NAME},
                )
                specialty.save()
                counts["specialty_created"] += 1
            if group.parent_id != specialty.pk:
                group.parent = specialty
                group.save()
                counts["group_moved"] += 1
            program = Program.objects.filter(organization=organization, code=spec.PROGRAM_CODE).first()
            if program is None:
                counts["program_missing"] += 1
                continue
            label = f"Test ixtisas — {faculty.name}"[:255]
            if program.specialty_unit_id != specialty.pk or program.name != label:
                Program.objects.filter(pk=program.pk).update(specialty_unit=specialty, name=label)
                counts["program_linked"] += 1

    def _undo(self, organization, counts):
        OrgUnit, Program = self._models()
        for spec, _word, _name in PLAN:
            group = self._group(organization, spec)
            if group is not None and group.parent_id is not None:
                group.parent = None
                group.save()
                counts["group_restored"] += 1
            program = Program.objects.filter(organization=organization, code=spec.PROGRAM_CODE).first()
            if program is not None:
                Program.objects.filter(pk=program.pk).update(specialty_unit=None, name=spec.PROGRAM_NAME)
                counts["program_restored"] += 1
        for specialty in OrgUnit.objects.filter(organization=organization, settings__has_key=MARKER):
            if OrgUnit.objects.filter(parent=specialty).exists():
                counts["specialty_kept_has_children"] += 1
                continue
            specialty.delete()
            counts["specialty_deleted"] += 1
