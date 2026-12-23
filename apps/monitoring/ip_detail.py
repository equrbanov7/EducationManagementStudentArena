"""«IP blokları» — bir ünvanın izahı (sahib 2026-12-16): «IP-nin üzərinə klik edəndə oradan hansı hesab daxil
olubsa, uzlaşdırıb tapmaq mümkün olsun».

Üç mənbə birləşir, hamısı son ``WINDOW_DAYS`` gün üçün:

* ``accounts`` — həmin ünvandan UĞURLA daxil olan hesablar (``AuditLog(action=login)``, hesab üzrə qruplaşdırılıb);
  ``hidden`` — əhatədən kənar (məs. superadmin, deaktiv üzv) hesabların yalnız sayı;
* ``attempts`` — uğursuz cəhdlərdə yazılan adlar (``SecurityEvent.username_hint``), real hesaba uyğunlaşdırılıb:
  ``matched`` — belə hesab var, ``signed_in`` — həmin hesab bu ünvandan sonradan daxil də ola bilib;
* ``events`` — təhlükəsizlik hadisələri növ üzrə.

Əhatə ``security_ip.successful_logins`` ilə eynidir: RİM rəhbəri yalnız öz təşkilatının aktiv üzvlərini və
təşkilatsız hadisələri görür; uyğunlaşdırma da yalnız həmin üzvlər arasındadır. Superadmin platforma görünüşündədir.
"""

from __future__ import annotations

from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db.models import Count, Max, Min, Q, Sum
from django.db.models.functions import Coalesce, Lower
from django.utils import timezone

from core.constants import AuditAction
from core.staff_position import visible_role_label

from .models import SecurityEvent, SecurityEventType
from .security_ip import IpFilter

WINDOW_DAYS = 90
ACCOUNT_LIMIT = 100
ATTEMPT_LIMIT = 50
_FAILED_TYPES = ("login_failed", "superadmin_login_failed", "account_targeted", "decoy_login")


def _full_name(first: str | None, last: str | None) -> str:
    return f"{first or ''} {last or ''}".strip()


def _members(scope):
    """Öz təşkilatının aktiv üzvləri; platforma görünüşündə ``None`` (filtr yoxdur)."""
    if scope.platform:
        return None
    from apps.organizations.models import Membership

    return Membership.objects.filter(organization_id=scope.organization_id, is_active=True).values("user_id")


def _roles(user_ids, scope) -> dict[int, str]:
    from apps.organizations.models import Membership

    rows = Membership.objects.filter(user_id__in=user_ids, is_active=True)
    if not scope.platform:
        rows = rows.filter(organization_id=scope.organization_id)
    labels: dict[int, str] = {}
    rows = rows.order_by("-is_primary", "-role__level").values_list("user_id", "role__name", "role__display_name")
    for user_id, name, label in rows:
        labels.setdefault(user_id, visible_role_label(name, label))
    return labels


def _accounts(scope, ip_filter: IpFilter, since, members) -> dict:
    from apps.audit.models import AuditLog

    logins = AuditLog.objects.filter(
        ip_filter.q(), action=AuditAction.LOGIN, created_at__gte=since, user_id__isnull=False
    )
    hidden = 0
    if members is not None:
        # Adlar göstərilmir, amma «heç kim girməyib» təəssüratı da yaranmasın — yalnız say.
        hidden = logins.exclude(user_id__in=members).aggregate(n=Count("user_id", distinct=True))["n"] or 0
        logins = logins.filter(user_id__in=members)
    totals = logins.aggregate(total=Count("id"), accounts=Count("user_id", distinct=True))
    rows = list(
        logins.values("user_id", "user__username", "user__first_name", "user__last_name", "user__is_active")
        .annotate(count=Count("id"), first_seen=Min("created_at"), last_seen=Max("created_at"))
        .order_by("-last_seen", "user__username")[:ACCOUNT_LIMIT]
    )
    roles = _roles([row["user_id"] for row in rows], scope)
    return {
        "total": int(totals["accounts"] or 0),
        "logins": int(totals["total"] or 0),
        "hidden": hidden,
        "items": [
            {
                "username": row["user__username"],
                "full_name": _full_name(row["user__first_name"], row["user__last_name"]),
                "role": roles.get(row["user_id"], ""),
                "active": bool(row["user__is_active"]),
                "count": row["count"],
                "first_seen": row["first_seen"].isoformat(),
                "last_seen": row["last_seen"].isoformat(),
            }
            for row in rows
        ],
    }


def _matches(names, members) -> dict[str, dict]:
    """Yazılan ad (istifadəçi adı və ya e-poçt, kiçik hərflə) → hesab."""
    if not names:
        return {}
    users = get_user_model().objects.annotate(login_l=Lower("username"), email_l=Lower("email"))
    users = users.filter(Q(login_l__in=names) | Q(email_l__in=names))
    if members is not None:
        users = users.filter(pk__in=members)
    found: dict[str, dict] = {}
    for user in users.only("username", "first_name", "last_name", "email"):
        info = {
            "id": user.pk,
            "username": user.username,
            "full_name": _full_name(user.first_name, user.last_name),
        }
        # İstifadəçi adı e-poçtdan üstündür: eyni mətn iki hesaba düşsə giriş də adı seçir.
        found[user.login_l] = info
        if user.email_l:
            found.setdefault(user.email_l, info)
    return found


def _attempts(scope, ip_filter: IpFilter, since, members, events) -> dict:
    from apps.audit.models import AuditLog

    failed = events.filter(event_type__in=_FAILED_TYPES).exclude(username_hint="")
    rows = list(
        failed.annotate(name=Lower("username_hint"))
        .values("name")
        .annotate(tries=Coalesce(Sum("count", filter=Q(event_type="login_failed")), 0), last_seen=Max("last_seen_at"))
        .order_by("-tries", "-last_seen")[: ATTEMPT_LIMIT + 1]
    )
    shown = rows[:ATTEMPT_LIMIT]
    found = _matches([row["name"] for row in shown], members)
    signed_in = set(
        AuditLog.objects.filter(
            ip_filter.q(),
            action=AuditAction.LOGIN,
            created_at__gte=since,
            user_id__in={info["id"] for info in found.values()},
        ).values_list("user_id", flat=True)
        if found
        else ()
    )
    items = []
    for row in shown:
        info = found.get(row["name"])
        items.append(
            {
                "typed": row["name"],
                "matched": info is not None,
                "username": info["username"] if info else "",
                "full_name": info["full_name"] if info else "",
                "signed_in": bool(info and info["id"] in signed_in),
                "tries": int(row["tries"] or 0),
                "last_seen": row["last_seen"].isoformat(),
            }
        )
    return {"items": items, "truncated": len(rows) > ATTEMPT_LIMIT}


def ip_detail(scope, ip_filter: IpFilter, *, now=None, since=None) -> dict:
    """Modalın tam məzmunu (``since`` verilibsə — yalnız o vaxtdan bəri). ``scope`` platforma deyilsə və təşkilat məlum deyilsə — boş nəticə (fail-closed)."""
    empty = {
        "days": WINDOW_DAYS,
        "accounts": {"total": 0, "logins": 0, "hidden": 0, "items": []},
        "attempts": {"items": [], "truncated": False},
        "events": [],
    }
    if not scope.platform and not scope.organization_id:
        return empty
    since = since or (now or timezone.now()) - timedelta(days=WINDOW_DAYS)
    members = _members(scope)
    events = SecurityEvent.objects.filter(ip_filter.q(), last_seen_at__gte=since)
    if not scope.platform:
        events = events.filter(Q(organization_id__isnull=True) | Q(organization_id=scope.organization_id))
    labels = dict(SecurityEventType.choices)
    kinds = (
        events.order_by()
        .values("event_type")
        .annotate(hits=Sum("count"), last_seen=Max("last_seen_at"))
        .order_by("-hits", "event_type")
    )
    return {
        "days": WINDOW_DAYS,
        "accounts": _accounts(scope, ip_filter, since, members),
        "attempts": _attempts(scope, ip_filter, since, members, events.order_by()),
        "events": [
            {
                "type": str(labels.get(row["event_type"], row["event_type"])),
                "hits": int(row["hits"] or 0),
                "last_seen": row["last_seen"].isoformat(),
            }
            for row in kinds
        ],
    }
