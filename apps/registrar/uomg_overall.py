"""Tələbələrin ümumi ortalaması (ÜMG) — bütün semestrlər üzrə, hazır semestr dəstlərindən (yalnız oxu).

Düstur yeni DEYİL: «Yekun imtahan nəticələri»nin ÜMG reytinqi ilə eyni toplayıcıdır
(``final_results_query.uomg_scores`` → Σ(yekun × kredit) / Σ(kredit), yalnız qiymətlənmiş və ÜMG-yə daxil sətirlər).
Dəstlər keşdən götürülür (``final_results.peek``): heç nə qurulmur və növbəyə verilmir — gecə işi bütün semestrləri
onsuz da isti saxlayır. Dəsti olmayan semestr hesaba düşmür; ``complete`` bunu bildirir.
"""

from __future__ import annotations

from . import final_results, final_results_query
from .models import StudentAcademicRecord


def student_averages(organization) -> dict:
    """``{"scores": {tələbə_id(str): (ÜMG, kredit)}, "complete": bool}`` — yalnız aktiv (``enrolled``) tələbələr."""
    datasets, complete = [], True
    for period in final_results.periods(organization):
        data = final_results.peek(organization, period)
        if data is None:
            complete = False
        else:
            datasets.append(data)
    scores = final_results_query.uomg_scores(datasets) if datasets else {}
    if scores:
        active = {
            str(pk)
            for pk in StudentAcademicRecord.objects.filter(
                organization=organization, is_active=True, status="enrolled"
            ).values_list("student_id", flat=True)
        }
        scores = {student_id: value for student_id, value in scores.items() if student_id in active}
    return {"scores": scores, "complete": complete}


__all__ = ["student_averages"]
