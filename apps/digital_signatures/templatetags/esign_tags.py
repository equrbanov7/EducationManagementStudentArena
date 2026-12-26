"""Kabinet panelləri — accounts şablonlarından çağırılır. Fail-closed: xəta olsa «icazə yoxdur» görünür."""

from __future__ import annotations

import logging

from django import template

from ..services.cabinet import own_panel
from ..services.centre_panel import centre_panel

logger = logging.getLogger("digital_signatures")
register = template.Library()


def _panel(context, build):
    request = context.get("request")
    if request is None or not getattr(request.user, "is_authenticated", False):
        return {"has_access": False}
    try:
        return build(request)
    except Exception:  # noqa: BLE001 — bölmənin qabığı sınmasın
        logger.exception("digital_signatures: kabinet paneli qurulmadı")
        return {"has_access": False, "failed": True}


@register.simple_tag(takes_context=True)
def my_esign_panel(context):
    return _panel(context, own_panel)


@register.simple_tag(takes_context=True)
def esign_centre_panel(context):
    return _panel(context, centre_panel)
