"""Zala / nəzarət otağına TOPLU əlavə vaxt (Sahib 2026-12-05).

Sahib: «zal monitorunda tələbəyə klik edəndə ya YALNIZ ona, ya da BÜTÜN ZALA əlavə vaxt vermək olsun (məs. +10 dəq →
həmin zalda aktiv imtahanda olan hər kəsə qalan vaxtının üstünə +10 dəq). Tələbələr bunu dərhal görsün, səhifəni
yeniləyəndə də. Sınaq, midterm, final — test və yazılı, hamısında işləsin; heç nə pozulmasın.»

Necə işləyir:

* Qaydaların TƏK nüvəsi ``attempt_time_extension.extend_locked_attempt``-dir (bir tələbəyə əlavə ilə eyni): sətir
  kilidi, 1–60 dəq/addım, cəmi ≤ 120 dəq, ``now >= deadline`` → imtina, cəhd başına audit, commit-dən sonra WS
  ``time_extended`` (CƏM ``extra_time_seconds``). Burada yalnız hədəf siyahısı + dövr + xülasə var.
* Hər cəhd öz ``atomic`` blokunda və pk sırası ilə kilidlənir — sweep (``skip_locked``) və tələbənin POST-u ilə
  deadlock olmur, bir cəhdin imtinası digərlərini geri qaytarmır. Diqqət: prod-da ``ATOMIC_REQUESTS=True`` olduğu
  üçün bu bloklar sorğunun xarici tranzaksiyasında SAVEPOINT-dir — sətir kilidləri sorğu bitənə qədər qalır (200
  nəfərlik zalda ~1–2 s; həmin tələbələrin autosave-i bir anlıq gözləyir). RLS konteksti sorğu tranzaksiyasına
  bağlı olduğu üçün ``non_atomic_requests``-ə keçilmir (şüurlu seçim, rəy 2026-12-05).
* Hədd keçən / bitmiş / vaxtı keçmiş / müddətsiz / uzaqlaşdırılmış cəhd «qismən» uzadılmır — ÖTÜRÜLÜR və
  səbəbi ilə qaytarılır (``cap``, ``finished``, ``expired``, ``no_deadline``, ``removed``, ``hall``). Proqnozlaşdırıla
  bilən qayda: ya tam N dəqiqə, ya heç nə.
* Xülasə audit sətri (``exam_session_time_extended[+Nm]`` / ``exam_room_time_extended`` /
  ``exam_room_attempts_time_extended``) — kim, nə vaxt, neçə nəfərə, kimlər ötürüldü.

Əhatə: zal oturumu (``ExamRoomSession``) imtahandan asılı deyil — hər biletin öz imtahanı ola bilər; zal monitoru
isə zaldakı bütün canlı oturumları + biletsiz (PIN) zal cəhdlərini birləşdirir (``extend_room_time``). Müəllimin
«Nəzarət otağı» bir imtahanın cəhdləri üzərindədir (``extend_exam_attempts_time``).
"""

from __future__ import annotations

from django.db import transaction
from django.utils.translation import pgettext

from apps.exams.models import ExamAttempt, FinalExamTicket
from core.audit import log_action
from core.constants import AuditAction

from .attempt_time_extension import TimeExtensionError, extend_locked_attempt, parse_extension_request

SKIP_FINISHED = "finished"
SKIP_EXPIRED = "expired"
SKIP_NO_DEADLINE = "no_deadline"
SKIP_CAP = "cap"
SKIP_REMOVED = "removed"
SKIP_HALL = "hall"

_CTX = "exams.time_extension"

#: Açıq cəhd: kodlaşdırma imtahanının ilk avtosaxlaması cəhdi ``draft`` edir — tələbə hələ yazır.
OPEN_ATTEMPT_STATUSES = ("draft", "in_progress")

#: Toplu əlavənin bir əmrdə toxunduğu cəhd tavanı (bir zal/imtahan üçün real hədd onlarla, ən çox yüzlərlə).
BULK_ATTEMPT_LIMIT = 1000


def _student_name(user) -> str:
    if user is None:
        return ""
    return user.get_full_name() or user.username


def _target(attempt_id, *, user=None, ticket_id=None, skip=""):
    return {"attempt_id": attempt_id, "ticket_id": ticket_id, "user": user, "skip": skip}


def session_targets(session) -> list[dict]:
    """Oturumun DAVAM EDƏN cəhdləri olan biletləri (bilet ``removed`` → ötürülür). Sorğu 1."""
    tickets = (
        FinalExamTicket.objects.filter(
            session=session, attempt__status__in=OPEN_ATTEMPT_STATUSES, attempt__is_trial=False
        )
        .select_related("student")
        .order_by("attempt_id")
    )
    return [
        _target(
            ticket.attempt_id,
            user=ticket.student,
            ticket_id=ticket.pk,
            skip=SKIP_REMOVED if ticket.status == "removed" else "",
        )
        for ticket in tickets[:BULK_ATTEMPT_LIMIT]
    ]


def room_targets(room, sessions, *, include_ticketless: bool) -> list[dict]:
    """Zal monitorunun «bütün zal»ı: verilən canlı oturumların biletləri + (icazə varsa) biletsiz zal cəhdləri."""
    targets = []
    for session in sessions:
        targets.extend(session_targets(session))
    if include_ticketless:
        seen = {target["attempt_id"] for target in targets}
        ticketless = (
            ExamAttempt.objects.filter(
                room=room, status__in=OPEN_ATTEMPT_STATUSES, is_trial=False, final_tickets__isnull=True
            )
            .select_related("user")
            .order_by("pk")
        )
        targets.extend(
            _target(attempt.pk, user=attempt.user)
            for attempt in ticketless[:BULK_ATTEMPT_LIMIT]
            if attempt.pk not in seen
        )
    return targets


def exam_targets(exam, *, hall_attempt_ids=frozenset()) -> list[dict]:
    """İmtahanın davam edən (sınaq-keç olmayan) cəhdləri; zaldakılar ``hall`` kimi ötürülür."""
    attempts = (
        ExamAttempt.objects.filter(exam=exam, status__in=OPEN_ATTEMPT_STATUSES, is_trial=False)
        .select_related("user")
        .order_by("pk")
    )
    return [
        _target(attempt.pk, user=attempt.user, skip=SKIP_HALL if attempt.pk in hall_attempt_ids else "")
        for attempt in attempts[:BULK_ATTEMPT_LIMIT]
    ]


def live_count(targets) -> int:
    """Təsdiq pəncərəsi üçün: əlavə vaxt veriləcək (əvvəlcədən ötürülməyən) aktiv tələbə sayı."""
    return sum(1 for target in targets if not target["skip"])


def extend_targets(targets, by, *, minutes, reason, request=None, audit_scope: str = "") -> dict:
    """Hədəflərin hər birinə ``minutes`` dəqiqə — ayrı qısa tranzaksiyalarda, pk sırası ilə.

    Giriş (dəqiqə / səbəb) səhvdirsə heç nə yazılmadan ``TimeExtensionError`` qalxır.
    """
    minutes, reason = parse_extension_request(minutes, reason)
    extended, skipped, extended_ids = 0, [], []
    for target in sorted(targets, key=lambda item: item["attempt_id"]):
        code = target["skip"]
        if not code:
            try:
                with transaction.atomic():
                    extend_locked_attempt(
                        target["attempt_id"],
                        by,
                        minutes=minutes,
                        reason=reason,
                        request=request,
                        refuse_removed=True,
                        audit_scope=audit_scope,
                    )
            except TimeExtensionError as exc:
                code = exc.code or SKIP_FINISHED
            else:
                extended += 1
                extended_ids.append(target["attempt_id"])
                continue
        skipped.append(
            {
                "attempt_id": target["attempt_id"],
                "ticket_id": target["ticket_id"],
                "student": _student_name(target["user"]),
                "reason": code,
            }
        )
    return {"extended": extended, "skipped": skipped, "minutes": minutes, "reason": reason, "ids": extended_ids}


def _summary_audit(result, by, *, organization, obj, label: str, request, resource_type: str):
    if not result["extended"] and not result["skipped"]:
        return  # hədəf yox idi — çağıran «aktiv tələbə yoxdur» qaytarır, boş audit sətri yazılmır
    log_action(
        AuditAction.UPDATE,
        user=by,
        organization=organization,
        obj=obj,
        new_values={
            "added_minutes": result["minutes"],
            "extended": result["extended"],
            "extended_attempt_ids": result["ids"][:500],
            "skipped": [{"attempt_id": item["attempt_id"], "reason": item["reason"]} for item in result["skipped"]][
                :500
            ],
        },
        reason=f"{label}[+{result['minutes']}m]: {result['reason']}"[:500],
        request=request,
        resource_type=resource_type,
        resource_id=str(obj.pk),
        resource_repr=str(getattr(obj, "name", "") or getattr(obj, "title", "") or obj.pk)[:200],
    )


def _public(result) -> dict:
    return {"extended": result["extended"], "skipped": result["skipped"], "minutes": result["minutes"]}


def extend_session_time(session, by, *, minutes, reason, request=None) -> dict:
    """Bir zal oturumunun bütün davam edən cəhdlərinə əlavə vaxt → ``{extended, skipped, minutes}``."""
    result = extend_targets(
        session_targets(session),
        by,
        minutes=minutes,
        reason=reason,
        request=request,
        audit_scope=f"session:{session.pk}",
    )
    _summary_audit(
        result,
        by,
        organization=session.organization,
        obj=session,
        label="exam_session_time_extended",
        request=request,
        resource_type="exams.ExamRoomSession",
    )
    return _public(result)


def extend_room_time(room, sessions, by, *, include_ticketless, minutes, reason, request=None) -> dict:
    """Zal monitorunun «bütün zal»ı (bir neçə canlı oturum + biletsiz zal cəhdləri)."""
    targets = room_targets(room, sessions, include_ticketless=include_ticketless)
    result = extend_targets(targets, by, minutes=minutes, reason=reason, request=request, audit_scope=f"room:{room.pk}")
    _summary_audit(
        result,
        by,
        organization=room.organization,
        obj=room,
        label="exam_room_time_extended",
        request=request,
        resource_type="exams.ExamRoom",
    )
    return _public(result)


def extend_exam_attempts_time(exam, by, *, minutes, reason, request=None, hall_attempt_ids=frozenset()) -> dict:
    """Müəllimin «Nəzarət otağı»: imtahanın davam edən cəhdlərinə (zaldakılar xaric) əlavə vaxt."""
    targets = exam_targets(exam, hall_attempt_ids=hall_attempt_ids)
    result = extend_targets(targets, by, minutes=minutes, reason=reason, request=request, audit_scope=f"exam:{exam.pk}")
    _summary_audit(
        result,
        by,
        organization=exam.organization,
        obj=exam,
        label="exam_room_attempts_time_extended",
        request=request,
        resource_type="exams.Exam",
    )
    return _public(result)


def _skip_labels() -> dict:
    return {
        "finished": pgettext(_CTX, "bitirib"),
        "expired": pgettext(_CTX, "vaxtı bitib"),
        "no_deadline": pgettext(_CTX, "vaxt limiti yoxdur"),
        "cap": pgettext(_CTX, "120 dəq hədd"),
        "removed": pgettext(_CTX, "uzaqlaşdırılıb"),
        "hall": pgettext(_CTX, "zal monitorunda"),
    }


def bulk_summary_message(result: dict) -> str:
    """«Zaldakı 23 tələbəyə 10 dəqiqə əlavə olundu; 2 tələbəyə verilmədi (bitirib / hədd)» — tərcümə olunmuş."""
    message = pgettext(_CTX, "%(count)d tələbəyə %(minutes)d dəqiqə əlavə vaxt verildi.") % {
        "count": result["extended"],
        "minutes": result["minutes"],
    }
    skipped = result.get("skipped") or []
    if not skipped:
        return message
    labels = _skip_labels()
    reasons = []
    for item in skipped:
        label = labels.get(item.get("reason"), item.get("reason") or "")
        if label and label not in reasons:
            reasons.append(label)
    return (
        message
        + " "
        + pgettext(_CTX, "%(count)d tələbəyə verilmədi (%(reasons)s).")
        % {
            "count": len(skipped),
            "reasons": " / ".join(reasons),
        }
    )


__all__ = [
    "OPEN_ATTEMPT_STATUSES",
    "SKIP_CAP",
    "SKIP_EXPIRED",
    "SKIP_FINISHED",
    "SKIP_HALL",
    "SKIP_NO_DEADLINE",
    "SKIP_REMOVED",
    "bulk_summary_message",
    "exam_targets",
    "extend_exam_attempts_time",
    "extend_room_time",
    "extend_session_time",
    "extend_targets",
    "live_count",
    "room_targets",
    "session_targets",
]
