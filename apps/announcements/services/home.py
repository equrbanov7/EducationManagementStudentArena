"""Ana səhifədəki bloklar (sahib 2026-12-25) — «Elanlar» panelindən idarə olunur.

Blok ayrıca obyekt deyil: ``home_style`` ≠ ``none`` olan adi elandır. Auditoriya, görünmə vaxtı, şəkil, tərcümə və
düymə («Müraciət et» konfiqurasiyası) elandan gəlir. Müddəti bitən / dərcdən çıxan elanın bloku özü yox olur.

Sorğu büdcəsi: istifadəçinin ailəsinə uyğun blok yoxdursa SIFIR sorğu (təşkilat xülasəsi — ``snapshot``); varsa
elan sətirləri (1) + yalnız bölmə daraltması olanda tələbənin akademik qeydi (1, request-ömürlü memo).
"""

from __future__ import annotations

from django.db.models import Q
from django.utils import timezone

from ..constants import HOME_MAX_ITEMS, HomeStyle, Status
from ..models import Announcement
from . import i18n, snapshot
from .audience import families_only, matches, viewer_for
from .popup import popup_action


def _ids(request, now) -> list[str]:
    memberships = getattr(request, "org_memberships", None)
    families = families_only(memberships)
    items = [
        item
        for item in snapshot.active_items(request.organization, now)
        if item.get("home") and set(item.get("f") or ()) & families
    ]
    if any(item.get("u") for item in items):
        viewer = viewer_for(request.user, request.organization, memberships)
        items = [item for item in items if matches(item.get("f"), item.get("u"), viewer)]
    return [item["id"] for item in items]


def decorate_block(row, now) -> None:
    """Şablon üçün: səhifə dilində mətn + düymə (``url`` / ``internal`` / ``""`` → yalnız «Ətraflı bax»)."""
    i18n.localize(row)
    row.home_action = popup_action(row, now)
    row.home_external = row.home_action == "url" and not row.apply_url.startswith("/")


def home_blocks(request) -> list:
    """İstifadəçiyə ünvanlanmış aktiv bloklar (ən çox ``HOME_MAX_ITEMS``)."""
    user, organization = getattr(request, "user", None), getattr(request, "organization", None)
    if organization is None or not getattr(user, "is_authenticated", False):
        return []
    now = timezone.now()
    ids = _ids(request, now)
    if not ids:
        return []
    rows = list(
        Announcement.objects.filter(
            organization=organization, pk__in=ids, status=Status.PUBLISHED, is_deleted=False, publish_at__lte=now
        )
        .filter(Q(expires_at__isnull=True) | Q(expires_at__gt=now))
        .exclude(home_style=HomeStyle.NONE)
        .order_by("-is_pinned", "-priority", "-publish_at")[:HOME_MAX_ITEMS]
    )
    for row in rows:
        decorate_block(row, now)
    return rows


__all__ = ["decorate_block", "home_blocks"]
