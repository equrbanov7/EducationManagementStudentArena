"""Kabinet filmləri üçün tam uydurma universitet (yalnız lokal `ems_tourvid_*` bazası).

İşə salma (reponun kökündə, DATABASE_URL lokal sınaq bazasına yönəlmiş halda):

    TUTORIAL_PASSWORD='…' python manage.py shell < tools/tutorials/role_tours/demo_university.py

Adlar qəsdən tanınan nümunə soyadlarıdır (Nümunəli, Örnəkli, Sınaqlı …) — ekranda heç bir
real şəxs görünmür. Skript təkrar işə salına bilər.
"""

import datetime as dt
import os
import random

from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import make_password
from django.db import connection
from django.utils import timezone

from apps.organizations.models import AcademicPeriod, Membership, Organization, OrgUnit, Role
from apps.registrar import gradebook, schedule, services
from apps.registrar.models import (
    CourseOffering,
    Curriculum,
    CurriculumSubject,
    Enrollment,
    Lesson,
    LessonMark,
    Program,
    StudentAcademicRecord,
    Subject,
)
from core.constants import AcademicPeriodType, OrganizationType, OrgUnitType, RoleScopeType
from core.rls import bypass_rls
from core.rls_pooling import rls_worker_atomic
from core.roles import ProfileRole

if not connection.settings_dict["NAME"].startswith("ems_tourvid"):
    raise SystemExit("Yalnız ems_tourvid_* bazasında işləyir.")
PASSWORD = make_password(os.environ["TUTORIAL_PASSWORD"])

U = get_user_model()
rnd = random.Random(20261220)
TODAY = timezone.localdate()
SLUG = "qerbi-kaspi-universiteti"

MALE = "Murad Tural Elnur Rəşad Kamran Nicat Orxan Fərid Anar Ruslan Emil Samir Ülvi Cavid Elçin Vüqar".split()
FEMALE = "Aysel Günel Nərmin Leyla Aytac Fidan Səbinə Türkan Nigar Lalə Ləman Könül Aygün Sevinc Zəhra Mədinə".split()
SURNAMES = ["Nümunəli", "Örnəkli", "Sınaqlı", "Misallı", "Təlimli", "Nümunəzadə", "Örnəkzadə", "Sınaqzadə", "Məşqli"]


def person(username, first, last, email=None):
    user, _ = U.objects.get_or_create(username=username, defaults={"email": email or f"{username}@numune.test"})
    user.first_name, user.last_name, user.is_active = first, last, True
    user.password = PASSWORD
    user.save()
    return user


def settle(user, org, profile_role, group=None, program=""):
    p = user.profile
    p.organization = org
    p.organization_type = OrganizationType.UNIVERSITY
    p.role = profile_role
    for name, value in (("password_change_required", False), ("email_verified", True)):
        if hasattr(p, name):
            setattr(p, name, value)
    if group is not None:
        p.student_university_name = org.name
        p.student_specialization = program
        p.student_group_number = group.name
    p.save()


def unit(org, kind, name, parent=None):
    row, _ = OrgUnit.objects.get_or_create(
        organization=org, name=name, unit_type=kind, defaults={"parent": parent}
    )
    return row


def member(org, user, role_name, scope=None):
    role = Role.objects.get(organization=org, name=role_name)
    scoped = role.scope_type in {RoleScopeType.UNIT, RoleScopeType.COURSE}
    Membership.objects.update_or_create(
        user=user,
        organization=org,
        role=role,
        scope_unit=scope if scoped else None,
        defaults={"is_primary": True, "is_active": True},
    )


FACULTIES = {
    "Mühəndislik və tətbiqi elmlər fakültəsi": {
        "Kompüter elmləri kafedrası": [("050631", "Kompüter elmləri", ["KE-241", "KE-251"])],
        "İnformasiya texnologiyaları kafedrası": [("050616", "İnformasiya texnologiyaları", ["İT-242", "İT-252"])],
    },
    "İqtisadiyyat və idarəetmə fakültəsi": {
        "Biznes idarəetməsi kafedrası": [("050407", "Biznesin idarə edilməsi", ["Bİ-243"])],
        "Maliyyə və mühasibat kafedrası": [("050411", "Maliyyə", ["MAL-254"])],
    },
    "Humanitar elmlər fakültəsi": {
        "Filologiya kafedrası": [("050205", "Filologiya", ["FİL-245"])],
        "Psixologiya kafedrası": [("050212", "Psixologiya", ["PSX-256"])],
    },
}
SUBJECTS = {
    "Kompüter elmləri": [
        ("KE-201", "Verilənlərin strukturu və alqoritmlər", 6),
        ("KE-205", "Obyektyönümlü proqramlaşdırma", 6),
        ("RİY-104", "Diskret riyaziyyat", 5),
        ("KE-212", "Kompüter arxitekturası", 4),
    ],
    "İnformasiya texnologiyaları": [
        ("İT-203", "Verilənlər bazası sistemləri", 6),
        ("İT-207", "Veb proqramlaşdırma", 6),
        ("İT-210", "Kompüter şəbəkələri", 5),
        ("RİY-104", "Diskret riyaziyyat", 5),
    ],
    "Biznesin idarə edilməsi": [
        ("Bİ-201", "Menecment", 6),
        ("Bİ-206", "Marketinq", 5),
        ("İQT-110", "Mikroiqtisadiyyat", 6),
    ],
    "Maliyyə": [("MAL-202", "Maliyyə uçotu", 6), ("MAL-208", "Bank işi", 5), ("İQT-110", "Mikroiqtisadiyyat", 6)],
    "Filologiya": [("FİL-201", "Azərbaycan ədəbiyyatı tarixi", 6), ("FİL-209", "Ümumi dilçilik", 5)],
    "Psixologiya": [("PSX-201", "Ümumi psixologiya", 6), ("PSX-206", "Sosial psixologiya", 5)],
}
TOPICS = [
    "Fənnə giriş və əsas anlayışlar", "Nəzəri əsaslar", "Təsnifat və modellər", "Tətbiq sahələri",
    "Metodlar və yanaşmalar", "Praktik nümunələrin təhlili", "Alətlər və mühit", "Aralıq təkrar",
    "Layihələndirmə mərhələləri", "Qiymətləndirmə meyarları", "Müqayisəli təhlil", "Müasir tendensiyalar",
    "Komanda işi və təqdimat", "Yekun təkrar",
]  # fmt: skip
CLOSED_DAYS = {dt.date(2026, 11, 8), dt.date(2026, 11, 9)}  # bayram günləri
BANDS = [(dt.time(8, 30), dt.time(10, 0)), (dt.time(10, 10), dt.time(11, 40)), (dt.time(11, 50), dt.time(13, 20))]


def build_people():
    rector = person("rektor", "Rəşad", "Nümunəli")
    org, _ = Organization.objects.get_or_create(
        slug=SLUG,
        defaults={
            "name": "Qərbi Kaspi Universiteti",
            "org_type": OrganizationType.UNIVERSITY,
            "owner": rector,
            "status": "active",
            "is_active": True,
        },
    )
    settle(rector, org, ProfileRole.ORG_ADMIN)
    member(org, rector, "rector")
    staff = [
        ("rim.rehberi", "Elnur", "Nümunəli", "ikt_rehber"),
        ("rim.emekdas", "Fidan", "Örnəkli", "rim_staff"),
        ("imtahan.rehberi", "Kamran", "Sınaqlı", "exam_center_head"),
        ("tedris.rehberi", "Sevinc", "Misallı", "teaching_office_head"),
        ("kadrlar", "Könül", "Təlimli", "hr"),
        ("muhasib", "Vüqar", "Örnəkzadə", "accountant"),
        ("telebe.xidmeti", "Lalə", "Nümunəzadə", "student_services"),
    ]
    users = {}
    for username, first, last, role in staff:
        users[role] = person(username, first, last)
        settle(users[role], org, ProfileRole.MEMBER)
        member(org, users[role], role)

    year = "2026/2027"
    period, _ = AcademicPeriod.objects.update_or_create(
        organization=org,
        name="Payız semestri",
        academic_year=year,
        defaults={
            "period_type": AcademicPeriodType.SEMESTER,
            "start_date": "2026-09-15",
            "end_date": "2027-01-31",
            "registration_start": "2026-09-01",
            "registration_end": "2026-09-20",
            "exam_session_start": "2027-01-05",
            "exam_session_end": "2027-01-31",
            "is_current": True,
        },
    )
    AcademicPeriod.objects.update_or_create(
        organization=org,
        name="Yaz semestri",
        academic_year=year,
        defaults={
            "period_type": AcademicPeriodType.SEMESTER,
            "start_date": "2027-02-15",
            "end_date": "2027-06-30",
            "is_current": False,
        },
    )

    return org, period


def build_study(org, period):
    n_teacher, n_student, slot_no = 0, 0, 0
    for faculty_name, chairs in FACULTIES.items():
        faculty = unit(org, OrgUnitType.FACULTY, faculty_name)
        f_index = list(FACULTIES).index(faculty_name)
        dean = person(f"dekan{f_index + 1}", MALE[f_index + 4], SURNAMES[f_index])
        settle(dean, org, ProfileRole.ORG_ADMIN)
        member(org, dean, "dean", faculty)
        for chair_name, programs in chairs.items():
            chair = unit(org, OrgUnitType.CHAIR, chair_name, faculty)
            teachers = []
            for k in range(3):
                n_teacher += 1
                first = (FEMALE if n_teacher % 2 else MALE)[n_teacher % 16]
                t = person(f"muellim{n_teacher:02d}", first, SURNAMES[(n_teacher * 2) % 9])
                settle(t, org, ProfileRole.TEACHER)
                member(org, t, "teacher", chair)
                teachers.append(t)
            head = person(f"kafedra{n_teacher // 3}", MALE[(n_teacher + 5) % 16], SURNAMES[(n_teacher + 1) % 9])
            settle(head, org, ProfileRole.ORG_ADMIN)
            member(org, head, "chair_head", chair)
            for code, program_name, groups in programs:
                specialty = unit(org, OrgUnitType.SPECIALTY, program_name, chair)
                program, _ = Program.objects.get_or_create(
                    organization=org, code=code,
                    defaults={"name": program_name, "specialty_unit": specialty, "ects_total": 240},
                )  # fmt: skip
                subjects = []
                for scode, sname, ects in SUBJECTS[program_name]:
                    s, _ = Subject.objects.get_or_create(
                        organization=org, code=scode, defaults={"name": sname, "ects": ects}
                    )
                    subjects.append(s)
                for group_name in groups:
                    admitted = 2024 if "-24" in group_name else 2025
                    semester = 5 if admitted == 2024 else 3
                    curriculum, _ = Curriculum.objects.get_or_create(
                        organization=org, program=program, admission_year=admitted,
                        defaults={"name": f"{program_name} — {admitted} tədris planı"},
                    )  # fmt: skip
                    for s in subjects:
                        CurriculumSubject.objects.get_or_create(
                            organization=org, curriculum=curriculum, subject=s, semester_number=semester
                        )
                    group = unit(org, OrgUnitType.GROUP, group_name, specialty)
                    peers = []
                    for k in range(14):
                        n_student += 1
                        girl = rnd.random() < 0.5
                        st = person(
                            f"telebe{n_student:03d}",
                            rnd.choice(FEMALE if girl else MALE),
                            rnd.choice(SURNAMES),
                        )
                        settle(st, org, ProfileRole.STUDENT, group, program_name)
                        member(org, st, "student", group)
                        record, _ = StudentAcademicRecord.objects.get_or_create(
                            organization=org, student=st, program=program,
                            defaults={"curriculum": curriculum, "group": group, "admission_year": admitted},
                        )  # fmt: skip
                        peers.append(st)
                        if k == 0:
                            services.enroll_mandatory_subjects(
                                record=record, period=period, semester_number=semester
                            )
                    offerings = CourseOffering.objects.filter(organization=org, group=group, period=period)
                    for i, o in enumerate(offerings.order_by("subject__code")):
                        taken = set(o.enrollments.values_list("student_id", flat=True))
                        Enrollment.objects.bulk_create(
                            Enrollment(organization=org, student=st, offering=o) for st in peers if st.pk not in taken
                        )
                        teacher = teachers[i % 3]
                        CourseOffering.objects.filter(pk=o.pk).update(instructor=teacher, lesson_hours=60)
                        o.refresh_from_db()
                        services.ensure_offering_course(offering=o)
                        services.sync_offering_course_members(offering=o)
                        gradebook.ensure_assessment_scheme(offering=o)
                        slots(o, slot_no, teacher)
                        slot_no += 1
                        lessons(o, teacher)
                print(program_name, "hazırdır", flush=True)
                yield


def slots(o, index, teacher):
    if o.schedule_slots.exists():
        return
    for j, kind in enumerate(("lecture", "seminar")):
        for attempt in range(15):
            day = (index + j * 2 + attempt) % 5 + 1
            band = BANDS[(index + j + attempt // 5) % 3]
            try:
                schedule.create_slot(
                    offering=o, weekday=day, start_time=band[0], end_time=band[1],
                    room=str(201 + (index * 2 + j) % 18), kind=kind, created_by=teacher,
                )  # fmt: skip
                break
            except schedule.ScheduleConflict:
                continue


def lessons(o, teacher):
    if o.lessons.exists():
        return
    enrollments = list(o.enrollments.filter(status=Enrollment.Status.ENROLLED))
    rows, marks = [], []
    for slot in o.schedule_slots.order_by("weekday"):
        day = dt.date(2026, 9, 15)
        while day.isoweekday() != slot.weekday:
            day += dt.timedelta(days=1)
        week = 0
        while day < TODAY - dt.timedelta(days=1) and week < 14:
            if day not in CLOSED_DAYS:
                lesson = Lesson(
                    organization=o.organization, offering=o, kind=slot.kind, created_by=teacher, instructor=teacher,
                    date=day, topic=TOPICS[week], hours=2, start_time=slot.start_time, end_time=slot.end_time,
                )  # fmt: skip
                rows.append(lesson)
                for n, e in enumerate(enrollments):
                    absent = rnd.random() < (0.22 if n % 7 == 3 else 0.06)
                    scored = slot.kind == "seminar" and not absent and rnd.random() < 0.45
                    marks.append(
                        LessonMark(
                            organization=o.organization, lesson=lesson, enrollment=e, entered_by=teacher,
                            status="absent" if absent else "present",
                            score=rnd.choice([6, 7, 8, 8, 9, 9, 10]) if scored else None,
                        )
                    )  # fmt: skip
                week += 1
            day += dt.timedelta(days=7)
    Lesson.objects.bulk_create(rows)
    LessonMark.objects.bulk_create(marks, batch_size=500)
    for lesson in rows:
        stamp = timezone.make_aware(dt.datetime.combine(lesson.date, lesson.start_time)) + dt.timedelta(minutes=20)
        LessonMark.objects.filter(lesson=lesson).update(created_at=stamp, updated_at=stamp)
        Lesson.objects.filter(pk=lesson.pk).update(created_at=stamp, updated_at=stamp)


with rls_worker_atomic(), bypass_rls():
    org, period = build_people()
study = build_study(org, period)
while True:  # hər ixtisas ayrıca tranzaksiyadır — yarımçıq dayansa da, hazır olan qalır
    with rls_worker_atomic(), bypass_rls():
        if next(study, "son") == "son":
            break
with bypass_rls():
    print(
        org.pk,
        "tələbə", StudentAcademicRecord.objects.filter(organization=org).count(),
        "jurnal", CourseOffering.objects.filter(organization=org).count(),
        "dərs", Lesson.objects.filter(organization=org).count(),
    )  # fmt: skip
