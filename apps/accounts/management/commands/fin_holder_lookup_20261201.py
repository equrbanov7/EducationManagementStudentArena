"""``fin_holder_lookup_20261201`` — FİN-i hansı hesab daşıyır (YALNIZ OXU, MR-001036, 2026-12-01).

Hal: müəllim profil tamamlama ekranında FİN-ini yaza bilmir — «Bu FİN kod başqa hesabda qeydə alınıb»
(``services.profile_completion._fin_taken``: ``UserProfile.fin`` DƏQİQ bərabərdir, öz hesabı xaric). RİM axtarışı
təşkilat üzvlükləri ilə məhdud olduğundan daşıyıcı hesab görünmür (üzvlüksüz / başqa təşkilat / silinmiş profil).

FİN heç yerdə (workflow girişi, log, kod) açıq görünməsin deyə əmr FİN-in özünü yox, onun SHA-256-sını alır:

    sha256( normalize_fin(FİN).encode("utf-8") ).hexdigest()       # kiçik hərfli 64 hex

``core.validators.normalize_fin`` = Unicode NFKC → BÜTÜN boşluq simvolları silinir (kənar və daxili) → ``upper()``.
Profil tamamlama (``profile_completion.clean_fin``) və RİM FİN-i məhz bu formada yazır, yəni düzgün 7 simvollu FİN
üçün hash sadəcə böyük hərfli FİN-in hash-idir::

    printf '%s' '5ABC12D' | shasum -a 256        # sonda yeni sətir YOXDUR

Əmr bütün dolu ``UserProfile.fin`` sətirlərini eyni qayda ilə normallaşdırıb hash-ləyir (RLS bypass, heç nə
yazmır — tranzaksiya sonda geri qaytarılır) və YALNIZ uyğun gələnləri çap edir::

    fin_holder: user_id=… username=… is_active=… is_deleted=… access_state=… fin_shared_with=… families=…
                profile_org=… orgs=… memberships_inactive=N last_login=YYYY-MM-DD date_joined=YYYY-MM-DD same_name_as=…
    fin_holder: matches=N scanned=N compare_missing=N

FİN, ad-soyad, e-poçt çap olunmur. ``--compare-users 11598,5045`` — daşıyıcı hesab həmin id-lərlə
``shared_fin.same_person`` (ad + soyad, diakritiksiz) üzrə eynidirsə ``same_name_as``-da göstərilir.
"""

from __future__ import annotations

import hashlib
import re

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from core.rls import bypass_rls
from core.rls_pooling import rls_worker_atomic
from core.validators import normalize_fin

from ... import profile_completion as policy
from ...models import UserProfile
from ...shared_fin import same_person

PREFIX = "fin_holder:"
HASH_RE = re.compile(r"^[0-9a-f]{64}$")
IDS_RE = re.compile(r"^[0-9]{1,9}(,[0-9]{1,9}){0,9}$")
_UNSAFE = re.compile(r"[^A-Za-z0-9._-]")


def fin_sha256(value) -> str:
    """FİN-in hash-i — saxlanan/yazılan dəyərlə EYNİ normallaşdırma (``normalize_fin``)."""
    return hashlib.sha256(normalize_fin(value).encode("utf-8")).hexdigest()


def failure_code(exc: Exception) -> str:
    slug = re.sub(r"[^a-z0-9_]+", "_", f"{type(exc).__name__}_{exc}".lower()).strip("_")
    return f"fin_holder_failed_{slug}"[:120]


def _safe(text) -> str:
    return _UNSAFE.sub("_", str(text or "")) or "none"


def _day(value) -> str:
    return f"{value:%Y-%m-%d}" if value else "never"


def _flag(value) -> str:
    return "true" if value else "false"


def _ids(raw: str) -> list:
    raw = str(raw or "").replace(" ", "")
    if not raw:
        return []
    if not IDS_RE.match(raw):
        raise CommandError("fin_holder_compare_users_invalid")
    return list(dict.fromkeys(int(part) for part in raw.split(",")))


def _membership_facts(user) -> tuple[str, str, int]:
    """(families, orgs, inactive_count) — bütün təşkilatlar üzrə üzvlüklər."""
    families, orgs, inactive = set(), set(), 0
    for membership in user.memberships.select_related("role", "organization").order_by("pk"):
        if not membership.is_active:
            inactive += 1
            continue
        family = policy.role_family([membership])
        if family:
            families.add(family)
        slug = getattr(membership.organization, "slug", "")
        if slug:
            orgs.add(_safe(slug))
    return "|".join(sorted(families)) or "none", ",".join(sorted(orgs)) or "none", inactive


def holder_lines(target_hash: str, compare_ids: list) -> list:
    """Uyğun profillər üçün çap sətirləri + yekun say sətri (FİN / ad / e-poçt YOXDUR)."""
    user_model = get_user_model()
    compare = {user.pk: user for user in user_model.objects.filter(pk__in=compare_ids)}
    scanned, matched = 0, []
    rows = UserProfile.objects.exclude(fin__isnull=True).exclude(fin="").values_list("pk", "fin").order_by("pk")
    for profile_pk, fin in rows.iterator(chunk_size=2000):
        scanned += 1
        if fin_sha256(fin) == target_hash:
            matched.append(profile_pk)

    lines = []
    for profile in (
        UserProfile.objects.filter(pk__in=matched).select_related("user", "organization").order_by("user_id")
    ):
        user = profile.user
        families, orgs, inactive = _membership_facts(user)
        same = [str(pk) for pk, other in sorted(compare.items()) if pk != user.pk and same_person(user, other)]
        fields = (
            ("user_id", user.pk),
            ("username", _safe(user.username)),
            ("is_active", _flag(user.is_active)),
            ("is_deleted", _flag(profile.is_deleted)),
            ("access_state", _safe(profile.access_state)),
            ("fin_shared_with", profile.fin_shared_with_id or "none"),
            ("families", families),
            ("profile_org", _safe(getattr(profile.organization, "slug", ""))),
            ("orgs", orgs),
            ("memberships_inactive", inactive),
            ("last_login", _day(user.last_login)),
            ("date_joined", _day(user.date_joined)),
            ("same_name_as", ",".join(same) or "none"),
        )
        lines.append(f"{PREFIX} " + " ".join(f"{key}={value}" for key, value in fields))
    missing = len(set(compare_ids) - set(compare))
    lines.append(f"{PREFIX} matches={len(lines)} scanned={scanned} compare_missing={missing}")
    return lines


class Command(BaseCommand):
    help = "FİN-in sha256-sı ilə həmin FİN-i daşıyan hesab(lar)ı tapır (yalnız oxu; FİN / ad çap olunmur)."

    def add_arguments(self, parser):
        parser.add_argument(
            "--fin-sha256",
            required=True,
            help="sha256(normalize_fin(FİN)) — NFKC, boşluqsuz, BÖYÜK hərf; kiçik hərfli 64 hex",
        )
        parser.add_argument("--compare-users", default="", help="Ad müqayisəsi üçün istifadəçi id-ləri (vergüllə)")

    def handle(self, *args, **options):
        target = str(options["fin_sha256"] or "").strip().lower()
        if not HASH_RE.match(target):
            raise CommandError("fin_holder_hash_invalid")
        compare_ids = _ids(options["compare_users"])
        try:
            with rls_worker_atomic(), bypass_rls(), transaction.atomic():
                lines = holder_lines(target, compare_ids)
                transaction.set_rollback(True)  # yalnız oxu — heç nə saxlanmır
        except CommandError:
            raise
        except Exception as exc:  # noqa: BLE001 — prod-data-ops yalnız sanitizasiya olunmuş kodu göstərir
            raise CommandError(failure_code(exc)) from exc
        for line in lines:
            self.stdout.write(line)
