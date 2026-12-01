"""Ortaq jurnal: bir dərs növünü İKİ və daha çox müəllim öz yük payı ilə keçir (oxu, başlıq üçün).

Sahib 2026-12-01 (236 SBİO «Azərbaycan dilində işgüzar və akademik kommunikasiya», jurnal 17fa93a2): yükdə
Vəfa Hüseynzadə 45 saat + Solmaz Məmmədova 45 saat praktiki məşğələ (hər biri öz alt qrupuna), jurnal isə bir
dənədir. Başlıq «Cari jurnal sahibi: Vəfa» göstərir, tam (RİM / kafedra) görünüşdə plan 45 idi — yükdəki 90 yox.
«fənn saatı da aidiyyatlarda normalda necədirsə elə olsun».

* :func:`joint_teachers` — jurnalın cari müəllimləri (sahib, pay sahibləri, dərs müəllimləri arasında CARİ yük
  planı olanlar), yalnız ən azı bir növü iki müəllim bölüşəndə; əks halda boş (tək müəllim, mühazirə/seminar
  bölgüsü, patok, səviyyə jurnalı — dəyişmir).
* :func:`apply_joint_plan` — tam görünüşdə jurnalın planı = payların CƏMİ, növ çipində hər müəllimin öz
  keçirdiyi / planı (müəllimin öz başlığı ilə EYNİ sayım — :func:`journal_teaching_heading.own_lessons`).

Dəyişmir: dərslərin sayılması (``held_total``), q/b həddi (``exam_eligibility.lesson_hours_for`` →
``offering.lesson_hours``), «+ Yeni dərs» həddi (``hours_cap_error`` jurnal həddini və #544 öz pay həddini işlədir).
"""

from __future__ import annotations

from django.contrib.auth import get_user_model
from django.utils import timezone

_KIND_ORDER = ("lecture", "seminar", "lab")


def joint_teachers(offering, lessons) -> list:
    """``[{teacher, name, plan, scope, students, is_owner}]`` — ortaq jurnalın cari müəllimləri, yoxsa ``[]``.

    ``plan`` — müəllimin bu jurnala düşən yük planı (``current_plan``: növ → saat). ``students`` — müəllimin
    payındakı tələbə sayı (pay sətir-məhduddursa; aktiv yazılışlar), yoxsa ``None``. Sorğu: namizəd 2-dən azdırsa
    yalnız payların oxunuşu (offering-də memo)."""
    from core.language_level_rule import is_level_name

    from .journal_shares import active_shares, journal_scope
    from .journal_teaching_heading import _Teacher, current_plan

    if is_level_name(getattr(getattr(offering, "subject", None), "name", "")):
        return []  # səviyyə jurnalı (P-11, İ-5 …): plan səviyyə qrupundandır (#547, 105) — müəllim sayına vurulmur
    shares = {share.teacher_id: share for share in active_shares(offering)}
    candidates = {offering.instructor_id, *shares, *(lesson.instructor_id for lesson in lessons)}
    candidates.discard(None)
    if len(candidates) < 2:
        return []
    plans = {}
    for teacher_id in sorted(candidates):
        plan = {kind: int(hours) for kind, hours in current_plan(offering, _Teacher(teacher_id)).items() if hours}
        if plan:
            plans[teacher_id] = plan
    kinds = [kind for plan in plans.values() for kind in plan]
    if len(plans) < 2 or len(kinds) == len(set(kinds)):
        return []  # heç bir növü iki müəllim bölüşmür (mühazirə / seminar bölgüsü, patok) — köhnə başlıq
    enrolled = _enrolled_ids(offering) if any(share.enrollment_id_set for share in shares.values()) else set()
    rows = []
    for user in get_user_model().objects.filter(pk__in=plans).only("id", "first_name", "last_name", "username"):
        share = shares.get(user.pk)
        own_rows = share.enrollment_id_set & enrolled if share is not None and share.enrollment_id_set else None
        rows.append(
            {
                "teacher": user,
                "name": (user.get_full_name() or "").strip() or user.username,
                "plan": plans[user.pk],
                "scope": journal_scope(user, offering),
                "students": len(own_rows) if own_rows is not None else None,
                "is_owner": user.pk == offering.instructor_id,
            }
        )
    rows.sort(key=lambda row: (not row["is_owner"], row["name"]))
    return rows if len(rows) >= 2 else []


def _enrolled_ids(offering) -> set:
    from .models import Enrollment

    return {
        str(pk)
        for pk in Enrollment.objects.filter(offering_id=offering.pk, status=Enrollment.Status.ENROLLED).values_list(
            "pk", flat=True
        )
    }


def apply_joint_plan(offering, result, joint, lessons) -> None:
    """Tam görünüş: plan = yük paylarının cəmi; növ çipində ``shares`` (müəllim · keçirilmiş / öz planı) və
    ``unknown_held`` (müəllifi göstərilməyən keçirilmiş saat — hər müəllimin öz sayına da daxildir, öz başlığında
    olduğu kimi). ``held_total`` / ``scheduled_total`` (dərslərin sayılması) dəyişmir."""
    from .journal_teaching_heading import own_lessons
    from .practical_label import kind_choices

    today = timezone.localdate()
    labels = dict(kind_choices(offering))
    held = {}
    for item in joint:
        own = own_lessons(offering, lessons, item["teacher"], item["plan"], item["scope"])
        held[item["teacher"].pk] = _held_by_kind(own, today)
    by_kind = {row["kind"]: row for row in result["kinds"]}
    for kind in _KIND_ORDER:
        planned = [item for item in joint if kind in item["plan"]]
        if not planned:
            continue
        row = by_kind.get(kind)
        if row is None:
            row = {"kind": kind, "label": labels.get(kind, kind), "held": 0, "teachers": []}
            result["kinds"].append(row)
        row["planned"] = sum(item["plan"][kind] for item in planned)
        row["shares"] = [
            {"name": item["name"], "held": held[item["teacher"].pk].get(kind, 0), "planned": item["plan"][kind]}
            for item in planned
        ]
        row["unknown_held"] = sum(
            int(lesson.hours or 0)
            for lesson in lessons
            if lesson.kind == kind and lesson.instructor_id is None and (lesson.date is None or lesson.date <= today)
        )
    result["kinds"].sort(key=lambda row: _KIND_ORDER.index(row["kind"]) if row["kind"] in _KIND_ORDER else 9)
    total = sum(sum(item["plan"].values()) for item in joint)
    scheduled = result["scheduled_total"]
    result.update(
        total=total,
        remaining=max(0, total - scheduled),
        over=scheduled > total,
        completed=result["held_total"] >= total,
    )


def _held_by_kind(lessons, today) -> dict:
    held: dict = {}
    for lesson in lessons:
        if lesson.date is None or lesson.date <= today:
            held[lesson.kind] = held.get(lesson.kind, 0) + int(lesson.hours or 0)
    return held


def strip_teachers(offering, joint) -> list:
    """«Jurnalın müəllimləri» zolağı üçün: ad, növ (açılışın etiketi ilə) · saat, payın tələbə sayı."""
    if not joint:
        return []
    from .practical_label import kind_choices

    labels = dict(kind_choices(offering))
    return [
        {
            "name": item["name"],
            "kinds": [
                {"kind": kind, "label": labels.get(kind, kind), "hours": item["plan"][kind]}
                for kind in _KIND_ORDER
                if kind in item["plan"]
            ],
            "students": item["students"],
            "is_owner": item["is_owner"],
        }
        for item in joint
    ]
