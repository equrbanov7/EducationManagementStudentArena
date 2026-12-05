"""«Yekun qiymət» tabında tələbə sətrinin izahı — «niyə bu bal?» modalı (sahib 2026-12-05).

Sahib: «tələbənin üzərinə o xətdə sətrə klik edərkən modal açılsın, niyə o qiymətdi göstərsin — ayın tarixini və
aldığı balı, qb və s. yığılan balı göstərsin».  Modal hər hissəni (davamiyyət, Midterm, seminar / laboratoriya və ya
fərdi yaradıcılıq işi) tarixli qeydləri və düsturu ilə açır, sonda hissələrin cəmi «İmtahana qədər bal»a çatır.

YALNIZ GÖRÜNÜŞDÜR: heç bir rəqəm burada yenidən hesablanmır — hissələrin dəyəri kanonik
``EntryParts``-dan (``gradebook_components.entry_parts_for``) gəlir; buradakı terminlər (balların siyahısı, məxrəc,
0 sayılan çatışmayan qiymət) həmin hesabın GİRİŞLƏRİDİR.  Sətir başına sorğu yoxdur: dərs işarələri
``get_final_breakdown``-un onsuz da oxuduğu toplu sorğudandır, Midterm balları onun ``kscore_map``-ındandır;
yalnız «fərdi yaradıcılıq işi» fənnində açılış üzrə BİR sorğu əlavə olunur.
"""

from __future__ import annotations

from decimal import Decimal

from apps.registrar import activity_kinds
from apps.registrar.models import AttendanceStatus, LessonKind

ZERO = Decimal("0")

#: Sətir növünün qısa yazısı (modal siyahısı) — ``AttendanceStatus`` → jurnal qridinin işarəsi.
STATUS_SHORT = {
    AttendanceStatus.ABSENT: "q/b",
    AttendanceStatus.EXCUSED: "üq",
    AttendanceStatus.PRESENT: "i/e",
}


def _lesson_items(marks, practical=False):
    """Tələbənin bu jurnaldakı qeydləri, tarixə görə: tarix, növ, saat, status, bal.

    Növün adı açılışın «praktiki» bayrağı ilə BİR dəfə (``kind_label``) — ``Lesson.get_kind_display`` hər dərsdə
    açılışı oxuyardı (sətir başına sorğu)."""
    from apps.registrar.practical_label import kind_label

    items = []
    for mark in marks:
        lesson = mark.lesson
        items.append(
            {
                "date": lesson.date,
                "kind": lesson.kind,
                "kind_display": kind_label(lesson.kind, practical=practical),
                "hours": int(lesson.hours or 0),
                "status": mark.status,
                "status_short": STATUS_SHORT.get(mark.status, "—"),
                "is_absent": mark.status == AttendanceStatus.ABSENT,
                "score": mark.score,
            }
        )
    items.sort(key=lambda item: (item["date"] is None, item["date"]))
    return items


def _terms(scores, missing=0):
    """Toplama sətri üçün terminlər: ballar + minimum-2 qaydası ilə 0 sayılan çatışmayan qiymətlər."""
    return [*scores, *([ZERO] * int(missing or 0))]


def _activity(items, detail):
    """Aktivlik (seminar / laboratoriya ortası) düsturunun girişləri — ``ActivityDetail`` ilə eyni balları göstərir."""
    if detail is None:
        return None
    seminar = [i["score"] for i in items if i["score"] is not None and i["kind"] == LessonKind.SEMINAR]
    lab = [i["score"] for i in items if i["score"] is not None and i["kind"] == LessonKind.LAB]
    if detail.split:
        return {
            "split": True,
            "seminar_terms": seminar,
            "lab_terms": lab,
            "seminar_count": len(seminar),
            "lab_count": len(lab),
            "seminar_mean": detail.seminar_mean,
            "lab_mean": detail.lab_mean,
            "seminar_part": detail.seminar_part,
            "lab_part": detail.lab_part,
            "value": detail.value,
        }
    scored = [i["score"] for i in items if i["score"] is not None]
    count = len(scored)
    missing = int(detail.missing or 0)
    return {
        "split": False,
        "terms": _terms(scored, missing),
        "count": count,
        "missing": missing,
        "divisor": count + missing,
        "sum": sum(scored, ZERO),
        "value": detail.value,
    }


def _attendance(row, breakdown):
    eligibility = row["eligibility"]
    parts = row["parts"]
    return {
        "lesson_hours": breakdown["lesson_hours"],
        "absence_hours": row["absence_hours"],
        "present_hours": max(Decimal(breakdown["lesson_hours"] or 0) - Decimal(row["absence_hours"] or 0), ZERO),
        "allowed_hours": row["allowed_absence"],
        "limit_percent": eligibility.get("limit_percent"),
        "barred": bool(parts.attendance_barred) if parts is not None else bool(row["barred"]),
        "exempt": bool(eligibility.get("exempt")),
        "hours_known": bool(eligibility.get("hours_known")),
        "value": parts.attendance if parts is not None else row["dav"],
    }


def _creative_scores(offering, breakdown):
    """«Fərdi yaradıcılıq işi» balı + tarixi — açılış üzrə BİR sorğu (yalnız həmin fənlərdə)."""
    if not breakdown.get("creative"):
        return {}
    from apps.registrar import creative_work
    from apps.registrar.models import ComponentScore

    rows = ComponentScore.objects.filter(component__offering=offering, component__kind=creative_work.KIND).values_list(
        "enrollment_id", "score", "updated_at"
    )
    return {enrollment_id: {"score": score, "date": updated_at} for enrollment_id, score, updated_at in rows}


def attach(breakdown, offering, *, kolls, kscore_map):
    """Hər sətrə ``explain`` lüğəti qoş (Midterm rejimi); keçmiş dövrlərdə modal yoxdur."""
    if not breakdown.get("standard"):
        return breakdown
    creative = _creative_scores(offering, breakdown)
    simple = not breakdown.get("level")  # səviyyə fənni öz qaydası ilə (say əsaslı) — düstur göstərilmir
    for row in breakdown["rows"]:
        parts = row["parts"]
        items = _lesson_items(row.pop("marks", ()), practical=breakdown.get("practical"))
        enrollment_id = row["enrollment"].id
        row["explain"] = {
            "items": items,
            "absent_items": sum(1 for item in items if item["is_absent"]),
            "attendance": _attendance(row, breakdown),
            "midterm": [
                {
                    "name": component.name,
                    "date": component.held_on,
                    "score": kscore_map.get((enrollment_id, component.id)),
                    "max": component.max_score,
                }
                for component in kolls
            ],
            "activity": (
                _activity(items, parts.activity_detail)
                if simple and parts is not None and not parts.creative and not breakdown.get("business")
                else None
            ),
            "creative": creative.get(enrollment_id),
            "formulas": simple,
        }
    return breakdown


def subject_bits(entry_batch, offering, lessons) -> int:
    """Fənnin seminar / lab maskası — sütun adı üçün.  5 + 5 qaydası açıqdırsa maska onsuz da oxunub (eyni toplu
    dəyər, əlavə sorğu yoxdur); söndürülübsə hesab maskanı işlətmir — ad keçirilmiş dərslərin növündən gəlir
    (``lessons`` artıq oxunub)."""
    flags = getattr(entry_batch, "flags", None)
    if flags is not None and flags.activity_split:
        bits = entry_batch.activity_bits_for(offering.id)
        return activity_kinds.resolve(bits) if bits is not None else activity_kinds.bits_for_offering(offering)
    kinds = {lesson.kind for lesson in lessons}
    return (activity_kinds.SEMINAR_BIT if LessonKind.SEMINAR in kinds else 0) | (
        activity_kinds.LAB_BIT if LessonKind.LAB in kinds else 0
    )


def activity_label(breakdown) -> str:
    """Aktivlik sütununun adı fənnə görə (sahib 2026-12-05: «aktivlik yazmasın — fənnə görə seminar; həm seminar
    həm lab varsa 2-sini yazsın»): ``seminar`` / ``lab`` / ``both`` (şablonda tərcümə olunur)."""
    bits = activity_kinds.resolve(breakdown.get("activity_bits"))
    if breakdown.get("activity_split") or bits & activity_kinds.BOTH == activity_kinds.BOTH:
        return "both"
    if bits & activity_kinds.LAB_BIT:
        return activity_kinds.LAB
    return activity_kinds.SEMINAR


__all__ = ["activity_label", "attach", "subject_bits"]
