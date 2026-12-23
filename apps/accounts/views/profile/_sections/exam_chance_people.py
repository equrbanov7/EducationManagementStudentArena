"""«Yenidən imtahan cəhdi» bölməsi — tələbə kimliyi (ata adı + qrup) və ön-doldurma köməkçiləri (2026-10-24).

Sahib: «Eyni qrupda eyni adlı iki tələbəni ayırmaq çətindir» — çiplərdə və «Son verilən cəhd hüquqları»
cədvəlində ata adı (``UserProfile.patronymic``) və cari qrup göstərilir. Hamısı TOPLU sorğudur (N+1 yox):

* :func:`identity_map` — ``{user_id: {"patronymic", "group"}}``; qrup = cari aktiv akademik qeydin qrupu
  (``StudentAcademicRecord`` — reyestr), yoxdursa təşkilatdakı kohort (``StudentGroup``) adları;
* :func:`selected_student_ids` — ``chance_student`` parametri (vergüllə id siyahısı, ≤ 60);
* :func:`search_students` — ad / ata adı / istifadəçi adı / qrup üzrə dözümlü axtarış (≤ 40);
* :func:`student_links` — tapılmış tələbənin qrupunu (il, semestr, qrup) açan süzgəc parametrləri.
"""

from __future__ import annotations

from django.utils import timezone

#: Bir jurnalın bütün tələbələri (imtahan sehrbazının «icazə ver» keçidi, 2026-12-23).
MAX_SELECTED = 60
STUDENT_RESULT_LIMIT = 40


def selected_student_ids(raw) -> list[int]:
    ids: list[int] = []
    for part in str(raw or "").split(","):
        part = part.strip()
        if part.isdigit() and int(part) not in ids:
            ids.append(int(part))
        if len(ids) >= MAX_SELECTED:
            break
    return ids


def search_students(organization, query):
    """Org üzvləri arasında qrup adı / istifadəçi adı / ad-soyad axtarışı."""
    from django.contrib.auth import get_user_model
    from django.db.models import Q

    from apps.exams.public import unit_student_record_filter
    from apps.organizations.public import organization_user_queryset
    from core.search_text import code_regex, fold_regex, tokens_of

    User = get_user_model()
    # 2026-09-14 (W5 `w5left`, tapşırıq 1): qrup adı ilə axtarış reyestr qrupunu da
    # tapır (cari aktiv `StudentAcademicRecord.group` — `unit_assignment` ilə eyni şərt).
    # 2026-09-26 (sahib): dözümlü axtarış — tokenlər VƏ, hər token sahələr arasında
    # VƏ YA; adlar az/ing hərf qatlaması, qrup adı kod rejimi («234king» → «234 K ing»).
    # Qrup şərtləri öz təşkilat/aktiv-qeyd şərti ilə EYNİ `Q`-dadır (tək JOIN dəsti).
    tokens = tokens_of(query)
    if not tokens:
        return []
    condition = Q()
    for token in tokens:
        name_rx = fold_regex(token)
        code_rx = code_regex(token)
        condition &= (
            Q(username__iregex=name_rx)
            | Q(first_name__iregex=name_rx)
            | Q(last_name__iregex=name_rx)
            | Q(profile__patronymic__iregex=name_rx)  # 2026-10-24: ata adı ilə də (eyni adlı tələbələr)
            | Q(
                student_groups_as_student__organization=organization,
                student_groups_as_student__name__iregex=code_rx,
            )
            | Q(
                academic_records__organization=organization,
                academic_records__group__name__iregex=code_rx,
                **unit_student_record_filter("academic_records__"),
            )
        )
    return list(
        organization_user_queryset(organization, queryset=User.objects.filter(condition))
        .distinct()
        .order_by("first_name", "last_name", "username")[:STUDENT_RESULT_LIMIT]
    )


def student_links(organization, student_ids, all_periods, period) -> dict:
    """``student_id`` → tələbənin qrupunu açan süzgəc parametrləri (tək sorğu).

    Seçilmiş semestrdə jurnalı varsa o, yoxdursa sonuncu başlamış semestrdəki (məzun / başqa semestrin tələbəsi)."""
    if not student_ids or period is None:
        return {}
    from apps.registrar.models import Enrollment

    by_id = {item.id: item for item in all_periods}
    today = timezone.localdate()
    best: dict = {}
    for student_id, period_id, group_id in (
        Enrollment.objects.filter(
            organization=organization,
            student_id__in=student_ids,
            status=Enrollment.Status.ENROLLED,
            offering__is_active=True,
            offering__group__isnull=False,
        )
        .order_by("offering__group__name")
        .values_list("student_id", "offering__period_id", "offering__group_id")
        .distinct()
    ):
        found = by_id.get(period_id)
        if found is None:
            continue
        rank = (found.id == period.id, found.start_date <= today, found.start_date)
        if student_id not in best or rank > best[student_id][0]:
            best[student_id] = rank, found, group_id
    return {
        student_id: {
            "chance_year": found.year_display,
            "chance_period": str(found.id),
            "chance_group": str(group_id),
            "chance_student": str(student_id),
        }
        for student_id, (_rank, found, group_id) in best.items()
    }


def identity_map(organization, user_ids) -> dict:
    """``{user_id: {"patronymic": str, "group": str}}`` — ata adı və cari qrup (toplu, 3 sorğu)."""
    from django.apps import apps as django_apps

    from apps.accounts.models import UserProfile
    from apps.exams.public import unit_student_record_filter
    from core.person_names import clean_name_part

    user_ids = sorted({uid for uid in user_ids if uid})
    result = {uid: {"patronymic": "", "group": ""} for uid in user_ids}
    if not user_ids:
        return result
    for user_id, patronymic in UserProfile.objects.filter(user_id__in=user_ids).values_list("user_id", "patronymic"):
        result[user_id]["patronymic"] = clean_name_part(patronymic)
    if organization is None:
        return result

    record_model = django_apps.get_model("registrar", "StudentAcademicRecord")
    rows = (
        record_model.objects.filter(
            organization=organization,
            student_id__in=user_ids,
            group__isnull=False,
            **unit_student_record_filter(""),
        )
        .order_by("student_id", "-created_at")
        .values_list("student_id", "group__name")
    )
    for student_id, group_name in rows:
        if not result[student_id]["group"]:
            result[student_id]["group"] = group_name or ""

    missing = [uid for uid, info in result.items() if not info["group"]]
    if missing:
        group_model = django_apps.get_model("exams", "StudentGroup")
        names: dict = {}
        for student_id, name in (
            group_model.objects.filter(organization=organization, students__in=missing)
            .order_by("name")
            .values_list("students", "name")
        ):
            names.setdefault(student_id, []).append(name)
        for student_id, group_names in names.items():
            result[student_id]["group"] = ", ".join(group_names[:2])
    return result


__all__ = ["MAX_SELECTED", "identity_map", "search_students", "selected_student_ids", "student_links"]
