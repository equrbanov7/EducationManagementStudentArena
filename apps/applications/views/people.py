"""«Konkret şəxsə yönləndir» seçicisinin namizədləri (sahib 2026-12-12).

Qapı yönləndirmə əməli ilə EYNİDİR: yalnız müraciət üzərində qərar verə bilən aktor
(``access.can_act``) siyahını görür; aidiyyət bölməsi yönləndirmənin özü kimi
``forward_scope`` ilə həll olunur — seçilən şəxs əməldə də keçərlidir.
"""

from __future__ import annotations

from django.views.decorators.http import require_GET

from ..models import ApplicationUnit
from ..services import access
from ..services.academic_scope import forward_scope
from ..services.recipients import personal_payload
from ..services.teacher_unit import teacher_choices
from ..state_machine import TransitionDenied
from ._base import error, json_endpoint, load_application, ok


@require_GET
@json_endpoint
def application_forward_people(request, application_id, *, organization):
    application = load_application(request, organization, application_id)
    if application is None:
        return error("Müraciət tapılmadı.", status=404)
    if not access.can_act(request.user, application):
        return ok({"results": []})
    unit = ApplicationUnit.objects.filter(
        organization=organization, code=(request.GET.get("unit") or "").strip(), is_active=True
    ).first()
    if unit is None or unit.pk == application.current_unit_id:
        return ok({"results": []})
    try:
        scope = forward_scope(application, unit, (request.GET.get("scope") or "").strip() or None, user=request.user)
    except TransitionDenied:
        return ok({"results": []})
    return ok({"results": personal_payload(unit, organization, scope)})


@require_GET
@json_endpoint
def application_teachers(request, *, organization):
    """«Müəllimə müraciət» seçicisi — yalnız yaza bilən əməkdaşa, qalanlarına boş siyahı (sahib 2026-12-26)."""
    return ok({"results": teacher_choices(request.user, organization)})


__all__ = ["application_forward_people", "application_teachers"]
