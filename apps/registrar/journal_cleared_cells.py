"""«Data bərpası» ilə qəsdən boşaldılmış xanaya köhnə qeyd özü qayıtmır (sahib 2026-12-26).

Müəllimin balı auditoriya kompüterinin brauzerində göndərilməmiş qalıb; bu arada RİM həmin xananı boşaldıb. Kompüter
yenidən açılanda vərəqin gördüyü dəyər («boş») bazadakı ilə üst-üstə düşürdü və köhnə bal jurnala qayıdırdı: boş xananın
«son dəyişmə vaxtı» yoxdur. Vaxt ``AuditLog``-dadır — boşaltma sətri xananın açarını (:data:`KEY`) saxlayır.

Yalnız GEC çatan qeydə (``age__`` → ``typed_at``) baxılır: açıq səhifədən adi yazı əlavə sorğu vermir. Boşaltmadan sonra
yazılan qeyd adi qayda ilə yazılır; əvvəl yazılan toqquşma sayılır və «Yazılmamış qeydlər»ə düşür.
"""

from __future__ import annotations

from . import journal_mark_version as mark_version

KEY = "cleared_cell"


def tag(lesson, enrollment) -> dict:
    """Boşaltmanın audit dəyişikliyinə əlavə — hansı xana."""
    return {KEY: f"{lesson.pk}__{enrollment.pk}"}


def accepts(mark, entry, actor_id) -> bool:
    """``mark_version.accepts``; vərəq gördüyü dəyəri göndərməyibsə (köhnə forma, daxili servis) yoxlanılmır."""
    return entry.get("expected") is None or mark_version.accepts(mark, entry, actor_id)


def revived(offering, cells, existing) -> set:
    """Boşaldılmadan ƏVVƏL yazılıb indi gec çatan xanalar — ``cells``-in açarları ``(dərs, qeydiyyat)``."""
    late = {ids: entry["typed_at"] for ids, entry in cells.items() if entry.get("typed_at") and ids not in existing}
    if not late:
        return set()
    from django.apps import apps

    from .grade_audit import _RESOURCE_PREFIX
    from .journal_full_edit import AUDIT_KIND

    rows = (
        apps.get_model("audit", "AuditLog")
        .objects.filter(
            organization_id=offering.organization_id,
            resource_type=f"{_RESOURCE_PREFIX}.{AUDIT_KIND}",
            resource_id=str(offering.pk),
            created_at__gte=min(late.values()),
        )
        .values_list("created_at", "changes")
    )
    by_key = {f"{lesson_id}__{enrollment_id}": (lesson_id, enrollment_id) for lesson_id, enrollment_id in late}
    found = set()
    for cleared_at, changes in rows:
        for change in changes or []:
            ids = by_key.get(change.get(KEY)) if isinstance(change, dict) else None
            if ids is not None and late[ids] <= cleared_at:
                found.add(ids)
    return found


__all__ = ["KEY", "accepts", "revived", "tag"]
