"""«Dəyişikliklərə nəzarət» kabinet bölməsinin template tag-ı (təhlükəsizlik auditi 2026-12-12).

``journal_removals_panel`` naxışı: qapı render vaxtı YENİDƏN yoxlanır (fail-closed).
"""

from django import template

register = template.Library()


@register.simple_tag(takes_context=True)
def change_oversight_panel(context):
    from ..views.change_oversight import build_panel_context

    request = context.get("request")
    if request is None:
        return {"has_access": False, "access_denied_message": ""}
    return build_panel_context(request)
