from django import template
from django.core.exceptions import PermissionDenied
from django.core.paginator import Paginator
from django.urls import reverse

from ..journal_watch_config import watch_context

register = template.Library()


@register.simple_tag(takes_context=True)
def journal_watch_panel(context):
    request = context["request"]
    try:
        data = watch_context(request)
    except PermissionDenied:
        return {}
    return {
        **data,
        "events": Paginator(data["events"], 25).get_page(request.GET.get("watch_page")),
        "config_url": reverse("monitoring:journal_watch_configure"),
        "people_url": reverse("monitoring:journal_watch_people"),
        "has_access": True,
    }
