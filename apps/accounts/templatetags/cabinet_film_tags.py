"""Məcburi kabinet videosu: kabinetdəki geri sayım lenti və RİM-in izləmə paneli (sahib 2026-12-21)."""

from django import template

register = template.Library()


@register.simple_tag(takes_context=True)
def cabinet_film_notice(context):
    """Videoya hələ baxmayan istifadəçinin vəziyyəti; başqa hallarda ``None`` (lent çıxmır)."""
    from ..cabinet_film import state_for

    request = context.get("request")
    if request is None or not getattr(getattr(request, "user", None), "is_authenticated", False):
        return None
    state = state_for(request)
    return state if state is not None and not state.done else None


@register.simple_tag(takes_context=True)
def cabinet_film_watch_panel(context):
    """Qapı render vaxtı YENİDƏN yoxlanır (fail-closed)."""
    from ..views.cabinet_film_watch import build_panel_context

    request = context.get("request")
    if request is None:
        return {"has_access": False, "access_denied_message": ""}
    return build_panel_context(request)
