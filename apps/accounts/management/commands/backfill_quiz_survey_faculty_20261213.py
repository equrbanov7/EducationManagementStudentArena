"""Test hesablarının KÖHNƏ sorğu cavablarında fakültə + kurs (sahib 2026-12-13, MÜVƏQQƏTİ).

Sahib: «boş xətt görünməsin, Filologiya yada Rəqəmsal texnologiyalar məktəbi görünsün … köhnə cavablar üçün … db-də
vacibdir». Test qrupları 2026-12-11 / 12-12-də real ixtisaslara bağlandı, amma ondan ƏVVƏL göndərilmiş cavabların
snapshot-unda (``SurveySubmission`` / ``SurveyResponse``: ``faculty``, ``course_year``) fakültə boş, kurs köhnə
qalıb — «Orta bal» bölgüsündə «—» görünür.

* Sətir test proqramına (``PROGRAM_CODE``, dörd dəst) görə tapılır — şəxs / möhür oxunmur, kimlik açılmır.
* ``faculty`` = test qrupunun indiki fakültəsi (yol üzrə ən yaxın ``faculty`` əcdadı); ``course_year`` = qrupun
  ``settings.course_year``-ı. Yalnız fərqli olan sətir yazılır (idempotent).
* Əvvəlki dəyərlər dəstin test qrupunun ``settings[PREV_KEY]``-ində saxlanır; ``--undo`` onları qaytarır.

Real tələbə / cavab toxunulmur. Defolt dry-run. Çıxış: yalnız saylar.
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
from core.constants import OrgUnitType
from core.rls import bypass_rls
from core.rls_pooling import rls_worker_atomic

PREFIX = "quiz_survey:"
PREV_KEY = "survey_snapshot_prev_20261213"
SPECS = (spec_en, spec_az, spec_w, spec_u)
#: (model, saxlama açarının prefiksi) — hər ikisində ``program``, ``faculty``, ``course_year`` var.
MODELS = (("SurveySubmission", "s"), ("SurveyResponse", "r"))


class Command(BaseCommand):
    help = "Test hesablarının köhnə sorğu cavablarında fakültə + kurs (--undo geri qaytarır). Default dry-run."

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
                for spec in SPECS:
                    if options["undo"]:
                        self._undo(organization, spec, counts)
                    else:
                        self._fill(organization, spec, counts)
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
    def _faculty_id(organization, group):
        OrgUnit = django_apps.get_model("organizations", "OrgUnit")
        ancestor_ids = [seg for seg in str(group.path or "").strip("/").split("/") if seg]
        faculties = {
            str(pk): str(path)
            for pk, path in OrgUnit.objects.filter(
                organization=organization, pk__in=ancestor_ids, unit_type=OrgUnitType.FACULTY
            ).values_list("pk", "path")
        }
        if not faculties:
            return None
        return max(faculties, key=lambda pk: len(faculties[pk]))  # ən yaxın əcdad

    def _rows(self, organization, spec, model_name):
        Program = django_apps.get_model("registrar", "Program")
        model = django_apps.get_model("surveys", model_name)
        program = Program.objects.filter(organization=organization, code=spec.PROGRAM_CODE).first()
        if program is None:
            return model.objects.none()
        return model.objects.filter(organization=organization, program=program)

    def _fill(self, organization, spec, counts):
        OrgUnit = django_apps.get_model("organizations", "OrgUnit")
        group = self._group(organization, spec)
        if group is None:
            counts["group_missing"] += 1
            return
        faculty_id = self._faculty_id(organization, group)
        if faculty_id is None:
            counts["faculty_missing"] += 1
            return
        settings = dict(group.settings or {})
        course = settings.get("course_year")
        course = int(course) if str(course or "").isdigit() else None
        prev = dict(settings.get(PREV_KEY) or {})
        for model_name, tag in MODELS:
            for pk, old_faculty, old_course in self._rows(organization, spec, model_name).values_list(
                "pk", "faculty_id", "course_year"
            ):
                counts[f"{tag}_rows"] += 1
                new_course = course if course is not None else old_course
                if str(old_faculty or "") == faculty_id and old_course == new_course:
                    continue
                prev.setdefault(f"{tag}:{pk}", [str(old_faculty) if old_faculty else None, old_course])
                django_apps.get_model("surveys", model_name).objects.filter(pk=pk).update(
                    faculty_id=faculty_id, course_year=new_course
                )
                counts[f"{tag}_updated"] += 1
                if not old_faculty:
                    counts[f"{tag}_faculty_was_empty"] += 1
        if prev != (settings.get(PREV_KEY) or {}):
            settings[PREV_KEY] = prev
            OrgUnit.objects.filter(pk=group.pk).update(settings=settings)

    def _undo(self, organization, spec, counts):
        OrgUnit = django_apps.get_model("organizations", "OrgUnit")
        group = self._group(organization, spec)
        if group is None:
            return
        settings = dict(group.settings or {})
        prev = settings.pop(PREV_KEY, None) or {}
        models = {tag: django_apps.get_model("surveys", name) for name, tag in MODELS}
        for key, (old_faculty, old_course) in prev.items():
            tag, _, pk = key.partition(":")
            if tag in models:
                counts[f"{tag}_restored"] += (
                    models[tag].objects.filter(pk=pk).update(faculty_id=old_faculty, course_year=old_course)
                )
        if prev:
            OrgUnit.objects.filter(pk=group.pk).update(settings=settings)
