"""«Nəzarət otağı» — əlavə vaxt: BİR tələbəyə və ya imtahanda olan HAMIYA (Sahib 2026-12-05).

Sahib: «Əlavə vaxt yalnız zal monitorunda deyil — zal axınında olmayan sınaq / quiz / yazılı imtahanlarda da
müəllim (otağa nəzarət edən) bir tələbəyə və ya hamıya +N dəqiqə verə bilsin.»

* ``<slug>/supervision/attempts/<id>/extra-time/`` (POST) — bir tələbə (``extend_attempt_time``);
* ``<slug>/supervision/extra-time/`` — GET: əlavə veriləcək aktiv tələbə sayı (təsdiq pəncərəsi), POST: hamıya
  (``extend_exam_attempts_time`` — hədd keçən / bitmiş ötürülür, səbəbi ilə qaytarılır).

İcazə «Bərpa et» / «Dayandır» ilə EYNİDİR (``room._room_exam`` → ``get_teacher_exam_or_404``: müəllif; midterm/final
üçün həm də imtahan mərkəzi). Zalda verilən (bilet / zal kompüteri) cəhdlər burada uzadılmır — onların rəsmi yolu
zal monitorudur (nəzarətçi + imtahan mərkəzi), «Dayandır»dakı qayda ilə eyni. Qaydaların nüvəsi
``services/attempt_time_extension.py``-dadır (sətir kilidi, 1–60 dəq/addım, cəmi ≤ 120 dəq, audit, WS).
"""

from django.contrib.auth.decorators import login_required
from django.http import JsonResponse
from django.urls import reverse
from django.utils.translation import pgettext
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods, require_POST

from apps.exams.models import ExamAttempt
from apps.exams.services.attempt_time_extension import (
    MAX_STEP_MINUTES,
    MAX_TOTAL_MINUTES,
    MIN_STEP_MINUTES,
    TimeExtensionError,
    extend_attempt_time,
)
from apps.exams.services.session_time_extension import (
    OPEN_ATTEMPT_STATUSES,
    bulk_summary_message,
    exam_targets,
    extend_exam_attempts_time,
    live_count,
)
from apps.exams.services.supervision.room import hall_attempt_ids
from core.rate_limit import record_rate_limit_hit

from .room import _in_center_hall, _json_error, _no_org_response, _room_attempt, _room_exam

_CTX = "exams.time_extension"
_RATE = "30/1m"
_BULK_RATE = "6/1m"


def decorate_time_rows(snapshot: dict) -> dict:
    """Otaq snapshot-una əlavə vaxt sahələri: sətirdə ``extra_minutes`` + ``can_extend``; üstdə hədlər.

    TƏK sorğu (sətirlərin ``extra_time_seconds``-u). ``can_extend`` yalnız düymə ipucudur — server əməldə yenidən
    yoxlayır. Zaldakı sətirlər (``pause_refusal == "hall"``) burada uzadılmır.
    """
    rows = snapshot.get("rows") or []
    ids = [row["attempt_id"] for row in rows if row.get("attempt_id")]
    extra = dict(ExamAttempt.objects.filter(pk__in=ids).values_list("pk", "extra_time_seconds")) if ids else {}
    extendable = 0
    for row in rows:
        minutes = int(extra.get(row.get("attempt_id")) or 0) // 60
        remaining = row.get("remaining_seconds")
        row["extra_minutes"] = minutes
        row["can_extend"] = bool(
            row.get("state") != "completed"
            and remaining is not None
            and remaining > 0
            and row.get("pause_refusal") != "hall"
            and MAX_TOTAL_MINUTES - minutes >= MIN_STEP_MINUTES
        )
        extendable += 1 if row["can_extend"] else 0
    snapshot["time_actions"] = {
        "extendable": extendable,
        "min_minutes": MIN_STEP_MINUTES,
        "max_minutes": MAX_STEP_MINUTES,
    }
    return snapshot


def _rate_limited(request, bucket, rate, exam):
    exceeded, retry_after = record_rate_limit_hit(bucket, rate, request.user.id, exam.pk)
    if not exceeded:
        return None
    response = _json_error(pgettext(_CTX, "Çox tez-tez sorğu — bir az sonra yenidən cəhd edin."), 429)
    response["Retry-After"] = str(retry_after or 30)
    return response


@login_required
@require_POST
def exam_supervision_attempt_extra_time(request, slug, attempt_id):
    """Bir tələbəyə N dəqiqə (səbəb məcburi) — yalnız onun vaxtı uzanır."""
    exam = _room_exam(request, slug)
    if exam is None:
        return _no_org_response()
    limited = _rate_limited(request, "svr_extra_time", _RATE, exam)
    if limited:
        return limited
    attempt = _room_attempt(exam, attempt_id)
    if _in_center_hall(exam, attempt):
        return JsonResponse(
            {
                "success": False,
                "error": pgettext(
                    _CTX, "Bu tələbə imtahan zalındadır — əlavə vaxt zal monitorundan (nəzarətçi) verilir."
                ),
                "hall_monitor_url": reverse("exams:exam_center_room_list"),
            },
            status=409,
        )
    try:
        state = extend_attempt_time(
            attempt,
            request.user,
            minutes=request.POST.get("minutes"),
            reason=request.POST.get("reason") or "",
            request=request,
        )
    except TimeExtensionError as exc:
        return _json_error(str(exc), 400)
    message = pgettext(_CTX, "Tələbəyə %(added)d dəqiqə əlavə olundu (cəmi əlavə: %(total)d dəq).") % {
        "added": state["added_minutes"],
        "total": state["extra_minutes"],
    }
    return JsonResponse({"success": True, "message": message, **state})


def _open_hall_ids(exam) -> set:
    open_attempts = ExamAttempt.objects.filter(exam=exam, status__in=OPEN_ATTEMPT_STATUSES, is_trial=False)
    attempts = list(open_attempts.only("pk", "room_id"))
    return hall_attempt_ids(exam, attempts)


@login_required
@never_cache
@require_http_methods(["GET", "POST"])
def exam_supervision_room_extra_time(request, slug):
    """İmtahanda olan HAMIYA N dəqiqə. GET → ``{"active": n}`` (zaldakılar sayılmır)."""
    exam = _room_exam(request, slug)
    if exam is None:
        return _no_org_response()
    hall_ids = _open_hall_ids(exam)
    if request.method == "GET":
        return JsonResponse({"success": True, "active": live_count(exam_targets(exam, hall_attempt_ids=hall_ids))})
    limited = _rate_limited(request, "svr_extra_time_bulk", _BULK_RATE, exam)
    if limited:
        return limited
    try:
        result = extend_exam_attempts_time(
            exam,
            request.user,
            minutes=request.POST.get("minutes"),
            reason=request.POST.get("reason") or "",
            request=request,
            hall_attempt_ids=hall_ids,
        )
    except TimeExtensionError as exc:
        return _json_error(str(exc), 400)
    if not result["extended"] and not result["skipped"]:
        return _json_error(pgettext(_CTX, "İmtahanda davam edən tələbə yoxdur."), 409)
    return JsonResponse({"success": True, "message": bulk_summary_message(result), **result})


__all__ = ["decorate_time_rows", "exam_supervision_attempt_extra_time", "exam_supervision_room_extra_time"]
