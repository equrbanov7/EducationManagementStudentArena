"""«Giriş statistikası» — sətir əlamətləri: istifadəçi növü, şəbəkə zonası, brauzer / ƏS / cihaz (sahib 2026-12-19).

:mod:`apps.accounts.services.login_stats`-ın köməkçisidir (600-sətir tavanı). Hər əlamətin Python təsnifatı (göstərmək
və xülasə üçün) və DB süzgəci (``Q``) EYNİ qaydadan qurulur ki, süzgəc ilə cədvəl bir-birinə zidd düşməsin.
"""

from __future__ import annotations

import ipaddress
import re

from django.conf import settings
from django.db.models import BooleanField, Exists, OuterRef, Q
from django.db.models.expressions import RawSQL
from django.utils.translation import pgettext

CTX = "accounts.login_stats"

EVENT_LOGIN = "login"
EVENT_LOGOUT = "logout"

KIND_STUDENT = "student"
KIND_TEACHER = "teacher"
KIND_STAFF = "staff"
KIND_OTHER = "other"
KINDS = (KIND_STUDENT, KIND_TEACHER, KIND_STAFF, KIND_OTHER)

ZONE_INTERNAL = "internal"
ZONE_EXTERNAL = "external"
ZONE_UNKNOWN = "unknown"  # IP yazılmayıb (proxy/köhnə sətir)

# ── User-Agent təsnifatı — Python funksiyası və DB süzgəci EYNİ sıradadır ──────

#: Brauzer → UA-da olmalı işarələr (biri kifayətdir); sıra vacibdir: Edge/Opera Chrome işarəsini də daşıyır.
_BROWSERS = (
    ("edge", "Edge", ("Edg/", "EdgA/", "EdgiOS/")),
    ("opera", "Opera", ("OPR/", "Opera")),
    ("firefox", "Firefox", ("Firefox/", "FxiOS/")),
    ("chrome", "Chrome", ("Chrome/", "CriOS/")),
    ("safari", "Safari", ("Safari/",)),
)
_SYSTEMS = (
    ("android", "Android", ("Android",)),
    ("ios", "iOS / iPadOS", ("iPhone", "iPad", "iPod")),
    ("windows", "Windows", ("Windows",)),
    ("macos", "macOS", ("Mac OS X", "Macintosh")),
    ("linux", "Linux", ("Linux", "X11")),
)
_MOBILE_TOKENS = ("Mobi", "iPhone", "iPad", "iPod", "Android")


def _first_match(user_agent: str, table) -> str:
    text = user_agent or ""
    for key, _label, tokens in table:
        if any(token in text for token in tokens):
            return key
    return KIND_OTHER


def browser_key(user_agent: str) -> str:
    return _first_match(user_agent, _BROWSERS)


def system_key(user_agent: str) -> str:
    return _first_match(user_agent, _SYSTEMS)


def device_key(user_agent: str) -> str:
    text = user_agent or ""
    if not text:
        return KIND_OTHER
    return "mobile" if any(token in text for token in _MOBILE_TOKENS) else "desktop"


def _any_token_q(tokens) -> Q:
    condition = Q()
    for token in tokens:
        condition |= Q(user_agent__contains=token)
    return condition


def _ua_q(table, key) -> Q:
    """``_first_match`` ilə eyni nəticəni verən DB şərti (əvvəlki sətirlər istisna olunur)."""
    condition = Q()
    for current, _label, tokens in table:
        if current == key:
            return condition & _any_token_q(tokens)
        condition &= ~_any_token_q(tokens)
    return condition  # «digər»: heç bir sətrə uyğun gəlməyən


def _device_q(key) -> Q:
    mobile = _any_token_q(_MOBILE_TOKENS)
    if key == "mobile":
        return mobile
    return ~mobile & ~Q(user_agent="")


def browser_labels() -> dict:
    return {key: label for key, label, _tokens in _BROWSERS} | {KIND_OTHER: pgettext(CTX, "Digər")}


def system_labels() -> dict:
    return {key: label for key, label, _tokens in _SYSTEMS} | {KIND_OTHER: pgettext(CTX, "Digər")}


def device_labels() -> dict:
    return {
        "mobile": pgettext(CTX, "Mobil (telefon / planşet)"),
        "desktop": pgettext(CTX, "Kompüter"),
        KIND_OTHER: pgettext(CTX, "Naməlum"),
    }


def kind_labels() -> dict:
    return {
        KIND_STUDENT: pgettext(CTX, "Tələbə"),
        KIND_TEACHER: pgettext(CTX, "Müəllim"),
        KIND_STAFF: pgettext(CTX, "İnzibati əməkdaş"),
        KIND_OTHER: pgettext(CTX, "Digər"),
    }


def zone_labels() -> dict:
    return {
        ZONE_INTERNAL: pgettext(CTX, "Universitet daxili"),
        ZONE_EXTERNAL: pgettext(CTX, "Kənar (internet)"),
        ZONE_UNKNOWN: pgettext(CTX, "Naməlum"),
    }


def event_labels() -> dict:
    return {EVENT_LOGIN: pgettext(CTX, "Giriş"), EVENT_LOGOUT: pgettext(CTX, "Çıxış")}


def browser_label(user_agent: str) -> str:
    """«Chrome 131» kimi — versiya UA-dan; tanınmayan agent «Digər»."""
    text = user_agent or ""
    key = browser_key(text)
    label = browser_labels()[key]
    if key == KIND_OTHER:
        return label
    tokens = next(tokens for current, _label, tokens in _BROWSERS if current == key)
    patterns = [re.escape(token) + r"(\d+)" for token in tokens if token.endswith("/")]
    if key == "safari":
        patterns.insert(0, r"Version/(\d+)")
    for pattern in patterns:
        match = re.search(pattern, text)
        if match:
            return f"{label} {match.group(1)}"
    return label


# ── Zona ────────────────────────────────────────────────────────────────────


def _internal_cidrs() -> list[str]:
    out = []
    for raw in getattr(settings, "INTERNAL_NETWORKS", None) or []:
        try:
            out.append(str(ipaddress.ip_network(str(raw).strip(), strict=False)))
        except ValueError:
            continue
    return out


def zone_key(ip_text) -> str:
    from core.network_zone import ZONE_INTERNAL as CORE_INTERNAL
    from core.network_zone import zone_for_ip

    if not ip_text:
        return ZONE_UNKNOWN
    return ZONE_INTERNAL if zone_for_ip(ip_text) == CORE_INTERNAL else ZONE_EXTERNAL


def _internal_expr(cidrs):
    return RawSQL("ip_address <<= ANY(%s::inet[])", (cidrs,), output_field=BooleanField())


def _zone_q(zone, queryset):
    if zone == ZONE_UNKNOWN:
        return queryset.filter(ip_address__isnull=True)
    cidrs = _internal_cidrs()
    if zone == ZONE_INTERNAL:
        return queryset.filter(_internal_expr(cidrs)) if cidrs else queryset.none()
    known = queryset.filter(ip_address__isnull=False)
    return known.filter(~Q(_internal_expr(cidrs))) if cidrs else known


# ── İstifadəçi növü (təşkilatdakı rollara görə) ───────────────────────────────


def _role_sets():
    from apps.accounts.network_zone import NEUTRAL_ROLE_NAMES, STUDENT_ROLE_NAMES, TEACHER_ROLE_NAMES

    return frozenset(STUDENT_ROLE_NAMES), frozenset(TEACHER_ROLE_NAMES), frozenset(NEUTRAL_ROLE_NAMES)


def kind_for_roles(role_names) -> str:
    """Rol adları → növ: inzibati rol üstündür, sonra müəllim, sonra tələbə (``network_zone`` qaydası)."""
    students, teachers, neutral = _role_sets()
    names = {str(name or "") for name in role_names}
    if names - students - teachers - neutral:
        return KIND_STAFF
    if names & teachers:
        return KIND_TEACHER
    if names & students:
        return KIND_STUDENT
    return KIND_OTHER


def _memberships(organization):
    from apps.organizations.models import Membership

    return Membership.objects.filter(organization_id=organization.pk)


def _kind_q(organization, kind) -> Q:
    students, teachers, neutral = _role_sets()
    active = _memberships(organization).filter(user_id=OuterRef("user_id"), is_active=True)
    staff = Exists(active.exclude(role__name__in=students | teachers | neutral))
    teacher = Exists(active.filter(role__name__in=teachers))
    student = Exists(active.filter(role__name__in=students))
    if kind == KIND_STAFF:
        return Q(staff)
    if kind == KIND_TEACHER:
        return Q(teacher) & ~Q(staff)
    if kind == KIND_STUDENT:
        return Q(student) & ~Q(teacher) & ~Q(staff)
    return ~Q(student) & ~Q(teacher) & ~Q(staff)
