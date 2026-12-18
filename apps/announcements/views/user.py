"""İstifadəçi səthi: siyahı fraqmenti (axtarış/filtr), oxundu, popup bağlandı, məcburi elanın təsdiqi,
«Müraciət et», sənəd.

Ekranın özü kabinet bölməsidir (``?section=announcements``); bu uclar yalnız JSON/fayl verir.
Hər uc görünüş qapısını YENİDƏN tətbiq edir (auditoriya + təşkilat) — tapılmayan və
görünməyən elan eyni 404 cavabını alır (mövcudluq faktı sızmır).
"""

from __future__ import annotations

import uuid

from django.http import FileResponse, Http404
from django.template.loader import render_to_string
from django.urls import reverse
from django.utils import dateformat, timezone
from django.utils.translation import pgettext
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET, require_POST

from core.download_types import attachment_file_response

from ..models import Announcement, AnnouncementAttachment
from ..services import access
from ..services import apply as apply_service
from ..services import popup, queries
from ..services.audience import viewer_for
from ._base import error, json_body, member_endpoint, ok

_CTX = "announcements.api"


def _viewer(request):
    return viewer_for(request.user, request.organization, getattr(request, "org_memberships", None))


def _visible_or_404(request, announcement_id):
    announcement = queries.get_visible(request.organization, _viewer(request), announcement_id)
    if announcement is None:
        raise Http404
    return announcement


@never_cache
@require_GET
@member_endpoint
def list_fragment(request):
    params = queries.ListParams.from_query(request.GET)
    # «Bütün elanlar» (sahib 2026-12-18): icazə SERVERDƏ yenidən yoxlanır — icazəsiz ``scope=all`` → «mine».
    all_q = access.browse_all_q(request.user, request.organization, request=request) if params.is_all else None
    result = queries.user_list(request.organization, request.user, _viewer(request), params, all_q=all_q)
    html = render_to_string(
        "announcements/cabinet/_list.html",
        {"listing": result, "profile_base_url": reverse("accounts:profile")},
        request,
    )
    return ok(html=html, total=result["total"], page=result["page"], pages=result["pages"])


@require_POST
@member_endpoint
def mark_read(request, announcement_id):
    if getattr(request, "is_view_as", False):
        return ok(recorded=False)
    announcement = _visible_or_404(request, announcement_id)
    return ok(recorded=True, newly_read=popup.mark_read(request, announcement))


@require_POST
@member_endpoint
def popup_seen(request):
    if getattr(request, "is_view_as", False):
        return ok(recorded=0)
    body = json_body(request)
    raw = body.get("ids") or []
    ids = []
    for item in raw if isinstance(raw, list) else []:
        try:
            ids.append(uuid.UUID(str(item)))
        except (TypeError, ValueError, AttributeError):
            continue
    if not ids:
        return error(pgettext(_CTX, "Elan seçilməyib."))
    if _confirmed({"confirm": body.get("read")}):
        # Popup-dakı keçidə klik = oxundu (sahib 2026-12-02).
        newly_read = popup.mark_popup_seen(request, ids, read=True)
        return ok(recorded=len(ids), newly_read=newly_read)
    return ok(recorded=popup.mark_popup_seen(request, ids))


def _confirmed(body) -> bool:
    return str(body.get("confirm") or "").strip().lower() in ("1", "true", "on", "yes")


@require_POST
@member_endpoint
def ack(request, announcement_id):
    """Məcburi elan: «Elanı oxudum və tanış oldum» — POST + CSRF; açıq ``confirm`` bayrağı tələb olunur.

    Ünvanlanmamış / başqa təşkilatın / silinmiş elan → 404 (mövcudluq faktı sızmır); təsdiq
    tələb etməyən elan → 409. Təkrar və paralel klik idempotentdir (ilk təsdiq vaxtı qalır).
    """
    if getattr(request, "is_view_as", False):
        return ok(recorded=False)
    if not _confirmed(json_body(request)):
        return error(pgettext(_CTX, "Əvvəlcə «Elanı oxudum və tanış oldum» qutusunu işarələyin."))
    result = popup.acknowledge(request, announcement_id)
    if result is None:
        raise Http404
    if not result.mandatory:
        return error(pgettext(_CTX, "Bu elan təsdiq tələb etmir."), status=409)
    at = timezone.localtime(result.acknowledged_at) if result.acknowledged_at else None
    return ok(
        recorded=True,
        newly=result.newly,
        newly_read=result.newly_read,
        acknowledged_at=at.isoformat() if at else None,
        acknowledged_label=dateformat.format(at, "d.m.Y H:i") if at else "",
    )


@require_POST
@member_endpoint
def apply(request, announcement_id):
    announcement = _visible_or_404(request, announcement_id)
    note = str(json_body(request).get("note") or "")
    result = apply_service.apply(request, announcement, note)
    if not result.ok:
        return error(result.error, status=409)
    return ok(created=result.created, number=result.number, redirect=result.redirect)


@never_cache
@require_GET
@member_endpoint
def attachment_download(request, announcement_id, attachment_id):
    """Sənəd YALNIZ elanı görən istifadəçiyə (və ya onu idarə edə bilən menecerə), həmişə əlavə kimi."""
    organization = request.organization
    attachment = (
        AnnouncementAttachment.objects.filter(
            organization=organization, announcement_id=announcement_id, pk=attachment_id
        )
        .select_related("announcement")
        .first()
    )
    if attachment is None or not attachment.file:
        raise Http404
    visible = queries.get_visible(organization, _viewer(request), announcement_id) is not None
    if not visible:
        scope = access.manage_scope(request.user, organization, request=request)
        if not access.can_edit(scope, request.user, attachment.announcement, organization):
            raise Http404
    # Audit 2026-10-07: tip saxlanmış (klientin bəyan etdiyi) ``content_type``-dan YOX,
    # adın uzantısından (ağ siyahı) — ``text/html`` bəyanlı PDF aktiv sənəd kimi getməsin.
    return attachment_file_response(attachment.file, filename=attachment.original_name)


@require_GET
@member_endpoint
def announcement_image(request, announcement_id):
    """Elan şəkli — sənədlə eyni icazə qapısı (elanı görən və ya idarə edən); həmişə yenidən kodlanmış JPEG.

    ``inline`` + ``nosniff``; URL-də ``?v=<updated_at>`` olduğu üçün brauzer keşi qısa müddət saxlaya bilər
    (yalnız şəxsi keş — ``private``).
    """
    organization = request.organization
    announcement = Announcement.objects.filter(organization=organization, pk=announcement_id).first()
    if announcement is None or not announcement.image:
        raise Http404
    if queries.get_visible(organization, _viewer(request), announcement_id) is None:
        scope = access.manage_scope(request.user, organization, request=request)
        if not access.can_edit(scope, request.user, announcement, organization):
            raise Http404
    try:
        handle = announcement.image.open("rb")
    except (OSError, ValueError) as exc:  # pragma: no cover — itmiş fayl
        raise Http404 from exc
    response = FileResponse(handle, content_type="image/jpeg")
    response["X-Content-Type-Options"] = "nosniff"
    response["Cache-Control"] = "private, max-age=3600"
    response["Content-Disposition"] = "inline"
    return response


__all__ = ["ack", "announcement_image", "apply", "attachment_download", "list_fragment", "mark_read", "popup_seen"]
