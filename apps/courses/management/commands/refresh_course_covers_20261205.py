"""``refresh_course_covers_20261205`` — sahibin «Kurslarım» örtükləri + qaralama kursu (sahib 2026-12-05).

Sahib: «Kurslarımdakı şəkillər qarışıqdır, pis görünür — müasir, səliqəli şəkillər qoy; qaralamada qalan varsa
dərc et». Hədəf kurslar KODDADIR (``TARGETS``: id → gözlənilən ad + motiv + palitra) — əmr başqa kursa toxunmur.
Təhlükəsizlik: hər hədəfin adı gözlənilənlə üst-üstə düşməli və hamısı EYNİ sahibə aid olmalıdır, əks halda heç
nə yazılmır (``CommandError: course_covers_target_mismatch``).

* Örtük — ``apps.courses.cover_art.cover_png`` (mətnsiz, illüstrativ, 1200×600 PNG); köhnə fayl SİLİNMİR.
* ``status="draft"`` olan hədəf ``services.publish_course`` ilə YAYIMLANIR (görünüş dəyişmir — «Yalnız seçilmiş
  qruplar» kursu yenə yalnız öz üzvlərinə görünür).
* Əvvəlki örtük adı və status ``Course.settings[MARK]``-a yazılır → ``--undo`` dəqiq geri qaytarır; təkrar
  işə salmaq idempotentdir (artıq yenilənmiş kurs keçilir).

DEFOLT DRY-RUN (fayl da yazılmır). Stdout-a YALNIZ saylar (``course_covers:``); xəta
``CommandError: course_covers_failed_<sinif>_<mətn>``.
"""

from __future__ import annotations

import re
from collections import Counter

from django.apps import apps as django_apps
from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.courses import services
from apps.courses.cover_art import cover_png
from apps.courses.models import Course
from core.audit import log_action
from core.constants import AuditAction
from core.rls import apply_rls_request_context, bypass_rls
from core.rls_pooling import rls_worker_atomic

PREFIX = "course_covers:"
MARK = "_cover_refresh_20261205"
RESOURCE = "courses.cover_refresh_20261205"

#: id → (adın başlanğıcı, motiv, palitra). Ad yoxlaması id-nin başqa kursa düşməsinin qarşısını alır.
TARGETS: dict[int, tuple[str, str, str]] = {
    2: ("Python", "terminal", "indigo"),
    19: ("C proqramlaşdırma dili", "chip", "slate"),
    20: ("Müasir veb proqramlaşdırma vasitələri", "cloud", "teal"),
    21: ("Mobil proqramlaşdırma", "phone", "emerald"),
    22: ("Veb proqramlaşdırma", "code", "sky"),
    23: ("Müasir proqramlaşdırma dilləri", "layers", "violet"),
    24: ("Verilənlərin strukturu və alqoritmlər", "tree", "amber"),
    25: ("Gündəlik işdə və təhsildə süni intellekt", "sparkles", "rose"),
    26: ("Süni intellekt ilə tədqiqat", "document", "indigo"),
}


def failure_code(exc: Exception) -> str:
    slug = re.sub(r"[^a-z0-9_]+", "_", f"{type(exc).__name__}_{exc}".lower()).strip("_")
    return f"course_covers_failed_{slug}"[:120]


def _superadmin(username: str):
    actor = get_user_model().objects.filter(username=username, is_active=True, is_superuser=True).first()
    if actor is None:
        raise CommandError("actor_must_be_active_superuser")
    return actor


def _targets(organization):
    courses = {c.pk: c for c in Course.objects.filter(organization=organization, pk__in=TARGETS).select_for_update()}
    if set(courses) != set(TARGETS):
        raise CommandError("course_covers_target_missing")
    for pk, (prefix, _motif, _palette) in TARGETS.items():
        if not courses[pk].title.strip().startswith(prefix):
            raise CommandError("course_covers_target_mismatch")
    if len({c.owner_id for c in courses.values()}) != 1:
        raise CommandError("course_covers_target_mismatch")
    return [courses[pk] for pk in sorted(courses)]


def _audit(actor, organization, course, values, *, undo=False):
    log_action(
        action=AuditAction.UPDATE,
        user=actor,
        organization=organization,
        obj=course,
        resource_type=RESOURCE,
        resource_id=str(course.pk),
        resource_repr=(course.title or "")[:255],
        new_values={**values, "undo": undo},
        reason="Sahib 2026-12-05: Kurslarım örtükləri yeniləndi, qaralama kurs dərc olundu",
    )


def refresh(organization, actor, counts, *, write_files: bool):
    for course in _targets(organization):
        settings = dict(course.settings or {})
        if MARK in settings:
            counts["already_done"] += 1
            continue
        _prefix, motif, palette = TARGETS[course.pk]
        previous = {"old_cover": course.cover_image.name or "", "old_status": course.status}
        counts["covers_replaced" if course.cover_image else "covers_added"] += 1
        if write_files:
            course.cover_image.save(
                f"course-{course.pk}-{motif}.png", ContentFile(cover_png(motif=motif, palette=palette)), save=False
            )
        settings[MARK] = previous
        Course.objects.filter(pk=course.pk).update(cover_image=course.cover_image.name, settings=settings)
        if course.status == "draft":
            course.refresh_from_db()
            services.publish_course(course)
            counts["drafts_published"] += 1
        _audit(actor, organization, course, {"motif": motif, "palette": palette, **previous})


def undo(organization, actor, counts):
    for course in _targets(organization):
        settings = dict(course.settings or {})
        previous = settings.pop(MARK, None)
        if previous is None:
            counts["undo_skipped"] += 1
            continue
        Course.objects.filter(pk=course.pk).update(
            cover_image=previous.get("old_cover") or None,
            settings=settings,
            status=previous.get("old_status") or course.status,
        )
        counts["undone"] += 1
        _audit(actor, organization, course, previous, undo=True)


class Command(BaseCommand):
    help = "Sahibin «Kurslarım» kurslarına mətnsiz yeni örtük + qaralama kursun dərci (defolt dry-run)."

    def add_arguments(self, parser):
        parser.add_argument("--org", required=True, help="Təşkilatın slug-ı (məs. qku)")
        parser.add_argument("--actor", required=True, help="Aktiv superadmin istifadəçi adı (audit müəllifi)")
        parser.add_argument("--apply", action="store_true", help="Faktiki yaz (defolt: dry-run)")
        parser.add_argument("--undo", action="store_true", help="Əvvəlki örtük və statusu qaytar")

    def handle(self, *args, **options):
        counts = Counter()
        try:
            actor = _superadmin(options["actor"])
            Organization = django_apps.get_model("organizations", "Organization")
            with rls_worker_atomic(), bypass_rls():
                organization = Organization.objects.filter(slug=str(options["org"]).strip()).first()
                if organization is None:
                    raise CommandError("course_covers_organization_unknown")
                apply_rls_request_context(user_id=actor.pk, org_id=organization.pk)
                with transaction.atomic():
                    if options["undo"]:
                        undo(organization, actor, counts)
                    else:
                        refresh(organization, actor, counts, write_files=bool(options["apply"]))
                    if not options["apply"]:
                        transaction.set_rollback(True)
        except CommandError:
            raise
        except Exception as exc:  # noqa: BLE001 — prod-data-ops yalnız CommandError kodunu göstərir
            raise CommandError(failure_code(exc)) from None
        mode = ("undo_" if options["undo"] else "") + ("apply" if options["apply"] else "dry_run")
        self.stdout.write(f"{PREFIX} mode={mode}")
        keys = ("covers_replaced", "covers_added", "drafts_published", "already_done", "undone", "undo_skipped")
        self.stdout.write(PREFIX + " " + " ".join(f"{key}={counts[key]}" for key in keys))
