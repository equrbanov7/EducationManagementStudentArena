"""
Apellyasiya yaratma servisi.

Student bir attempt üzrə bir və ya bir neçə sualı apellyasiya edir. Hər sualın
öz tipi və şərhi olur (min ``APPEAL_MIN_COMMENT_LENGTH`` simvol). Yalnız həmin
attempt-ə təqdim olunmuş (delivered) suallar apellyasiya edilə bilər.
"""

from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils.translation import pgettext

from apps.appeals.constants import (
    APPEAL_MAX_COMMENT_LENGTH,
    APPEAL_MIN_COMMENT_LENGTH,
    APPEAL_STATUS_PENDING,
    APPEAL_TYPE_VALUES,
)
from apps.appeals.models import Appeal, AppealItem


def _already_appealed_message(item):
    from .numbering import student_question_no

    question_no = student_question_no(
        item.appeal.attempt_id, item.question_id, fallback=getattr(item.question, "order", None)
    )
    return pgettext(
        "appeals.service.create.error",
        "{question_no} nömrəli sual üçün apellyasiya artıq göndərilib. Eyni sualı ikinci dəfə göndərə bilməzsiniz.",
    ).format(question_no=question_no)


def _clean_items(attempt, items):
    """
    items: [{"question_id": int, "appeal_type": str, "comment": str}, ...]
    Qaytarır: təmizlənmiş item siyahısı (answer obyekti də əlavə edilmiş).
    """
    if not items:
        raise ValidationError(pgettext("appeals.service.create.error", "Apellyasiya üçün ən azı bir sual seçin."))

    # Bu attempt-ə təqdim olunmuş sualların id → answer xəritəsi.
    delivered = {answer.question_id: answer for answer in attempt.answers.select_related("question").all()}

    cleaned = []
    seen_question_ids = set()
    for raw in items:
        try:
            question_id = int(raw.get("question_id"))
        except (TypeError, ValueError):
            raise ValidationError(pgettext("appeals.service.create.error", "Sual düzgün seçilməyib."))

        if question_id not in delivered:
            # Student yalnız ona təqdim olunmuş sualı apellyasiya edə bilər.
            raise ValidationError(pgettext("appeals.service.create.error", "Bu sual sizin imtahanınızda yoxdur."))

        if question_id in seen_question_ids:
            raise ValidationError(
                pgettext("appeals.service.create.error", "Eyni sual bir apellyasiyada iki dəfə seçilib.")
            )
        seen_question_ids.add(question_id)

        appeal_type = (raw.get("appeal_type") or "").strip()
        if appeal_type not in APPEAL_TYPE_VALUES:
            raise ValidationError(pgettext("appeals.service.create.error", "Apellyasiyanın səbəb növünü seçin."))

        comment = (raw.get("comment") or "").strip()
        if len(comment) < APPEAL_MIN_COMMENT_LENGTH:
            raise ValidationError(
                pgettext(
                    "appeals.service.create.error", "Apellyasiya şərhi çox qısadır (ən azı {min_length} simvol)."
                ).format(min_length=APPEAL_MIN_COMMENT_LENGTH)
            )
        if len(comment) > APPEAL_MAX_COMMENT_LENGTH:
            raise ValidationError(
                pgettext("appeals.service.create.error", "Şərh {max_length} simvoldan uzun ola bilməz.").format(
                    max_length=APPEAL_MAX_COMMENT_LENGTH
                )
            )

        cleaned.append(
            {
                "question_id": question_id,
                "answer": delivered[question_id],
                "appeal_type": appeal_type,
                "comment": comment,
            }
        )

    existing_item = (
        AppealItem.objects.select_related("question", "appeal")
        .filter(appeal__attempt=attempt, question_id__in=seen_question_ids)
        .order_by("question__order", "question_id", "id")
        .first()
    )
    if existing_item:
        raise ValidationError(_already_appealed_message(existing_item))

    return cleaned


@transaction.atomic
def create_appeal(*, attempt, student, items, org_unit=None, filed_onsite=False, request=None):
    """
    Bir attempt üzrə apellyasiya başlığı + item-lər yaradır.

    Qeyd: pəncərə (3 gün) və icazə yoxlaması çağıran view/servis tərəfindən
    (``services.permissions.can_create_appeal``) edilməlidir. Burada məzmun
    validasiyası aparılır.

    ``filed_onsite`` (2026-10-20) — müraciət «imtahan sonunda» rejimində verilib (view serverdə
    ``services.onsite.appeal_onsite_eligible`` ilə qərarlaşdırır); başlıqda saxlanılır və audit olunur.
    """
    from django.apps import apps as django_apps

    from apps.appeals.services.permissions import is_appealable_exam
    from apps.appeals.services.window import attempt_awaiting_grading, is_within_appeal_window

    ExamAttempt = django_apps.get_model("exams", "ExamAttempt")
    attempt = ExamAttempt.objects.select_for_update().select_related("exam", "exam__organization").get(pk=attempt.pk)

    # Defense-in-depth: kateqoriya (EXA-07), yoxlanma (EXA-02) və 3-günlük pəncərə
    # view-dən əlavə burada da invariantdır — kilidlənmiş attempt üzərində
    # yenidən yoxlanır ki, crafted POST və ya başqa çağırış yolu appeal yarada bilməsin.
    if not is_appealable_exam(attempt.exam):
        raise ValidationError(pgettext("appeals.service.create.error", "Bu imtahan növü üzrə apellyasiya verilmir."))
    if attempt_awaiting_grading(attempt):
        raise ValidationError(
            pgettext(
                "appeals.service.create.error",
                "İmtahanınız hələ yoxlanılmayıb — apellyasiya nəticə açıqlandıqdan sonra verilə bilər.",
            )
        )
    if not is_within_appeal_window(attempt):
        raise ValidationError(pgettext("appeals.service.create.error", "Apellyasiya müddəti bitib."))

    cleaned = _clean_items(attempt, items)

    exam = attempt.exam
    appeal = Appeal.objects.create(
        attempt=attempt,
        exam=exam,
        student=student,
        organization=exam.organization,
        org_unit=org_unit,
        status=APPEAL_STATUS_PENDING,
        filed_onsite=bool(filed_onsite),
    )

    AppealItem.objects.bulk_create(
        [
            AppealItem(
                appeal=appeal,
                question_id=item["question_id"],
                answer=item["answer"],
                appeal_type=item["appeal_type"],
                comment=item["comment"],
            )
            for item in cleaned
        ]
    )
    _audit_appeal_created(appeal, item_count=len(cleaned), request=request)
    _notify_exam_center_new_appeal(appeal, item_count=len(cleaned))
    # 2026-10-21 (sahib): fənni tədris edən müəllim(lər) də bilsin (mərkəzdə olan ikinci dəfə almır).
    from .notify import notify_appeal_filed_teachers

    notify_appeal_filed_teachers(appeal, item_count=len(cleaned))
    return appeal


def _audit_appeal_created(appeal, *, item_count, request=None):
    """Apellyasiyanın yaradılması audit izi — verilmə rejimi daxil (2026-10-20). Xəta flow-u pozmur."""
    try:
        from apps.audit.public import log_action
        from core.constants import AuditAction

        # SAVEPOINT: audit yazısı düşərsə yalnız ÖZÜ geri qayıtsın (bax decisions._audit_score_change).
        with transaction.atomic():
            log_action(
                action=AuditAction.CREATE,
                user=appeal.student,
                organization=appeal.organization,
                obj=appeal,
                reason="Appeal filed",
                request=request,
                resource_type="appeals.appeal",
                resource_id=str(appeal.pk),
                new_values={
                    "attempt_id": appeal.attempt_id,
                    "exam_id": appeal.exam_id,
                    "item_count": item_count,
                    "filed_onsite": bool(appeal.filed_onsite),
                    "mode": "onsite" if appeal.filed_onsite else "later",
                },
            )
    except Exception:
        import logging

        logging.getLogger(__name__).warning("Appeal creation audit log failed.", exc_info=True)


def _exam_center_recipients(appeal):
    """Apellyasiyaya cavab verə bilən üzvlər — 2026-10-13 (gecə): rol ADI yox, ``appeal.respond`` AÇARI."""
    from apps.appeals.services.notify import exam_center_recipients

    return exam_center_recipients(appeal)


def _notify_exam_center_new_appeal(appeal, *, item_count):
    """İmtahan mərkəzinə yeni apellyasiya barədə in-app bildiriş. Xəta flow-u pozmur."""
    try:
        from django.urls import reverse

        from apps.notifications.public import create_notification_for_users

        recipients = _exam_center_recipients(appeal)
        if not recipients:
            return
        student_display = appeal.student.get_full_name() or appeal.student.username
        create_notification_for_users(
            recipients=recipients,
            title=pgettext("appeals.notification", "Yeni apellyasiya"),
            message=pgettext(
                "appeals.notification",
                '{student} "{exam}" imtahanı üzrə {count} sual üçün apellyasiya göndərdi.',
            ).format(student=student_display, exam=appeal.exam.title, count=item_count),
            link=reverse("appeals:review_appeal", kwargs={"appeal_id": appeal.id}),
            notification_type="exam",
            metadata={"appeal_id": appeal.id, "attempt_id": appeal.attempt_id, "exam_id": appeal.exam_id},
            organization=appeal.organization,
        )
    except Exception:
        import logging

        logging.getLogger(__name__).warning("New appeal notification failed.", exc_info=True)


__all__ = ["create_appeal"]
