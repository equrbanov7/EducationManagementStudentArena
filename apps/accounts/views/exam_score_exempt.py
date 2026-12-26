"""«İmtahan balının daxil edilməsi» — «Fəndən azad olunanlar» bölməsinin yazısı (sahib 2026-12-08).

Qapı (``final_score.entry`` + struktur əhatəsi + aktiv açılış) ``exam_score_entry._handle_save``-dədir; burada yalnız
servis çağırılır və nəticə mesajlara çevrilir. Qaydalar: :mod:`apps.registrar.exempt_final_write`.
"""

from django.contrib import messages
from django.utils.translation import pgettext

from apps.registrar.public import exempt_final_write as writer
from core import form_drafts

from . import exam_score_verify as verify_store
from ._helpers import _append_query_params

_CTX = "registrar.exempt_final"


def save_exempt(request, offering, next_url) -> str:
    """Azad yekunlarını yaz → səhifə həmin açılışda, final görünüşündə qalır."""
    rows = writer.collect_rows(request.POST, request.FILES)
    result = writer.save_exempt_scores(
        offering=offering,
        rows=rows,
        by_user=request.user,
        request=request,
    )
    if result["written"]:
        messages.success(request, f"{result['written']} {pgettext(_CTX, 'yekun bal yazıldı')}.")
    elif not result["errors"]:
        messages.info(request, pgettext(_CTX, "Dəyişiklik yoxdur — yekun bal yenilənmədi."))
    for student_name, problem in result["errors"]:
        messages.error(request, f"{student_name}: {problem}")
    if not result["errors"]:
        form_drafts.mark_saved(request)  # hamısı yazıldı — brauzer qaralaması silinir (QA 2026-12-26)
    # Rədd olunan yekunlar ad + yazılan bal + səbəb ilə zolaqda qalır (əsas siyahı ilə eyni qayda).
    typed = {str(row["enrollment_id"]): str(row["score"]).strip() for row in rows}
    problems = [
        {"name": name, "value": typed.get(key, ""), "message": message}
        for (key, message), (name, _message) in zip(result["failed_by_enrollment"].items(), result["errors"])
    ]
    verify_store.remember(
        request, offering_id=offering.pk, assessment="final", unsaved=[], refused=[], problems=problems
    )
    return _append_query_params(
        next_url,
        ese_offering="" if f"ese_offering={offering.pk}" in next_url else str(offering.pk),
        ese_assessment="" if "ese_assessment=" in next_url else "final",
    )


__all__ = ["save_exempt"]
