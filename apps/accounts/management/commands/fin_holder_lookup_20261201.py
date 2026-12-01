"""``fin_holder_lookup_20261201`` — istifadəçinin eyni adlı DİGƏR hesabları (YALNIZ OXU, MR-001036, 2026-12-01).

Hal: müəllim profil tamamlama ekranında FİN-ini yaza bilmir — «Bu FİN kod başqa hesabda qeydə alınıb»
(``services.profile_completion._fin_taken``: ``UserProfile.fin`` DƏQİQ bərabərdir, öz hesabı xaric). RİM axtarışı
təşkilat üzvlükləri ilə məhdud olduğundan daşıyıcı hesab görünmür (üzvlüksüz / başqa təşkilat / silinmiş profil).

Repo açıqdır — workflow girişi və job logu hamıya görünür. Ona görə əmr FİN-i (və ya onun hash-ini) qəbul ETMİR:
giriş yalnız hədəf istifadəçinin id-sidir (``--for-user``). Əmr BÜTÜN istifadəçiləri (üzvlük / təşkilat / silinmə
vəziyyətindən asılı olmayaraq, RLS bypass) ad + soyad üzrə DÖZÜMLÜ müqayisə ilə yoxlayır və eyni adlı digər
hesabları çap edir:

* müqayisə açarı = ``core.person_names.name_key`` (HTML varlıqları, böyük/kiçik, İ/ı, diakritika: ö→o, ü→u, ğ→g,
  ş→s, ç→c) + ``ə→e`` (həmçinin ``ə→a`` variantı — ``shared_fin.same_person`` qaydası, «Mənsurə» = «Mansura»);
  həm ad, həm soyad dolu və uyğun olmalıdır;
* hər namizəd üçün YALNIZ id və vəziyyət çap olunur — istifadəçi adı, ad-soyad, e-poçt, FİN YOX::

    fin_holder: user_id=… has_fin=true|false fin_equal_to_target=true|false|na is_active=… is_deleted=…
                access_state=… fin_shared_with=… families=… profile_org=… orgs=<slug-lar> last_login=… date_joined=…
    fin_holder: target_has_fin=true|false candidates=N

``fin_equal_to_target`` namizədin FİN-ini hədəfin FİN-i ilə (``normalize_fin`` sonrası) yalnız hədəfin FİN-i varsa
müqayisə edir, əks halda ``na``. Heç nə yazılmır — tranzaksiya sonda geri qaytarılır.
"""

from __future__ import annotations

import re

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from core.person_names import name_key
from core.rls import bypass_rls
from core.rls_pooling import rls_worker_atomic
from core.validators import normalize_fin

from ... import profile_completion as policy
from ...models import UserProfile

PREFIX = "fin_holder:"
ID_RE = re.compile(r"^[0-9]{1,9}$")
_UNSAFE = re.compile(r"[^a-z0-9_-]")


def failure_code(exc: Exception) -> str:
    slug = re.sub(r"[^a-z0-9_]+", "_", f"{type(exc).__name__}_{exc}".lower()).strip("_")
    return f"fin_holder_failed_{slug}"[:120]


def tolerant_keys(text) -> frozenset:
    """Ad hissəsinin dözümlü açarları: ``name_key`` + ``ə→e`` (və ``ə→a``) — «Mənsurə» = «Mensure» = «Mansura»."""
    base = name_key(text)
    return frozenset({base.replace("ə", "e"), base.replace("ə", "a")}) - {""}


def tolerant_same_person(first_a, last_a, first_b, last_b) -> bool:
    return bool(tolerant_keys(first_a) & tolerant_keys(first_b)) and bool(tolerant_keys(last_a) & tolerant_keys(last_b))


def _slug(text) -> str:
    return _UNSAFE.sub("_", str(text or "").lower()) or "none"


def _day(value) -> str:
    return f"{value:%Y-%m-%d}" if value else "never"


def _flag(value) -> str:
    return "true" if value else "false"


def _membership_facts(user) -> tuple[str, str]:
    """(families, orgs) — bütün təşkilatlar üzrə AKTİV üzvlüklər."""
    families, orgs = set(), set()
    for membership in user.memberships.filter(is_active=True).select_related("role", "organization"):
        family = policy.role_family([membership])
        if family:
            families.add(family)
        slug = getattr(membership.organization, "slug", "")
        if slug:
            orgs.add(_slug(slug))
    return "|".join(sorted(families)) or "none", ",".join(sorted(orgs)) or "none"


def candidate_lines(target_id: int) -> list:
    """Hədəfin eyni adlı digər hesabları üçün çap sətirləri + yekun sətir (ad / istifadəçi adı / FİN YOXDUR)."""
    user_model = get_user_model()
    target = user_model.objects.filter(pk=target_id).first()
    if target is None:
        raise CommandError("fin_holder_target_unknown")
    if not (tolerant_keys(target.first_name) and tolerant_keys(target.last_name)):
        raise CommandError("fin_holder_target_name_empty")
    target_profile = UserProfile.objects.filter(user_id=target.pk).first()
    target_fin = normalize_fin(getattr(target_profile, "fin", "") or "")

    matched = [
        pk
        for pk, first, last in user_model.objects.exclude(pk=target.pk)
        .values_list("pk", "first_name", "last_name")
        .order_by("pk")
        .iterator(chunk_size=2000)
        if tolerant_same_person(target.first_name, target.last_name, first, last)
    ]
    profiles = {
        profile.user_id: profile
        for profile in UserProfile.objects.filter(user_id__in=matched).select_related("organization")
    }
    lines = []
    for user in user_model.objects.filter(pk__in=matched).order_by("pk"):
        profile = profiles.get(user.pk)
        fin = normalize_fin(getattr(profile, "fin", "") or "")
        families, orgs = _membership_facts(user)
        fields = (
            ("user_id", user.pk),
            ("has_fin", _flag(fin)),
            ("fin_equal_to_target", _flag(fin == target_fin) if target_fin else "na"),
            ("is_active", _flag(user.is_active)),
            ("is_deleted", _flag(getattr(profile, "is_deleted", False))),
            ("access_state", _slug(getattr(profile, "access_state", "") or "no_profile")),
            ("fin_shared_with", getattr(profile, "fin_shared_with_id", None) or "none"),
            ("families", families),
            ("profile_org", _slug(getattr(getattr(profile, "organization", None), "slug", ""))),
            ("orgs", orgs),
            ("last_login", _day(user.last_login)),
            ("date_joined", _day(user.date_joined)),
        )
        lines.append(f"{PREFIX} " + " ".join(f"{key}={value}" for key, value in fields))
    lines.append(f"{PREFIX} target_has_fin={_flag(target_fin)} candidates={len(lines)}")
    return lines


class Command(BaseCommand):
    help = (
        "İstifadəçinin eyni adlı digər hesabları + FİN uyğunluğu (yalnız oxu; ad / istifadəçi adı / FİN çap olunmur)."
    )

    def add_arguments(self, parser):
        parser.add_argument("--for-user", required=True, help="Hədəf istifadəçinin id-si (məs. 11598)")

    def handle(self, *args, **options):
        raw = str(options["for_user"] or "").strip()
        if not ID_RE.match(raw):
            raise CommandError("fin_holder_for_user_invalid")
        try:
            with rls_worker_atomic(), bypass_rls(), transaction.atomic():
                lines = candidate_lines(int(raw))
                transaction.set_rollback(True)  # yalnız oxu — heç nə saxlanmır
        except CommandError:
            raise
        except Exception as exc:  # noqa: BLE001 — prod-data-ops yalnız sanitizasiya olunmuş kodu göstərir
            raise CommandError(failure_code(exc)) from exc
        for line in lines:
            self.stdout.write(line)
