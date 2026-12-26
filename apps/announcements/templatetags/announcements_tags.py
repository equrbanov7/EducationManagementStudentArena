"""Elanlar şablon tag-ları — kabinet paneli, sidebar sayğacı, popup (birdəfəlik + məcburi).

Tag-lar ``accounts`` şablonlarından ``{% load announcements_tags %}`` ilə çağırılır (Python
importu yoxdur → modul-sərhəd qrafında ``accounts → announcements`` kənarı yaranmır).
"""

from __future__ import annotations

import logging

from django import template
from django.urls import reverse
from django.utils import timezone

from ..constants import ATTACHMENT_ACCEPT, PROFILE_SECTION, Category
from ..services import access, home, popup, queries
from ..services.apply import apply_closed_reason
from ..services.audience import audience_summary, viewer_for

logger = logging.getLogger(__name__)
register = template.Library()

_BADGE_ATTR = "_ems_announcements_badge"


def _request_parts(context):
    request = context.get("request")
    user = getattr(request, "user", None)
    organization = getattr(request, "organization", None)
    return request, user, organization


@register.simple_tag(takes_context=True)
def announcements_panel(context):
    """Kabinet bölməsinin konteksti: ``?elan=<id>`` → detal, əks halda siyahının 1-ci səhifəsi."""
    request, user, organization = _request_parts(context)
    if request is None or organization is None or not getattr(user, "is_authenticated", False):
        return {"available": False}
    viewer = viewer_for(user, organization, getattr(request, "org_memberships", None))
    profile_url = reverse("accounts:profile")
    scope = access.manage_scope(user, organization, request=request)
    # «Bütün elanlar» açarı (sahib 2026-12-18) — yalnız elan idarə edənlərə; əhatə ``manageable_q``.
    all_q = access.browse_all_q(user, organization, request=request, scope=scope)
    browse_all = all_q is not None and request.GET.get("scope") == "all"
    back_url = f"{profile_url}?section={PROFILE_SECTION}"
    panel = {
        "available": True,
        "view_as": bool(getattr(request, "is_view_as", False)),
        "can_manage": scope.has_structure_access,
        "can_browse_all": all_q is not None,
        "manage_url": reverse("announcements:manage_list"),
        "stats_url": reverse("announcements:stats"),
        "list_url": reverse("announcements:list"),
        "back_url": f"{back_url}&scope=all" if browse_all else back_url,
        "profile_base_url": profile_url,
        "categories": Category.choices,
    }
    elan = request.GET.get("elan")
    if elan:
        item = queries.get_visible(organization, viewer, elan, all_q=all_q)
        panel["mode"] = "detail"
        panel["item"] = item
        if item is not None:
            receipt = queries.receipt_for(item, user)
            panel["receipt"] = receipt
            panel["apply_closed"] = apply_closed_reason(item)
            panel["read_url"] = reverse("announcements:read", kwargs={"announcement_id": item.pk})
            panel["apply_url"] = reverse("announcements:apply", kwargs={"announcement_id": item.pk})
            panel["ack_url"] = reverse("announcements:ack", kwargs={"announcement_id": item.pk})
            panel["ack_pending"] = bool(item.requires_ack and not getattr(receipt, "acknowledged_at", None))
            if not item.addressed:
                panel["audience"] = audience_summary(organization, item)
        return panel
    params = queries.ListParams.from_query(request.GET)
    panel["mode"] = "list"
    panel["listing"] = queries.user_list(organization, user, viewer, params, all_q=all_q)
    panel["params"] = panel["listing"]["params"]
    return panel


@register.simple_tag(takes_context=True)
def announcements_unread_count(context):
    """Sidebar «Elanlar» badge-i — request üzrə BİR hesab (bənd bir neçə dəfə daxil olunsa belə)."""
    request, user, organization = _request_parts(context)
    if request is None or organization is None or not getattr(user, "is_authenticated", False):
        return 0
    cached = getattr(request, _BADGE_ATTR, None)
    if cached is not None:
        return cached
    try:
        count = popup.badge_count(user, organization, getattr(request, "org_memberships", None))
    except Exception:  # noqa: BLE001 — sayğac sidebar-ı bloklamamalıdır
        logger.warning("announcements badge failed", exc_info=True)
        count = 0
    setattr(request, _BADGE_ATTR, count)
    return count


@register.simple_tag(takes_context=True)
def announcements_popup(context):
    """Gözləyən popup elanları (``[]`` — modal render olunmur)."""
    request = context.get("request")
    if request is None:
        return []
    try:
        return popup.pending_popups(request)
    except Exception:  # noqa: BLE001 — popup heç vaxt səhifəni sındırmır
        logger.warning("announcements popup failed", exc_info=True)
        return []


@register.inclusion_tag("announcements/home/_blocks.html", takes_context=True)
def announcements_home(context):
    """Ana səhifədəki bloklar (``services/home``); blok yoxdursa heç nə yazılmır."""
    try:
        return {"blocks": home.home_blocks(context["request"])}
    except Exception:  # noqa: BLE001 — blok ana səhifəni sındırmamalıdır
        logger.warning("announcements home blocks failed", exc_info=True)
        return {"blocks": []}


@register.simple_tag
def ann_translation(values, code):
    """Formanın bir dil paneli üçün mətnlər: saxlanmış ``translations`` və ya (xəta ilə qayıdan) POST sahələri."""
    stored = (values.get("translations") or {}).get(code) if hasattr(values, "get") else None
    if isinstance(stored, dict):
        return {field: stored.get(field, "") for field in ("title", "summary", "body")}
    getter = values.get if hasattr(values, "get") else (lambda key, default="": default)
    return {field: getter(f"tr-{code}-{field}", "") for field in ("title", "summary", "body")}


@register.simple_tag
def announcements_attachment_accept():
    return ATTACHMENT_ACCEPT


@register.filter
def ann_local(value):
    """``datetime-local`` girişi üçün ISO (yerli vaxt)."""
    if not value:
        return ""
    return timezone.localtime(value).strftime("%Y-%m-%dT%H:%M")
