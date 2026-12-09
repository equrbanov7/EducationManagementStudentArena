"""«İmtahan balının daxil edilməsi» — 25 % təkrar imtahan xanalarının POST-u (sahib 2026-12-09).

``exam_score_entry._handle_save`` imtahan xanalarını yazandan SONRA, eyni tranzaksiyada (eyni köçürmə vərəqi) bunu
çağırır: ``retake__<enr>`` / ``retake_appeal__<enr>`` sahələri registrar-ın ``exam_score_retake_write.save_cells``-inə
gedir (qapılar, pəncərə, RİM təqdimatı, apellyasiya — hamısı serverdə), nəticə ``save_roster_scores``-un nəticəsi ilə
birləşir (mesajlar, vərəq sayğacları, qaralamanın silinməsi eyni qaydadan).
"""

from __future__ import annotations

from apps.registrar.public import exam_score_entry as service
from apps.registrar.public import exam_score_retake_write


def save_retake_cells(request, offering, result, *, sheet, correction_mode, assessment):
    """``result`` + 25 % xanalarının nəticəsi (xana yoxdursa ``result`` dəyişmir)."""
    lock = service.exam_score_period_lock
    policy = lock.write_policy(user=request.user, offering=offering, correction_mode=correction_mode)
    retake = exam_score_retake_write.save_cells(
        offering=offering,
        post=request.POST,
        by_user=request.user,
        request=request,
        sheet=sheet,
        policy=policy,
        assessment=assessment,
        kind=(request.POST.get("kind") or "").strip(),
        reason=(request.POST.get("reason") or "").strip(),
        note=(request.POST.get("note") or "").strip(),
        evidence=lock.submission_evidence(request.FILES),
    )
    if retake is None:
        return result
    return service.exam_score_appeal.merge_results(result, retake)


__all__ = ["save_retake_cells"]
