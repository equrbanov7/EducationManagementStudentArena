"""Bizim test üçün yaratdığımız hesabların arxivi (sahib 2026-12-22) — TƏK MƏNBƏ.

Sahib: «test üçün yaratdığımız bütün profilləri arxivlə, testuser1, testuser2 və testteacher-dən başqa; giriş edə
bilməsinlər. Sonra siləcəyik».

TAPMA QAYDASI (DƏQİQ — real şəxs düşə bilməz):

* dörd quiz dəsti — ad dəstin siyahısındadır VƏ e-poçt dəstin işarə domenidir (``quiz_test_accounts*``
  ``is_quiz_test_account``): ``testuser1..30`` (TestQrup), ``testuseraz1..20`` (testqrupaz), ``testuserw1..25``
  (testqrupw), ``testuseru1..30`` (testqrupu);
* QA hesabları — ``retire_qa_accounts`` ilə EYNİ qayda: ad ``qa.`` ilə başlayır VƏ (e-poçt ``@qa.local`` VƏ YA ad
  ``scripts/qa_live/accounts.py`` siyahısındadır).

``KEEP_USERNAMES`` (testuser1, testuser2, testteacher) HEÇ VAXT toxunulmur — hər hansı qaydaya düşsələr belə.
Boş (loose) nümunələr («test», «demo», ``.invalid`` …) YALNIZ hesabatdadır («şübhəli, toxunulmadı»), arxivə düşmür.

ARXİV = mövcud «Hesabı dayandır» (``account_deletion.block_account``): ``is_active=False`` + profilin blok izləri
(səbəb «Digər», müraciət RİM). Data silinmir; ``EmailOrUsernameBackend`` (parol girişi), sessiya bərpası
(``get_user``), imtahan PIN girişi hamısı ``is_active``-ə baxır; açıq sessiyalar da bitirilir. ``access_state=
archived`` QƏSDƏN qoyulmur — ``archived → active`` keçidi DB trigger-i ilə rəsmi bərpa sübutu tələb edir (geri
qaytarmaq olmazdı). Geri qaytarma: paket audit sətrindəki əvvəlki blok sahələri ilə ``unblock_account``.
"""

from __future__ import annotations

import re
import secrets
from collections import Counter
from dataclasses import dataclass, field
from datetime import datetime

from django.apps import apps as django_apps
from django.contrib.auth import get_user_model
from django.db.models import Q
from django.utils import timezone

from apps.accounts import quiz_test_accounts, quiz_test_accounts_az, quiz_test_accounts_u, quiz_test_accounts_w
from core.audit import log_action
from core.constants import AuditAction

from . import account_block_reasons as block_reasons
from .account_deletion import AccountDeletionError, block_account, unblock_account

KEEP_USERNAMES = ("testuser1", "testuser2", "testteacher")
QUIZ_SETS = (
    ("quiz_20261120", quiz_test_accounts),
    ("quiz_az_20261203", quiz_test_accounts_az),
    ("quiz_w_20261212", quiz_test_accounts_w),
    ("quiz_u_20261212", quiz_test_accounts_u),
)
QA_SET = "qa_accounts"
QA_USERNAME_RE = r"^qa\."
QA_EMAIL_SUFFIX = "@qa.local"
SET_KEYS = (*(key for key, _spec in QUIZ_SETS), QA_SET)

RESOURCE = "accounts.test_account_archive_batch"
RESOURCE_UNDO = f"{RESOURCE}_undo"
BATCH_RE = re.compile(r"^testarch-\d{8}-\d{6}-[0-9a-f]{4}$")
REASON_DETAIL = "Test hesabı — arxivləndi (sahib 2026-12-22)"
UNDO_REASON = "Test hesabı arxivdən qaytarıldı (archive_test_accounts_20261222 --undo)"
CONTACT_CODE = "rim"
SUSPICIOUS_LIMIT = 200
#: Profilin blok sahələri — undo əvvəlki dəyərləri DƏQİQ qaytarır.
SNAPSHOT_FIELDS = ("block_reason", "block_reason_code", "block_contact_code", "block_contact_note")


class ArchiveError(Exception):
    """Kodlu rədd (``CommandError``-a çevrilir)."""


def new_batch() -> str:
    return f"testarch-{timezone.now():%Y%m%d-%H%M%S}-{secrets.token_hex(2)}"


def block_reason_for(batch: str) -> str:
    return f"{block_reasons.audit_text('other', '', REASON_DETAIL)} [{batch}]"


def is_kept(username: str) -> bool:
    return str(username or "").strip().lower() in KEEP_USERNAMES


def known_qa_usernames() -> set[str]:
    from apps.accounts.management.commands.retire_qa_accounts import known_qa_usernames as known

    return known()


@dataclass
class Plan:
    archive: list = field(default_factory=list)  # [(set_key, user)]
    already_blocked: list = field(default_factory=list)  # [(set_key, user)]
    kept: list = field(default_factory=list)  # [(username, user | None)]
    suspicious: list = field(default_factory=list)  # [user]
    suspicious_total: int = 0
    per_set: dict = field(default_factory=dict)  # set_key → Counter


def _quiz_members(user_model, spec) -> list:
    users = user_model.objects.filter(username__in=spec.USERNAMES).select_related("profile").order_by("pk")
    return [user for user in users if spec.is_quiz_test_account(user)]


def _qa_members(user_model) -> list:
    rule = Q(email__iendswith=QA_EMAIL_SUFFIX)
    known = known_qa_usernames()
    if known:
        rule |= Q(username__in=known)
    return list(user_model.objects.filter(username__regex=QA_USERNAME_RE).filter(rule).select_related("profile"))


def precise_members() -> list:
    """``[(set_key, user)]`` — dəqiq qaydaya düşən bütün hesablar (saxlanılanlar DAXİL, ayrıca süzülür)."""
    user_model = get_user_model()
    rows = [(key, user) for key, spec in QUIZ_SETS for user in _quiz_members(user_model, spec)]
    seen = {user.pk for _key, user in rows}
    rows += [(QA_SET, user) for user in _qa_members(user_model) if user.pk not in seen]
    return sorted(rows, key=lambda row: (SET_KEYS.index(row[0]), row[1].username))


def _loose_q() -> Q:
    """Yalnız hesabat üçün geniş nümunə — heç vaxt arxiv qaydası deyil."""
    rule = Q()
    for token in ("test", "demo", "probe", "smoke", "e2e"):
        rule |= Q(username__icontains=token)
    rule |= Q(username__istartswith="qa.") | Q(email__icontains="test") | Q(email__icontains="demo")
    rule |= Q(email__iendswith=".local") | (
        Q(email__iendswith=".invalid") & ~Q(email__iendswith="@placeholder.invalid")
    )
    return rule


def build_plan() -> Plan:
    plan = Plan(per_set={key: Counter(found=0, archive=0, already_blocked=0, kept=0) for key in SET_KEYS})
    touched = set()
    for key, user in precise_members():
        counts = plan.per_set[key]
        counts["found"] += 1
        touched.add(user.pk)
        if is_kept(user.username):
            counts["kept"] += 1
        elif user.is_active:
            counts["archive"] += 1
            plan.archive.append((key, user))
        else:
            counts["already_blocked"] += 1
            plan.already_blocked.append((key, user))
    user_model = get_user_model()
    for username in KEEP_USERNAMES:
        user = user_model.objects.filter(username__iexact=username).select_related("profile").first()
        plan.kept.append((username, user))
        if user is not None:
            touched.add(user.pk)
    loose = user_model.objects.filter(_loose_q()).exclude(pk__in=touched).order_by("username")
    plan.suspicious_total = loose.count()
    plan.suspicious = list(loose[:SUSPICIOUS_LIMIT])
    leaked = sorted(user.username for _key, user in plan.archive if is_kept(user.username))
    if leaked:  # pragma: no cover — müdafiə: yuxarıdakı süzgəc buna imkan vermir
        raise ArchiveError("kept_account_in_archive_set")
    return plan


def _snapshot(user) -> dict:
    profile = getattr(user, "profile", None)
    if profile is None:
        return {}
    data = {name: str(getattr(profile, name, "") or "") for name in SNAPSHOT_FIELDS}
    data["blocked_at"] = profile.blocked_at.isoformat() if profile.blocked_at else ""
    data["blocked_by_id"] = profile.blocked_by_id
    return data


def archive_accounts(plan: Plan, *, organization, actor, batch) -> tuple[Counter, list]:
    """Plandakı hesabları «Hesabı dayandır» ilə bloklayır + paket audit sətri. ``(saylar, bloklanan id-lər)``."""
    counts = Counter(archived=0)
    reason = block_reason_for(batch)
    entries, archived_ids = [], []
    for key, user in plan.archive:
        if is_kept(user.username):  # müdafiə: saxlanılan heç vaxt bloklanmır
            raise ArchiveError("kept_account_in_archive_set")
        before = _snapshot(user)
        try:
            block_account(
                user,
                actor=actor,
                reason=reason,
                reason_code="other",
                contact_code=CONTACT_CODE,
                organization=organization,
            )
        except AccountDeletionError:
            counts["skipped_last_org_admin"] += 1
            continue
        counts["archived"] += 1
        archived_ids.append(user.pk)
        entries.append({"id": user.pk, "username": user.username, "set": key, "before": before})
    log_action(
        AuditAction.UPDATE,
        user=actor,
        organization=organization,
        new_values={"users": entries, "kept": list(KEEP_USERNAMES)},
        reason=f"{REASON_DETAIL} [{batch}]",
        resource_type=RESOURCE,
        resource_id=batch,
        resource_repr=batch,
    )
    return counts, archived_ids


def end_sessions(user_ids) -> int:
    """Hesabların açıq sessiyalarını bitirir (``security_shield revoke-sessions`` ilə eyni üsul, bir keçid)."""
    from django.conf import settings
    from django.contrib.sessions.models import Session
    from django.utils.module_loading import import_string

    wanted = {str(pk) for pk in user_ids}
    if not wanted:
        return 0
    store_class = import_string(settings.SESSION_ENGINE + ".SessionStore")
    ended = 0
    for session in Session.objects.filter(expire_date__gt=timezone.now()).iterator(chunk_size=2000):
        if str(session.get_decoded().get("_auth_user_id")) in wanted:
            store_class(session_key=session.session_key).delete()
            ended += 1
    return ended


# ── geri qaytarma ───────────────────────────────────────────────────────────
def _audit_model():
    return django_apps.get_model("audit", "AuditLog")


def undone_batches() -> set[str]:
    return set(_audit_model().objects.filter(resource_type=RESOURCE_UNDO).values_list("resource_id", flat=True))


def resolve_undo_batch(batch: str = "") -> tuple[str, list]:
    """``(paket, istifadəçi sətirləri)`` — boşdursa hələ geri qaytarılmamış ƏN SON paket."""
    rows = _audit_model().objects.filter(resource_type=RESOURCE).order_by("-created_at")
    done = undone_batches()
    if batch:
        if not BATCH_RE.match(batch):
            raise ArchiveError("batch_format_invalid")
        if batch in done:
            raise ArchiveError("batch_already_undone")
        row = rows.filter(resource_id=batch).first()
    else:
        row = next((item for item in rows if item.resource_id not in done), None)
    if row is None:
        raise ArchiveError("batch_not_found")
    return row.resource_id, list((row.new_values or {}).get("users", []))


def _restore_snapshot(user, before: dict) -> None:
    """``unblock_account`` blok izlərini təmizləyir; arxivdən ƏVVƏL nə vardısa (adətən boş) geri yazılır."""
    profile = getattr(user, "profile", None)
    if profile is None or not before or not any(before.get(name) for name in (*SNAPSHOT_FIELDS, "blocked_at")):
        return
    for name in SNAPSHOT_FIELDS:
        setattr(profile, name, before.get(name, ""))
    stamp = before.get("blocked_at") or ""
    profile.blocked_at = datetime.fromisoformat(stamp) if stamp else None
    profile.blocked_by_id = before.get("blocked_by_id")
    profile.save(update_fields=[*SNAPSHOT_FIELDS, "blocked_at", "blocked_by", "updated_at"])


def undo_plan(batch: str, entries: list) -> tuple[list, Counter]:
    """``([(entry, user)] bərpa olunacaq, saylar)`` — başqası tərəfindən açılmış / yenidən bloklanmış toxunulmur."""
    user_model = get_user_model()
    marker = f"[{batch}]"
    restore, counts = [], Counter(restore=0)
    for entry in entries:
        user = user_model.objects.filter(pk=entry.get("id")).select_related("profile").first()
        if user is None:
            counts["skipped_missing"] += 1
        elif user.is_active:
            counts["skipped_already_active"] += 1
        elif not str(getattr(getattr(user, "profile", None), "block_reason", "") or "").endswith(marker):
            counts["skipped_blocked_by_other"] += 1
        else:
            counts["restore"] += 1
            restore.append((entry, user))
    return restore, counts


def undo_accounts(batch: str, restore: list, *, organization, actor) -> Counter:
    counts = Counter(restored=0)
    restored_ids = []
    for entry, user in restore:
        try:
            unblock_account(user, actor=actor, reason=UNDO_REASON, organization=organization)
        except AccountDeletionError:
            counts["skipped_login_blocked_state"] += 1
            continue
        _restore_snapshot(user, entry.get("before") or {})
        counts["restored"] += 1
        restored_ids.append(user.pk)
    log_action(
        AuditAction.UPDATE,
        user=actor,
        organization=organization,
        new_values={"users": restored_ids, "undo": True},
        reason=f"{UNDO_REASON} [{batch}]",
        resource_type=RESOURCE_UNDO,
        resource_id=batch,
        resource_repr=batch,
    )
    return counts


__all__ = [
    "BATCH_RE",
    "KEEP_USERNAMES",
    "QUIZ_SETS",
    "RESOURCE",
    "RESOURCE_UNDO",
    "SET_KEYS",
    "ArchiveError",
    "Plan",
    "archive_accounts",
    "block_reason_for",
    "build_plan",
    "end_sessions",
    "is_kept",
    "new_batch",
    "precise_members",
    "resolve_undo_batch",
    "undo_accounts",
    "undo_plan",
]
