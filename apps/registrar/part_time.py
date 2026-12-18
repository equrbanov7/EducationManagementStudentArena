"""Qiyabi tələbə əlaməti — fəallıq balının minimum qiymət sayı üçün TƏK mənbə (sahib 2026-12-03).

Sahib: «qiyabilərdə, 2 yox 1 qiymət bəs edir hər şeyə, bütün fənlərə aiddir». Minimum-2 qaydası
(:func:`core.academic_rules.activity_min_count`, RİM ``academic.activity_min_two``) qiyabi tələbədə 1-dir
(RİM ``academic.activity_part_time_one``).

QİYABİ — tələbənin təşkilatdakı HƏR HANSI akademik qeydi (``StudentAcademicRecord``) qiyabidir:

* qeydin öz forması ``education_form = part_time``, VƏ YA
* qeydin qrupunun forması (``OrgUnit.settings.education_form = part_time`` — qrup kodu qaydası, «4 rəqəm →
  qiyabi», sahib 2026-10-25; ``fix_group_education_form`` onu saxlayır).

Əlamət yalnız LAZIM OLANDA oxunur: minimum qayda yalnız tələbənin 1 (minimumdan az) qiyməti olanda nəticəni
dəyişir (:func:`apps.registrar.activity_kinds.effective_min_count`), ona görə çağıranlar dəyəri tənbəl verir —
toplu dəstdə bütün tələbələr üçün TƏK sorğu (:class:`PendingPartTime`), tək sətirdə bir ``EXISTS``
(:func:`student_is_part_time`).  Heç kimin 1 qiyməti yoxdursa sorğu ümumiyyətlə olmur.

İNTENSİV KURS (sahib 2026-12-07): intensiv jurnalda (``CourseOffering.course_format = intensive``) da 1 qiymət
kifayətdir — qiyabi kimi, eyni RİM açarı ilə.  Əlamət açılışa aiddir (tələbəyə yox): yüklənmiş açılışdan sorğusuz
oxunur (:func:`is_intensive`, :func:`intensive_or`); toplu SQL güzgüləri onu öz açılış sorğusunda oxuyur.
"""

from __future__ import annotations

from collections import defaultdict
from functools import partial

from django.db.models import Q

PART_TIME = "part_time"
INTENSIVE = "intensive"  # ``registrar.CourseFormat.INTENSIVE`` (modul modelləri idxal etmir)


def part_time_q(prefix: str = "") -> Q:
    """``StudentAcademicRecord`` sətrinin qiyabi şərti (``prefix`` — sorğu modelindən qeydə gedən yol)."""
    return Q(**{f"{prefix}education_form": PART_TIME}) | Q(**{f"{prefix}group__settings__education_form": PART_TIME})


def _records():
    from apps.registrar.models import StudentAcademicRecord

    return StudentAcademicRecord.objects


def part_time_student_ids(organization_id, student_ids) -> frozenset:
    """Verilmiş tələbələrdən qiyabi olanlar (``str(student_id)`` dəsti) — TƏK sorğu.

    ``student_ids`` siyahı və ya alt-sorğu (``queryset.values("student_id")``) ola bilər."""
    if organization_id is None:
        return frozenset()
    rows = (
        _records()
        .filter(part_time_q(), organization_id=organization_id, student_id__in=student_ids)
        .values_list("student_id", flat=True)
        .distinct()
    )
    return frozenset(str(student_id) for student_id in rows)


def student_is_part_time(enrollment) -> bool:
    """Tək yazılışın tələbəsi qiyabidirmi (bir ``EXISTS`` sorğusu)."""
    student_id = getattr(enrollment, "student_id", None)
    organization_id = getattr(enrollment, "organization_id", None)
    if student_id is None or organization_id is None:
        return False
    return _records().filter(part_time_q(), organization_id=organization_id, student_id=student_id).exists()


def is_intensive(offering) -> bool:
    """Açılış intensiv kursdur (sahib 2026-12-07: fəallıqda 1 qiymət kifayətdir) — yüklənmiş obyektdən, sorğusuz.

    Sahibin təsdiqlədiyi «intensiv tədris olunan» adi jurnallar da (:mod:`.intensive_grading`, MR-001690)."""
    return graded_as_intensive(getattr(offering, "course_format", None), getattr(offering, "pk", None))


def graded_as_intensive(course_format, offering_id) -> bool:
    """Toplu SQL güzgüləri üçün: açılışın formatı + id-si → fəallıqda 1 qiymət qaydası."""
    from .intensive_grading import is_listed

    return course_format == INTENSIVE or is_listed(offering_id)


def intensive_or(enrollment, part_time):
    """``part_time=`` dəyəri intensiv jurnalı da əhatə etsin: intensivdirsə ``True``, deyilsə verilmiş (tənbəl)
    qiyabi əlaməti.  Açılış (``course_format`` sahəsi ilə) yaddaşdadırsa qərar indi (sorğusuz); deyilsə tənbəl —
    yalnız tələbənin qiymət sayı minimumdan az olanda oxunur."""
    state = getattr(enrollment, "_state", None)
    offering = state.fields_cache.get("offering") if state is not None else None
    deferred = getattr(offering, "get_deferred_fields", None)
    if offering is None or (deferred is not None and "course_format" in deferred()):
        return partial(_intensive_or, enrollment, part_time)
    return True if is_intensive(offering) else part_time


def _intensive_or(enrollment, part_time) -> bool:
    return is_intensive(enrollment.offering) or resolve(part_time)


def resolve(value) -> bool:
    """Hazır ``bool``, tənbəl çağırış və ya ``None`` (əyani) → ``bool``."""
    if callable(value):
        value = value()
    return bool(value)


#: Təşkilatın qiyabi qruplarının keşi: ``organization_id → (vaxt, qiyabi qrup id-ləri)``. ``offering_is_part_time``
#: səviyyə qaydasının 37 çağırış yerindən (döngülərdə) çağırılır — təşkilat başına TƏK sorğu, qısa müddət saxlanılır
#: (qrupun forması dəyişəndə ≤ TTL gecikmə; qrup obyekti yaddaşdadırsa həmişə dəqiq, sorğusuz).
_GROUP_FORM_TTL_SECONDS = 120
_group_form_cache: dict = {}


def _settings_part_time(settings) -> bool:
    return isinstance(settings, dict) and settings.get("education_form") == PART_TIME


def _part_time_group_ids(organization_id) -> frozenset:
    import time

    now = time.monotonic()
    hit = _group_form_cache.get(organization_id)
    if hit is not None and now - hit[0] < _GROUP_FORM_TTL_SECONDS:
        return hit[1]
    from apps.organizations.models import OrgUnit

    ids = frozenset(
        str(pk)
        for pk in OrgUnit.objects.filter(
            organization_id=organization_id, settings__education_form=PART_TIME
        ).values_list("pk", flat=True)
    )
    _group_form_cache[organization_id] = (now, ids)
    return ids


def offering_is_part_time(offering) -> bool:
    """Açılış QİYABİ qrupun jurnalıdır (``OrgUnit.settings.education_form = part_time``, qrup kodu qaydası).

    Sahib 2026-12-18: «Xarici dildə işgüzar və akademik kommunikasiya-1/2/3» əyanilərdə 10 + 10 + 10 / 70-dir,
    qiyabilərdə isə universitet standartı — Midterm 30 (bax :func:`apps.registrar.language_level_grading.is_level`).
    Qrup yaddaşdadırsa sorğusuz; deyilsə təşkilatın qiyabi qrupları bir sorğu ilə (keşlə) oxunur."""
    group_id = getattr(offering, "group_id", None)
    if group_id is None:
        return False
    state = getattr(offering, "_state", None)
    group = state.fields_cache.get("group") if state is not None else None
    if group is not None:
        return _settings_part_time(getattr(group, "settings", None))
    organization_id = getattr(offering, "organization_id", None)
    if organization_id is None:
        return False
    return str(group_id) in _part_time_group_ids(organization_id)


class PendingPartTime:
    """Toplu dəstin tələbələri — İLK ehtiyacda hamısı təşkilat başına TƏK sorğu ilə oxunur.

    ``students`` — ``{organization_id: student_ids}`` (siyahı / alt-sorğu) və ya ``(organization_id, student_id)``
    cütləri."""

    __slots__ = ("_students", "_ids")

    def __init__(self, students):
        if isinstance(students, dict):
            self._students = dict(students)
        else:
            grouped: dict = defaultdict(set)
            for organization_id, student_id in students:
                if organization_id is not None and student_id is not None:
                    grouped[organization_id].add(student_id)
            self._students = dict(grouped)
        self._ids = None

    @classmethod
    def for_enrollments(cls, enrollments) -> PendingPartTime:
        return cls((e.organization_id, e.student_id) for e in enrollments or ())

    def covers(self, organization_id, student_id) -> bool:
        """Tələbə dəstdədirmi (yoxdursa çağıran tək-sətir yoluna keçir)."""
        student_ids = self._students.get(organization_id)
        return isinstance(student_ids, set) and student_id in student_ids

    def get(self, student_id) -> bool:
        if self._ids is None:
            ids: set = set()
            for organization_id, student_ids in self._students.items():
                ids |= part_time_student_ids(organization_id, student_ids)
            self._ids = frozenset(ids)
        return str(student_id) in self._ids

    def lazy(self, student_id):
        """``EntryRule.part_time`` / ``compose_from_totals(part_time=…)`` üçün tənbəl dəyər."""
        return partial(self.get, student_id)


__all__ = [
    "INTENSIVE",
    "graded_as_intensive",
    "PART_TIME",
    "PendingPartTime",
    "intensive_or",
    "is_intensive",
    "offering_is_part_time",
    "part_time_q",
    "part_time_student_ids",
    "resolve",
    "student_is_part_time",
]
