"""Apellyasiya — «Fənni tədris edən» və «Qərarı verən müəllim» (sahib 2026-10-21).

Sahib: «Orada sistem özü də göstərsin ki o fənni tədris edən kimdir — kimlər buna baxa biləcək aktiv
müəllimlərdən: fənnin öz müəllimi, yəni qrupun (həmin tələbənin qrupunda bu fənni keçən). … həmin müəllimin də
səhifəsində görünsün bu».

**Fənni tədris edən** (:func:`subject_teachers`) — sistem özü hesablayır:

1. tələbənin imtahan fənni (``exam.subject``) üzrə qeydiyyatları (``registrar.Enrollment``, ləğv olunmamış);
2. imtahan anını (``attempt.finished_at`` / müraciət vaxtı) əhatə edən dövrün açılışı; yoxdursa ən son dövr;
3. həmin açılışın jurnal sahibi (``offering.instructor``) + cədvəldə slotu aparan müəllimlər
   (``ScheduleSlot.instructor`` — bölünmüş tədris: seminar/laboratoriya);
4. heç biri yoxdursa — imtahanın müəllifi.

YALNIZ aktiv (``is_active``) hesablar, tələbənin özü heç vaxt. Bunlar «Qərarı verən müəllim» seçicisinin ilk
variantlarıdır; tək müəllim varsa defolt seçilir. Qalan variantlar — təşkilatda bal yaza bilən aktiv üzvlər
(``registrar.public.eligible_instructor_user_ids``, açılış formasının eyni siyahısı).

**Müəllim görünüşü** (:func:`teaching_appeals_queryset`) — müəllim YALNIZ öz tədris etdiyi açılışların (jurnal
sahibi və ya slot müəllimi) tələbələrinin həmin fənn üzrə apellyasiyalarını görür (yalnız-oxu; qərar hüququ yoxdur).
"""

from __future__ import annotations

from django.apps import apps as django_apps
from django.contrib.auth import get_user_model

from core.person_names import PATRONYMIC_LOOKUP, person_label

_DROPPED = "dropped"


def _person(user) -> str:
    if user is None:
        return ""
    return (user.get_full_name() or user.get_username()).strip()


def _enrollment_model():
    try:
        return django_apps.get_model("registrar", "Enrollment")
    except LookupError:  # registrar quraşdırılmayıb
        return None


def _appeal_moment(appeal):
    attempt = getattr(appeal, "attempt", None)
    moment = getattr(attempt, "finished_at", None) or getattr(appeal, "created_at", None)
    return moment.date() if moment else None


def _subject_offering_ids(appeal) -> list:
    """Tələbənin imtahan fənni üzrə açılışları — imtahan anının dövrü əvvəl, sonra ən son dövr."""
    exam = appeal.exam
    enrollment_model = _enrollment_model()
    if enrollment_model is None or not getattr(exam, "subject_id", None):
        return []
    rows = list(
        enrollment_model.objects.filter(
            student_id=appeal.student_id,
            offering__subject_id=exam.subject_id,
            offering__organization_id=exam.organization_id,
        )
        .exclude(status=_DROPPED)
        .values_list("offering_id", "offering__period__start_date", "offering__period__end_date")
    )
    if not rows:
        return []
    return _pick_offerings(rows, _appeal_moment(appeal))


def _pick_offerings(rows, moment) -> list:
    """``(offering_id, start, end)`` sətirlərindən imtahan anını əhatə edən dövr; yoxdursa ən son dövr."""
    covering = [pk for pk, start, end in rows if moment and start and end and start <= moment <= end]
    if covering:
        return covering
    latest = max((start for _pk, start, _end in rows if start), default=None)
    return [pk for pk, start, _end in rows if start == latest] or [rows[0][0]]


def _offering_teacher_ids(offering_ids) -> list:
    """Açılışların jurnal sahibi + cədvəl slotlarını aparan müəllimlər (sıra: sahib əvvəl)."""
    if not offering_ids:
        return []
    offering_model = django_apps.get_model("registrar", "CourseOffering")
    ordered = []
    for instructor_id in offering_model.objects.filter(pk__in=offering_ids).values_list("instructor_id", flat=True):
        if instructor_id and instructor_id not in ordered:
            ordered.append(instructor_id)
    try:
        slot_model = django_apps.get_model("registrar", "ScheduleSlot")
        slot_rows = slot_model.objects.filter(offering_id__in=offering_ids, instructor_id__isnull=False)
        if hasattr(slot_model, "deleted_at"):
            slot_rows = slot_rows.filter(deleted_at__isnull=True)
        for instructor_id in slot_rows.values_list("instructor_id", flat=True).distinct():
            if instructor_id not in ordered:
                ordered.append(instructor_id)
    except LookupError:
        pass
    return ordered


def _active_users_in_order(user_ids, *, exclude_id=None):
    ids = [pk for pk in user_ids if pk and pk != exclude_id]
    if not ids:
        return []
    by_id = {user.pk: user for user in get_user_model().objects.filter(pk__in=ids, is_active=True)}
    return [by_id[pk] for pk in ids if pk in by_id]


def subject_teachers(appeal) -> list:
    """«Fənni tədris edən» AKTİV müəllimlər (modul sənədinə bax); boşdursa imtahanın müəllifi."""
    cached = getattr(appeal, "_subject_teachers_cache", None)
    if cached is not None:
        return cached
    teachers = _active_users_in_order(
        _offering_teacher_ids(_subject_offering_ids(appeal)), exclude_id=appeal.student_id
    )
    if not teachers:
        teachers = _active_users_in_order([getattr(appeal.exam, "author_id", None)], exclude_id=appeal.student_id)
    appeal._subject_teachers_cache = teachers
    return teachers


def subject_teacher_names(appeal) -> str:
    return ", ".join(_person(user) for user in subject_teachers(appeal))


def attach_subject_teachers(appeals) -> list:
    """Siyahı sətirləri üçün ``appeal.subject_teacher_names`` (səhifədə ≤ 20 sətir — sətir başına 3 dar sorğu)."""
    for appeal in appeals:
        appeal.subject_teacher_names = subject_teacher_names(appeal)
    return appeals


def subject_teacher_map(appeals_qs) -> dict:
    """Toplu: ``{appeal_id: [User, ...]}`` — «fənni tədris edən» AKTİV müəllimlər (sahib 2026-12-19).

    :func:`subject_teachers` ilə eyni qayda (qeydiyyat → imtahan anının dövrü → jurnal sahibi + slot müəllimi),
    amma imtahan müəllifinə geri-DÜŞMƏ YOXDUR: statistikada müəllif ayrıca «İmtahanı yükləyən» sütunudur.
    Sətir sayından asılı olmayaraq sabit sayda sorğu (apellyasiya, qeydiyyat, açılış, slot, istifadəçi).
    """
    enrollment_model = _enrollment_model()
    if enrollment_model is None:
        return {}
    rows = list(
        appeals_qs.order_by().values(
            "id", "student_id", "exam__subject_id", "exam__organization_id", "attempt__finished_at", "created_at"
        )
    )
    rows = [row for row in rows if row["exam__subject_id"]]
    if not rows:
        return {}
    pairs = {}
    for student_id, subject_id, org_id, offering_id, start, end in (
        enrollment_model.objects.filter(
            student_id__in={row["student_id"] for row in rows},
            offering__subject_id__in={row["exam__subject_id"] for row in rows},
            offering__organization_id__in={row["exam__organization_id"] for row in rows},
        )
        .exclude(status=_DROPPED)
        .values_list(
            "student_id",
            "offering__subject_id",
            "offering__organization_id",
            "offering_id",
            "offering__period__start_date",
            "offering__period__end_date",
        )
    ):
        pairs.setdefault((student_id, subject_id, org_id), []).append((offering_id, start, end))
    picked = {}
    for row in rows:
        options = pairs.get((row["student_id"], row["exam__subject_id"], row["exam__organization_id"]))
        if options:
            moment = row["attempt__finished_at"] or row["created_at"]
            picked[row["id"]] = _pick_offerings(options, moment.date() if moment else None)
    offering_teachers = _teacher_ids_by_offering({pk for ids in picked.values() for pk in ids})
    users = {
        user.pk: user
        for user in get_user_model().objects.filter(
            pk__in={pk for ids in offering_teachers.values() for pk in ids}, is_active=True
        )
    }
    student_of = {row["id"]: row["student_id"] for row in rows}
    result = {}
    for appeal_id, offering_ids in picked.items():
        ordered = []
        for offering_id in offering_ids:
            for teacher_id in offering_teachers.get(offering_id, ()):
                if teacher_id in users and teacher_id != student_of[appeal_id] and teacher_id not in ordered:
                    ordered.append(teacher_id)
        result[appeal_id] = [users[pk] for pk in ordered]
    return result


def _teacher_ids_by_offering(offering_ids) -> dict:
    """``{offering_id: [jurnal sahibi, slot müəllimləri…]}`` — iki sorğu."""
    if not offering_ids:
        return {}
    offering_model = django_apps.get_model("registrar", "CourseOffering")
    out = {
        pk: ([instructor_id] if instructor_id else [])
        for pk, instructor_id in offering_model.objects.filter(pk__in=offering_ids).values_list("pk", "instructor_id")
    }
    try:
        slot_model = django_apps.get_model("registrar", "ScheduleSlot")
    except LookupError:
        return out
    slot_rows = slot_model.objects.filter(offering_id__in=offering_ids, instructor_id__isnull=False)
    if hasattr(slot_model, "deleted_at"):
        slot_rows = slot_rows.filter(deleted_at__isnull=True)
    for offering_id, instructor_id in slot_rows.values_list("offering_id", "instructor_id").distinct():
        ids = out.setdefault(offering_id, [])
        if instructor_id not in ids:
            ids.append(instructor_id)
    return out


def person_name(user) -> str:
    return _person(user)


def organization_teacher_ids(organization) -> set:
    if organization is None:
        return set()
    try:
        from apps.registrar.public import eligible_instructor_user_ids
    except ImportError:  # pragma: no cover — registrar yoxdur
        return set()
    return {int(pk) for pk in eligible_instructor_user_ids(organization=organization)}


def decision_teacher_options(appeal) -> dict:
    """Seçici üçün: ``{"subject": [...], "others": [...], "default_id": int|None}`` (yalnız aktiv, tələbəsiz)."""
    subject = subject_teachers(appeal)
    subject_ids = {user.pk for user in subject}
    other_ids = organization_teacher_ids(appeal.organization) - subject_ids - {appeal.student_id}
    others = list(
        get_user_model()
        .objects.filter(pk__in=other_ids, is_active=True)
        .select_related("profile")
        .order_by("last_name", "first_name", "username")
    )
    # Seçici: «Soyad Ad Ata adı» (sahib 2026-11-15); fənn müəllimlərinin ata adı bir sorğu ilə.
    patronymics = (
        dict(get_user_model().objects.filter(pk__in=subject_ids).values_list("pk", PATRONYMIC_LOOKUP))
        if subject_ids
        else {}
    )
    return {
        "subject": [
            {"id": user.pk, "label": person_label(user, patronymic=patronymics.get(user.pk) or "")} for user in subject
        ],
        "others": [{"id": user.pk, "label": person_label(user)} for user in others],
        "default_id": subject[0].pk if len(subject) == 1 else None,
    }


def resolve_decision_teacher(appeal, raw_value):
    """POST-dan gələn müəllim id-si → aktiv ``User`` (fənn müəllimi və ya təşkilatın müəllimi) və ya ``None``."""
    try:
        teacher_id = int(str(raw_value or "").strip())
    except (TypeError, ValueError):
        return None
    if teacher_id == appeal.student_id:
        return None
    allowed = {user.pk for user in subject_teachers(appeal)} | organization_teacher_ids(appeal.organization)
    if teacher_id not in allowed:
        return None
    return get_user_model().objects.filter(pk=teacher_id, is_active=True).first()


# ── Müəllim görünüşü ──────────────────────────────────────────────────────────


def taught_offering_ids(user, organization) -> list:
    """Bu müəllimin tədris etdiyi açılışlar (jurnal sahibi və ya cədvəl slotunun müəllimi) — ``teaching_scope``."""
    from .teaching_scope import taught_offering_ids as _taught

    return _taught(user, organization)


def teaching_appeals_queryset(user, organization):
    """Müəllimin tələbələrinin həmin fənn üzrə apellyasiyaları (bölünmüş jurnal payı daxil) — ``teaching_scope``."""
    from .teaching_scope import teaching_appeals_queryset as _queryset

    return _queryset(user, organization)


def teaches_appeal(user, appeal) -> bool:
    """Bu istifadəçi apellyasiyanın «fənni tədris edən» müəllimlərindəndirmi (yalnız-oxu baxış üçün)."""
    if not getattr(user, "is_authenticated", False) or user.pk == appeal.student_id:
        return False
    return any(teacher.pk == user.pk for teacher in subject_teachers(appeal))


__all__ = [
    "attach_subject_teachers",
    "decision_teacher_options",
    "organization_teacher_ids",
    "resolve_decision_teacher",
    "person_name",
    "subject_teacher_map",
    "subject_teacher_names",
    "subject_teachers",
    "taught_offering_ids",
    "teaches_appeal",
    "teaching_appeals_queryset",
]
