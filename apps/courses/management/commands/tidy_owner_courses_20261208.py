"""``tidy_owner_courses_20261208`` — sahibin sertifikatsız kurslarına «sahə» + «Bütün universitet» (sahib 2026-12-08).

Sahib: «Kurslarımdakı digər kurslarım sadəcə paylaşılsın (sertifikatsız), sahələri doldurulsun». ``--owner``-in
bu təşkilatdakı, SERTİFİKATSIZ (``certificate_enabled=False``) kursları üçün:

* ``area`` boşdursa — ad + fənnin adı üzrə açar sözlərdən: proqramlaşdırma / veb / mobil / C / alqoritm /
  verilənlər strukturu → ``it``; süni intellekt / AI → ``ai``; «akademik yazı» → adda AI varsa ``ai``, yoxsa
  ``skills``; heç nə uyğun gəlməsə ``other`` (``areas_fallback_other`` ayrıca sayılır);
* ``status="published"`` və görünüş «Bütün universitet» deyilsə — ``visibility=university`` («paylaş»).

Sertifikatlı kurslara və başqa sahiblərin kurslarına TOXUNULMUR. Əvvəlki dəyərlər ``Course.settings[MARK]``-a
yazılır → ``--undo`` dəqiq geri qaytarır; təkrar işə salmaq idempotentdir. Hər dəyişiklik audit jurnalındadır.
DEFOLT DRY-RUN. Stdout-a YALNIZ saylar (``owner_courses:``); xəta ``CommandError: owner_courses_failed_<…>``.
"""

from __future__ import annotations

import re
from collections import Counter

from django.apps import apps as django_apps
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.courses.management.commands.seed_certified_it_courses_20261203 import _superadmin
from apps.courses.models import Course
from core.audit import log_action
from core.constants import AuditAction
from core.rls import apply_rls_request_context, bypass_rls
from core.rls_pooling import rls_worker_atomic

PREFIX = "owner_courses:"
MARK = "_owner_tidy_20261208"
RESOURCE = "courses.owner_tidy_20261208"
FALLBACK_AREA = "other"

_AI_UPPER = re.compile(r"(?<![A-Za-z])A\.?I\.?(?![A-Za-z])")
_AI_WORDS = re.compile(
    r"süni\s+intellekt|suni\s+intellekt|artificial\s+intelligence|machine\s+learning|maşın\s+öyrən|chatgpt|generativ"
)
_ACADEMIC_WRITING = re.compile(r"akademik\s+yaz")
_IT_WORDS = re.compile(
    r"proqramla|programla|programming|(?<!\w)veb(?!\w)|(?<!\w)web(?!\w)|mobil|alqoritm|algorithm|"
    r"verilənlər(in)?\s+struktur|data\s+structure|python|javascript|(?<!\w)java(?!\w)|html|css|"
    r"(?<![\w+#])c(\+\+|#)?(?![\w+#])"
)


def failure_code(exc: Exception) -> str:
    slug = re.sub(r"[^a-z0-9_]+", "_", f"{type(exc).__name__}_{exc}".lower()).strip("_")
    return f"owner_courses_failed_{slug}"[:120]


def _normalize(text: str) -> str:
    """Azərbaycan böyük hərfləri ilə təhlükəsiz kiçiltmə («İ» → «i», birləşdirici nöqtəsiz)."""
    return text.replace("İ", "i").lower()


def classify_area(title: str, subject_name: str = "") -> str:
    """Açar sözlərdən sahə (``apps.courses.areas`` açarı); heç nə uyğun gəlməsə boş sətir."""
    raw = f"{title or ''} {subject_name or ''}"
    text = _normalize(raw)
    has_ai = bool(_AI_UPPER.search(raw) or _AI_WORDS.search(text))
    if _ACADEMIC_WRITING.search(text):
        return "ai" if has_ai else "skills"
    if has_ai:
        return "ai"
    if _IT_WORDS.search(text):
        return "it"
    return ""


def _owner(organization, username: str):
    owner = get_user_model().objects.filter(username=username, is_active=True).first() if username else None
    Membership = django_apps.get_model("organizations", "Membership")
    if owner is None or not Membership.objects.filter(organization=organization, user=owner, is_active=True).exists():
        raise CommandError("owner_courses_owner_not_member")
    return owner


def _audit(actor, organization, course, old, new, *, undo=False):
    log_action(
        action=AuditAction.UPDATE,
        user=actor,
        organization=organization,
        obj=course,
        resource_type=RESOURCE,
        resource_id=str(course.pk),
        resource_repr=(course.title or "")[:255],
        old_values=old,
        new_values={**new, "undo": undo},
        reason="Sahib 2026-12-08: sertifikatsız kurslara sahə + «Bütün universitet» görünüşü",
    )


def tidy(organization, actor, owner, counts):
    courses = (
        Course.objects.filter(organization=organization, owner=owner)
        .select_related("subject")
        .select_for_update(of=("self",))
        .order_by("pk")
    )
    for course in courses:
        if course.certificate_enabled:
            counts["skipped_certified"] += 1
            continue
        counts["courses_seen"] += 1
        changes = {}
        if not course.area:
            area = classify_area(course.title, getattr(course.subject, "name", ""))
            if not area:
                area = FALLBACK_AREA
                counts["areas_fallback_other"] += 1
            changes["area"] = area
            counts[f"area_{area}"] += 1
        if course.status == "published" and course.visibility != Course.VISIBILITY_UNIVERSITY:
            changes["visibility"] = Course.VISIBILITY_UNIVERSITY
            counts["shared"] += 1
        if not changes:
            counts["already_ok"] += 1
            continue
        old = {field: getattr(course, field) for field in changes}
        settings = dict(course.settings or {})
        previous = dict(settings.get(MARK) or {})
        for field, value in old.items():
            previous.setdefault(f"old_{field}", value)
        settings[MARK] = previous
        Course.objects.filter(pk=course.pk).update(settings=settings, **changes)
        _audit(actor, organization, course, old, changes)
        counts["courses_changed"] += 1


def undo(organization, actor, owner, counts):
    courses = Course.objects.filter(organization=organization, owner=owner, settings__has_key=MARK).select_for_update()
    for course in courses.order_by("pk"):
        settings = dict(course.settings or {})
        previous = settings.pop(MARK, None) or {}
        restore = {field: previous[f"old_{field}"] for field in ("area", "visibility") if f"old_{field}" in previous}
        old = {field: getattr(course, field) for field in restore}
        Course.objects.filter(pk=course.pk).update(settings=settings, **restore)
        _audit(actor, organization, course, old, restore, undo=True)
        counts["undone"] += 1


class Command(BaseCommand):
    help = "Sahibin sertifikatsız kurslarına sahə + «Bütün universitet» görünüşü (defolt dry-run)."

    def add_arguments(self, parser):
        parser.add_argument("--org", required=True, help="Təşkilatın slug-ı (məs. qku)")
        parser.add_argument("--actor", required=True, help="Aktiv superadmin istifadəçi adı (audit müəllifi)")
        parser.add_argument("--owner", required=True, help="Kursların sahibinin istifadəçi adı")
        parser.add_argument("--apply", action="store_true", help="Faktiki yaz (defolt: dry-run)")
        parser.add_argument("--undo", action="store_true", help="Bu əmrin dəyişdiyi sahə / görünüşü geri qaytar")

    def handle(self, *args, **options):
        counts = Counter()
        try:
            actor = _superadmin(options["actor"])
            Organization = django_apps.get_model("organizations", "Organization")
            with rls_worker_atomic(), bypass_rls():
                organization = Organization.objects.filter(slug=str(options["org"]).strip()).first()
                if organization is None:
                    raise CommandError("owner_courses_organization_unknown")
                apply_rls_request_context(user_id=actor.pk, org_id=organization.pk)
                with transaction.atomic():
                    owner = _owner(organization, str(options["owner"] or "").strip())
                    if options["undo"]:
                        undo(organization, actor, owner, counts)
                    else:
                        tidy(organization, actor, owner, counts)
                    if not options["apply"]:
                        transaction.set_rollback(True)
        except CommandError:
            raise
        except Exception as exc:  # noqa: BLE001 — prod-data-ops yalnız CommandError kodunu göstərir
            raise CommandError(failure_code(exc)) from None
        mode = ("undo_" if options["undo"] else "") + ("apply" if options["apply"] else "dry_run")
        self.stdout.write(f"{PREFIX} mode={mode}")
        defaults = ("undone",) if options["undo"] else ("courses_seen", "courses_changed")
        summary = {**dict.fromkeys(defaults, 0), **counts}
        self.stdout.write(PREFIX + " " + " ".join(f"{key}={value}" for key, value in sorted(summary.items())))
