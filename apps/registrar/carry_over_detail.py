"""«Əvvəlki jurnal» çipinin TARİXLİ izahı — hər köçürülmüş qeyd öz günü ilə (sahib 2026-12-01).

NİYƏ
────
Birləşmə (``guest_merge``) ilə tələbə əkiz/əvvəlki jurnaldan hədəf jurnala keçəndə
qayıb saatı limit hesabına köçürülür, ballar isə əvvəlki qeydiyyatda qalır. Hədəf
sətirdə yalnız xülasə çipi var idi («əvvəlki jurnal 2 q/b · 9 bal») — tələbə və
müəllim cari jurnalda hər yerdə «i/e» görüb «bu q/b haradandır?» deyə çaşırdı.

Sahibin qərarı: qeydlər SİLİNMİR, izah AÇIQ olur — hər q/b / bal öz tarixi, dərs
növü, saatı və gəldiyi jurnal (qrup) ilə göstərilir. Bu modul YALNIZ görünüşdür:
heç bir sayğac, hədd və ya məlumat dəyişmir.

MƏNBƏ
─────
Siyahı :func:`guest_merge.carry_over_map` ilə EYNİ işarələrdən qurulur (orada
onsuz da yaddaşdadır — əlavə sorğu yoxdur). ``with_entry_score=False`` olan isti
yollar (hər işarə yazılışı) siyahını qurmur.
"""

from __future__ import annotations

from .models import AttendanceStatus

#: Status → jurnalın öz qısaltması (qrid və tələbə cədvəli də bu hərfləri yazır).
STATUS_SHORT = {
    AttendanceStatus.ABSENT: "q/b",
    AttendanceStatus.PRESENT: "i/e",
    AttendanceStatus.EXCUSED: "üq",
}


def mark_item(mark, source) -> dict:
    """Bir köçürülmüş işarə → görünüş sətri (tarix, növ, saat, status, bal, mənbə jurnal)."""
    lesson = mark.lesson
    offering = source.offering
    return {
        "date": lesson.date,
        "start_time": lesson.start_time,
        "end_time": lesson.end_time,
        "kind": lesson.kind,
        "kind_display": lesson.get_kind_display(),
        "hours": lesson.hours,
        "status": mark.status,
        "status_short": STATUS_SHORT.get(mark.status, ""),
        "is_absent": mark.status == AttendanceStatus.ABSENT,
        "score": mark.score,
        "group": getattr(offering.group, "name", "") or "",
        "subject": getattr(offering.subject, "name", "") or "",
        "source_enrollment_id": str(source.pk),
        "_order": (lesson.date, lesson.start_time is None, lesson.start_time, lesson.created_at),
    }


def sort_items(items: list) -> list:
    """Tarix → saat (saatsız dərs sonda) → yaranma sırası; daxili sıra açarı çıxarılır."""
    items.sort(key=lambda item: item["_order"])
    for item in items:
        item.pop("_order", None)
    return items


def carry_for_enrollments(enrollment_ids) -> dict:
    """``{hədəf_enrollment_id: carry_over xülasəsi + items}`` — tələbə görünüşləri üçün.

    ⚠️ Çağıran YALNIZ tələbənin ÖZ qeydiyyatlarını ötürür (kabinet bölmələri
    ``student=request.user`` süzgəcindən keçmiş sətirləri verir) — başqa
    tələbənin əvvəlki qeydləri bu yolla heç vaxt görünmür.
    """
    from .guest_merge import carry_over_map

    ids = [value for value in enrollment_ids if value]
    return carry_over_map(ids) if ids else {}
