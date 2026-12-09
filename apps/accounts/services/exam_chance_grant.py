"""«İmtahan şansı ver» — TƏK yazı yolu (İmtahan Mərkəzi bölməsi + bal ekranının tələbə dialoqu, 2026-12-09).

Əvvəl bu ardıcıllıq yalnız ``views.exam_chance``-in içində idi; bal daxiletmə ekranının «tələbənin adı → şans»
dialoqu (sahib 2026-12-09) EYNİ qaydanı işlətməlidir — məntiq çəngəllənmir, buraya çıxarılıb:

1. ``retake_chance.validate`` — səbəb növü, əmr № / tarix, qeyd, əsas SƏNƏD (məcburi; superadmin istisnası),
   «25% müraciəti» səbəbində ödənişi təsdiqlənmiş + buraxılmış müraciət;
2. BİR tranzaksiyada ``grant_second_chance`` (cəhd + yeni PIN + final biletinin sıfırlanması + audit + tələbə
   bildirişi) və ``retake_chance.record`` (append-only ``ExamChanceGrant``; 25 %-də müraciət ``exam_granted``).

Qapı (``exam_center.decide``) çağıranındır — hər iki view onu yoxlayır. Bal YAZILMIR, silinmir: şans yalnız cəhd
hüququ və rəsmi qeyddir.
"""

from __future__ import annotations

from django.db import transaction

from apps.exams.public import grant_second_chance
from apps.registrar.public import retake_chance


def exam_info(exam) -> dict:
    """Registrar qeydi üçün imtahan snapshot-u (registrar exams-ı import etmir)."""
    return {
        "id": exam.pk,
        "title": exam.title,
        "exam_type": exam.exam_type or "",
        "category": exam.exam_type_extended or "",
        "subject_id": exam.subject_id,
    }


def grant(*, request, organization, exam, students, reason, reference_number="", reference_date=None, note="",
          document=None, extra=1) -> dict:  # fmt: skip
    """Şansı ver; xülasə ``grant_second_chance``-dəndir (+ ``"grants"`` — yazılmış qeydlər).

    Xətalar: ``ValidationError`` (səbəb / sənəd / müraciət), ``SecondChanceError`` (cəhd)."""
    info = exam_info(exam)
    cleaned = retake_chance.validate(
        organization=organization,
        exam=info,
        students=students,
        reason=(reason or "").strip(),
        reference_number=reference_number,
        reference_date=reference_date,
        note=note,
        document=document,
        actor=request.user,  # superadmin: sənəd istəyə bağlıdır (sahib 2026-10-27)
    )
    with transaction.atomic():
        summary = grant_second_chance(
            exam=exam, students=students, extra=extra, granted_by=request.user, request=request
        )
        rows = retake_chance.record(
            organization=organization,
            exam=info,
            students=students,
            cleaned=cleaned,
            extra=summary["extra"],
            actor=request.user,
            request=request,
        )
    return {**summary, "grants": rows}


__all__ = ["exam_info", "grant"]
