"""Test qruplarının kursu + yeni ``testqrupw`` Filologiyaya (sahib 2026-12-12, MÜVƏQQƏTİ).

Sahib: «bunları (``TestQrup``) 3-cü kurs tələbəsi et … yeni test qrup Filologiyadan olsun … bunlar 2-ci kurs
olacaqlar … ``testqrupaz`` 4 olsun».

* ``testqrupw`` (``create_quiz_test_accounts_w_20261212``) Filologiya fakültəsinin MÖVCUD ixtisaslarından birinə
  (random) bağlanır — ``place_quiz_test_groups_20261211`` ilə EYNİ məntiq.
* Kurs: qrupun ``settings.course_year`` (reyestrin açıq kursu — registrar ``group_course_year`` əvvəlcə onu oxuyur)
  və ``settings.admission_year`` (kohort: cari tədris ilinin başlanğıcı − kurs + 1) yazılır; qrupun aktiv
  qeydlərinin ``admission_year``-ı da həmin kohort olur. Əvvəlki dəyərlər ``settings[PREV_KEY]``-də saxlanır.

``--undo`` geri qaytarır: kurs açarları əvvəlki halına, qeydlər dəstin ilkin qəbul ilinə, ``testqrupw`` kökə.
Yalnız işarəli quiz test qrupları — real qrup / tələbə toxunulmur. Defolt dry-run. Çıxış: yalnız saylar.
"""

from __future__ import annotations

from collections import Counter

from django.apps import apps as django_apps
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.accounts import quiz_test_accounts as spec_en
from apps.accounts import quiz_test_accounts_az as spec_az
from apps.accounts import quiz_test_accounts_u as spec_u
from apps.accounts import quiz_test_accounts_w as spec_w
from apps.organizations.public import holiday_current_academic_year as current_academic_year_start
from core.constants import OrgUnitType
from core.rls import bypass_rls
from core.rls_pooling import rls_worker_atomic

from .place_quiz_test_groups_20261211 import Command as PlaceCommand

PREFIX = "quiz_setup:"
PREV_KEY = "quiz_course_prev_20261212"
#: (dəst, kurs) — sahibin sözü ilə.
COURSES = ((spec_en, 3), (spec_az, 4), (spec_w, 2), (spec_u, 4))
#: Yalnız yeni dəst bağlanır; digər ikisi 2026-12-11-də bağlanıb.
PLACE_PLAN = ((spec_w, "filologiya"), (spec_u, "filologiya"))


class _Place(PlaceCommand):
    plan = PLACE_PLAN


class Command(BaseCommand):
    help = "Quiz test qruplarının kursu (3/4/2) + testqrupw Filologiyaya (--undo geri qaytarır). Default dry-run."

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
            with transaction.atomic(), rls_worker_atomic():
                place = _Place()
                if options["undo"]:
                    self._undo_courses(organization, counts)
                    place._undo(organization, counts)
                else:
                    place._place(organization, counts)
                    self._set_courses(organization, counts)
                if not options["apply"]:
                    transaction.set_rollback(True)
        mode = "apply" if options["apply"] else "dry_run"
        body = " ".join(f"{key}={value}" for key, value in sorted(counts.items()))
        self.stdout.write(f"{PREFIX} {mode} {'undo ' if options['undo'] else ''}{body}".rstrip())

    @staticmethod
    def _group(organization, spec):
        OrgUnit = django_apps.get_model("organizations", "OrgUnit")
        return (
            OrgUnit.objects.filter(organization=organization, unit_type=OrgUnitType.GROUP, name__iexact=spec.GROUP_NAME)
            .filter(settings__has_key=spec.GROUP_MARKER_KEY)
            .first()
        )

    @staticmethod
    def _records(organization, group):
        Record = django_apps.get_model("registrar", "StudentAcademicRecord")
        return Record.objects.filter(organization=organization, group=group)

    def _set_courses(self, organization, counts):
        OrgUnit = django_apps.get_model("organizations", "OrgUnit")
        start = current_academic_year_start()
        for spec, course in COURSES:
            group = self._group(organization, spec)
            if group is None:
                counts["group_missing"] += 1
                continue
            cohort = start - course + 1
            settings = dict(group.settings or {})
            if PREV_KEY not in settings:
                settings[PREV_KEY] = {
                    "course_year": settings.get("course_year"),
                    "admission_year": settings.get("admission_year"),
                }
            if settings.get("course_year") != course or settings.get("admission_year") != cohort:
                counts[f"course_set_{course}"] += 1
            settings["course_year"] = course
            settings["admission_year"] = cohort
            OrgUnit.objects.filter(pk=group.pk).update(settings=settings)
            counts["records_updated"] += (
                self._records(organization, group).exclude(admission_year=cohort).update(admission_year=cohort)
            )

    def _undo_courses(self, organization, counts):
        OrgUnit = django_apps.get_model("organizations", "OrgUnit")
        for spec, _course in COURSES:
            group = self._group(organization, spec)
            if group is None:
                continue
            settings = dict(group.settings or {})
            prev = settings.pop(PREV_KEY, None)
            if prev is None:
                continue
            for key in ("course_year", "admission_year"):
                if prev.get(key) is None:
                    settings.pop(key, None)
                else:
                    settings[key] = prev[key]
            OrgUnit.objects.filter(pk=group.pk).update(settings=settings)
            counts["course_restored"] += 1
            counts["records_restored"] += (
                self._records(organization, group)
                .exclude(admission_year=spec.ADMISSION_YEAR)
                .update(admission_year=spec.ADMISSION_YEAR)
            )
