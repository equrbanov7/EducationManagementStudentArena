"""«İntensiv kurs» dialoqu: fənnin ADİ (rəsmi) saatı — «Fənn: 75 saat · 45 mühazirə · 30 seminar» (sahib 2026-12-06).

Sahib: «fənn seçiləndə onun adi saatı görünsün; intensivdə müəllim məs. 25 saat (15 mühazirə + 10 seminar) keçir,
qalan 50 saat (45−15, 30−10) passiv kimi avtomatik dolsun». Bu modul yalnız TƏKLİF verir — dialoqda rəsmi saat
sahələri bununla doldurulur, kafedra dəyişə bilər; saxlanan dəyər intensiv sətrin ``official_*_hours``-udur.

MƏNBƏ SIRASI (bir qrup üçün, növ üzrə):

1. «Dərs yükü»: həmin fənnin ADİ (``row_kind=teaching``) sətirlərində yazılmış rəsmi saat — əvvəl cari semestr,
   sonra istənilən; ən çox təkrarlanan dəst (bərabərlikdə böyüyü);
2. tədris planı (``CurriculumSubject``): aktiv planlarda fənnin mühazirə / seminar / laboratoriya saatı — ən çox
   təkrarlanan dəst.

Laboratoriya (sahib 2026-12-10: «burda laboratoriya yoxdu»): dialoqda ayrıca «Laboratoriya» sətri var — ``seminar``
yalnız seminardır, ``lab`` öz sütununa yazılır (əvvəl seminara qatılırdı).

«PRAKTİKİ MƏŞĞƏLƏ» təklifi (``practical``): fənnin cari semestrdəki adi sətirlərindən biri və ya aktiv jurnalı artıq
«Praktiki məşğələ»dirsə — dialoqda seçim əvvəlcədən qoyulur (kafedra dəyişə bilər).
"""

from __future__ import annotations

from collections import Counter

from django.apps import apps as django_apps
from django.db.models import Q

from core.http_ids import parse_uuid

from ..constants import RowKind
from ..models import TeachingTaskRow

_OFFICIAL = Q(official_lecture_hours__gt=0) | Q(official_seminar_hours__gt=0) | Q(official_lab_hours__gt=0)


def _most_common(triples) -> tuple | None:
    counter = Counter(t for t in triples if any(t))
    if not counter:
        return None
    return max(counter.items(), key=lambda item: (item[1], sum(item[0])))[0]


def _from_workload(organization, subject_id, period) -> tuple | None:
    rows = TeachingTaskRow.objects.filter(
        _OFFICIAL, organization=organization, subject_id=subject_id, row_kind=RowKind.TEACHING
    ).exclude(task__status="cancelled")
    fields = ("official_lecture_hours", "official_seminar_hours", "official_lab_hours")
    if period is not None:
        current = _most_common(rows.filter(period=period).values_list(*fields))
        if current:
            return current
    return _most_common(rows.values_list(*fields))


def _from_curriculum(organization, subject_id) -> tuple | None:
    CurriculumSubject = django_apps.get_model("registrar", "CurriculumSubject")
    rows = CurriculumSubject.objects.filter(
        organization=organization, subject_id=subject_id, curriculum__is_active=True
    ).values_list("lecture_hours", "seminar_hours", "lab_hours")
    return _most_common((int(a or 0), int(b or 0), int(c or 0)) for a, b, c in rows)


def subject_is_practical(organization, subject_id, period=None) -> bool:
    """Fənnin seminarı cari semestrdə «Praktiki məşğələ» kimi keçirilirmi — adi sətri və ya aktiv jurnalı üzrə."""
    rows = TeachingTaskRow.objects.filter(
        organization=organization, subject_id=subject_id, row_kind=RowKind.TEACHING, seminar_is_practical=True
    ).exclude(task__status="cancelled")
    if period is None:
        return rows.exists()
    if rows.filter(period=period).exists():
        return True
    CourseOffering = django_apps.get_model("registrar", "CourseOffering")
    return CourseOffering.objects.filter(
        organization=organization, subject_id=subject_id, period=period, is_active=True, seminar_is_practical=True
    ).exists()


def subject_norm_hours(*, organization, subject_id, period=None) -> dict:
    """``{"lecture", "seminar", "lab", "total", "source", "practical"}`` — tapılmasa sıfırlar və ``source=""``."""
    empty = {"lecture": 0, "seminar": 0, "lab": 0, "total": 0, "source": "", "practical": False}
    pk = parse_uuid(subject_id)
    if pk is None:
        return empty
    practical = subject_is_practical(organization, pk, period)
    found, source = _from_workload(organization, pk, period), "workload"
    if not found:
        found, source = _from_curriculum(organization, pk), "curriculum"
    if not found:
        return {**empty, "practical": practical}
    lecture, seminar, lab = (int(value or 0) for value in found)
    return {
        "lecture": lecture,
        "seminar": seminar,
        "lab": lab,
        "total": lecture + seminar + lab,
        "source": source,
        "practical": practical,
    }


__all__ = ["subject_is_practical", "subject_norm_hours"]
