"""Reyestr qruplarının tələbələrini kursa əlavə etmək — «Qrup əlavə et» və kurs yaradılması üçün TƏK yol (2026-12-01).

Əvvəl məntiq ``views/teacher/groups.AddMembersBulkView``-un içində idi. Sahib 2026-12-01: kurs yaradılanda seçilən
fənn üzrə müəllimin dərs dediyi qruplar avtomatik əlavə olunur — eyni qayda (aktiv tələbələr, qrup adı
``CourseMembership.group_name``-ə, dərs deyilməyən qrup audit jurnalına) burada bir dəfə yazılıb.

Çağıran tranzaksiyanı özü açır (bulk view: ``transaction.atomic`` — audit alınmasa əlavə də geri qaytarılır).
"""

from __future__ import annotations

from django.contrib.auth import get_user_model

from apps.courses.models import CourseMembership
from apps.registrar.public import course_groups
from core.audit import log_action
from core.constants import AuditAction

User = get_user_model()


def _audit_foreign_group_add(request, actor, course, organization, group, added, candidates) -> None:
    """Audit 2026-09-28 SA-09: müəllim DƏRS DEMƏDİYİ qrupu kursa əlavə edir — kim, hansı kursa, neçə tələbə."""
    log_action(
        action=AuditAction.UPDATE,
        user=actor,
        organization=organization,
        obj=course,
        request=request,
        resource_type="courses.course_group_add_untaught",
        resource_id=str(course.pk),
        resource_repr=(course.title or "")[:255],
        new_values={"group_id": str(group.pk), "group_name": group.name, "added": added, "candidates": candidates},
        reason=f"courses: untaught group «{group.name}» bulk-added to course",
    )


def attach_registry_groups(*, course, organization, groups, teacher, request=None, notify=True) -> int:
    """Qrupların aktiv tələbələrini kursa ``student`` kimi yazır; yeni üzvlərin sayını qaytarır.

    * mövcud üzvlük toxunulmur, yalnız qrupsuz tələbə üzvlüyünə qrup adı yazılır;
    * ``notify`` — «Yeni kurs təyin edildi» bildirişi (qaralama kurs yaradılanda VERİLMİR: tələbə onu görmür);
    * müəllimin cari dövrdə dərs demədiyi qrup audit jurnalına düşür.
    """
    if not groups:
        return 0
    from apps.notifications.public import notify_course_membership_assigned

    student_ids_by_group = course_groups.group_student_ids(organization=organization, groups=groups, teacher=teacher)
    taught_ids = course_groups.taught_group_ids(organization=organization, teacher=teacher)
    allowed_users = User.objects.filter(is_active=True)
    if organization is not None:
        allowed_users = allowed_users.filter(profile__organization=organization)

    added_count = 0
    for group in groups:
        ids = student_ids_by_group.get(group.pk) or []
        group_added = 0
        for student in allowed_users.filter(pk__in=ids).order_by("pk"):
            membership, created = CourseMembership.objects.get_or_create(
                course=course,
                user=student,
                defaults={"role": "student", "group_name": group.name},
            )
            previous_group_name = membership.group_name or ""
            if created:
                added_count += 1
                group_added += 1
            elif membership.role == "student" and not previous_group_name.strip():
                membership.group_name = group.name
                membership.save(update_fields=["group_name"])
            else:
                continue
            if notify:
                notify_course_membership_assigned(
                    membership=membership,
                    created=created,
                    previous_group_name=previous_group_name,
                )
        if group.pk not in taught_ids:
            _audit_foreign_group_add(request, teacher, course, organization, group, group_added, len(ids))
    return added_count


def attach_subject_groups(*, course, organization, subject_id, teacher, request=None) -> tuple[list, int]:
    """Müəllimin cari dövrdə ``subject_id`` fənni üzrə dərs dediyi qrupları kursa əlavə edir (bildirişsiz).

    Qaytarır: ``(qrup adları, əlavə olunan tələbə sayı)``.
    """
    rows = course_groups.taught_subject_rows(organization=organization, teacher=teacher)
    wanted = next((row for row in rows if row["id"] == str(subject_id)), None)
    if wanted is None:
        return [], 0
    groups = course_groups.resolve_groups(organization=organization, group_ids=[g["id"] for g in wanted["groups"]])
    added = attach_registry_groups(
        course=course, organization=organization, groups=groups, teacher=teacher, request=request, notify=False
    )
    return [group.name for group in groups], added


def subject_rows_for_course(course) -> list[dict]:
    """«Kursu redaktə et» fənn seçicisi (2026-12-05): kurs sahibinin cari dövrdə dərs dediyi fənlər + kursun HAZIRKI
    fənni (sahib artıq həmin fənni demirsə də seçili görünsün və saxlanılanda itməsin). Sətir forması
    ``taught_subject_rows`` ilə eynidir."""
    rows = course_groups.taught_subject_rows(organization=course.organization, teacher=course.owner)
    current = course.subject if course.subject_id else None
    if current is not None and all(row["id"] != str(current.pk) for row in rows):
        rows.append({"id": str(current.pk), "code": current.code or "", "name": current.name or "", "groups": []})
    return rows


__all__ = ["attach_registry_groups", "attach_subject_groups", "subject_rows_for_course"]
