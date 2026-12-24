"""«İmtahan balının daxil edilməsi» — GÜZƏŞT dialoqunun yazısı (sahib 2026-12-08).

Qapı (``final_score.entry`` + struktur əhatəsi + aktiv açılış) ``exam_score_entry._handle_save``-dədir; burada
yalnız POST sahələri servisə ötürülür və nəticə mesaja çevrilir. Qaydalar (kim verir, tavan, sənəd, dövr kilidi):
:mod:`apps.registrar.exam_score_concession`.

POST sahələri: ``enrollment_id``, ``assessment`` (midterm / final), ``amount``, ``granter_name`` («Güzəşt edən şəxs» —
ad + soyad, məcburi), ``decided_by`` (təklif siyahısından seçilibsə, istəyə bağlı), ``evidence`` (PDF / Word, vermədə
məcburi), ``note`` (səbəb — həm vermədə, həm ləğvdə məcburi), ``correction_mode`` (bitmiş dövrdə RİM rəhbəri).
"""

import logging

from django.contrib import messages
from django.db import DatabaseError
from django.utils.translation import pgettext

from apps.registrar.public import exam_score_concession as concession
from apps.registrar.public import exam_score_concession_retake as retake_concession
from apps.registrar.public import exam_score_entry as service

from ._helpers import _append_query_params

_CTX = "registrar.exam_score_entry"
logger = logging.getLogger(__name__)


class ConcessionError(Exception):
    pass


def _enrollment(request, offering):
    enrollment = concession.enrollment_for(offering, (request.POST.get("enrollment_id") or "").strip())
    if enrollment is None:
        raise ConcessionError(pgettext(_CTX, "Tələbə bu açılışda tapılmadı."))
    return enrollment


def _amount_text(entry) -> str:
    return f"{int(entry.new_score - entry.old_score):+d}"


def handle_concession(request, offering, next_url, *, action) -> str:
    """Güzəşti ver / ləğv et → səhifə həmin açılışda və imtahanda (midterm / final) qalır."""
    assessment = (request.POST.get("assessment") or "").strip()
    correction_mode = service.exam_score_period_lock.correction_mode_requested(request.POST)
    try:
        enrollment = _enrollment(request, offering)
        common = {
            "enrollment": enrollment,
            "assessment": assessment,
            "by_user": request.user,
            "request": request,
            "correction_mode": correction_mode,
            "note": (request.POST.get("note") or "").strip(),
        }
        # 2026-12-24 (sahib): 25 % balının öz güzəşti — bitmiş dövrdə də açıqdır, əsas imtahan balına toxunmur.
        retake = (request.POST.get("con_target") or "") == retake_concession.TARGET
        if retake:
            for key in ("assessment", "correction_mode"):
                common.pop(key)
        if action == concession.REVOKE_ACTION:
            entry = (retake_concession.revoke if retake else concession.revoke_concession)(**common)
            messages.success(
                request, f"{pgettext(_CTX, 'Güzəşt ləğv edildi')} ({_amount_text(entry)}) — {_student(enrollment)}."
            )
        else:
            entry = (retake_concession.record if retake else concession.record_concession)(
                amount=request.POST.get("amount"),
                decided_by_id=request.POST.get("decided_by"),
                granter_name=request.POST.get("granter_name") or "",
                evidence=request.FILES.get("evidence"),
                **common,
            )
            messages.success(
                request, f"{pgettext(_CTX, 'Güzəşt verildi')} ({_amount_text(entry)}) — {_student(enrollment)}."
            )
    except ConcessionError as exc:
        messages.error(request, str(exc))
    except concession.AuditWriteFailed:
        messages.error(request, concession.audit_failure_message())
    except DatabaseError:  # kilid gözləmə / deadlock — servis atomic-dir, yazı geri qayıdıb; 500 yox, aydın mesaj
        logger.exception("exam score concession write failed (offering=%s)", offering.pk)
        messages.error(request, pgettext(_CTX, "Güzəşt yazıla bilmədi — bir az sonra yenidən cəhd edin."))
    return _append_query_params(
        next_url,
        ese_offering="" if f"ese_offering={offering.pk}" in next_url else str(offering.pk),
        ese_assessment="" if "ese_assessment=" in next_url else (assessment or "final"),
    )


def _student(enrollment) -> str:
    student = enrollment.student
    return student.get_full_name() or student.username


__all__ = ["handle_concession"]
