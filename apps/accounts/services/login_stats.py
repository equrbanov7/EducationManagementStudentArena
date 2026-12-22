"""«Giriş statistikası» — sayta daxil olanların izi, süzgəclər və xülasə (sahib 2026-12-19).

Sahib: «sayta daxil olanların statistikasını RİM tərəfindən ancaq görünəcək bir hissəyə yerləşdir; müəllimlər, tələbələr
və s. istifadəçi növü, IP-lər, daxil olduğu yer, brauzer — hansı məlumatı yığırıqsa hamısı; izləmək mümkün olsun».

Mənbə audit jurnalının platforma səviyyəli ``login`` / ``logout`` sətirləridir (``apps/audit/signals.py``): vaxt,
istifadəçi, IP (``core.utils.get_client_ip`` — etibarlı proksidən sağdan) və brauzerin ``User-Agent`` sətri. Yer =
şəbəkə zonası (``INTERNAL_NETWORKS`` → universitet daxili / kənar); coğrafi (ölkə/şəhər) məlumat yığılmır.

Bu modul YALNIZ OXUYUR və AKTOR QAPISI QOYMUR — qapı çağıranındır (kabinet bölməsi ``views.login_stats``: RİM rəhbəri
və superadmin). Login sətirlərinin ``organization``-u NULL-dur, ona görə təşkilat əhatəsi açıq süzgəclədir: yalnız bu
təşkilatda üzvlüyü (aktiv və ya keçmiş) olan istifadəçilərin sətirləri; sorğu ``bypass_rls`` altında gedir.

Süzgəclər (``ls_`` prefiksi): tarix aralığı (defolt son 30 gün), hadisə (giriş / çıxış), istifadəçi növü (tələbə /
müəllim / inzibati / digər), konkret rol, istifadəçi (ad, soyad, istifadəçi adı; ``@login`` = dəqiq), IP (prefiks),
zona, brauzer, əməliyyat sistemi, cihaz. Sorğu sayı sətir sayından asılı deyil.
"""

from __future__ import annotations

import datetime as dt
from collections import Counter
from dataclasses import dataclass, replace

from django.contrib.auth import get_user_model
from django.db.models import Count, Exists, OuterRef
from django.utils import timezone

from core.constants import AuditAction
from core.rls import bypass_rls
from core.roles import ORG_ROLE_DISPLAY_LABELS, role_key_label
from core.search_text import tolerant_q

from .login_stats_traits import (  # noqa: F401 — əlamət API-si bu moduldan da ixrac olunur
    _BROWSERS,
    _SYSTEMS,
    CTX,
    EVENT_LOGIN,
    EVENT_LOGOUT,
    KIND_OTHER,
    KIND_STAFF,
    KIND_STUDENT,
    KIND_TEACHER,
    KINDS,
    ZONE_EXTERNAL,
    ZONE_INTERNAL,
    ZONE_UNKNOWN,
    _device_q,
    _kind_q,
    _memberships,
    _ua_q,
    _zone_q,
    browser_key,
    browser_label,
    browser_labels,
    device_key,
    device_labels,
    event_labels,
    kind_for_roles,
    kind_labels,
    system_key,
    system_labels,
    zone_key,
    zone_labels,
)

PREFIX = "ls_"
PAGE_SIZE = 50
MAX_PAGE = 400
DEFAULT_DAYS = 30
#: Tək Excel faylında ən çox sətir (yaddaş tavanı).
MAX_EXPORT_ROWS = 20000
#: Xülasə siyahılarında (brauzer, IP, istifadəçi …) ən çox bənd.
TOP_LIMIT = 8

_EVENT_ACTIONS = {EVENT_LOGIN: AuditAction.LOGIN, EVENT_LOGOUT: AuditAction.LOGOUT}

# ── Süzgəclər ───────────────────────────────────────────────────────────────


def _parse_date(raw):
    try:
        return dt.date.fromisoformat((raw or "").strip())
    except ValueError:
        return None


@dataclass(frozen=True)
class Filters:
    date_from: dt.date | None = None
    date_to: dt.date | None = None
    event: str = EVENT_LOGIN
    kind: str = ""
    role: str = ""
    q: str = ""
    ip: str = ""
    zone: str = ""
    browser: str = ""
    system: str = ""
    device: str = ""
    page: int = 1

    @property
    def is_filtered(self) -> bool:
        return any((self.kind, self.role, self.q, self.ip, self.zone, self.browser, self.system, self.device))

    def as_params(self, *, page=None) -> dict:
        params = {
            f"{PREFIX}from": self.date_from.isoformat() if self.date_from else "",
            f"{PREFIX}to": self.date_to.isoformat() if self.date_to else "",
            f"{PREFIX}event": self.event if self.event != EVENT_LOGIN else "",
            f"{PREFIX}kind": self.kind,
            f"{PREFIX}role": self.role,
            f"{PREFIX}q": self.q,
            f"{PREFIX}ip": self.ip,
            f"{PREFIX}zone": self.zone,
            f"{PREFIX}browser": self.browser,
            f"{PREFIX}os": self.system,
            f"{PREFIX}device": self.device,
        }
        target_page = self.page if page is None else page
        if target_page and target_page > 1:
            params[f"{PREFIX}page"] = str(target_page)
        return {key: value for key, value in params.items() if value}

    def with_params(self, **changes) -> Filters:
        return replace(self, **changes)


def parse_filters(get) -> Filters:
    def pick(name, allowed):
        value = (get.get(f"{PREFIX}{name}") or "").strip()
        return value if value in allowed else ""

    date_from = _parse_date(get.get(f"{PREFIX}from"))
    date_to = _parse_date(get.get(f"{PREFIX}to"))
    if date_from is None and date_to is None:
        date_from = timezone.localdate() - dt.timedelta(days=DEFAULT_DAYS - 1)
    if date_from and date_to and date_from > date_to:
        date_from, date_to = date_to, date_from
    try:
        page = max(1, min(int(get.get(f"{PREFIX}page") or 1), MAX_PAGE))
    except (TypeError, ValueError):
        page = 1
    ip = "".join(ch for ch in (get.get(f"{PREFIX}ip") or "").strip() if ch.isalnum() or ch in ".:")[:45]
    return Filters(
        date_from=date_from,
        date_to=date_to,
        event=pick("event", _EVENT_ACTIONS) or EVENT_LOGIN,
        kind=pick("kind", KINDS),
        role=(get.get(f"{PREFIX}role") or "").strip()[:100],
        q=(get.get(f"{PREFIX}q") or "").strip()[:120],
        ip=ip,
        zone=pick("zone", (ZONE_INTERNAL, ZONE_EXTERNAL, ZONE_UNKNOWN)),
        browser=pick("browser", {key for key, _l, _t in _BROWSERS} | {KIND_OTHER}),
        system=pick("os", {key for key, _l, _t in _SYSTEMS} | {KIND_OTHER}),
        device=pick("device", ("mobile", "desktop")),
        page=page,
    )


def _bounds(filters):
    tz = timezone.get_current_timezone()
    lo = hi = None
    if filters.date_from:
        lo = timezone.make_aware(dt.datetime.combine(filters.date_from, dt.time.min), tz)
    if filters.date_to:
        hi = timezone.make_aware(dt.datetime.combine(filters.date_to + dt.timedelta(days=1), dt.time.min), tz)
    return lo, hi


def filtered_queryset(organization, filters):
    """Süzgəcdən keçmiş audit sətirləri (``bypass_rls`` altında çağırılmalıdır)."""
    from apps.audit.models import AuditLog

    qs = AuditLog.objects.filter(
        action=_EVENT_ACTIONS[filters.event],
        user_id__in=_memberships(organization).values("user_id"),
    )
    lo, hi = _bounds(filters)
    if lo:
        qs = qs.filter(created_at__gte=lo)
    if hi:
        qs = qs.filter(created_at__lt=hi)
    if filters.kind:
        qs = qs.filter(_kind_q(organization, filters.kind))
    if filters.role:
        qs = qs.filter(Exists(_memberships(organization).filter(user_id=OuterRef("user_id"), role__name=filters.role)))
    if filters.q:
        if filters.q.startswith("@") and len(filters.q) > 1:
            qs = qs.filter(user__username__iexact=filters.q[1:])
        else:
            search = tolerant_q(filters.q, ("user__first_name", "user__last_name", "user__username"))
            if search is not None:
                qs = qs.filter(search)
    if filters.ip:
        qs = qs.filter(ip_address__startswith=filters.ip)
    if filters.zone:
        qs = _zone_q(filters.zone, qs)
    if filters.browser:
        qs = qs.filter(_ua_q(_BROWSERS, filters.browser))
    if filters.system:
        qs = qs.filter(_ua_q(_SYSTEMS, filters.system))
    if filters.device:
        qs = qs.filter(_device_q(filters.device))
    return qs


# ── Sətirlər ────────────────────────────────────────────────────────────────


def _user_roles(organization, user_ids) -> dict:
    """``{user_id: (növ, "Rol 1, Rol 2")}`` — bir sorğu.

    Növ YALNIZ aktiv üzvlüklərdən (süzgəc ``_kind_q`` ilə eyni); rol mətni aktiv yoxdursa keçmiş rolları göstərir.
    """
    rows = (
        _memberships(organization)
        .filter(user_id__in=user_ids)
        .values_list("user_id", "role__name", "role__display_name", "is_active")
    )
    active, past = {}, {}
    for user_id, name, display, is_active in rows:
        # 2026-12-22: seed-in İngiliscə adı («Teacher») / xam açar göstərilmir — AZ etiket.
        (active if is_active else past).setdefault(user_id, []).append((name, _role_label(name, display)))
    out = {}
    for user_id in user_ids:
        current = active.get(user_id) or []
        labels = sorted({display for _name, display in (current or past.get(user_id) or [])})
        out[user_id] = (kind_for_roles(name for name, _display in current), ", ".join(labels))
    return out


def _person(user) -> str:
    if user is None:
        return ""
    return (user.get_full_name() or user.get_username()).strip()


def _rows(organization, logs) -> list[dict]:
    roles = _user_roles(organization, {log.user_id for log in logs if log.user_id})
    kinds, zones = kind_labels(), zone_labels()
    systems, devices = system_labels(), device_labels()
    out = []
    for log in logs:
        kind, role_text = roles.get(log.user_id, (KIND_OTHER, ""))
        ua = log.user_agent or ""
        zone = zone_key(log.ip_address)
        out.append(
            {
                "created_at": log.created_at,
                "user_id": log.user_id,
                "user": _person(log.user),
                "username": log.user.username if log.user_id else "",
                "kind": kind,
                "kind_label": kinds[kind],
                "roles": role_text,
                "ip": log.ip_address or "",
                "zone": zone,
                "zone_label": zones[zone],
                "browser": browser_label(ua),
                "system": systems[system_key(ua)],
                "device": devices[device_key(ua)],
                "user_agent": ua,
            }
        )
    return out


def page(organization, filters) -> dict:
    with bypass_rls():
        qs = filtered_queryset(organization, filters)
        total = qs.count()
        pages = max(1, (total + PAGE_SIZE - 1) // PAGE_SIZE)
        current = min(filters.page, pages)
        start = (current - 1) * PAGE_SIZE
        logs = list(qs.select_related("user").order_by("-created_at")[start : start + PAGE_SIZE])
        rows = _rows(organization, logs)
    return {
        "rows": rows,
        "total": total,
        "page": current,
        "num_pages": pages,
        "has_prev": current > 1,
        "has_next": current < pages,
        "first_index": start + 1 if total else 0,
        "last_index": start + len(rows),
    }


def export_rows(organization, filters) -> tuple[list[dict], bool]:
    with bypass_rls():
        logs = list(
            filtered_queryset(organization, filters)
            .select_related("user")
            .order_by("-created_at")[: MAX_EXPORT_ROWS + 1]
        )
        truncated = len(logs) > MAX_EXPORT_ROWS
        rows = _rows(organization, logs[:MAX_EXPORT_ROWS])
    return rows, truncated


# ── Xülasə ──────────────────────────────────────────────────────────────────


def _share(part, total) -> int:
    return round(100 * part / total) if total else 0


def _ranked(counter: Counter, labels: dict | None = None, *, total: int, limit=TOP_LIMIT) -> list[dict]:
    items = sorted(counter.items(), key=lambda kv: (-kv[1], str(kv[0])))[:limit]
    return [
        {
            "key": key,
            "label": (labels or {}).get(key, key) or "—",
            "count": count,
            "share": _share(count, total),
        }
        for key, count in items
    ]


def summary(organization, filters) -> dict:
    """KPI-lar + bölgülər (növ, zona, brauzer, ƏS, cihaz, ən çox IP və istifadəçi) — süzgəcdən keçmiş bütün sətirlər."""
    user_model = get_user_model()
    with bypass_rls():
        qs = filtered_queryset(organization, filters).order_by()
        total = qs.count()
        if not total:
            return {"total": 0}
        by_user = dict(qs.values_list("user_id").annotate(n=Count("id")))
        by_ip = Counter(dict(qs.exclude(ip_address__isnull=True).values_list("ip_address").annotate(n=Count("id"))))
        ip_users = dict(
            qs.exclude(ip_address__isnull=True).values_list("ip_address").annotate(n=Count("user_id", distinct=True))
        )
        by_agent = qs.values_list("user_agent").annotate(n=Count("id"))
        roles = _user_roles(organization, set(by_user))
        top_user_ids = [pk for pk, _n in sorted(by_user.items(), key=lambda kv: -kv[1])[:TOP_LIMIT]]
        people = {user.pk: user for user in user_model.objects.filter(pk__in=top_user_ids)}
    browsers, systems, devices = Counter(), Counter(), Counter()
    for agent, count in by_agent:
        browsers[browser_key(agent)] += count
        systems[system_key(agent)] += count
        devices[device_key(agent)] += count
    kinds = Counter()
    for user_id, count in by_user.items():
        kinds[roles.get(user_id, (KIND_OTHER, ""))[0]] += count
    zones = Counter()
    for ip_text, count in by_ip.items():
        zones[zone_key(ip_text)] += count
    missing = total - sum(by_ip.values())  # IP-siz sətir (nadir) — «Naməlum»
    if missing:
        zones[ZONE_UNKNOWN] += missing
    top_ips = _ranked(by_ip, total=total)
    for item in top_ips:
        item["users"] = ip_users.get(item["key"], 0)
        item["zone_label"] = zone_labels()[zone_key(item["key"])]
    top_users = [
        {
            "key": pk,
            "label": _person(people.get(pk)),
            "username": getattr(people.get(pk), "username", ""),
            "kind_label": kind_labels()[roles.get(pk, (KIND_OTHER, ""))[0]],
            "count": by_user[pk],
            "share": _share(by_user[pk], total),
        }
        for pk in top_user_ids
        if pk in people
    ]
    return {
        "total": total,
        "users": len(by_user),
        "ips": len(by_ip),
        "internal_share": _share(zones[ZONE_INTERNAL], total),
        "mobile_share": _share(devices["mobile"], total),
        "by_kind": _ranked(kinds, kind_labels(), total=total),
        "by_zone": _ranked(zones, zone_labels(), total=total),
        "by_browser": _ranked(browsers, browser_labels(), total=total),
        "by_system": _ranked(systems, system_labels(), total=total),
        "by_device": _ranked(devices, device_labels(), total=total),
        "top_ips": top_ips,
        "top_users": top_users,
    }


# ── Seçim siyahıları ────────────────────────────────────────────────────────


def _role_label(name, display) -> str:
    """Rol açarı → AZ etiket (tanınmayan açar «Üzv»; xam açar və seed İngiliscəsi heç vaxt göstərilmir)."""
    return str(role_key_label(name, display, default=ORG_ROLE_DISPLAY_LABELS["member"]))


def role_options(organization) -> list[dict]:
    """Rol süzgəci — DƏYƏR rol açarıdır (süzgəc ``role__name`` ilə işləyir), ETİKET AZ-dır (2026-12-22)."""
    from apps.organizations.models import Role

    rows = (
        Role.objects.filter(organization_id=organization.pk, memberships__isnull=False)
        .values_list("name", "display_name")
        .distinct()
    )
    options = [{"value": name, "label": _role_label(name, display)} for name, display in rows]
    return sorted(options, key=lambda option: (option["label"].casefold(), option["value"]))


def _options(labels: dict) -> list[dict]:
    return [{"value": key, "label": label} for key, label in labels.items()]


def kind_options():
    return _options(kind_labels())


def event_options():
    return _options(event_labels())


def zone_options():
    return _options(zone_labels())


def browser_options():
    return _options(browser_labels())


def system_options():
    return _options(system_labels())


def device_options():
    labels = device_labels()
    return [{"value": key, "label": labels[key]} for key in ("mobile", "desktop")]


__all__ = [
    "MAX_EXPORT_ROWS",
    "PAGE_SIZE",
    "PREFIX",
    "Filters",
    "browser_key",
    "browser_label",
    "browser_options",
    "device_key",
    "device_options",
    "event_options",
    "export_rows",
    "filtered_queryset",
    "kind_for_roles",
    "kind_options",
    "page",
    "parse_filters",
    "role_options",
    "summary",
    "system_key",
    "system_options",
    "zone_key",
    "zone_options",
]
