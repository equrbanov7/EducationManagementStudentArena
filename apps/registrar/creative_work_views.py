"""«Fərdi yaradıcılıq işi» tabının POST-u (sahib 2026-12-04) — qayda :mod:`apps.registrar.creative_work`.

Qoruma ``journal_actions``-ın digər bal tabları (kurs işi, midterm) ilə EYNİDİR: tenant-scope + redaktə səlahiyyəti
(``_offering_or_404``), ləğv edilmiş açılışda 404, korrektor birbaşa yazmır (sənədli düzəliş rejimi), bölünmüş jurnalda
yalnız öz sətirləri. Funksiya bu açılışa aid deyilsə (fənn siyahıda deyil / RİM açarı söndürülüb / köhnə semestr) 404.
"""

from __future__ import annotations

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.http import Http404
from django.utils.translation import pgettext
from django.views.decorators.http import require_POST

from . import creative_work, journal_share_guard
from .journal_actions import _back, _corrector_direct_write_blocked, _offering_or_404

_CTX = "registrar.creative_work"


@login_required
@require_POST
def creative_work_save(request, offering_id):
    offering = _offering_or_404(request, offering_id)
    if not creative_work.is_creative(offering):
        raise Http404
    blocked = _corrector_direct_write_blocked(request, offering, creative_work.TAB)
    if blocked:
        return blocked
    denied = journal_share_guard.rows_post_guard(request, offering)  # bölünmüş jurnal: yalnız öz sətirləri
    if denied is not None:
        return denied
    result = creative_work.save(offering=offering, post=request.POST, by_user=request.user)
    from .journal_finals import warn_rejected_scores

    warn_rejected_scores(request, result["rejected"])  # rəqəm olmayan xana yazılmır (J-03)
    if result["sent"]:
        messages.success(
            request,
            pgettext(_CTX, "Fərdi yaradıcılıq işi balları yadda saxlanıldı (%(n)s xana).") % {"n": result["written"]},
        )
    return _back(offering, creative_work.TAB)


__all__ = ["creative_work_save"]
