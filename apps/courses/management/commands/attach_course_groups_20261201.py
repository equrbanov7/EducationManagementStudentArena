"""``attach_course_groups_20261201`` — Fəridə Əlizadənin 13 kursuna (id 6–18) «636/2 az» + «633 (İ)» qrupları, BİLDİRİŞSİZ.

Sahib 2026-12-01: dizayn müəllimi kursa layihə qoyub, tələbələr aça bilmir — kursda qrup yoxdur. Sahibin seçimi:
«636/2 az + 633 (İ)», bütün 13 kursa; «Yeni kurs təyin edildi» bildirişləri GÖNDƏRİLMİR (13 kurs × 49 tələbə).

Qrup əlavəsi «Qrup əlavə et» ilə EYNİ servisdir (``courses.group_attach.attach_registry_groups``, ``notify=False``).
Sabitlər (müəllim, kurs id-ləri, qrup adları) koddadır; hər kurs sahibi ilə yoxlanılır, qrup adı təşkilatda TƏK aktiv
qrupa uyğun gəlməlidir. DEFOLT DRY-RUN. Əlavə olunan tələbələrin id-ləri kursun ``settings``-ində saxlanılır —
``--undo`` YALNIZ onları silir. Hər kurs üçün audit sətri. Stdout-a YALNIZ saylar; gözlənilməz xəta
``CommandError: course_groups_failed_<sinif>_<mətn>``. DB işi ``rls_worker_atomic()`` + ``bypass_rls()`` daxilindədir.
"""

from __future__ import annotations

import re
from collections import Counter

from django.apps import apps as django_apps
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.courses.group_attach import attach_registry_groups
from apps.courses.models import Course, CourseMembership
from core.audit import log_action
from core.constants import AuditAction, OrgUnitType
from core.rls import apply_rls_request_context, bypass_rls
from core.rls_pooling import rls_worker_atomic

PREFIX = "course_groups:"
TEACHER = "feride.elizade"
COURSE_IDS = tuple(range(6, 19))
GROUP_NAMES = ("636/2 az", "633 (İ)")
MARK = "_attach_groups_20261201"
RESOURCE = "courses.attach_groups_20261201"


def failure_code(exc: Exception) -> str:
    slug = re.sub(r"[^a-z0-9_]+", "_", f"{type(exc).__name__}_{exc}".lower()).strip("_")
    return f"course_groups_failed_{slug}"[:120]


def _superadmin(username: str):
    actor = get_user_model().objects.filter(username=username, is_active=True, is_superuser=True).first()
    if actor is None:
        raise CommandError("actor_must_be_active_superuser")
    return actor


def _groups(organization):
    OrgUnit = django_apps.get_model("organizations", "OrgUnit")
    groups = []
    for name in GROUP_NAMES:
        rows = list(
            OrgUnit.objects.filter(organization=organization, unit_type=OrgUnitType.GROUP, is_active=True, name=name)
        )
        if len(rows) != 1:
            raise CommandError("course_groups_group_not_unique")
        groups.append(rows[0])
    return groups


def _courses(organization, teacher):
    courses = list(Course.objects.filter(pk__in=COURSE_IDS, organization=organization).order_by("pk"))
    if len(courses) != len(COURSE_IDS) or any(course.owner_id != teacher.pk for course in courses):
        raise CommandError("course_groups_courses_changed")
    return courses


def _audit(actor, organization, course, values):
    log_action(
        action=AuditAction.UPDATE,
        user=actor,
        organization=organization,
        obj=course,
        resource_type=RESOURCE,
        resource_id=str(course.pk),
        resource_repr=(course.title or "")[:255],
        new_values=values,
        reason="Sahib 2026-12-01: kursa 636/2 az + 633 (İ) qrupları (bildirişsiz)",
    )


def attach(organization, actor, counts):
    teacher = get_user_model().objects.filter(username=TEACHER, is_active=True).first()
    if teacher is None:
        raise CommandError("course_groups_teacher_missing")
    groups = _groups(organization)
    for course in _courses(organization, teacher):
        before = set(CourseMembership.objects.filter(course=course).values_list("user_id", flat=True))
        added = attach_registry_groups(
            course=course, organization=organization, groups=groups, teacher=teacher, notify=False
        )
        new_ids = sorted(
            set(CourseMembership.objects.filter(course=course, role="student").values_list("user_id", flat=True))
            - before
        )
        settings = dict(course.settings or {})
        settings[MARK] = sorted(set(settings.get(MARK) or []) | set(new_ids))
        Course.objects.filter(pk=course.pk).update(settings=settings)
        _audit(actor, organization, course, {"groups": list(GROUP_NAMES), "added": added})
        counts["courses"] += 1
        counts["students_added"] += added
        counts["courses_with_students"] += int(CourseMembership.objects.filter(course=course, role="student").exists())


def undo(organization, actor, counts):
    teacher = get_user_model().objects.filter(username=TEACHER).first()
    if teacher is None:
        raise CommandError("course_groups_teacher_missing")
    for course in _courses(organization, teacher):
        settings = dict(course.settings or {})
        ids = settings.pop(MARK, None) or []
        deleted, _ = CourseMembership.objects.filter(course=course, role="student", user_id__in=ids).delete()
        Course.objects.filter(pk=course.pk).update(settings=settings)
        _audit(actor, organization, course, {"undo": True, "removed": deleted})
        counts["courses"] += 1
        counts["students_removed"] += deleted


class Command(BaseCommand):
    help = "Fəridə Əlizadənin 13 kursuna 636/2 az + 633 (İ) qrupları (bildirişsiz); defolt dry-run."

    def add_arguments(self, parser):
        parser.add_argument("--org", required=True, help="Təşkilatın slug-ı (məs. qku)")
        parser.add_argument("--actor", required=True, help="Aktiv superadmin istifadəçi adı (audit müəllifi)")
        parser.add_argument("--apply", action="store_true", help="Faktiki yaz (defolt: dry-run)")
        parser.add_argument("--undo", action="store_true", help="Bu əmrin əlavə etdiyi tələbələri sil")

    def handle(self, *args, **options):
        counts = Counter()
        try:
            actor = _superadmin(options["actor"])
            Organization = django_apps.get_model("organizations", "Organization")
            with rls_worker_atomic(), bypass_rls():
                organization = Organization.objects.filter(slug=str(options["org"]).strip()).first()
                if organization is None:
                    raise CommandError("course_groups_organization_unknown")
                apply_rls_request_context(user_id=actor.pk, org_id=organization.pk)
                with transaction.atomic():
                    (undo if options["undo"] else attach)(organization, actor, counts)
                    if not options["apply"]:
                        transaction.set_rollback(True)
        except CommandError:
            raise
        except Exception as exc:  # noqa: BLE001 — prod-data-ops yalnız CommandError kodunu göstərir
            raise CommandError(failure_code(exc)) from None
        mode = ("undo_" if options["undo"] else "") + ("apply" if options["apply"] else "dry_run")
        self.stdout.write(f"{PREFIX} mode={mode}")
        self.stdout.write(PREFIX + " " + " ".join(f"{key}={value}" for key, value in sorted(counts.items())))
