"""«Fərdi yaradıcılıq işi fənləri» kabinet bölməsi — panel, fənn axtarışı və əməllər (sahib 2026-12-04).

Sahib: «Bir də bunu aktiv etmək üçün də yer olsun, əlavə fənn olarsa əlavə edə bilək.» Bölmə «Sistem tənzimləmələri»
sidebar qrupundadır; qapı onunla EYNİDİR — menyu ``_helpers/rbac_sections.py`` (RİM rəhbəri / superadmin), hər
endpoint-də ``runtime_settings_admin.can_manage`` (view-as altında bağlı). Panel server-render olunur
(``{% creative_work_subjects_panel %}``); seçici ``EMSSearchableSelect``-dir (:func:`creative_work_subjects_candidates`),
əməllər JSON POST-dur (:func:`creative_work_subjects_action`) — JS xarici fayldadır.
"""

from __future__ import annotations

import json

from django.contrib.auth.decorators import login_required
from django.http import JsonResponse
from django.urls import reverse
from django.utils.translation import pgettext
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET, require_POST

from apps.accounts.services import creative_work_subjects as service
from apps.accounts.services import runtime_settings_admin
from core import creative_work_rule

SECTION = "creative-work-subjects"
CTX = "accounts.creative_work_subjects"
PAGE_SIZE = 20
MAX_PAGE_SIZE = 50


def _organization(request):
    from ._helpers.tenant import _get_active_organization

    try:
        return _get_active_organization(request)
    except Exception:  # noqa: BLE001 — təşkilat həll olunmasa əhatə bütün sistemdir (superadmin)
        return None


def _messages() -> dict:
    return {
        "not_found": pgettext(CTX, "Fənn kataloqda tapılmadı və ya aktiv deyil."),
        "already": pgettext(CTX, "Bu fənn artıq siyahıdadır."),
        "not_listed": pgettext(CTX, "Bu fənn siyahıda deyil."),
        "too_many": pgettext(CTX, "Siyahıda çox fənn var."),
    }


def build_panel_context(request) -> dict:
    """Panel datası; qapı burada YENİDƏN yoxlanır (fail-closed)."""
    if not runtime_settings_admin.can_manage(getattr(request, "user", None), request):
        return {
            "has_access": False,
            "access_denied_message": pgettext(CTX, "Bu bölmə yalnız RİM rəhbəri üçündür."),
        }
    rows, missing = service.listed_rows(_organization(request))
    return {
        "has_access": True,
        "rows": rows,
        "count": len(rows),
        "missing": missing,
        "enabled": creative_work_rule.enabled(),
        "settings_url": reverse("accounts:profile") + "?section=system-settings",
        "candidates_url": reverse("accounts:creative_work_subjects_candidates"),
        "action_url": reverse("accounts:creative_work_subjects_action"),
        # «%(name)s» brauzerdə seçilmiş fənnin adı ilə əvəzlənir (creative_work_subjects.js).
        "add_body": pgettext(
            CTX,
            "«%(name)s» fənninin jurnalında «Fərdi yaradıcılıq işi» açılacaq; giriş balı = davamiyyət 10 + midterm 30 "
            "+ fərdi yaradıcılıq işi 10.",
        ),
        "remove_body": pgettext(
            CTX, "«%(name)s» fənni adi qaydaya qayıdacaq. Yazılmış fərdi yaradıcılıq işi balları silinmir."
        ),
    }


def _bounds(request) -> tuple[int, int]:
    try:
        offset = max(0, int(request.GET.get("offset", 0)))
    except (TypeError, ValueError):
        offset = 0
    try:
        limit = int(request.GET.get("limit", PAGE_SIZE))
    except (TypeError, ValueError):
        limit = PAGE_SIZE
    return offset, max(1, min(limit, MAX_PAGE_SIZE))


@never_cache
@login_required
@require_GET
def creative_work_subjects_candidates(request):
    """``?q=`` / ``?offset=`` / ``?limit=`` — ``{"results": [...], "has_more": bool}``."""
    if not runtime_settings_admin.can_manage(request.user, request):
        return JsonResponse({"results": [], "has_more": False}, status=403)
    offset, limit = _bounds(request)
    rows, has_more = service.candidates(
        _organization(request),
        str(request.GET.get("q", ""))[:100],
        offset=offset,
        limit=limit,
        listed_hint=pgettext(CTX, "artıq siyahıdadır"),
    )
    return JsonResponse({"results": rows, "has_more": has_more})


def _payload(request) -> dict:
    if "application/json" in (request.content_type or "").lower():
        try:
            data = json.loads(request.body.decode("utf-8") or "{}")
        except ValueError:  # UnicodeDecodeError da ValueError-dur
            data = {}
    else:
        data = {key: value for key, value in request.POST.items()}
    return data if isinstance(data, dict) else {}


@never_cache
@login_required
@require_POST
def creative_work_subjects_action(request):
    """``{"action": "add" | "remove", "subject": "<uuid>"}``."""
    if not runtime_settings_admin.can_manage(request.user, request):
        return JsonResponse(
            {"ok": False, "error": "forbidden", "message": pgettext(CTX, "Bu əməl yalnız RİM rəhbəri üçündür.")},
            status=403,
        )
    data = _payload(request)
    action = str(data.get("action") or "")
    organization = _organization(request)
    try:
        if action == "add":
            subject = service.add(
                actor=request.user, subject_id=data.get("subject"), request=request, organization=organization
            )
            message = pgettext(CTX, "«%(name)s» siyahıya əlavə olundu.") % {"name": subject.name}
        elif action == "remove":
            name = service.remove(
                actor=request.user, subject_id=data.get("subject"), request=request, organization=organization
            )
            message = pgettext(CTX, "«%(name)s» siyahıdan çıxarıldı.") % {"name": name}
        else:
            return JsonResponse(
                {"ok": False, "error": "invalid", "message": pgettext(CTX, "Naməlum əməl.")}, status=400
            )
    except service.CreativeSubjectsError as exc:
        return JsonResponse(
            {"ok": False, "error": exc.code, "message": _messages().get(exc.code, "")},
            status=409 if exc.code in {"already", "not_listed"} else 400,
        )
    return JsonResponse({"ok": True, "message": message})


__all__ = [
    "SECTION",
    "build_panel_context",
    "creative_work_subjects_action",
    "creative_work_subjects_candidates",
]
