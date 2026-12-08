"""Böyük «Yekun imtahan nəticələri» dəsti üçün test qurucusu (2026-12-09, sürət / sorğu büdcəsi testləri).

``build_scale`` — bir təşkilat, fakültə, ``groups`` qrup × ``students`` tələbə × ``subjects`` fənn (kurikulum ilə
məcburi yazılış), tələbələrin bir hissəsinə yekun imtahan balı. Qiymətlər müxtəlif olsun deyə bal tələbə və fənnə
görə dəyişir — beləliklə keçən / kəsilən / nəticəsiz sətirlərin hamısı olur.
"""

from __future__ import annotations

from django.contrib.auth import get_user_model

from apps.accounts.models import ProfileRole
from apps.exams.tests.test_exam_center_policy import _assign_user_to_org
from apps.organizations.models import AcademicPeriod, Membership, Organization, OrgUnit
from apps.registrar import finals, services
from apps.registrar.models import (
    Curriculum,
    CurriculumSubject,
    Enrollment,
    Program,
    StudentAcademicRecord,
    Subject,
)
from core.constants import AcademicPeriodType, OrganizationType, OrgUnitType
from core.rls import bypass_rls

User = get_user_model()


def build_scale(prefix, *, groups, students, subjects, scored_every=3):
    """Dəsti qurur; ``(org, period, center_user, [student_user, …])`` qaytarır."""
    with bypass_rls():
        owner = User.objects.create_user(f"{prefix}_owner", f"{prefix}_owner@qku.edu.az", "pw")
        org = Organization.objects.create(
            name=f"{prefix} Univ",
            slug=f"{prefix}-univ",
            org_type=OrganizationType.UNIVERSITY,
            owner=owner,
            status="active",
            is_active=True,
        )
        faculty = OrgUnit.objects.create(
            organization=org, name=f"{prefix} Fakültə", slug=f"{prefix}-fac", unit_type=OrgUnitType.FACULTY
        )
        period = AcademicPeriod.objects.create(
            organization=org,
            name="2024/2025 Payız",
            period_type=AcademicPeriodType.SEMESTER,
            academic_year="2024/2025",
            start_date="2024-09-01",
            end_date="2025-01-31",
            is_current=True,
        )
        program = Program.objects.create(organization=org, code=f"{prefix}-P", official_code="060501", name="Proq")
        curriculum = Curriculum.objects.create(organization=org, program=program, admission_year=2024)
        for index in range(subjects):
            subject = Subject.objects.create(
                organization=org, code=f"{prefix.upper()}{index}", name=f"Fənn {index}", ects=5 + index % 2
            )
            CurriculumSubject.objects.create(
                organization=org, curriculum=curriculum, subject=subject, semester_number=1
            )
        teacher = User.objects.create_user(f"{prefix}_teacher", f"{prefix}_teacher@qku.edu.az", "pw")
        Membership.objects.create(
            user=teacher, organization=org, role=org.roles.get(name="teacher"), is_primary=True, is_active=True
        )
        student_role = org.roles.get(name="student")
        people = []
        for g in range(groups):
            group = OrgUnit.objects.create(
                organization=org,
                name=f"{prefix.upper()}-{g + 1:02d}",
                slug=f"{prefix}-g{g}",
                unit_type=OrgUnitType.GROUP,
                parent=faculty,
            )
            for s in range(students):
                user = User.objects.create_user(f"{prefix}_s{g}_{s}", f"{prefix}_s{g}_{s}@qku.edu.az", "pw")
                Membership.objects.create(
                    user=user, organization=org, role=student_role, is_primary=True, is_active=True
                )
                record = StudentAcademicRecord.objects.create(
                    organization=org,
                    student=user,
                    program=program,
                    curriculum=curriculum,
                    group=group,
                    admission_year=2024,
                )
                services.enroll_mandatory_subjects(record=record, period=period, semester_number=1)
                people.append(user)
        enrollments = Enrollment.objects.filter(organization=org).select_related("offering").order_by("id")
        for index, enrollment in enumerate(enrollments):
            if index % scored_every == 0:
                finals.set_exam_score(enrollment=enrollment, score=10 + (index * 7) % 50, by_user=teacher)
        center = User.objects.create_user(f"{prefix}_center", f"{prefix}_center@qku.edu.az", "pw")
        _assign_user_to_org(center, org, ProfileRole.MEMBER, "exam_center_head")
    return org, period, center, people
