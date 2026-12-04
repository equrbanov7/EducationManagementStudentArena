"""«Fərdi yaradıcılıq işi fənləri» kabinet bölməsinin template tag-ı (sahib 2026-12-04).

``remote_journal_access_panel`` naxışı: panel datası bu tag-dan gəlir (qapı render vaxtı YENİDƏN yoxlanır, fail-closed).
"""

from django import template

register = template.Library()


@register.simple_tag(takes_context=True)
def creative_work_subjects_panel(context):
    from ..views.creative_work_subjects import build_panel_context

    request = context.get("request")
    if request is None:
        return {"has_access": False, "access_denied_message": ""}
    return build_panel_context(request)
