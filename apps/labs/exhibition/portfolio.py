"""Şəxsi portfolio — istifadəçinin sərgi zallarına göndərdiyi öz işləri («Sərgidəki işlərim»)."""

from __future__ import annotations

from ..models.exhibition import ExhibitionWork
from .service import MAX_WORKS, Viewer, work_data


def my_works(viewer: Viewer) -> list[dict]:
    """İstifadəçinin öz göndərdiyi işlər (bütün zallar) — şəxsi portfolio."""
    if viewer.organization is None:
        return []
    rows = (
        ExhibitionWork.objects.filter(
            organization=viewer.organization, submitted_by=viewer.user, exhibition__is_archived=False
        )
        .select_related("exhibition__unit", "exhibition__created_by", "submitted_by")
        .order_by("-created_at")[:MAX_WORKS]
    )
    out = []
    for work in rows:
        hall = work.exhibition
        managed = viewer.manages(hall)
        public = hall.is_open and hall.is_approved
        if managed or public:  # bağlanmış zaldakı işin şəkli də verilmir (get_work ilə eyni qayda)
            place = {"hall": str(hall.pk), "hall_title": hall.title, "hall_open": public or managed}
            out.append({**work_data(viewer, work, managed), **place})
    return out
