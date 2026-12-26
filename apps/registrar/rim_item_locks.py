"""RİM-in rəsmi düzəliş etdiyi bal müəllim üçün bağlıdır — dərs xanasından başqa tablar (QA 2026-12-26).

Dərs xanasında bu qayda çoxdan var (``gradebook_marks`` / ``rim_cell_locks``). Midterm/kollokvium, sərbəst iş, kurs işi
və fərdi yaradıcılıq işində isə düzəliş edilmiş bal açıq qalırdı: müəllim sənədlə yazılmış balı səssiz əvəz edirdi.

QAYDA: xananın geri alınmamış rəsmi düzəlişi varsa, müəllim yolları onu nə dəyişir, nə silir. Düzəlişin özü və geri
alınması (``item_corrections`` / ``correction_reversals``), İmtahan Mərkəzinin yazısı (``exam_score_*``) və imtahan →
Midterm sinxronu (``midterm_bridge``) bu moduldan keçmir — öz qaydaları ilə yazır.
"""

from __future__ import annotations

REASON = "corrected"  # ``component_score_rows.skip`` səbəbi; ``journal_edit_windows.LOCK_CORRECTED`` ilə eyni kod


def component_keys(offering, enrollment_ids) -> set:
    """``{(komponent, qeydiyyat)}`` (mətn) — verilən tələbələrin düzəlişli komponent balları."""
    from .models import ComponentScoreCorrection

    ids = {key for key in (_uuid(value) for value in enrollment_ids) if key is not None}
    if not ids:
        return set()
    rows = ComponentScoreCorrection.objects.filter(
        component__offering=offering, enrollment_id__in=ids, reversal__isnull=True
    ).values_list("component_id", "enrollment_id")
    return {(str(component), str(enrollment)) for component, enrollment in rows}


def selfwork_keys(offering, enrollment_ids) -> set:
    """``{(mövzu, qeydiyyat)}`` (UUID) — düzəlişli sərbəst iş xanaları."""
    from .models import SelfWorkCorrection

    return set(
        SelfWorkCorrection.objects.filter(
            topic__offering=offering, enrollment_id__in=list(enrollment_ids), reversal__isnull=True
        ).values_list("topic_id", "enrollment_id")
    )


def coursework_corrected(enrollment) -> bool:
    from .models import CourseWorkCorrection

    return CourseWorkCorrection.objects.filter(enrollment=enrollment, reversal__isnull=True).exists()


def message() -> str:
    """Kilidin səbəbi — dərs xanasındakı ilə eyni mətn."""
    from .journal_edit_windows import LOCK_CORRECTED, lock_message

    return lock_message(LOCK_CORRECTED)


def locked_cells(entries) -> list:
    """Avtomatik yazı cavabının ``locked_cells``-i: ``kollokvium_version.screen``-in işarələdiyi xanalar.

    Klient xananı bazadakı bala qaytarıb bağlayır; müəllimin yazdığı dəyər «Yazılmamış qeydlər»də qalır."""
    return [
        {
            "key": f"{entry['component_id']}__{entry['enrollment_id']}",
            "code": REASON,
            "value": entry["corrected_value"],
            "written_at": "",
            "lock_at": "",
            "message": message(),
        }
        for entry in entries
        if "corrected_value" in entry
    ]


def _uuid(value):
    import uuid

    try:
        return uuid.UUID(str(value))
    except (TypeError, ValueError, AttributeError):
        return None


__all__ = ["REASON", "component_keys", "coursework_corrected", "locked_cells", "message", "selfwork_keys"]
