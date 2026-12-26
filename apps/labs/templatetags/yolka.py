"""«Yeni il yolkası»nın şablon teqləri: ana səhifədəki kiçik yolka və laboratoriya dəhlizindəki keçid."""

import logging

from django import template
from django.urls import reverse

logger = logging.getLogger(__name__)
register = template.Library()


def _season(context):
    from apps.labs.yolka import rules

    request = context.get("request")
    organization = getattr(request, "organization", None)
    user = getattr(request, "user", None)
    if organization is None or not getattr(user, "is_authenticated", False):
        return None, None, None
    return rules.current_season(), organization, user


def _teaser(context) -> dict | None:
    from apps.labs.yolka import rules, service

    season, organization, user = _season(context)
    if season is None:
        return None
    scene = service.scene(organization, season, service.TEASER_LIMIT)
    mine = service.mine(user, organization, season, with_wish=False)
    own = None
    if mine and mine["kind"] in rules.KINDS and mine["color"] in rules.COLORS:
        own = {
            "x": mine["x"],
            "y": mine["y"],
            "kind": rules.KINDS.index(mine["kind"]),
            "color": rules.COLORS.index(mine["color"]),
        }
    return {
        "url": reverse("accounts:yolka_page"),
        "season": season,
        "total": scene["total"],
        "has_mine": own is not None,
        "star_lit": scene["star"] is not None,
        "art": rules.tree_art(),
        "last_name": scene["items"][0][4] if scene["items"] else "",
        # Brauzerə gedən: yer, növ, rəng və asanın adı. Arzu YOXDUR.
        "scene": {
            "items": scene["items"],
            "total": scene["total"],
            "mine": own,
            "star": scene["star"] is not None,
            "geometry": rules.geometry(),
        },
    }


@register.inclusion_tag("labs/yolka/_teaser.html", takes_context=True)
def yolka_teaser(context) -> dict:
    """Ana səhifədəki blok; yolka bağlıdırsa heç nə yazılmır. Bayram bloku ana səhifəni heç vaxt sındırmamalıdır."""
    try:
        return {"yolka": _teaser(context)}
    except Exception:
        logger.exception("yolka teaser failed")
        return {"yolka": None}


@register.simple_tag(takes_context=True)
def yolka_open(context) -> bool:
    """Dəhlizdəki keçid yazılsınmı (mövsüm açıqdır və söndürülməyib)."""
    return _season(context)[0] is not None
