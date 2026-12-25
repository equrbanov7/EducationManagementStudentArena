"""Laboratoriya otağı panelinin şablon teqləri (``labs/science_room/panel.html``)."""

from django import template

from apps.labs.models.science_room import science_deep_link as _deep_link

register = template.Library()


@register.simple_tag(takes_context=True)
def science_deep_link(context) -> dict[str, str]:
    """Sorğudakı ``?room=&open=`` dərin keçidi — yalnız tanınan otaq / təcrübə id-ləri.

    Panel həm kabinet bölməsində (tam səhifə və AJAX fraqmenti), həm də tam pəncərəli
    səhifədə render olunur; hər üçündə dəyərlər sorğunun öz GET parametrlərindən gəlir.
    """
    request = context.get("request")
    return _deep_link(getattr(request, "GET", None))


@register.simple_tag
def science_race() -> dict | None:
    """Tələbə yarışının mətnləri; söndürmə açarı bağlıdırsa ``None`` — zolaq, CSS və JS ümumiyyətlə yazılmır."""
    from apps.labs.race import catalog, strings

    return strings.interface() if catalog.enabled() else None
