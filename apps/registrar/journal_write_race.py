"""Jurnala EYNİ VAXTDA yazma — sıra və kilid köməkçiləri (QA 2026-12-26, «race»).

Kilid sırası hər yerdə eynidir: açılış → qeydiyyat → xana. Burada üç qayda var:

* :func:`hold_lesson` — dərs silinəndə açılış ƏVVƏL kilidlənir, xanalar ondan sonra oxunur: arada yazılan qeyd nə izsiz
  silinir, nə də qayıb saatını köhnə saxlayır; gözləyən ``save_marks`` isə dərsi tapmır və sağlam xanaları yazır;
* :func:`closed_answer` — sorğu kilid növbəsində ikən RİM jurnalı bağlayıb: heç nə yazılmır, səbəb deyilir;
* :func:`keep_last_choice` — müəllim i/e → q/b → yenə i/e seçib, sonuncu sorğu ƏVVƏL çatıb. Dəyər bazadakı ilə eyni
  olduğu üçün iz qalmırdı və yolda gecikən q/b son seçimin üzərinə yazılırdı. İndi xananın ``updated_at``-ı son seçimin
  anına çəkilir — gecikən sorğu «köhnə» sayılır. ``created_at`` (kilid saatı), dəyər və müəllif dəyişmir.
"""

from __future__ import annotations

from django.db.models import Q
from django.utils import timezone
from django.utils.translation import gettext as _

from core.rls import journal_unlock

from . import journal_mark_version as mark_version
from .models import ApprovalStatus, CourseOffering, Lesson, LessonMark


def hold_lesson(lesson) -> bool:
    """Dərsin açılışını kilidlə; kilid gözlənilən müddətdə dərs silinibsə ``False``."""
    CourseOffering.objects.select_for_update().filter(pk=lesson.offering_id).values_list("pk", flat=True).first()
    return Lesson.objects.filter(pk=lesson.pk).exists()


def hold_open_offerings(offerings) -> None:
    """Toplu bağlama: hələ açıq olan açılışlar BİR sorğu ilə, ``pk`` sırası ilə kilidlənir.

    ``NO KEY UPDATE`` ``save_marks``-ın ``FOR UPDATE``-i ilə ardıcıllaşır, amma açılışa istinad edən başqa yazıları
    (xarici açar yoxlaması) gözlətmir. Sxemlər yaradılmazdan ƏVVƏL çağırılır — əks halda sıra pozulur (deadlock)."""
    closed = Q(assessment_scheme__is_published=True, assessment_scheme__approval_status=ApprovalStatus.APPROVED)
    rows = offerings.exclude(closed).select_for_update(of=("self",), no_key=True)
    list(rows.order_by("pk").values_list("pk", flat=True))


def closed_answer(entries, report):
    """Bağlı jurnala yazı — ``save_marks``-ın cavabı."""
    if not report:
        return 0
    message = _("Jurnal bağlıdır — dəyişikliklər yazılmadı.")
    return {"written": 0, "rejected": 0, "locked": len(entries or []), "locked_reason": message}


def _chosen_at(entry, mark):
    """Son seçimin anı; heç bir vaxt gəlməyibsə (köhnə vərəq) — indi, amma xana artıq işarələnibsə ``None``."""
    chosen = entry.get("picked_at") or entry.get("typed_at")
    if chosen is None:
        seen = entry.get("seen_at")
        return timezone.now() if seen is not None and mark.updated_at <= seen else None
    return min(chosen, timezone.now())


def keep_last_choice(cells, existing, frozen) -> None:
    """Bazadakı dəyəri yenidən seçən və FƏRQLİ cavabsız göndərişi olan xanalar (``frozen`` — RİM / rəsmi düzəliş xaric).

    Adi yazı və təkrar göndəriş əlavə sorğu vermir: təkrarda xananın vaxtı artıq seçim anındadır."""
    rows = []
    for ids, entry in cells.items():
        mark, sent = existing.get(ids), entry.get("expected_sent")
        if mark is None or not sent or mark.pk in frozen:
            continue
        if not mark_version.matches(mark, f"{entry.get('status')}|{entry.get('score') or ''}"):
            continue
        parts = [part.strip() for part in str(sent).split(";")[: mark_version.SENT_LIMIT]]
        if all(not part or mark_version.matches(mark, part) for part in parts):
            continue  # cavabı itmiş sorğunun adi təkrarı
        chosen = _chosen_at(entry, mark)
        if chosen is not None and chosen > mark.updated_at:
            mark.updated_at = chosen
            rows.append(mark)
    if rows:
        with journal_unlock():  # dəyər dəyişmir — donmuş xananın trigger-i sorğunu yıxmasın
            LessonMark.objects.bulk_update(rows, ["updated_at"], batch_size=500)


__all__ = ["closed_answer", "hold_lesson", "hold_open_offerings", "keep_last_choice"]
