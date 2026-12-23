"""«İmtahan şansı ver» — TƏK yazı yolu (İmtahan Mərkəzi bölməsi + bal ekranının tələbə dialoqu, 2026-12-09).

Əvvəl bu ardıcıllıq yalnız ``views.exam_chance``-in içində idi; bal daxiletmə ekranının «tələbənin adı → şans»
dialoqu (sahib 2026-12-09) EYNİ qaydanı işlətməlidir — məntiq çəngəllənmir, buraya çıxarılıb:

1. ``retake_chance.validate`` — səbəb növü, əmr № / tarix, qeyd, əsas SƏNƏD (könüllü, sahib 2026-12-23),
   «25% müraciəti» səbəbində ödənişi təsdiqlənmiş + buraxılmış müraciət;
2. BİR tranzaksiyada ``grant_second_chance`` (cəhd + yeni PIN + final biletinin sıfırlanması + audit + tələbə
   bildirişi) və ``retake_chance.record`` (append-only ``ExamChanceGrant``; 25 %-də müraciət ``exam_granted``).

Qapı (``exam_center.decide``) çağıranındır — hər iki view onu yoxlayır. Bal YAZILMIR, silinmir: şans yalnız cəhd
hüququ və rəsmi qeyddir.
"""

from __future__ import annotations

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils.translation import pgettext

from apps.exams.public import grant_second_chance
from apps.registrar.public import retake_chance, retake_exam_roster


def exam_info(exam) -> dict:
    """Registrar qeydi üçün imtahan snapshot-u (registrar exams-ı import etmir)."""
    return {
        "id": exam.pk,
        "title": exam.title,
        "exam_type": exam.exam_type or "",
        "category": exam.exam_type_extended or "",
        "subject_id": exam.subject_id,
    }


def _lock_students(students) -> None:
    """Eyni tələbəyə paralel şans sorğuları növbəyə düzülür (ikiqat klik iki işçidə; pentest 2026-12-09)."""
    ids = sorted({s.pk for s in students})
    list(get_user_model().objects.select_for_update().filter(pk__in=ids).order_by("pk").values_list("pk", flat=True))


def _check_retake_exam(exam, students, reason) -> None:
    """«Təkrar imtahan (25%)» imtahanına başqa səbəblə (texniki problem …) əlavə cəhd — yalnız 25% şansı olana.

    Şanssız tələbəni giriş qapısı onsuz da buraxmır (``exams.services.retake_exam``); boş yerə cəhd və PIN açılmasın."""
    if not exam.is_retake or reason == retake_chance.ExamChanceReason.RETAKE_25:
        return
    granted = retake_exam_roster.granted_student_ids(exam.pk)
    names = [(s.get_full_name() or "").strip() or s.username for s in students if s.pk not in granted]
    if names:
        raise ValidationError(
            pgettext(
                "accounts.exam_chance",
                "«%(exam)s» 25%% təkrar imtahandır — əvvəlcə 25%% səbəbi ilə şans verin: %(names)s.",
            )
            % {"exam": exam.title, "names": ", ".join(names[:5])}
        )


def grant(*, request, organization, exam, students, reason, reference_number="", reference_date=None, note="",
          document=None, payment_receipt=None, extra=1, enrollments=None) -> dict:  # fmt: skip
    """Şansı ver; xülasə ``grant_second_chance``-dəndir (+ ``"grants"`` — yazılmış qeydlər, ``"duplicate"``).

    Hamısı BİR tranzaksiyada, tələbə sətirləri (və 25% müraciəti) ``FOR UPDATE`` kilidli: yoxlama kilidin
    altında təzə oxunur. Eyni tələbə + imtahan + səbəb üzrə son 60 saniyədə verilmiş şans təkrar verilmir —
    mövcud qeyd uğur kimi qaytarılır (cavabı itmiş göndərişin təkrarı, ikiqat klik, replay).

    ``exam`` lüğətdirsə imtahan kağız üzərindədir (``retake_chance.paper_exam``) və ya hələ yaradılmayıb, yalnız 25%
    icazəsi verilir (``permission_exam``): qayda və qeyd eynidir, cəhd açılmır.

    ``enrollments`` (``student_id`` → qeydiyyat; yalnız bal ekranının dialoqu): ödənişli müraciəti olmayan
    tələbəyə də 25 % şansı verilir (sahib 2026-12-10).

    Xətalar: ``ValidationError`` (səbəb / sənəd / müraciət), ``SecondChanceError`` (cəhd)."""
    paper = isinstance(exam, dict)
    info = exam if paper else exam_info(exam)
    reason = (reason or "").strip()
    with transaction.atomic():
        _lock_students([s for s in students if getattr(s, "pk", None)])
        cleaned = retake_chance.validate(
            organization=organization,
            exam=info,
            students=students,
            reason=reason,
            reference_number=reference_number,
            reference_date=reference_date,
            note=note,
            document=document,
            payment_receipt=payment_receipt,  # istəyə bağlı (sahib 2026-12-13)
            actor=request.user,  # superadmin: əmr və qeyd də istəyə bağlıdır (sahib 2026-10-27)
            enrollments=enrollments,
        )
        if not paper:
            _check_retake_exam(exam, students, reason)
        retake_chance.lock_applications(cleaned)
        existing = retake_chance.recent_duplicates(
            organization=organization, exam=info, students=students, reason=reason
        )
        fresh = [s for s in students if getattr(s, "pk", None) and s.pk not in existing]
        if not fresh:
            first = next(iter(existing.values()))
            return {
                "students": len(existing),
                "extra": first.extra_attempts,
                "pins_reissued": 0,
                "tickets_reset": 0,
                "grants": list(existing.values()),
                "duplicate": True,
            }
        if paper and info.get("permission_only"):
            retake_chance.check_no_permission(organization=organization, exam=info, students=fresh)
        if paper:
            summary = {"students": len(fresh), "extra": 1, "pins_reissued": 0, "tickets_reset": 0}
        else:
            summary = grant_second_chance(
                exam=exam, students=fresh, extra=extra, granted_by=request.user, request=request
            )
        rows = retake_chance.record(
            organization=organization,
            exam=info,
            students=fresh,
            cleaned=cleaned,
            extra=summary["extra"],
            actor=request.user,
            request=request,
        )
    return {**summary, "grants": list(existing.values()) + rows, "duplicate": False}


__all__ = ["exam_info", "grant"]
