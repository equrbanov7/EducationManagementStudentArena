"""RİM-in yazdığı xana müəllim üçün SON variantdır (sahib 2026-12-19, QA I/B6).

PROBLEM: RİM «Data bərpası» ilə kilidli q/b-ni i/e edirdi (səbəb + audit), amma yazı xananın köhnə ``created_at``-ını
saxlayır və heç bir iz qoymurdu — ``journal_edit_windows.lock_deadline`` i/e-yə müəllimin İLK yazılışından 24 saat
verdiyi üçün müəllim RİM-in düzəlişini səbəbsiz geri çevirə bilirdi.

QAYDA: xananın HAZIRKI dəyərini jurnalın müəllimi OLMAYAN aktor yazıbsa (``LessonMark.entered_by``) — bu RİM /
İKT rəhbəri / superadmin / təşkilat sahibi yazısıdır (jurnala birbaşa yaza bilən, amma müəllim olmayanlar məhz
``journal_full_edit.rim_override`` aktorlarıdır) — müəllim onu DƏYİŞƏ BİLMƏZ: kilid kodu ``LOCK_CORRECTED`` (grid
mətni «rəsmi düzəliş edilib … RİM-ə müraciət»). Rəsmi (sənədli) düzəlişdən fərqi: RİM «Data bərpası» rejimində
(``override_locks``) onu yenə dəyişə bilir.

MODEL DƏYİŞMİR: işarə ``entered_by``-dan törədilir. «Jurnalın müəllimi» = açılışın müəllimi + bu jurnalın hər hansı
dərsinin müəllimi (``Lesson.instructor``) + bölünmüş jurnalın pay sahibləri (``JournalShare``, keçmiş paylar da).
Beləcə həm RİM olan, həm də bu jurnalın müəllimi olan istifadəçinin adi yazısı «RİM düzəlişi» sayılmır, köhnə
müəllimin öz dərslərindəki yazısı da. Xananı yazan aktorun ÖZÜ (``actor_id``) üçün kilid yoxdur — adi pəncərələr
işləyir. Sorğu: müəllimdən başqasının yazdığı xana yoxdursa 0, varsa 2.
"""

from __future__ import annotations


def _teacher_ids(offering) -> set:
    from .models import JournalShare, Lesson

    ids = {offering.instructor_id}
    ids.update(
        Lesson.objects.filter(offering_id=offering.pk, instructor_id__isnull=False)
        .values_list("instructor_id", flat=True)
        .distinct()
    )
    ids.update(JournalShare.objects.filter(offering_id=offering.pk).values_list("teacher_id", flat=True))
    ids.discard(None)
    return ids


def admin_mark_ids(offering, marks, *, actor_id=None) -> set:
    """Hazırkı dəyərini jurnalın müəllimi olmayan aktorun (RİM) yazdığı xanalar — ``actor_id`` özü yazdıqları xaric."""
    candidates = [
        mark
        for mark in marks
        if mark is not None
        and mark.entered_by_id is not None
        and mark.entered_by_id != actor_id
        and mark.entered_by_id != offering.instructor_id
    ]
    if not candidates:
        return set()
    teachers = _teacher_ids(offering)
    return {mark.pk for mark in candidates if mark.entered_by_id not in teachers}


def lock_grid(journal, offering, viewer) -> None:
    """Grid: RİM-in yazdığı xana baxana (müəllimə) kilidli görünür — kod ``corrected`` (kilid dialoqu + «RİM-ə
    müraciət»). «Data bərpası» rejimində RİM üçün ``journal_full_edit._unlock_grid`` onu yenə açır."""
    from .journal_edit_windows import LOCK_CORRECTED

    cells = [
        cell
        for row in (journal or {}).get("rows", [])
        for cell in row.get("cells", [])
        if cell.get("mark") is not None and not cell.get("passive") and not cell.get("off_group")
    ]
    ids = admin_mark_ids(offering, [cell["mark"] for cell in cells], actor_id=getattr(viewer, "pk", None))
    for cell in cells:
        if cell["mark"].pk in ids and not cell.get("corrected"):
            cell.update(locked=True, writable=False, lock_reason=LOCK_CORRECTED, lock_at="", lock_next="")


__all__ = ["admin_mark_ids", "lock_grid"]
