"""«Risk altında olan tələbələr» kabinet bölməsi — panel çərçivəsi (sahib 2026-12-08).

QAPI (menyu: ``_helpers/rbac_sections.py`` — ``student.records_view``; burada hər sorğuda təkrarlanır, fail-closed):
əhatə ``student.records_view`` açarının struktur əhatəsidir — tyutor / dekanlıq yalnız öz bölməsinin (qrup, fakültə)
tələbələrini, RİM / rektorluq bütün universiteti görür; əhatəsi olmayan heç nə görmür. Data və qaydalar
:mod:`apps.registrar.at_risk` / :mod:`apps.registrar.at_risk_read`-dədir (bildirişlərlə eyni mənbə).
"""

from __future__ import annotations

from urllib.parse import urlencode

from django.urls import reverse
from django.utils.translation import pgettext

from apps.registrar.public import at_risk_read as read

SECTION = "at-risk-students"
CTX = "accounts.at_risk_students"


def _select(name, label, options, value) -> dict:
    every = pgettext(CTX, "Hamısı")
    return {
        "name": f"{read.PREFIX}{name}",
        "label": label,
        "kind": "select",
        "value": value,
        "options": [{"value": "", "label": every}, *options],
        "searchable": len(options) > 8,
    }


def _filter_fields(result, filters) -> list:
    reasons = [{"value": code, "label": label} for code, label in read.reason_choices()]
    return [
        {
            "name": f"{read.PREFIX}q",
            "label": pgettext(CTX, "Tələbə"),
            "kind": "search",
            "value": filters.q,
            "placeholder": pgettext(CTX, "Ad, soyad və ya istifadəçi adı"),
            "wide": True,
        },
        _select("group", pgettext(CTX, "Qrup"), result["group_options"], filters.group),
        _select("subject", pgettext(CTX, "Fənn"), result["subject_options"], filters.subject),
        _select("reason", pgettext(CTX, "Səbəb"), reasons, filters.reason),
    ]


def build_panel_context(request) -> dict:
    from apps.accounts.views._helpers.tenant import _get_active_organization

    panel = {
        "has_access": False,
        "access_denied_message": pgettext(
            CTX, "Bu siyahı tyutor, dekanlıq və tələbə reyestrinə baxa bilən rollar üçündür."
        ),
    }
    user = getattr(request, "user", None)
    if user is None or not getattr(user, "is_authenticated", False):
        return panel
    organization = _get_active_organization(request)
    if organization is None:
        return panel
    scope = read.viewer_scope(user, organization, request=request)
    if not scope.has_structure_access:
        return panel
    filters = read.Filters.parse(request.GET)
    result = read.page(organization, scope, filters)
    panel.update(
        has_access=True,
        section=SECTION,
        filters=filters,
        filter_fields=_filter_fields(result, filters),
        filter_count_label=pgettext(CTX, "Nəticə: %(n)s sətir") % {"n": result["total"]},
        is_filtered=filters.is_filtered,
        page_param=f"{read.PREFIX}page",
        pagination_query=urlencode({"section": SECTION, **filters.as_params(page=1)}),
        pager_base_url=reverse("accounts:profile"),
        **result,
    )
    return panel


__all__ = ["SECTION", "build_panel_context"]
