"""«İmtahan balının daxil edilməsi» — «Fəndən azad olunanlar» bölməsinin yazısı (sahib 2026-12-08).

Qapı (``final_score.entry`` + struktur əhatəsi + aktiv açılış) ``exam_score_entry._handle_save``-dədir; burada yalnız
servis çağırılır və nəticə mesajlara çevrilir. Qaydalar: :mod:`apps.registrar.exempt_final_write`.
"""

from django.contrib import messages
from django.utils.translation import pgettext

from apps.registrar.public import exempt_final_write as writer

from ._helpers import _append_query_params

_CTX = "registrar.exempt_final"


def save_exempt(request, offering, next_url) -> str:
    """Azad yekunlarını yaz → səhifə həmin açılışda, final görünüşündə qalır."""
    result = writer.save_exempt_scores(
        offering=offering,
        rows=writer.collect_rows(request.POST, request.FILES),
        by_user=request.user,
        request=request,
    )
    if result["written"]:
        messages.success(request, f"{result['written']} {pgettext(_CTX, 'yekun bal yazıldı')}.")
    elif not result["errors"]:
        messages.info(request, pgettext(_CTX, "Dəyişiklik yoxdur — yekun bal yenilənmədi."))
    for student_name, problem in result["errors"]:
        messages.error(request, f"{student_name}: {problem}")
    return _append_query_params(
        next_url,
        ese_offering="" if f"ese_offering={offering.pk}" in next_url else str(offering.pk),
        ese_assessment="" if "ese_assessment=" in next_url else "final",
    )


__all__ = ["save_exempt"]
