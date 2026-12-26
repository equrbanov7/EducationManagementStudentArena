"""JSON səthin ortaq qabığı: giriş qapısı, view-as qadağası, xəta formatı, sənədin tapılması."""

from __future__ import annotations

import functools
import json

from django.http import Http404, JsonResponse
from django.utils.dateparse import parse_date
from django.utils.translation import pgettext
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET, require_POST

from core.write_rate_limit import score_write_rate_limited

from ... import access
from ...errors import EsdError
from ...services._base import readable

GLOBAL_ERROR_KEY = "__all__"
_MAX_JSON_BYTES = 200_000


def error(message, *, status=400, code="") -> JsonResponse:
    errors = {GLOBAL_ERROR_KEY: [str(message)]}
    if code:
        errors["code"] = [code]
    return JsonResponse({"ok": False, "errors": errors}, status=status)


def ok(payload=None, *, status=200) -> JsonResponse:
    return JsonResponse({"ok": True, **(payload or {})}, status=status)


def _status_of(code: str) -> int:
    if code == "not_found":
        return 404
    return {"conflict": 409, "permission": 403, "limit": 429}.get(code.partition(".")[0], 400)


def _endpoint(view):
    @functools.wraps(view)
    def wrapper(request, *args, **kwargs):
        if not request.user.is_authenticated:
            return error(pgettext("esd.error", "Giriş tələb olunur."), status=403)
        organization = getattr(request, "organization", None)
        if organization is None:
            return error(pgettext("esd.error", "Aktiv təşkilat konteksti yoxdur."), status=403)
        try:
            for value in request.GET.values():
                readable(value)
            return view(request, *args, organization=organization, **kwargs)
        except Http404:
            return error(pgettext("esd.error", "Sənəd tapılmadı."), status=404, code="not_found")
        except EsdError as exc:
            return error(exc, status=_status_of(exc.code), code=exc.code)

    return wrapper


def read_endpoint(view):
    return never_cache(require_GET(_endpoint(view)))


def session_endpoint(view):
    """POST, amma yalnız istifadəçinin öz sessiyasını dəyişir — baxış rejimində də açıqdır."""
    return never_cache(require_POST(_endpoint(view)))


def write_endpoint(view):
    """POST + sürət həddi; «başqasının adından» rejimində HƏR yazı bağlıdır (FULL rejim də daxil)."""

    @functools.wraps(view)
    def guarded(request, *args, **kwargs):
        if access.is_read_only(request):
            return error(
                pgettext("esd.error", "Başqasının adından baxış rejimində dəyişiklik mümkün deyil."),
                status=403,
                code="permission.view_as",
            )
        return view(request, *args, **kwargs)

    return require_POST(score_write_rate_limited("esd_write")(_endpoint(guarded)))


def visible_or_404(request, organization, document_id):
    """Görünməyən və mövcud olmayan sənəd eyni 404 cavabını verir."""
    document = (
        access.visible_documents(request.user, organization, request, shown=True)
        .select_related("kind", "current_version", "author_unit", "organization")
        .filter(pk=document_id)
        .first()
    )
    if document is None:
        raise Http404
    return document


def _readable_values(data: dict) -> dict:
    for value in data.values():
        if isinstance(value, str):
            readable(value)
    return data


def body(request) -> dict:
    """JSON gövdə və ya adi forma."""
    if request.content_type != "application/json":
        return _readable_values(request.POST.dict())
    try:
        if len(request.body) > _MAX_JSON_BYTES:
            raise ValueError
        data = json.loads(request.body or b"{}")
    except ValueError as exc:
        raise EsdError("body.invalid", pgettext("esd.error", "Sorğunun məzmunu oxunmur.")) from exc
    if not isinstance(data, dict):
        raise EsdError("body.invalid", pgettext("esd.error", "Sorğunun məzmunu oxunmur."))
    return _readable_values(data)


def date_value(value):
    """``"2026-01-31"`` → tarix; boş → ``None``; yararsız → 400."""
    if value in (None, ""):
        return None
    try:
        parsed = parse_date(str(value))
    except ValueError:
        parsed = None
    if parsed is None:
        raise EsdError("field.date", pgettext("esd.error", "Tarix düzgün deyil."))
    return parsed


__all__ = ["body", "date_value", "error", "ok", "read_endpoint", "session_endpoint", "visible_or_404", "write_endpoint"]
