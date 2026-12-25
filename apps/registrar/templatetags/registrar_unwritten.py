"""Jurnal siyahısında «Yazılmamış qeydlər» keçidi — yalnız RİM-ə və açıq sətri olan müəllimə (sahib 2026-12-23)."""

from __future__ import annotations

from django import template

register = template.Library()


@register.simple_tag(takes_context=True)
def journal_unwritten_count(context):
    """``None`` — keçid göstərilmir; əks halda açıq sətirlərin sayı."""
    from apps.registrar import journal_unwritten
    from core.tenancy import get_request_organization

    request = context.get("request")
    user = getattr(request, "user", None)
    if not getattr(user, "is_authenticated", False):
        return None
    organization = get_request_organization(request)
    if organization is None:
        return None
    count = journal_unwritten.visible_rows(user, organization).filter(resolved_at__isnull=True).count()
    return count if count or journal_unwritten.can_manage(user, organization) else None


@register.simple_tag(takes_context=True)
def journal_unwritten_cells(context, offering):
    """Bu jurnalın açıq yazılmamış xanaları (müəllim — özününkü, RİM — hamısı); ``json_script`` üçün siyahı."""
    from apps.registrar import journal_unwritten

    user = getattr(context.get("request"), "user", None)
    if not getattr(user, "is_authenticated", False):
        return []
    return journal_unwritten.open_cells(user, offering)


@register.filter
def unwritten_notes(cells):
    """Zolaqdakı təkrarsız izahlar («niyə» + «nə etməli»)."""
    return list(dict.fromkeys(cell["note"] for cell in cells))
