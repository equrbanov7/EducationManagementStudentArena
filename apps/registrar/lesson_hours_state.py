"""Növ üzrə PLAN və YAZILMIŞ saat — hədd, «Yeni dərs» modalı və yoxlama hesabatı üçün TƏK hesab (sahib 2026-12-23).

Sahib: «müəllimin seminar planı 15-dirsə 15-dən, mühazirə planı 30-dursa 30-dan artıq yaza bilməsin».

ÖLÇÜ — akademik saat (``Lesson.hours``: 1 və ya 2), dərs sayı deyil; jurnal başlığı da saatla göstərir.

PLAN (bir tələbə üçün):

* müəllimin bu növdə öz yükü varsa — jurnalın başlığında GÖRDÜYÜ rəqəm (``journal_teaching_heading.teacher_plans``).
  2026-12-23-ə qədər hədd yalnız fənnin rəsmi saatı idi: yükü 15, fənnin rəsmi saatı 30 olan müəllim başlıqda
  «15 / 15» görüb 16-cı saatı yaza bilirdi (rəsmi saata qalan fərq «Passiv» dərslərlə dolur, adi dərslə yox).
  Alt qruplu dərsdə (Lab-1 / Lab-2) başlıq alt qrupların cəmidir (60) — hədd BİR alt qrupun planıdır (30);
* yük fənnin bir qrup saatından böyükdürsə (iki alt qrupun saatı alt qrupsuz yazılır) — bir qrupun saatı; tədris
  planı yükdən azdırsa, müəllimin gördüyü yük saatı üstündür;
* həmkarlı jurnalda (növü iki müəllim bölüşür) — müəllimin öz planı və öz dərsləri;
* müəllimin yükü tapılmırsa — fənnin saatı (``lesson_hours_cap.planned_kind_hours``); o da yoxdursa plan NAMƏLUMDUR
  (0) və heç nə bloklanmır.

YAZILMIŞ — «Passiv» olmayan dərslər, bir tələbəyə düşən saat; alt qrupa yazılan dərs yalnız həmin alt qrupa sayılır
(bir alt qrupun artıq saatı başqasının qalan saatını bağlamır).
"""

from __future__ import annotations

from dataclasses import dataclass

from .models import Lesson

KINDS = ("lecture", "seminar", "lab")


def counted_lessons(offering, *, exclude=None) -> list:
    """Jurnalın saata sayılan (passiv olmayan) dərsləri."""
    rows = Lesson.objects.filter(organization_id=offering.organization_id, offering=offering, is_passive=False)
    if exclude is not None:
        rows = rows.exclude(pk=exclude)
    return list(rows.only("kind", "hours", "lab_group", "seminar_group", "is_passive", "instructor_id"))


def _group_of(lesson):
    return getattr(lesson, "lab_group", None) or getattr(lesson, "seminar_group", None)


@dataclass(frozen=True)
class KindState:
    """Bir növün planı (``planned``; 0 — naməlum) və sayılan dərsləri.

    ``by_group=False`` — müəllim növün yalnız BİR alt qrupunu aparır (Lab-2 həmkarınındır): dərsi hansı alt qrupa
    yazmasından asılı olmayaraq öz ən çox saatı sayılır."""

    kind: str
    planned: int
    lessons: tuple
    by_group: bool = True

    def used(self, group=None) -> int:
        """Yazılmış saat: ``group`` alt qrupunun tələbəsi üçün; ``None`` — bütün qrupa dərs (ən dolu tələbə)."""
        from .lab_groups import per_student_hours

        if group is None or not self.by_group:
            return per_student_hours(self.lessons)
        return sum(int(row.hours or 0) for row in self.lessons if _group_of(row) in (None, group))

    def used_with(self, group, hours, extra_group) -> int:
        """``group`` tələbəsinin saatı — ``extra_group`` alt qrupuna (``None`` = hamıya) ``hours`` saat əlavə olunsa."""
        from .lab_groups import per_student_hours

        hours = int(hours or 0)
        if group is None or not self.by_group:
            key = "extra_group" if self.kind == "lab" else "extra_seminar_group"
            return per_student_hours(self.lessons, extra_hours=hours, **{key: extra_group})
        return self.used(group) + (hours if extra_group in (None, group) else 0)

    def groups(self) -> list:
        return sorted({_group_of(row) for row in self.lessons} - {None})


def kind_state(offering, kind, teacher, lessons, *, split=False) -> KindState:
    """``teacher`` — DƏRSİN müəllimi (yalnız ``pk``); ``split`` — yazılan dərs alt qrupundur."""
    from .lesson_hours_cap import planned_kind_hours

    rows = tuple(row for row in lessons if row.kind == kind)
    own, single = _teacher_hours(offering, teacher)
    own_hours, one_group = int(own.get(kind) or 0), int(single.get(kind) or 0)
    if own_hours <= 0:
        return KindState(kind, planned_kind_hours(offering).get(kind, 0), rows)
    split = split or any(_group_of(row) for row in rows)
    planned = (one_group or own_hours) if split else own_hours
    kept = _own_share(offering, kind, teacher, lessons, own)
    if kept is not None:
        return KindState(kind, planned, kept, by_group=own_hours > one_group > 0)
    subject = planned_kind_hours(offering).get(kind, 0)
    if planned > subject:
        from .plan_hours_load import workload_hours_for_offering

        subject = max(subject, int(workload_hours_for_offering(offering).get(kind) or 0))
    return KindState(kind, min(planned, subject) if subject else planned, rows)


def _teacher_hours(offering, teacher):
    if getattr(teacher, "pk", None) is None:
        return {}, {}
    from .journal_teaching_heading import teacher_plans

    return teacher_plans(offering, teacher)


def _own_share(offering, kind, teacher, lessons, own):
    """Növü cari planı olan başqa müəllim də keçirsə — yalnız bu müəllimin dərsləri (başlıqla eyni tərif), yoxsa ``None``."""
    from .journal_teaching_heading import _co_teacher_kinds, _without_co_teachers, share_rows

    mine = [row for row in lessons if row.kind == kind]
    if not any(row.instructor_id not in (None, teacher.pk) for row in mine):
        return None
    co_kinds = _co_teacher_kinds(offering, mine, own, teacher)
    if not any(kind in kinds for kinds in co_kinds.values()):
        return None
    return tuple(_without_co_teachers(mine, co_kinds, share_rows(offering, teacher)))


def viewer_teacher(offering, viewer, lessons):
    """Modal göstəricisi kimin payını göstərsin: jurnalın öz müəllimidirsə — özü, əks halda (RİM) jurnalın sahibi."""
    from .journal_shares import active_shares

    if viewer is not None and (
        viewer.pk == offering.instructor_id
        or any(share.teacher_id == viewer.pk for share in active_shares(offering))
        or any(row.instructor_id == viewer.pk for row in lessons)
    ):
        return viewer
    return offering.instructor


__all__ = ["KINDS", "KindState", "counted_lessons", "kind_state", "viewer_teacher"]
