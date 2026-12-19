"""İmtahan balı yazısında rədd olunan sətrin ADI (QA 2026-12-19, agent E / C3).

Vərəq açıq ikən tələbə başqa qrupa köçürülsə / xaric olunsa onun qeydiyyatı aktiv siyahıdan düşür. Yazıcı belə sətri
«aktiv deyil» kimi rədd edirdi, amma xəta siyahısında adın yerinə qeydiyyatın daxili UUID-i görünürdü. Burada ad
qeydiyyatın statusundan asılı olmayaraq oxunur; tapılmasa ümumi mətn qaytarılır (UUID heç vaxt göstərilmir).
"""

from __future__ import annotations

from django.utils.translation import pgettext

from core.http_ids import parse_uuid

from .models import Enrollment


def inactive_label(key, offering=None) -> str:
    enrollment_id = parse_uuid(key)
    row = None
    if enrollment_id is not None:
        query = Enrollment.objects.filter(pk=enrollment_id).select_related("student")
        if offering is not None:
            query = query.filter(offering_id=offering.pk)
        row = query.first()
    if row is None or row.student is None:
        return pgettext("registrar.exam_score", "Siyahıda olmayan tələbə")
    return row.student.get_full_name() or row.student.username


__all__ = ["inactive_label"]
