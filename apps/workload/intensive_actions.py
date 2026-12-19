"""«İntensiv kurs» əməlləri — ``/ders-yuku/emel/`` tək endpoint-inin handler-ləri (sahib 2026-10-25).

* ``intensive_preview`` — seçilmiş tələbələrin yoxlaması (yazmadan): ``ok`` / ``conflict`` / ``blocked``;
* ``intensive_create`` — sətir + bölgü + jurnal + qeydiyyat bir addımda (``services.intensive.create_intensive``);
* ``intensive_cancel`` — dərssiz kursu ləğv;
* ``intensive_hours`` — saatı ləğvsiz dəyiş (``row``, ``lecture_hours``, ``seminar_hours``, ``reason`` ≥ 10 simvol;
  2026-11-25, ``services.intensive_hours``); istəyə bağlı ``credits`` (1–60, 2026-12-02) — kursun krediti;
* ``intensive_norm`` — fənnin adi (rəsmi) saatının təklifi (``subject``; 2026-12-06, ``services.intensive_norm``).

Fənnin rəsmi saatı (``official_lecture_hours`` / ``official_seminar_hours`` / ``official_lab_hours``), laboratoriya saatı
(``lab_hours``, 2026-12-10) və «Praktiki məşğələ» seçimi (``seminar_is_practical``) gövdədə varsa ötürülür, yoxdursa
``None`` (köhnə çağırış — dəyişmir: lab = 0 / mövcud dəyər, «Seminar»).

Qapılar servisdədir (fail-closed); burada yalnız sorğu → arqument çevrilməsi.
"""

from __future__ import annotations

from django.http import JsonResponse

from .services.intensive import cancel_intensive, create_intensive, preview
from .services.intensive_hours import change_intensive_hours
from .services.intensive_norm import subject_norm_hours
from .services.people import resolve_chair
from .services.scoping import WorkloadDenied


def _optional(request, name):
    return request.POST.get(name) if name in request.POST else None


def _official_kwargs(request) -> dict:
    return {
        "official_lecture_hours": _optional(request, "official_lecture_hours"),
        "official_seminar_hours": _optional(request, "official_seminar_hours"),
        "official_lab_hours": _optional(request, "official_lab_hours"),
        "lab_hours": _optional(request, "lab_hours"),
        "seminar_is_practical": _optional(request, "seminar_is_practical"),
    }


def _students(request) -> list:
    values = request.POST.getlist("students")
    if len(values) == 1 and "," in values[0]:
        values = values[0].split(",")
    return [value.strip() for value in values if value and value.strip()]


def _preview(request, organization, actor):
    result = preview(
        organization=organization,
        actor=actor,
        chair_id=request.POST.get("chair") or "",
        subject_id=request.POST.get("subject") or "",
        student_ids=_students(request),
    )
    return JsonResponse({"ok": True, **result})


def _create(request, organization, actor):
    result = create_intensive(
        organization=organization,
        actor=actor,
        chair_id=request.POST.get("chair") or "",
        subject_id=request.POST.get("subject") or "",
        teacher_id=request.POST.get("teacher") or "",
        student_ids=_students(request),
        lecture_hours=request.POST.get("lecture_hours") or 0,
        seminar_hours=request.POST.get("seminar_hours") or 0,
        starts_on=request.POST.get("starts_on") or "",
        ends_on=request.POST.get("ends_on") or "",
        note=request.POST.get("note") or "",
        release_source=(request.POST.get("release_source") or "") in ("1", "on", "true"),
        request=request,
        **_official_kwargs(request),
    )
    return JsonResponse({"ok": True, **result})


def _cancel(request, organization, actor):
    result = cancel_intensive(
        organization=organization,
        actor=actor,
        row_id=request.POST.get("row") or "",
        reason=request.POST.get("reason") or "",
        request=request,
    )
    return JsonResponse({"ok": True, **result})


def _hours(request, organization, actor):
    result = change_intensive_hours(
        organization=organization,
        actor=actor,
        row_id=request.POST.get("row") or "",
        lecture_hours=request.POST.get("lecture_hours") or 0,
        seminar_hours=request.POST.get("seminar_hours") or 0,
        reason=request.POST.get("reason") or "",
        request=request,
        credits=request.POST.get("credits"),
        starts_on=request.POST.get("starts_on"),
        ends_on=request.POST.get("ends_on"),
        **_official_kwargs(request),
    )
    return JsonResponse({"ok": True, **result})


def _norm(request, organization, actor):
    from .services.intensive import can_create, current_period

    chair = resolve_chair(organization, request.POST.get("chair") or "")
    if not can_create(actor, chair.pk):
        raise WorkloadDenied("workload.forbidden", "Bu kafedra üçün intensiv kurs açmaq səlahiyyətiniz yoxdur.")
    hours = subject_norm_hours(
        organization=organization, subject_id=request.POST.get("subject") or "", period=current_period(organization)
    )
    return JsonResponse({"ok": True, "hours": hours})


INTENSIVE_HANDLERS = {
    "intensive_preview": _preview,
    "intensive_create": _create,
    "intensive_cancel": _cancel,
    "intensive_hours": _hours,
    "intensive_norm": _norm,
}

__all__ = ["INTENSIVE_HANDLERS"]
