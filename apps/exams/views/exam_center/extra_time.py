"""exam_center paketi — zal monitorunda BİR tələbəyə əlavə vaxt (sahib 2026-11-17).

Kompüter xəritəsində / siyahıda tələbəyə klik → canlı görüntü modalı (``snapshot_modal.js``) → «Əlavə vaxt»
bloku (``snapshot_time_actions.js``): dəqiqə + səbəb → təsdiq pəncərəsi → bu endpoint. Məntiq
``services/attempt_time_extension.py``-dadır (deadline-ın tək mənbəyi, sətir kilidi, hədlər, audit, WS).

Qapılar: POST + CSRF; tenant + oturuma nəzarət icazəsi (imtahan mərkəzi VƏ YA həmin zala təyin olunmuş nəzarətçi —
«Bərpa et» ilə eyni səviyyə, çünki texniki problemi zalda olan görür); bilet yalnız bu oturumun CANLI
(giriş açıq / aktiv) vəziyyətində; cəhd davam etməlidir. İstifadəçi başına rate-limit.

Sahib 2026-12-05: «yalnız bu tələbəyə» YA DA «bütün zala» — iki toplu endpoint (eyni icazə səviyyəsi):

* ``center/sessions/<s>/extra-time/`` — oturum monitoru (bir oturumun bütün davam edən cəhdləri);
* ``center/rooms/<r>/extra-time/`` — zal monitoru (zaldakı, istifadəçinin nəzarət etdiyi BÜTÜN canlı oturumlar +
  biletsiz zal cəhdləri). GET → təsdiq pəncərəsi üçün aktiv tələbə sayı; POST → əlavə + xülasə mesajı.
Məntiq ``services/session_time_extension.py``-dadır (bir tələbə ilə EYNİ nüvə; hədd keçənlər ötürülür).
"""

from django.contrib.auth.decorators import login_required
from django.core.exceptions import PermissionDenied
from django.db import transaction
from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from django.utils.translation import pgettext
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods, require_POST

from apps.exams.domain.final_center import ROOM_SESSION_STATE_ACTIVE, ROOM_SESSION_STATE_ENTRY_OPEN
from apps.exams.services.attempt_time_extension import (
    MAX_STEP_MINUTES,
    MIN_STEP_MINUTES,
    TimeExtensionError,
    can_extend,
    extend_attempt_time,
    extra_minutes,
    remaining_extension_minutes,
)
from apps.exams.services.final_center.events import broadcast_to_staff
from apps.exams.services.final_center.snapshot_cache import invalidate_room_snapshot
from apps.exams.services.session_time_extension import (
    bulk_summary_message,
    extend_room_time,
    extend_session_time,
    live_count,
    room_targets,
    session_targets,
)
from core.rate_limit import record_rate_limit_hit

from ._shared import get_center_session_or_404, get_session_ticket_or_404, supervisor_org_or_403

_CTX = "exams.time_extension"
_LIVE_SESSION_STATES = (ROOM_SESSION_STATE_ENTRY_OPEN, ROOM_SESSION_STATE_ACTIVE)
_RATE = "30/1m"
_BULK_RATE = "6/1m"
_PREVIEW_RATE = "30/1m"


def ticket_time_actions(ticket, session) -> dict:
    """Modalın «Əlavə vaxt» bloku üçün vəziyyət (snapshot JSON-una qoşulur). Server əməldə yenidən yoxlayır."""
    attempt = ticket.attempt if ticket.attempt_id else None
    live = session.state in _LIVE_SESSION_STATES and attempt is not None
    allowed = bool(live and can_extend(attempt))
    return {
        "extend": allowed,
        "extra_minutes": extra_minutes(attempt) if attempt is not None else 0,
        "max_minutes": min(MAX_STEP_MINUTES, remaining_extension_minutes(attempt)) if allowed else 0,
        "min_minutes": MIN_STEP_MINUTES,
    }


def _refused(message, status=409):
    return JsonResponse({"success": False, "error": message}, status=status)


@login_required
@require_POST
def exam_center_ticket_extra_time(request, session_id, ticket_id):
    """Davam edən cəhdə N dəqiqə əlavə et — yalnız bu tələbənin vaxtı uzanır."""
    _organization, session = get_center_session_or_404(request, session_id, for_supervision=True)
    ticket = get_session_ticket_or_404(session, ticket_id)
    exceeded, retry_after = record_rate_limit_hit("fxc_monitor_extra_time", _RATE, request.user.id)
    if exceeded:
        response = _refused(pgettext(_CTX, "Çox tez-tez sorğu — bir az sonra yenidən cəhd edin."), status=429)
        response["Retry-After"] = str(retry_after or 30)
        return response
    if session.state not in _LIVE_SESSION_STATES or not ticket.attempt_id:
        return _refused(pgettext(_CTX, "Tələbənin davam edən imtahanı yoxdur."))
    try:
        state = extend_attempt_time(
            ticket.attempt,
            request.user,
            minutes=request.POST.get("minutes"),
            reason=request.POST.get("reason") or "",
            request=request,
        )
    except TimeExtensionError as exc:
        return _refused(str(exc), status=400)
    broadcast_to_staff(
        session.pk,
        {"event": "time_extended", "ticket_id": ticket.pk, "extra_minutes": state["extra_minutes"]},
    )
    _invalidate_after_commit(session.room_id)
    message = pgettext(
        _CTX, "Tələbəyə %(added)d dəqiqə əlavə olundu (cəmi əlavə: %(total)d dəq). Yeni bitmə vaxtı: %(time)s."
    ) % {
        "added": state["added_minutes"],
        "total": state["extra_minutes"],
        "time": _local_time(state["deadline_at"]),
    }
    return JsonResponse({"success": True, "message": message, **state})


def _invalidate_after_commit(room_id) -> None:
    """Zal monitorunun qısa keşi commit-dən SONRA silinir (əks halda köhnə «+N dəq» bir müddət görünərdi)."""
    if room_id:
        transaction.on_commit(lambda: invalidate_room_snapshot(room_id))


def _rate_limited(request, bucket, rate, *key):
    exceeded, retry_after = record_rate_limit_hit(bucket, rate, request.user.id, *key)
    if not exceeded:
        return None
    response = _refused(pgettext(_CTX, "Çox tez-tez sorğu — bir az sonra yenidən cəhd edin."), status=429)
    response["Retry-After"] = str(retry_after or 30)
    return response


def _no_live_exam():
    return _refused(pgettext(_CTX, "Zalda davam edən imtahanda olan tələbə yoxdur."))


def _bulk_response(result: dict) -> JsonResponse:
    return JsonResponse({"success": True, "message": bulk_summary_message(result), **result})


@login_required
@never_cache
@require_http_methods(["GET", "POST"])
def exam_center_session_extra_time(request, session_id):
    """Oturumun bütün davam edən cəhdlərinə N dəqiqə. GET → ``{"active": n}`` (təsdiq pəncərəsi üçün)."""
    _organization, session = get_center_session_or_404(request, session_id, for_supervision=True)
    if request.method == "GET":
        limited = _rate_limited(request, "fxc_monitor_extra_time_preview", _PREVIEW_RATE)
        if limited:
            return limited
        live = session.state in _LIVE_SESSION_STATES
        return JsonResponse({"success": True, "active": live_count(session_targets(session)) if live else 0})
    limited = _rate_limited(request, "fxc_monitor_extra_time_bulk", _BULK_RATE)
    if limited:
        return limited
    if session.state not in _LIVE_SESSION_STATES:
        return _no_live_exam()
    try:
        result = extend_session_time(
            session,
            request.user,
            minutes=request.POST.get("minutes"),
            reason=request.POST.get("reason") or "",
            request=request,
        )
    except TimeExtensionError as exc:
        return _refused(str(exc), status=400)
    if not result["extended"] and not result["skipped"]:
        return _no_live_exam()
    broadcast_to_staff(session.pk, {"event": "time_extended", "scope": "session", "extended": result["extended"]})
    _invalidate_after_commit(session.room_id)
    return _bulk_response(result)


def _room_scope_or_403(request, room_id):
    """Zal + istifadəçinin nəzarət etdiyi canlı oturumlar + biletsiz zal cəhdlərinə icazə.

    ``room_monitor._get_room_and_sessions`` ilə eyni qayda: imtahan mərkəzi HƏMİŞƏ (bütün zal); nəzarətçi yalnız
    İNDİ aktiv növbəsi olan oturumlar (zal növbəsi → bütün zal, biletsizlər daxil).
    """
    from apps.exams.models import ExamRoom
    from apps.exams.services.final_center import can_manage_final_center, room_live_sessions, supervision_scope

    organization = supervisor_org_or_403(request)
    room = get_object_or_404(ExamRoom.objects.select_related("organization"), pk=room_id, organization=organization)
    sessions = room_live_sessions(room)
    if can_manage_final_center(request.user):
        return room, sessions, True
    scope = supervision_scope(request.user, organization_id=organization.pk)
    allowed = [session for session in sessions if scope.allows_session(session)]
    whole_room = scope.allows_room(room.pk)
    if not allowed and not whole_room:
        raise PermissionDenied(pgettext("exams.final_center.permission", "Bu zala təyin olunmamısınız."))
    return room, allowed, whole_room


@login_required
@never_cache
@require_http_methods(["GET", "POST"])
def exam_center_room_extra_time(request, room_id):
    """Zal monitoru: zaldakı BÜTÜN aktiv tələbələrə N dəqiqə. GET → ``{"active": n}``."""
    room, sessions, include_ticketless = _room_scope_or_403(request, room_id)
    if request.method == "GET":
        limited = _rate_limited(request, "fxc_monitor_extra_time_preview", _PREVIEW_RATE)
        if limited:
            return limited
        targets = room_targets(room, sessions, include_ticketless=include_ticketless)
        return JsonResponse({"success": True, "active": live_count(targets)})
    limited = _rate_limited(request, "fxc_monitor_extra_time_bulk", _BULK_RATE)
    if limited:
        return limited
    try:
        result = extend_room_time(
            room,
            sessions,
            request.user,
            include_ticketless=include_ticketless,
            minutes=request.POST.get("minutes"),
            reason=request.POST.get("reason") or "",
            request=request,
        )
    except TimeExtensionError as exc:
        return _refused(str(exc), status=400)
    if not result["extended"] and not result["skipped"]:
        return _no_live_exam()
    for session in sessions:
        broadcast_to_staff(session.pk, {"event": "time_extended", "scope": "room", "extended": result["extended"]})
    _invalidate_after_commit(room.pk)
    return _bulk_response(result)


def _local_time(iso_value: str) -> str:
    from datetime import datetime

    from django.utils import timezone

    try:
        return timezone.localtime(datetime.fromisoformat(iso_value)).strftime("%H:%M")
    except (TypeError, ValueError):
        return ""


__all__ = [
    "exam_center_room_extra_time",
    "exam_center_session_extra_time",
    "exam_center_ticket_extra_time",
    "ticket_time_actions",
]
