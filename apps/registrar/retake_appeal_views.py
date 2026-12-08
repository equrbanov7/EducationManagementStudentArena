"""25 % təkrar imtahanın NƏTİCƏ APELLYASİYASI — HTTP səthi (sahib 2026-12-08).

``POST /tekrar-imtahan/<id>/netice-apellyasiya/`` (``retake:result_appeal``) — növbədəki «Apellyasiya balı»
düyməsi «25% imtahanın nəticəsi» dialoqunu (``rtResultDialog``) bu ünvanla açır: ``score``, ``note``, istəyə bağlı
``document`` (yalnız apellyasiya sənədi tənzimləməsi yanılıdırsa məcburi). Multipart və ya JSON.

Qapılar: əsas imtahanın apellyasiyasını yazan rollar deyilsə 403 (İmtahan Mərkəzinin rəhbəri / işçisi, RİM rəhbəri,
superadmin — ``retake_results.can_appeal``); müraciət bu təşkilatda deyilsə 404. View-as rejimində yazı yoxdur.
Cavab forması ``retake_views`` ilə eynidir: ``{"ok": bool, "message"|"error": str}``.
"""

from __future__ import annotations

from django.contrib.auth.decorators import login_required
from django.core.exceptions import PermissionDenied
from django.http import Http404
from django.utils.translation import pgettext
from django.views.decorators.http import require_POST

from . import retake_results
from .models import RetakeApplication
from .retake_views import _block_view_as, _data, _field, _organization, _run

_CTX = "registrar.retake"


@login_required
@require_POST
@_block_view_as
def result_appeal(request, application_id):
    organization = _organization(request)
    if not retake_results.can_appeal(request.user, organization):
        raise PermissionDenied
    if not RetakeApplication.objects.filter(pk=application_id, organization=organization).exists():
        raise Http404
    data = _data(request)
    return _run(
        lambda: retake_results.record_appeal(
            actor=request.user,
            organization=organization,
            application_id=application_id,
            score=_field(data, "score"),
            note=_field(data, "note"),
            document=request.FILES.get("document"),
            request=request,
        ),
        success=pgettext(_CTX, "Təkrar imtahanın apellyasiya balı yazıldı."),
    )


__all__ = ["result_appeal"]
