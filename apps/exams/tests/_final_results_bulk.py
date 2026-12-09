"""«Yekun imtahan nəticələri» üçün PROD MİQYASLI sintetik dəst (2026-12-09, sürət ölçmələri və büdcə testləri).

``seed(prefix, groups=300, students=20, subjects=6)`` — bir tədris ilində iki semestr (Payız + Yaz), hər semestrdə
``groups × students × subjects`` yazılış (defolt 36 000), hər açılışda dərslər + bal işarələri, yekun imtahan balları
(ilkin sətir + ~3 % apellyasiya + ~1 % güzəşt), ~3 % 25 % təkrar imtahan, bir qismi q/b (qayıb saatı). Hər şey
``bulk_create`` ilə — 36 000 yazılış bir neçə dəqiqəyə deyil, saniyələrə yaranır (servis yolu ~16 ms/yazılış).

Yalnız oxuma tərəfini (dəstin qurulması) ölçmək üçündür: siqnallar / audit işləmir, amma sxem (açılış, sxem,
dərs, işarə, yekun bal, bal sətirləri, təkrar imtahan, qrup / fakültə / ixtisas yolu) prod formasındadır.
"""

from __future__ import annotations

import datetime
import random
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.db import connection, transaction

from apps.accounts.models import UserProfile
from apps.organizations.models import AcademicPeriod, Membership, Organization, OrgUnit
from apps.registrar.models import (
    AssessmentScheme,
    CourseOffering,
    Curriculum,
    CurriculumSubject,
    Enrollment,
    ExamScoreEntry,
    FinalGrade,
    Lesson,
    LessonMark,
    Program,
    ResitRecord,
    StudentAcademicRecord,
    Subject,
)
from core.constants import AcademicPeriodType, OrganizationType, OrgUnitType
from core.rls import bypass_rls

User = get_user_model()
BATCH = 5000


def _units(org, prefix, groups):
    faculties = [
        OrgUnit.objects.create(organization=org, name=f"{prefix} Fakültə {i}", slug=f"{prefix}-f{i}",
                               unit_type=OrgUnitType.FACULTY)
        for i in range(max(1, min(8, groups // 30 or 1)))
    ]  # fmt: skip
    specialties = [
        OrgUnit.objects.create(organization=org, name=f"{prefix} İxtisas {i}", slug=f"{prefix}-s{i}",
                               unit_type=OrgUnitType.SPECIALTY, parent=faculties[i % len(faculties)])
        for i in range(max(1, groups // 8))
    ]  # fmt: skip
    chairs = [
        OrgUnit.objects.create(organization=org, name=f"{prefix} Kafedra {i}", slug=f"{prefix}-c{i}",
                               unit_type=OrgUnitType.CHAIR, parent=faculties[i % len(faculties)])
        for i in range(max(1, len(specialties) // 2))
    ]  # fmt: skip
    group_units = [
        OrgUnit.objects.create(organization=org, name=f"{100 + i} {prefix.upper()}", slug=f"{prefix}-g{i}",
                               unit_type=OrgUnitType.GROUP, parent=specialties[i % len(specialties)])
        for i in range(groups)
    ]  # fmt: skip
    return specialties, chairs, group_units


_LEVELS = ("elementary", "B1", "intermediate")


def _subject_name(index, subjects) -> str:
    """Hər semestrin ilk fənni səviyyəli xarici dildir (prod kimi: ~1/6 yazılış ayrıca qiymətləndirmə yolundadır)."""
    if index % subjects == 0:
        return f"Xarici dil-{index % 3 + 1} ({_LEVELS[index % 3]}) {index:03d}"
    return f"Fənn {index:03d}"


def seed(prefix, *, groups=300, students=20, subjects=6, lessons=12, seed_value=1209):
    """Dəsti qurur; ``{"org", "periods", "center"(None), "students"}`` qaytarır (mərkəz istifadəçisini çağıran yaradır)."""
    rng = random.Random(seed_value)
    with bypass_rls(), transaction.atomic():
        owner = User.objects.create_user(f"{prefix}_owner", f"{prefix}_owner@qku.edu.az", "pw")
        org = Organization.objects.create(
            name=f"{prefix} Univ", slug=f"{prefix}-univ", org_type=OrganizationType.UNIVERSITY, owner=owner,
            status="active", is_active=True,
        )  # fmt: skip
        teacher = User.objects.create_user(f"{prefix}_teacher", f"{prefix}_teacher@qku.edu.az", "pw")
        Membership.objects.create(user=teacher, organization=org, role=org.roles.get(name="teacher"), is_primary=True)
        specialties, chairs, group_units = _units(org, prefix, groups)
        periods = [
            AcademicPeriod.objects.create(
                organization=org, name=f"2025/2026 {name}", period_type=AcademicPeriodType.SEMESTER,
                academic_year="2025/2026", start_date=start, end_date=end, is_current=current,
            )
            for name, start, end, current in (
                ("Payız", "2025-09-15", "2026-01-31", True), ("Yaz", "2026-02-10", "2026-06-30", False)
            )
        ]  # fmt: skip
        curricula, programs = {}, {}
        subject_pool = Subject.objects.bulk_create(
            [
                Subject(organization=org, code=f"{prefix.upper()}{i:03d}", name=_subject_name(i, subjects), ects=4 + i % 3,
                        chair_unit=chairs[i % len(chairs)])
                for i in range(len(specialties) * subjects * 2)
            ]
        )  # fmt: skip
        plan_rows = []
        for index, specialty in enumerate(specialties):
            program = Program.objects.create(organization=org, code=f"{prefix}-P{index}", official_code="060501",
                                             name=f"Proq {index}")  # fmt: skip
            programs[specialty.pk] = program
            curriculum = Curriculum.objects.create(organization=org, program=program, admission_year=2025)
            curricula[specialty.pk] = curriculum
            for semester in (1, 2):
                for k in range(subjects):
                    subject = subject_pool[(index * subjects * 2 + (semester - 1) * subjects + k) % len(subject_pool)]
                    plan_rows.append(CurriculumSubject(organization=org, curriculum=curriculum, subject=subject,
                                                       semester_number=semester))  # fmt: skip
        CurriculumSubject.objects.bulk_create(plan_rows)
        plan = {}
        for row in plan_rows:
            plan.setdefault((row.curriculum_id, row.semester_number), []).append(row.subject)

        users = User.objects.bulk_create(
            [
                User(username=f"{prefix}_s{g}_{s}", email=f"{prefix}_s{g}_{s}@qku.edu.az", first_name=f"Ad{s}",
                     last_name=f"Soyad{g}x{s}", password="!")
                for g in range(groups) for s in range(students)
            ],
            batch_size=BATCH,
        )  # fmt: skip
        UserProfile.objects.bulk_create(
            [UserProfile(user=u, patronymic=f"Ata{i % 97}", fin=f"F{i:06d}"[:7]) for i, u in enumerate(users)],
            batch_size=BATCH,
            ignore_conflicts=True,
        )
        role = org.roles.get(name="student")
        Membership.objects.bulk_create(
            [Membership(user=u, organization=org, role=role, is_primary=True, is_active=True) for u in users],
            batch_size=BATCH,
        )
        records, student_group = [], {}
        for i, user in enumerate(users):
            group = group_units[i // students]
            specialty = specialties[(i // students) % len(specialties)]
            curriculum = curricula[specialty.pk]
            student_group[user.pk] = (group, curriculum)
            records.append(StudentAcademicRecord(organization=org, student=user, program=programs[specialty.pk],
                                                 curriculum=curriculum, group=group, admission_year=2025))  # fmt: skip
        StudentAcademicRecord.objects.bulk_create(records, batch_size=BATCH)

        offerings = {}
        for semester, period in enumerate(periods, start=1):
            batch = []
            for group in group_units:
                curriculum = curricula[specialties[group_units.index(group) % len(specialties)].pk]
                for subject in plan[(curriculum.pk, semester)]:
                    batch.append(CourseOffering(organization=org, subject=subject, period=period, group=group,
                                                instructor=teacher, lesson_hours=30))  # fmt: skip
            for offering in CourseOffering.objects.bulk_create(batch, batch_size=BATCH):
                offerings[(period.pk, offering.group_id, offering.subject_id)] = offering
        AssessmentScheme.objects.bulk_create(
            [AssessmentScheme(organization=org, offering=o) for o in offerings.values()],
            batch_size=BATCH,
            ignore_conflicts=True,
        )

        enrollments = []
        for semester, period in enumerate(periods, start=1):
            for user in users:
                group, curriculum = student_group[user.pk]
                for subject in plan[(curriculum.pk, semester)]:
                    offering = offerings[(period.pk, group.pk, subject.pk)]
                    barred = rng.random() < 0.04
                    enrollments.append(
                        Enrollment(
                            organization=org,
                            student=user,
                            offering=offering,
                            absence_hours=Decimal(14 if barred else rng.choice((0, 0, 2, 4))),
                        )
                    )
        enrollments = Enrollment.objects.bulk_create(enrollments, batch_size=BATCH)

        by_offering = {}
        for enrollment in enrollments:
            by_offering.setdefault(enrollment.offering_id, []).append(enrollment)
        lesson_rows = []
        for offering in offerings.values():
            start = offering.period.start_date if hasattr(offering.period, "start_date") else None
            base = datetime.date.fromisoformat(str(start)) if start else datetime.date(2025, 9, 15)
            for n in range(lessons):
                kind = "lecture" if n % 3 == 0 else "seminar"
                lesson_rows.append(Lesson(organization=org, offering=offering, date=base + datetime.timedelta(days=7 * n),
                                          kind=kind, hours=2, instructor=teacher))  # fmt: skip
        lesson_rows = Lesson.objects.bulk_create(lesson_rows, batch_size=BATCH)
        lessons_by_offering = {}
        for lesson in lesson_rows:
            lessons_by_offering.setdefault(lesson.offering_id, []).append(lesson)

        marks = []
        for offering_id, items in by_offering.items():
            for lesson in lessons_by_offering[offering_id]:
                for enrollment in items:
                    if lesson.kind == "lecture":
                        marks.append(
                            LessonMark(organization=org, lesson=lesson, enrollment=enrollment, status="present")
                        )
                    elif rng.random() < 0.8:
                        marks.append(LessonMark(organization=org, lesson=lesson, enrollment=enrollment,
                                                status="present", score=rng.randint(4, 10)))  # fmt: skip
            if len(marks) > 50000:
                LessonMark.objects.bulk_create(marks, batch_size=BATCH)
                marks = []
        LessonMark.objects.bulk_create(marks, batch_size=BATCH)

        grades, entries, resits = [], [], []
        for enrollment in enrollments:
            if rng.random() < 0.15:
                continue
            score = rng.randint(5, 50)
            grades.append(FinalGrade(organization=org, enrollment=enrollment, exam_score=Decimal(score)))
            entries.append(ExamScoreEntry(organization=org, enrollment=enrollment, kind="initial", assessment="final",
                                          new_score=Decimal(score), entered_by_name="seed"))  # fmt: skip
            roll = rng.random()
            if roll < 0.03:
                entries.append(ExamScoreEntry(organization=org, enrollment=enrollment, kind="appeal", assessment="final",
                                              old_score=Decimal(score), new_score=Decimal(min(50, score + 4)),
                                              entered_by_name="seed"))  # fmt: skip
            elif roll < 0.04:
                entries.append(ExamScoreEntry(organization=org, enrollment=enrollment, kind="concession",
                                              assessment="final", old_score=Decimal(score),
                                              new_score=Decimal(min(50, score + 2)), entered_by_name="seed"))  # fmt: skip
            if score < 17 and rng.random() < 0.3:
                resits.append(ResitRecord(organization=org, enrollment=enrollment, reason="exam", status="completed",
                                          resit_score=Decimal(rng.randint(10, 50))))  # fmt: skip
        FinalGrade.objects.bulk_create(grades, batch_size=BATCH)
        ExamScoreEntry.objects.bulk_create(entries, batch_size=BATCH)
        ResitRecord.objects.bulk_create(resits, batch_size=BATCH)
    with connection.cursor() as cursor:  # planlayıcı statistikası — prod kimi (ANALYZE tranzaksiyada da işləyir)
        cursor.execute("ANALYZE")
    return {"org": org, "periods": periods, "students": users, "enrollments": len(enrollments)}
