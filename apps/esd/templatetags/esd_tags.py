"""``{% esd_panel as esd %}`` — kabinet bölməsinin məlumatı. ``accounts`` yalnız şablonu daxil edir."""

from __future__ import annotations

import logging

from django import template

from ..cabinet.panel import build

logger = logging.getLogger(__name__)
register = template.Library()


@register.simple_tag(takes_context=True)
def esd_panel(context) -> dict:
    request = context.get("request")
    if request is None:
        return {"has_access": False}
    try:
        return build(request)
    except Exception:  # noqa: BLE001 — kabinetin qabığı sınmasın
        logger.exception("esd: cabinet panel failed")
        return {"has_access": False, "failed": True}
