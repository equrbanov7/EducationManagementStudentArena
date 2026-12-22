"""«Apellyasiyalar» siyahısının «Tədris ili», «Semestr» və «Mərhələ» süzgəcləri (sahib 2026-12-23).

Qayda «Dəyərləndirilmiş nəticələr» ilə eynidir (``registrar.result_semesters``): apellyasiyanın semestri onun
İMTAHANININ semestridir (müraciətin yazıldığı gün deyil); 25% təkrar imtahan «Final»dan ayrı mərhələdir.
"""

from __future__ import annotations

from urllib.parse import urlencode

from django.utils.translation import pgettext

_CTX = "accounts.review_results"
RETAKE_STAGE = "retake_25"
_STAGES = ("quiz", "midterm", "final")


def _stage_choices():
    return [
        ("quiz", pgettext(_CTX, "Sınaq")),
        ("midterm", pgettext(_CTX, "Midterm")),
        ("final", pgettext(_CTX, "Final")),
        (RETAKE_STAGE, pgettext("exams.model.exam.choice.exam_type_extended", "Təkrar imtahan (25%)")),
    ]


def apply_semester_filters(request, appeals, organization):
    """``(queryset, seçici vəziyyəti)`` — ``params`` boş olmayan süzgəclər, ``query`` onların link quyruğu."""
    from apps.registrar.public import result_semesters

    catalog = result_semesters.SemesterCatalog(organization)
    year, semester = catalog.clean(request.GET.get("year"), request.GET.get("semester"))
    stage = (request.GET.get("stage") or "").strip()
    stage = stage if stage in (*_STAGES, RETAKE_STAGE) else ""
    if year or semester:
        appeals = appeals.filter(result_semesters.attempt_semester_q(catalog, year, semester, prefix="attempt__"))
    if stage == RETAKE_STAGE:
        appeals = appeals.filter(result_semesters.is_retake_attempt("attempt__"))
    elif stage:
        appeals = appeals.filter(exam__exam_type_extended=stage)
        if stage == "final":
            appeals = appeals.exclude(result_semesters.is_retake_attempt("attempt__"))
    params = {key: value for key, value in (("year", year), ("semester", semester), ("stage", stage)) if value}
    return appeals, {
        "year": year,
        "semester": semester,
        "stage": stage,
        "years": catalog.years,
        "semesters": catalog.seasons,
        "stages": _stage_choices(),
        "params": params,
        "query": f"&{urlencode(params)}" if params else "",
    }


__all__ = ["RETAKE_STAGE", "apply_semester_filters"]
