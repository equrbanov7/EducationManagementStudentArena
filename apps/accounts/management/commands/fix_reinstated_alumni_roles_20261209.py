"""``fix_reinstated_alumni_roles_20261209`` — bərpa olunmuş, amma rolu «Məzun / arxiv» qalmış tələbələr (2026-12-09).

Hal: bərpa əmri (``reinstatement``) girişi açırdı, amma üzvlüyün rolu ``alumni`` qalırdı — tələbə daxil olur, kabinetdə
tələbə bölmələri yox idi. Düzəliş (``services/reinstate_role.py``, ``people/movements.create_movement``) yeni əmrlər
üçündür; bu əmr ARTIQ verilmiş bərpa əmrlərinin rolunu eyni xidmətlə qaytarır.

NAMİZƏD (hamısı birlikdə): akademik qeyd aktiv + ``enrolled``; tələbənin bu təşkilatdakı SON hərəkət əmri
``reinstatement``-dir; profili (bu təşkilat və ya təşkilatsız) ``active``-dir; bu təşkilatdakı AKTİV üzvlüklərinin
HAMISI ``alumni``-dir (ən azı biri). Staff / başqa rolu olan, girişi hələ arxivdə olan və ya son əmri bərpa olmayan
hesablar TOXUNULMUR — yalnız sayılır (``skip_…``).

* DEFOLT DRY-RUN; ``--apply`` yazır; paket ``alumrole-YYYYMMDD-HHMMSS-xxxx`` audit sətrindədir (üzvlük id-ləri).
* ``--undo <paket> --apply`` — paketdə dəyişmiş və hələ ``student`` olan üzvlükləri yenidən ``alumni`` edir.
* Stdout-a YALNIZ saylar (``alumni_role: açar=dəyər …``) — tələbə adı çap olunmur.

    manage.py fix_reinstated_alumni_roles_20261209 --org qku --actor <superadmin> [--apply] [--undo <paket>]
"""

from __future__ import annotations

import re
import secrets
from collections import Counter

from django.apps import apps as django_apps
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from core.audit import log_action
from core.constants import AuditAction
from core.rls import apply_rls_request_context, bypass_rls
from core.rls_pooling import rls_worker_atomic

PREFIX = "alumni_role:"
RESOURCE = "accounts.reinstated_alumni_role_batch"
REASON = "fix_reinstated_alumni_roles_20261209"
BATCH_RE = re.compile(r"^alumrole-[0-9]{8}-[0-9]{6}-[0-9a-f]{4}$")


class _DryRunRollback(Exception):
    pass


def new_batch() -> str:
    return f"alumrole-{timezone.now():%Y%m%d-%H%M%S}-{secrets.token_hex(2)}"


def failure_code(exc, *, prefix: str = "alumni_role_failed") -> str:
    text = re.sub(r"[^a-z0-9]+", "_", f"{type(exc).__name__}_{exc}".lower()).strip("_")
    return f"{prefix}_{text}"[:120]


def _last_movements(organization, record_ids) -> dict:
    movement_model = django_apps.get_model("registrar", "StudentMovement")
    last = {}
    for movement in (
        movement_model.objects.filter(organization=organization, record_id__in=record_ids)
        .only("record_id", "kind", "created_at")
        .order_by("-created_at", "-pk")
    ):
        last.setdefault(movement.record_id, movement)
    return last


def candidates(organization, *, counts: Counter) -> list:
    """Rolu qaytarılacaq tələbələr (``User``) — hər biri bir dəfə."""
    membership_model = django_apps.get_model("organizations", "Membership")
    record_model = django_apps.get_model("registrar", "StudentAcademicRecord")
    profile_model = django_apps.get_model("accounts", "UserProfile")

    active_roles: dict = {}
    for user_id, role_name in membership_model.objects.filter(organization=organization, is_active=True).values_list(
        "user_id", "role__name"
    ):
        active_roles.setdefault(user_id, set()).add(role_name)
    alumni_only = {user_id for user_id, names in active_roles.items() if names == {"alumni"}}
    counts["alumni_only_accounts"] = len(alumni_only)

    records = list(
        record_model.objects.filter(
            organization=organization, status="enrolled", is_active=True, student_id__in=list(alumni_only)
        )
        .select_related("student")
        .order_by("pk")
    )
    last = _last_movements(organization, [record.pk for record in records])
    active_access = set(
        profile_model.objects.filter(user_id__in=[record.student_id for record in records])
        .filter(Q(organization=organization) | Q(organization__isnull=True))
        .filter(access_state=profile_model.AccessState.ACTIVE)
        .values_list("user_id", flat=True)
    )

    latest_by_student: dict = {}
    for record in records:
        movement = last.get(record.pk)
        current = latest_by_student.get(record.student_id)
        if current is None or (
            movement is not None and (current[1] is None or movement.created_at > current[1].created_at)
        ):
            latest_by_student[record.student_id] = (record, movement)

    chosen = []
    for student_id, (record, movement) in sorted(latest_by_student.items()):
        counts["alumni_enrolled"] += 1
        if movement is None or movement.kind != "reinstatement":
            counts["skip_no_reinstatement_order"] += 1
            continue
        if student_id not in active_access:
            counts["skip_access_archived"] += 1
            continue
        counts["candidates"] += 1
        chosen.append(record.student)
    return chosen


def switch(organization, *, actor, done: list) -> Counter:
    from apps.accounts.services.reinstate_role import SWITCHED, restore_student_role

    counts = Counter(switched=0)
    for user in candidates(organization, counts=counts):
        try:
            with transaction.atomic():
                result = restore_student_role(user=user, organization=organization, actor=actor, reason=REASON)
        except Exception as exc:  # noqa: BLE001 — bir hesabın rəddi paketi dayandırmır
            counts[re.sub(r"[0-9]", "", failure_code(exc, prefix="failed"))] += 1
            continue
        if result.code == SWITCHED:
            counts["switched"] += 1
            done.append({"user": str(user.pk), "alumni": result.alumni_id, "target": result.target_id})
        else:
            counts[f"skip_{result.code}"] += 1
    return counts


def undo(organization, batch: str) -> Counter:
    audit_model = django_apps.get_model("audit", "AuditLog")
    membership_model = django_apps.get_model("organizations", "Membership")
    role_model = django_apps.get_model("organizations", "Role")
    entry = audit_model.objects.filter(resource_type=RESOURCE, resource_id=batch).order_by("-pk").first()
    if entry is None:
        raise CommandError("batch_not_found")
    alumni_role = role_model.objects.filter(organization=organization, name="alumni").first()
    if alumni_role is None:
        raise CommandError("alumni_role_missing")
    from apps.accounts.services.role_catalog import sync_profile_primary_role

    user_model = get_user_model()
    counts = Counter(reverted=0)
    for item in (entry.new_values or {}).get("memberships", []):
        target = membership_model.objects.filter(
            pk=item.get("target"), organization=organization, role__name="student"
        ).first()
        if target is None:
            counts["skip_not_student"] += 1
            continue
        if item.get("alumni") and item.get("alumni") != item.get("target"):
            # Söndürülmüş student sətri açılmışdı — onu yenidən söndür, alumni sətrini aç.
            alumni = membership_model.objects.filter(pk=item["alumni"], organization=organization).first()
            primary = target.is_primary
            target.is_active, target.is_primary = False, False
            target.save(update_fields=["is_active", "is_primary", "updated_at"])
            if alumni is not None:
                alumni.is_active, alumni.is_primary = True, alumni.is_primary or primary
                alumni.save(update_fields=["is_active", "is_primary", "updated_at"])
        else:
            target.role = alumni_role
            target.save(update_fields=["role", "updated_at"])
        counts["reverted"] += 1
        user = user_model.objects.filter(pk=item.get("user")).first()
        if user is not None:
            sync_profile_primary_role(user, organization)
    return counts


class Command(BaseCommand):
    help = "Bərpa olunmuş, rolu «Məzun / arxiv» qalmış tələbələrin rolunu «Tələbə» edir — dry-run defolt."

    def add_arguments(self, parser):
        parser.add_argument("--org", default="qku")
        parser.add_argument("--actor", required=True, help="Aktiv superadmin istifadəçi adı (audit müəllifi)")
        parser.add_argument("--apply", action="store_true")
        parser.add_argument("--undo", default="")

    def handle(self, *args, **options):
        organization = (
            django_apps.get_model("organizations", "Organization").objects.filter(slug=options["org"]).first()
        )
        if organization is None:
            raise CommandError("organization_not_found")
        actor = get_user_model().objects.filter(username=options["actor"], is_active=True).first()
        if actor is None or not actor.is_superuser:
            raise CommandError("actor_must_be_active_superuser")
        undo_batch = (options["undo"] or "").strip()
        if undo_batch and not BATCH_RE.match(undo_batch):
            raise CommandError("bad_batch")
        batch = new_batch()
        counts, done = Counter(), []
        try:
            with transaction.atomic(), rls_worker_atomic(), bypass_rls():
                apply_rls_request_context(user_id=actor.pk, org_id=organization.pk, bypass=True)
                if undo_batch:
                    counts = undo(organization, undo_batch)
                else:
                    counts = switch(organization, actor=actor, done=done)
                    if done:
                        log_action(
                            AuditAction.UPDATE,
                            user=actor,
                            organization=organization,
                            new_values={"memberships": done},
                            reason=f"{REASON} {batch}",
                            resource_type=RESOURCE,
                            resource_id=batch,
                            resource_repr=batch,
                        )
                if not options["apply"]:
                    raise _DryRunRollback()
        except _DryRunRollback:
            pass
        except CommandError:
            raise
        except Exception as exc:  # noqa: BLE001 — prod-data-ops yalnız kodu göstərir
            raise CommandError(failure_code(exc)) from exc
        mode = "apply" if options["apply"] else "dry_run"
        shown = " ".join(f"{key}={value}" for key, value in sorted(counts.items()))
        self.stdout.write(f"{PREFIX} mode={mode} {shown}")
        if options["apply"] and not undo_batch and done:
            self.stdout.write(f"{PREFIX} batch={batch}")
