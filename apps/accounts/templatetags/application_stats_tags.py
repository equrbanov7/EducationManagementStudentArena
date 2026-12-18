"""«Müraciət statistikası» kabinet bölməsinin template tag-ı (sahib 2026-12-19).

``login_stats_panel`` naxışı: panel datası bu tag-dan gəlir, qapı render vaxtı YENİDƏN yoxlanır (fail-closed).
"""

from django import template

register = template.Library()


@register.simple_tag(takes_context=True)
def application_stats_panel(context):
    from ..views.application_stats import build_panel_context

    request = context.get("request")
    if request is None:
        return {"has_access": False, "access_denied_message": ""}
    return build_panel_context(request)
