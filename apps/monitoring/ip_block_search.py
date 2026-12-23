"""«IP blokları» — filtrlər və «Riskli hesablar» (sahib 2026-12-22).

Sahib: «blokların arasında, xüsusən riskli hesablar arasında axtarmaq lazımdır — ada / istifadəçi adına, qrupa
görə, və riskli hesablar görünüşü». Hər şey serverdədir, səhifələnir (``core.count_page`` + ``EMSPager``).

BLOK HESABA NECƏ BAĞLANIR — ``shield/repeat_block.py`` ilə eyni qayda: ünvandan pəncərə ərzində YALNIZ BİR hesab
uğurla daxil olubsa (``AuditLog(action=login)``) blok o hesabındır; ortaq ünvan (2+ hesab), heç kimin daxil
olmadığı (anonim) ünvan, universitet şəbəkəsi / allowlist / özəl ünvanlar (``blocklist.is_exempt``) və «İcazəli
IP-lər» heç kimə bağlanmır. Giriş pəncərəsi = seçilmiş dövr, amma xəbərdarlıq pəncərəsindən (defolt 7 gün) qısa deyil — «24 saat»
seçiləndə də dünən axşam daxil olmuş hesab tanınsın. Bütün ünvanlar BİR toplu sorğu ilə bağlanır.

ƏHATƏ: RİM rəhbəri yalnız öz təşkilatının aktiv üzvlərinin adlarını görür (``ip_detail`` ilə eyni); başqa hesaba
bağlı ünvan sətri görünür, amma şəxssiz. Superadmin — platforma görünüşü.

Filtrlər: ``q`` (IP, ad / istifadəçi adı — ``core.search_text``, səbəb mətni), ``group`` (akademik qrup —
bağlı tələbənin qrupu), ``period`` (24h / 7d / 30d), ``kind`` (all / manual / auto), ``warned`` (yalnız
xəbərdarlıq almış hesablar). «Riskli hesablar» yalnız avtomatik blokları sayır; ``kind`` ona təsir etmir.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db.models import Count, Max, Min, Q, Sum
from django.utils import timezone

from core.constants import AuditAction
from core.count_page import count_page
from core.search_text import tolerant_q

from .ip_block_models import IpBlockRule
from .models import SecurityEvent
from .shield import allow, blocklist
from .shield.repeat_block import WARNING_TEXT, WARNING_TITLE

PERIODS = {"24h": timedelta(hours=24), "7d": timedelta(days=7), "30d": timedelta(days=30)}
DEFAULT_PERIOD = "7d"
KINDS = ("all", "manual", "auto")
PAGE_SIZE = 20
RISKY_PAGE_SIZE = 20
MAX_AUTO_IPS = 3000
MAX_MANUAL = 1000
RISKY_IPS_SHOWN = 8
_PERSON_FIELDS = ("first_name", "last_name", "username")
#: «Bir nəfərə» göndərişin audit izi (accounts ``_audit_publish``) — xəbərdarlıq işarəsi ilə.
_MANUAL_WARNING_RESOURCE = "InAppNotification"


def _page_number(raw) -> int:
    try:
        return max(1, int(str(raw or "1").strip()))
    except (TypeError, ValueError):
        return 1


@dataclass(frozen=True)
class Filters:
    q: str = ""
    group: str = ""
    period: str = DEFAULT_PERIOD
    kind: str = "all"
    warned: bool = False
    page: int = 1
    risky_page: int = 1

    @classmethod
    def from_query(cls, data) -> Filters:
        period = (data.get("period") or "").strip()
        kind = (data.get("kind") or "").strip()
        return cls(
            q=(data.get("q") or "").strip()[:100],
            group=(data.get("group") or "").strip()[:64],
            period=period if period in PERIODS else DEFAULT_PERIOD,
            kind=kind if kind in KINDS else "all",
            warned=(data.get("warned") or "") in {"1", "true", "on"},
            page=_page_number(data.get("page")),
            risky_page=_page_number(data.get("risky_page")),
        )

    def since(self, now):
        return now - PERIODS[self.period]


@dataclass
class Context:
    """Bir sorğu üçün bir dəfə yığılan məlumat: ünvan → hesab, şəxslər, xəbərdarlıqlar, filtr uyğunluğu."""

    since: object
    links: dict[str, int] = field(default_factory=dict)
    people: dict[int, dict] = field(default_factory=dict)
    warned: dict[int, dict] = field(default_factory=dict)
    suspended: dict[int, str] = field(default_factory=dict)
    name_matches: set[int] | None = None
    group_members: set[int] | None = None


def _link_since(since, now):
    from core import runtime_settings_shield as shield_settings

    return min(since, now - timedelta(days=shield_settings.window_days()))


def link_users(ips, since) -> dict[str, int]:
    """Ünvanlar → tək hesab (yalnız bir hesab daxil olubsa); daxili / ortaq / anonim ünvanlar düşmür."""
    from apps.audit.models import AuditLog

    allowed = allow.rules()
    candidates = sorted(
        ip
        for ip in {blocklist.normalize_ip(raw) for raw in ips}
        if ip and not blocklist.is_exempt(ip) and allow.match(ip, allowed) is None
    )
    if not candidates:
        return {}
    rows = (
        AuditLog.objects.filter(
            action=AuditAction.LOGIN, ip_address__in=candidates, created_at__gte=since, user_id__isnull=False
        )
        .order_by()
        .values("ip_address")
        .annotate(accounts=Count("user_id", distinct=True), user=Min("user_id"))
    )
    return {str(row["ip_address"]): row["user"] for row in rows if row["accounts"] == 1}


def _visible_ids(user_ids, scope) -> set[int]:
    if scope.platform or not user_ids:
        return set(user_ids)
    from apps.organizations.models import Membership

    return set(
        Membership.objects.filter(organization_id=scope.organization_id, is_active=True, user_id__in=user_ids)
        .values_list("user_id", flat=True)
        .distinct()
    )


def _places(user_ids, scope) -> dict[int, str]:
    """Tələbə üçün akademik qrup, əməkdaş üçün bölmə; yoxdursa rol adı."""
    from django.apps import apps as django_apps

    from apps.organizations.models import Membership

    StudentAcademicRecord = django_apps.get_model("registrar", "StudentAcademicRecord")

    from .ip_detail import _roles

    places: dict[int, str] = {}
    records = (
        StudentAcademicRecord.objects.filter(student_id__in=user_ids, group__isnull=False)
        .order_by("student_id", "-is_active", "-updated_at")
        .values_list("student_id", "group__name")
    )
    for user_id, group_name in records:
        places.setdefault(user_id, group_name)
    units = Membership.objects.filter(user_id__in=user_ids, is_active=True, scope_unit__isnull=False)
    if not scope.platform:
        units = units.filter(organization_id=scope.organization_id)
    for user_id, unit_name in units.order_by("-is_primary", "-role__level").values_list("user_id", "scope_unit__name"):
        places.setdefault(user_id, unit_name)
    roles = _roles(list(user_ids), scope)
    result = {}
    for user_id in user_ids:
        role, place = roles.get(user_id, ""), places.get(user_id, "")
        result[user_id] = " · ".join(part for part in (role, place) if part)
    return result


def _people(user_ids, scope) -> dict[int, dict]:
    visible = _visible_ids(user_ids, scope)
    if not visible:
        return {}
    places = _places(visible, scope)
    users = (
        get_user_model()
        .objects.filter(pk__in=visible)
        .values("pk", "username", "first_name", "last_name", "is_active", "is_superuser")
    )
    return {
        row["pk"]: {
            "id": row["pk"],
            "username": row["username"],
            "full_name": f"{row['first_name'] or ''} {row['last_name'] or ''}".strip(),
            "place": places.get(row["pk"], ""),
            "active": bool(row["is_active"]),
            "superuser": bool(row["is_superuser"]),
        }
        for row in users
    }


def _warnings(user_ids, since) -> dict[int, dict]:
    """Hesab → ən son xəbərdarlıq (avtomatik RİM xəbərdarlığı və ya «Bir nəfərə» xəbərdarlıq göndərişi)."""
    from apps.audit.models import AuditLog

    from .shield.repeat_block import WARNING_RESOURCE

    keys = [str(user_id) for user_id in user_ids]
    if not keys:
        return {}
    rows = (
        AuditLog.objects.filter(created_at__gte=since, resource_id__in=keys)
        .filter(
            Q(resource_type=WARNING_RESOURCE)
            | Q(resource_type=_MANUAL_WARNING_RESOURCE, new_values__mode="person", new_values__warning=True)
        )
        .order_by("created_at")
        .values_list("resource_id", "resource_type", "created_at")
    )
    found: dict[int, dict] = {}
    for resource_id, resource_type, created_at in rows:
        found[int(resource_id)] = {
            "at": created_at.isoformat(),
            "auto": resource_type == WARNING_RESOURCE,
        }
    return found


def _suspended(user_ids) -> dict[int, str]:
    from .shield.repeat_suspend import suspended_users

    try:
        return suspended_users(user_ids)
    except Exception:  # pragma: no cover - status nişanı olmasa da siyahı görünsün
        return {}


def _name_matches(query: str, user_ids) -> set[int] | None:
    condition = tolerant_q(query, _PERSON_FIELDS)
    if condition is None:
        return None
    return set(get_user_model().objects.filter(pk__in=user_ids).filter(condition).values_list("pk", flat=True))


def _group_members(group: str, user_ids) -> set[int] | None:
    if not group:
        return None
    from django.apps import apps as django_apps

    StudentAcademicRecord = django_apps.get_model("registrar", "StudentAcademicRecord")

    try:
        records = StudentAcademicRecord.objects.filter(group_id=group, student_id__in=user_ids)
        return set(records.values_list("student_id", flat=True))
    except Exception:  # yanlış id — heç kim uyğun gəlmir
        return set()


def _auto_rows(since) -> list[dict]:
    rows = (
        SecurityEvent.objects.filter(event_type="ip_blocked", ip_address__isnull=False, last_seen_at__gte=since)
        .order_by()
        .values("ip_address")
        .annotate(hits=Sum("count"), last_seen=Max("last_seen_at"))
        .order_by("-last_seen")[:MAX_AUTO_IPS]
    )
    return [
        {
            "kind": "auto",
            "ip": str(row["ip_address"]),
            "hits": int(row["hits"] or 0),
            "when": row["last_seen"],
            "reason": "",
        }
        for row in rows
    ]


def _manual_rows(since, now) -> list[dict]:
    overlapping = (
        Q(revoked_at__isnull=True, expires_at__isnull=True)
        | Q(revoked_at__isnull=True, expires_at__gt=now)
        | Q(created_at__gte=since)
        | Q(revoked_at__gte=since)
        | Q(expires_at__gte=since)
    )
    rules = IpBlockRule.objects.filter(overlapping).select_related("created_by", "revoked_by")
    return [
        {
            "kind": "manual",
            "ip": rule.network,
            "rule": rule,
            "when": rule.created_at,
            "reason": rule.reason,
        }
        for rule in rules.order_by("-created_at")[:MAX_MANUAL]
    ]


def build_context(filters: Filters, scope, ips, now) -> Context:
    since = filters.since(now)
    links = link_users(ips, _link_since(since, now))
    linked = set(links.values())
    context = Context(since=since, links=links)
    context.people = _people(linked, scope)
    visible = list(context.people)
    context.warned = _warnings(visible, since)
    context.suspended = _suspended(visible)
    if filters.q:
        context.name_matches = _name_matches(filters.q, visible) or set()
    context.group_members = _group_members(filters.group, visible)
    return context


def _person_for(context: Context, ip: str):
    user_id = context.links.get(ip)
    return context.people.get(user_id) if user_id is not None else None


def _person_ok(filters: Filters, context: Context, person) -> bool:
    if filters.warned and (person is None or person["id"] not in context.warned):
        return False
    if context.group_members is not None and (person is None or person["id"] not in context.group_members):
        return False
    return True


def _text_ok(filters: Filters, context: Context, person, texts) -> bool:
    if not filters.q:
        return True
    needle = filters.q.lower()
    if any(needle in (text or "").lower() for text in texts):
        return True
    return person is not None and person["id"] in (context.name_matches or set())


def _person_payload(context: Context, person):
    if person is None:
        return None
    return {
        **person,
        "warned": context.warned.get(person["id"]),
        "status": (
            "auto_suspended" if person["id"] in context.suspended else ("active" if person["active"] else "blocked")
        ),
    }


def _reasons(ips, since) -> dict[str, str]:
    if not ips:
        return {}
    rows = (
        SecurityEvent.objects.filter(event_type="ip_blocked", ip_address__in=ips, last_seen_at__gte=since)
        .order_by("ip_address", "-last_seen_at")
        .distinct("ip_address")
        .values_list("ip_address", "message")
    )
    return {str(ip): message for ip, message in rows}


def _block_payload(row: dict, context: Context, now) -> dict:
    ip = row["ip"]
    payload = {
        "kind": row["kind"],
        "ip": ip,
        "reason": row["reason"],
        "when": row["when"].isoformat(),
        "internal": blocklist.is_exempt(ip) if "/" not in ip else False,
        "person": _person_payload(context, row.get("person")),
    }
    if row["kind"] == "manual":
        rule = row["rule"]
        payload.update(
            id=rule.pk,
            active=rule.is_active(now),
            permanent=rule.expires_at is None,
            expires_at=rule.expires_at.isoformat() if rule.expires_at else None,
            created_by=getattr(rule.created_by, "username", None),
            revoked_at=rule.revoked_at.isoformat() if rule.revoked_at else None,
            revoked_by=getattr(rule.revoked_by, "username", None),
        )
    else:
        payload.update(hits=row["hits"], active=allow.is_effectively_blocked(ip))
    return payload


def _page_meta(page, total: int) -> dict:
    return {
        "page": page.number,
        "pages": page.paginator.num_pages,
        "total": total,
        "first": page.start_index() if total else 0,
        "last": page.end_index() if total else 0,
    }


def search_blocks(filters: Filters, scope, *, now=None) -> dict:
    """Bir sorğuda iki blok: filtrlənmiş bloklar (əl ilə + avtomatik) və «Riskli hesablar»."""
    now = now or timezone.now()
    since = filters.since(now)
    auto = _auto_rows(since)
    manual_rows = _manual_rows(since, now)
    single_hosts = [row["ip"] for row in manual_rows if "/" not in row["ip"]]
    context = build_context(filters, scope, [row["ip"] for row in auto] + single_hosts, now)

    rows = []
    for row in (manual_rows if filters.kind != "auto" else []) + (auto if filters.kind != "manual" else []):
        person = _person_for(context, row["ip"]) if "/" not in row["ip"] else None
        if not _person_ok(filters, context, person):
            continue
        if not _text_ok(filters, context, person, (row["ip"], row["reason"])):
            continue
        rows.append({**row, "person": person})
    rows.sort(key=lambda item: item["when"], reverse=True)
    page = count_page(len(rows), PAGE_SIZE, filters.page)
    shown = rows[page.start_index() - 1 : page.end_index()] if rows else []
    reasons = _reasons([row["ip"] for row in shown if row["kind"] == "auto"], since)
    for row in shown:
        if row["kind"] == "auto":
            row["reason"] = reasons.get(row["ip"], "")
    blocks = {"items": [_block_payload(row, context, now) for row in shown], **_page_meta(page, len(rows))}
    return {"blocks": blocks, "risky": risky_accounts(filters, context, auto)}


def risky_accounts(filters: Filters, context: Context, auto_rows) -> dict:
    """Hesab üzrə avtomatik bloklar: say (``count`` cəmi), ünvanlar, son blok; çoxdan aza."""
    from core import runtime_settings_shield as shield_settings

    grouped: dict[int, dict] = {}
    for row in auto_rows:
        person = _person_for(context, row["ip"])
        if person is None:
            continue
        entry = grouped.setdefault(person["id"], {"person": person, "blocks": 0, "ips": [], "last": row["when"]})
        entry["blocks"] += row["hits"]
        entry["ips"].append(row["ip"])
        entry["last"] = max(entry["last"], row["when"])
    items = []
    for entry in grouped.values():
        person = entry["person"]
        if not _person_ok(filters, context, person):
            continue
        if not _text_ok(filters, context, person, entry["ips"]):
            continue
        items.append(entry)
    items.sort(key=lambda item: (item["blocks"], item["last"]), reverse=True)
    page = count_page(len(items), RISKY_PAGE_SIZE, filters.risky_page)
    shown = items[page.start_index() - 1 : page.end_index()] if items else []
    days = max(1, PERIODS[filters.period].days)
    return {
        "items": [_risky_payload(context, entry, days) for entry in shown],
        "threshold": shield_settings.threshold(),
        "window_days": shield_settings.window_days(),
        "warning_title": WARNING_TITLE,
        **_page_meta(page, len(items)),
    }


def _risky_payload(context: Context, entry: dict, days: int) -> dict:
    person = entry["person"]
    name = person["full_name"] or person["username"]
    return {
        **_person_payload(context, person),
        "blocks": entry["blocks"],
        "ip_count": len(entry["ips"]),
        "ips": sorted(entry["ips"])[:RISKY_IPS_SHOWN],
        "last_block": entry["last"].isoformat(),
        # Standart xəbərdarlıq mətni (avtomatik RİM xəbərdarlığı ilə eyni) — dialoqda dəyişdirilə bilər.
        "warning_text": WARNING_TEXT.format(name=name, days=days, count=entry["blocks"]),
    }


def search_groups(query: str, scope, *, limit: int = 30) -> list[dict]:
    """Qrup seçicisi üçün dözümlü axtarış — ``[{id, text}]`` (layihənin seçim komponenti formatı)."""
    from apps.organizations.models import OrgUnit
    from core.constants import OrgUnitType

    condition = tolerant_q(query, compact_fields=("name", "code"))
    if condition is None:
        return []
    groups = OrgUnit.objects.filter(unit_type=OrgUnitType.GROUP, is_active=True).filter(condition)
    if not scope.platform:
        groups = groups.filter(organization_id=scope.organization_id)
    return [{"id": str(pk), "text": name} for pk, name in groups.order_by("name").values_list("pk", "name")[:limit]]


__all__ = ["Filters", "PERIODS", "link_users", "risky_accounts", "search_blocks", "search_groups"]
