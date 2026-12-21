"""Uydurma universitetin tədris tərəfi: heç bir kabinet bölməsi filmdə boş görünməsin.

`demo_university.py` və `demo_activity.py`-dan sonra eyni qayda ilə işə salınır (yalnız `ems_tourvid_*`
bazası). Hər addım öz tranzaksiyasındadır və ikinci dəfə işə salınanda mövcud olanı keçir.
"""

import datetime as dt
import io
import os
import random
import traceback

from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import make_password
from django.core.files.base import ContentFile
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection
from django.utils import timezone

import docx

from apps.applications.models import Application, ApplicationKind
from apps.applications.services.submit import submit_application
from apps.courses.models import Course, CourseMembership, CourseResource, CourseTopic
from apps.exams.models import (
    BankQuestion,
    BankQuestionOption,
    Exam,
    ExamAnswer,
    ExamAttempt,
    ExamLanguageVariant,
    ExamQuestion,
    ExamQuestionOption,
    QuestionBank,
    QuestionSubmission,
    StudentGroup,
)
from apps.exams.services import question_submission
from apps.exams.services.question_snapshot import build_question_snapshot
from apps.hr_contracts.models import EmploymentContract
from apps.organizations.models import AcademicHoliday, AcademicPeriod, Membership, Organization, OrgUnit, Role
from apps.registrar import (
    gradebook,
    handover_actions,
    lab_groups_manage,
    language_cohort_placement,
    language_cohorts,
    retake_window,
    schedule,
    services,
)
from apps.registrar.exam_score_entry import record_exam_score
from apps.registrar.gradebook_marks import recompute_absence_hours_many
from apps.registrar.models import (
    AssessmentComponent,
    ComponentScore,
    CourseOffering,
    Curriculum,
    CurriculumSubject,
    Enrollment,
    ExamScoreEntry,
    FinalGrade,
    LabGroup,
    LanguageLevelCohort,
    Lesson,
    LessonMark,
    RetakeTuition,
    RetakeWindow,
    StudentAcademicRecord,
    Subject,
    TeachingHandover,
)
from apps.subject_folder import public as folders
from apps.subject_folder.models import SubjectFolder
from apps.surveys.models import Survey
from apps.surveys.services import questions as survey_questions
from apps.surveys.services import survey_builder
from apps.workload.models import (
    TaskFacultySlice,
    TeacherAssignment,
    TeacherWorkloadProfile,
    TeachingTask,
    TeachingTaskRow,
)
from core.constants import AcademicPeriodType, OrganizationType
from core.rls import bypass_rls
from core.rls_pooling import rls_worker_atomic
from core.roles import ProfileRole

if not connection.settings_dict["NAME"].startswith("ems_tourvid"):
    raise SystemExit("Yalnız ems_tourvid_* bazasında işləyir.")

U = get_user_model()
rnd = random.Random(20261221)
NOW = timezone.now()
TODAY = timezone.localdate()
YEAR = "2026/2027"


def user(username):
    return U.objects.get(username=username)


def offering(group, code, period):
    return CourseOffering.objects.get(group__name=group, subject__code=code, period=period)


def word(title, *paragraphs):
    out, d = io.BytesIO(), docx.Document()
    d.add_heading(title, 1)
    for text in paragraphs:
        d.add_paragraph(text)
    d.save(out)
    return out.getvalue()


# ── Əməkdaşlar ───────────────────────────────────────────────────────────────


def people(org, period):
    faculty = OrgUnit.objects.get(organization=org, name__startswith="Mühəndislik", unit_type="faculty")
    chair = OrgUnit.objects.get(organization=org, name__startswith="Kompüter", unit_type="chair")
    for username, first, last, role, profile, scope in (
        ("tyutor", "Aygün", "Nümunəli", "tutor", ProfileRole.MEMBER, faculty),
        ("laborant", "Samir", "Təlimli", "lab_assistant", ProfileRole.ASSISTANT_TEACHER, chair),
        ("koordinator", "Nigar", "Örnəkli", "program_coordinator", ProfileRole.MEMBER, faculty),
        ("dekan.muavini", "Ləman", "Təlimli", "vice_dean", ProfileRole.MEMBER, faculty),
        ("dekanliq.laboranti", "Orxan", "Sınaqzadə", "dean_office_assistant", ProfileRole.MEMBER, faculty),
        ("imtahan.emekdas", "Emil", "Misallı", "exam_center_staff", ProfileRole.MEMBER, None),
        ("tedris.emekdas", "Zəhra", "Sınaqlı", "teaching_office_staff", ProfileRole.MEMBER, None),
    ):
        u, _ = U.objects.get_or_create(username=username, defaults={"email": f"{username}@numune.test"})
        u.first_name, u.last_name, u.is_active = first, last, True
        if os.environ.get("TUTORIAL_PASSWORD"):
            u.password = make_password(os.environ["TUTORIAL_PASSWORD"])
        u.save()
        p = u.profile
        p.organization, p.organization_type, p.role = org, OrganizationType.UNIVERSITY, profile
        p.password_change_required, p.email_verified = False, True
        p.save()
        Membership.objects.update_or_create(
            user=u, organization=org, role=Role.objects.get(organization=org, name=role),
            defaults={"is_primary": True, "is_active": True, "scope_unit": scope},
        )  # fmt: skip


def office_lessons(org, period):
    """Dekan da iki mühazirə oxuyur — «Dərs cədvəli» dolu görünür (tyutor və müavinin dərs aparmaq səlahiyyəti yoxdur)."""
    for group, code in (("İT-242", "İT-207"), ("İT-252", "İT-203")):
        o, dean = offering(group, code, period), user("dekan1")
        o.schedule_slots.filter(kind="lecture").update(instructor=dean)
        TeacherAssignment.objects.filter(row__subject=o.subject, row__groups=o.group, activity="lecture").update(
            teacher=dean
        )


def cards(org, period):
    """Bölmə rəhbərləri və tələbə kartının rəsmi sahələri (hamısı uydurma)."""
    faculty = OrgUnit.objects.get(organization=org, name__startswith="Mühəndislik", unit_type="faculty")
    heads = {faculty.pk: "dekan1"}
    for name, username in (("Kompüter", "kafedra1"), ("İnformasiya", "kafedra2")):
        heads[OrgUnit.objects.get(organization=org, name__startswith=name, unit_type="chair").pk] = username
    for pk, username in heads.items():
        OrgUnit.objects.filter(pk=pk).update(head=user(username))
    for n, record in enumerate(
        StudentAcademicRecord.objects.filter(organization=org).order_by("student__username"), start=1
    ):
        year = record.admission_year
        StudentAcademicRecord.objects.filter(pk=record.pk).update(
            atis_id=f"{year}{n:05d}", admission_score=480 + n * 7 % 190, instruction_language="az", tuition_fee=2500,
            applied_at=dt.datetime(year, 8, 20, 11, tzinfo=dt.UTC), admitted_at=dt.datetime(year, 9, 10, 11, tzinfo=dt.UTC),
        )  # fmt: skip
        p = record.student.profile
        p.institutional_identifier, p.citizenship = f"{year % 100}{n:04d}", "Azərbaycan"
        p.birth_date = dt.date(year - 18, n % 12 + 1, n % 27 + 1)
        p.save()


def holidays(org, period):
    """Akademik təqvimin bayram siyahısı."""
    for day, name in (
        ("2026-11-08", "Zəfər Günü"), ("2026-11-09", "Dövlət Bayrağı Günü"), ("2026-12-31", "Dünya Azərbaycanlılarının Həmrəyliyi Günü"),
        ("2027-01-01", "Yeni il"), ("2027-01-02", "Yeni il"), ("2027-01-20", "Ümumxalq hüzn günü"), ("2027-03-08", "Qadınlar günü"),
        ("2027-05-28", "Müstəqillik Günü"),
    ):  # fmt: skip
        AcademicHoliday.objects.get_or_create(
            organization=org, date=dt.date.fromisoformat(day), defaults={"name": name}
        )


# ── Əvvəlki semestrlər: bitmiş fənlər, yekun ballar, bir neçə kəsr ────────────

PAST = {
    ("Payız semestri", "2025/2026", "2025-09-15", "2026-01-31", 1): [
        ("RİY-101", "Ali riyaziyyat", 6), ("KE-101", "Proqramlaşdırmanın əsasları", 6),
        ("FİZ-101", "Fizika", 5), ("AZD-100", "Azərbaycan dili və nitq mədəniyyəti", 4),
    ],
    ("Yaz semestri", "2025/2026", "2026-02-15", "2026-06-30", 2): [
        ("RİY-102", "Xətti cəbr və analitik həndəsə", 6), ("KE-104", "Proqramlaşdırma dilləri", 6),
        ("İD-100", "Xarici dildə işgüzar kommunikasiya", 6), ("TAR-100", "Azərbaycan tarixi", 4),
    ],
}  # fmt: skip


def past_terms(org, period):
    center = user("imtahan.rehberi")
    teachers = {"KE": [user(f"muellim{n:02d}") for n in (1, 2, 3)], "İT": [user(f"muellim{n:02d}") for n in (4, 5, 6)]}
    for (name, year, start, end, semester), subjects in PAST.items():
        term, _ = AcademicPeriod.objects.get_or_create(
            organization=org, name=name, academic_year=year,
            defaults={"period_type": AcademicPeriodType.SEMESTER, "start_date": start, "end_date": end, "is_current": False},
        )  # fmt: skip
        first = dt.date.fromisoformat(start)
        for group in OrgUnit.objects.filter(
            organization=org, unit_type="group", name__in=("KE-251", "KE-241", "İT-252")
        ):
            records = list(StudentAcademicRecord.objects.filter(group=group).select_related("student", "curriculum"))
            for i, (code, title, ects) in enumerate(subjects):
                subject, _ = Subject.objects.get_or_create(
                    organization=org, code=code, defaults={"name": title, "ects": ects}
                )
                CurriculumSubject.objects.get_or_create(
                    organization=org, curriculum=records[0].curriculum, subject=subject, semester_number=semester,
                    defaults={"credits": ects, "total_hours": ects * 30, "lecture_hours": 30, "seminar_hours": 30},
                )  # fmt: skip
                teacher = teachers[group.name[:2]][i % 3]
                o, made = CourseOffering.objects.get_or_create(
                    organization=org, subject=subject, period=term, group=group,
                    defaults={"instructor": teacher, "lesson_hours": 60},
                )  # fmt: skip
                if not made:
                    continue
                Enrollment.objects.bulk_create(
                    Enrollment(organization=org, student=r.student, offering=o) for r in records
                )
                rows = list(o.enrollments.select_related("student").order_by("student__username"))
                gradebook.ensure_assessment_scheme(offering=o)
                lessons = Lesson.objects.bulk_create(
                    Lesson(
                        organization=org, offering=o, kind="lecture" if n % 2 else "seminar", created_by=teacher,
                        instructor=teacher, date=first + dt.timedelta(days=7 * (n // 2) + i + (n % 2) * 2),
                        topic=f"Mövzu {n // 2 + 1}", hours=2, start_time=dt.time(8, 30), end_time=dt.time(10, 0),
                    )
                    for n in range(28)
                )  # fmt: skip
                LessonMark.objects.bulk_create(
                    LessonMark(
                        organization=org, lesson=lesson, enrollment=e, entered_by=teacher,
                        status="absent" if rnd.random() < 0.05 else "present",
                    )
                    for lesson in lessons for e in rows
                )  # fmt: skip
                part = AssessmentComponent.objects.create(
                    organization=org, offering=o, name="Semestr balı", kind="generic", max_score=50, order=1
                )
                recompute_absence_hours_many(rows)
                for n, e in enumerate(rows):
                    weak = code == "FİZ-101" and n % 5 == 0
                    entry = rnd.randint(22, 28) if weak else rnd.randint(33, 48)
                    ComponentScore.objects.create(
                        organization=org, component=part, enrollment=e, score=entry, entered_by=teacher
                    )
                    record_exam_score(enrollment=e, score=12 if weak else rnd.randint(26, 48), by_user=center)
                o.assessment_scheme.__class__.objects.filter(offering=o).update(
                    is_published=True, approval_status="approved"
                )


# ── Midterm balları ──────────────────────────────────────────────────────────


def publish_past(org, period):
    """Bitmiş semestrlərin yekun balları tələbəyə açıqdır — kredit və ÜOMG hesablanır."""
    FinalGrade.objects.filter(organization=org, enrollment__offering__period__is_current=False).update(
        is_published=True
    )
    Enrollment.objects.filter(organization=org, offering__period__is_current=False).update(status="completed")
    CourseOffering.objects.filter(organization=org, period__is_current=False).update(is_active=False)
    # Kağız nəticə tələbəyə 24 saatdan sonra görünür — köhnə imtahanlar semestrin sonunda daxil edilib.
    for term in AcademicPeriod.objects.filter(organization=org, is_current=False):
        ExamScoreEntry.objects.filter(organization=org, enrollment__offering__period=term).update(
            created_at=timezone.make_aware(dt.datetime.combine(term.end_date, dt.time(15, 0)))
        )


def midterms(org, period):
    for o in CourseOffering.objects.filter(organization=org, period=period).select_related("instructor"):
        part = AssessmentComponent.objects.filter(offering=o, kind="kollokvium").first()
        part = part or AssessmentComponent.objects.create(
            organization=org, offering=o, name="Midterm", kind="kollokvium", max_score=30, order=1,
            held_on=dt.date(2026, 11, 17),
        )  # fmt: skip
        if part.max_score != 30:
            AssessmentComponent.objects.filter(pk=part.pk).update(max_score=30)
        for n, e in enumerate(o.enrollments.filter(status="enrolled").order_by("student__username")):
            ComponentScore.objects.get_or_create(
                component=part, enrollment=e,
                defaults={"organization": org, "entered_by": o.instructor, "score": 13 if n % 9 == 4 else rnd.randint(18, 29)},
            )  # fmt: skip


# ── Laboratoriya dərsləri (Kompüter arxitekturası) ────────────────────────────

LAB_TOPICS = [
    "Məntiqi elementlər və sxemlər", "Toplayıcı sxemin qurulması", "Yaddaş xanasının modeli",
    "Assembler: ilk proqram", "Registrlərlə iş", "Giriş-çıxış portları",
]  # fmt: skip


def labs(org, period):
    laborant, head = user("laborant"), user("tedris.rehberi")
    chair = OrgUnit.objects.get(organization=org, name__startswith="Kompüter", unit_type="chair")
    TeacherWorkloadProfile.objects.get_or_create(
        organization=org, teacher=laborant, academic_year=YEAR,
        defaults={"position": "muellim", "staff_fraction": "0.5", "annual_norm_hours": 300},
    )  # fmt: skip
    for group, day in (("KE-241", 4), ("KE-251", 5)):
        o = offering(group, "KE-212", period)
        row = TeachingTaskRow.objects.filter(task__chair=chair, subject=o.subject, groups=o.group).first()
        if row and not row.assignments.filter(activity="lab").exists():
            TeachingTaskRow.objects.filter(pk=row.pk).update(
                lab_plan=30, lab_total=30, official_lab_hours=30, total_hours=97, lab_group_count=2
            )
            TeacherAssignment.objects.create(
                organization=org, row=row, teacher=laborant, activity="lab", hours=30, group=o.group, assigned_by=head
            )
        if not o.schedule_slots.filter(kind="lab").exists():
            for start, stop in ((dt.time(13, 35), dt.time(15, 5)), (dt.time(15, 15), dt.time(16, 45))):
                slot = schedule.create_slot(
                    offering=o, weekday=day, start_time=start, end_time=stop, room="Lab 12", kind="lab", created_by=head
                )
                slot.__class__.objects.filter(pk=slot.pk).update(instructor=laborant)
                break
        if o.lessons.filter(kind="lab").exists():
            continue
        rows = list(o.enrollments.filter(status="enrolled").order_by("student__username"))
        date, made = dt.date(2026, 11, 2), []
        while date.isoweekday() != day:
            date += dt.timedelta(days=1)
        for topic in LAB_TOPICS:
            if date >= TODAY:
                break
            made.append(
                Lesson(
                    organization=org, offering=o, kind="lab", created_by=laborant, instructor=laborant, date=date,
                    topic=topic, hours=2, start_time=dt.time(13, 35), end_time=dt.time(15, 5),
                )
            )  # fmt: skip
            date += dt.timedelta(days=7)
        Lesson.objects.bulk_create(made)
        LessonMark.objects.bulk_create(
            LessonMark(
                organization=org, lesson=lesson, enrollment=e, entered_by=laborant,
                status="absent" if rnd.random() < 0.06 else "present", score=rnd.choice([7, 8, 8, 9, 9, 10]) if rnd.random() < 0.5 else None,
            )
            for lesson in made for e in rows
        )  # fmt: skip
        recompute_absence_hours_many(rows)
    done = offering("KE-241", "KE-212", period)
    if not LabGroup.objects.filter(offering=done).exists():
        actor = user("kafedra1")
        ids = list(done.enrollments.order_by("student__username").values_list("pk", flat=True))
        for part in (ids[:7], ids[7:]):
            number = lab_groups_manage.create_group(offering=done, actor=actor)
            lab_groups_manage.assign(offering=done, enrollment_ids=part, target=number, actor=actor)


# ── Fənn qovluqları, materiallar, ev tapşırıqları ────────────────────────────

FOLDERS = [
    ("muellim01", "KE-201", "Verilənlərin strukturu və alqoritmlər", [
        ("Bağlı siyahı: misallarla izah", "İkitərəfli siyahıda əlavə və silmə əməliyyatları"),
        ("Axtarış alqoritmlərinin müqayisəsi", "Xətti və ikili axtarışı eyni siyahıda sınayın"),
    ]),
    ("muellim01", "RİY-104", "Diskret riyaziyyat", [("Çoxluqlar və münasibətlər", "Venn diaqramları üzrə beş məsələ")]),
    ("muellim02", "KE-205", "Obyektyönümlü proqramlaşdırma", [("Siniflər və obyektlər", "Kitabxana sinfini yazın")]),
    ("muellim03", "KE-212", "Kompüter arxitekturası", [("Prosessorun iş dövrü", "Dövrün mərhələlərini öz sözünüzlə yazın")]),
]  # fmt: skip
ANSWERS = [
    "İkili axtarış hər addımda siyahını yarıya bölür, ona görə min elementdə cəmi on addım kifayət edir.",
    "Xətti axtarış sadədir, amma siyahı böyüdükcə yavaşlayır. Cədvəldə hər ikisinin vaxtını göstərmişəm.",
    "Siyahı əvvəlcədən sıralanmalıdır, əks halda ikili axtarış səhv nəticə verir.",
]


def subject_folders(org, period):
    for username, code, title, items in FOLDERS:
        teacher = user(username)
        subject = Subject.objects.get(organization=org, code=code)
        if SubjectFolder.objects.filter(organization=org, owner=teacher, subject=subject).exists():
            continue
        folder, _, _ = folders.create_folder(
            organization=org, subject=subject, owner=teacher, by_user=teacher, period=period,
            description=f"{title} fənni üzrə mühazirə mətnləri, təqdimatlar və ev tapşırıqları.",
        )  # fmt: skip
        folders.assign_folder(
            folder,
            list(CourseOffering.objects.filter(instructor=teacher, subject=subject, period=period)),
            by_user=teacher,
        )
        topics = list(folder.topics.all()[:4]) or [
            folders.create_topic(folder, by_user=teacher, title=name, week_no=n)
            for n, (name, _) in enumerate(items, start=1)
        ]
        for n, (name, task_title) in enumerate(items):
            topic = topics[n % len(topics)]
            folders.create_material(
                folder, by_user=teacher, kind="file", title=f"{name} — mühazirə", topic=topic, is_published=True,
                description="Mühazirənin tam mətni və nümunələr.",
                file=SimpleUploadedFile(f"muhazire-{n + 1}.docx", word(name, "Mühazirənin mətni.", "Nümunələr və suallar.")),
            )  # fmt: skip
            folders.create_material(
                folder, by_user=teacher, kind="note", title=f"{name}: qısa qeyd", topic=topic, is_published=True,
                description="Dərsdən əvvəl oxuyun: əsas anlayışlar və növbəti dərs üçün üç sual.",
            )  # fmt: skip
            task = folders.create_homework(
                folder, by_user=teacher, title=task_title, topic=topic, is_published=True,
                instructions="Cavabınızı mətn kimi yazın və ya Word faylı əlavə edin. Hər addımı qısa izah edin.",
            )  # fmt: skip
            folders.set_deadline_for_all(
                task, by_user=teacher, due_at=NOW + dt.timedelta(days=9 + n), late_policy="allow"
            )
            if code != "KE-201":
                continue
            assignment = folder.assignments.filter(is_active=True, offering__group__name="KE-251").first()
            students = [user(f"telebe{k:03d}") for k in (16, 17, 18, 19)] + ([user("telebe015")] if n == 0 else [])
            for k, student in enumerate(students):
                text = "Siyahının başına və sonuna əlavəni kod nümunəsi ilə göstərmişəm." if n == 0 else ANSWERS[k % 3]
                sent = folders.submit(
                    task=task, assignment=assignment, student=student, text=text,
                    files=[SimpleUploadedFile("cavab.docx", word(task_title, text, f"{student.get_full_name()}, KE-251"))],
                )  # fmt: skip
                if n == 0 and k == 4:
                    folders.check_homework(
                        sent,
                        by_user=teacher,
                        feedback="Çox səliqəli işdir. Silmə əməliyyatını da əlavə etməyiniz yaxşıdır.",
                    )
                elif n == 0 and k == 0:
                    folders.return_for_revision(
                        sent, by_user=teacher, feedback="Sonuncu nümunədə boş siyahı halını da yoxlayın."
                    )


def course_materials(org, period):
    for o in CourseOffering.objects.filter(organization=org, period=period, group__name__in=("KE-241", "KE-251")):
        if not o.course_id or o.course.topics.exists():
            continue
        for n, name in enumerate(("Fənnə giriş", "Əsas anlayışlar", "Praktik nümunələr"), start=1):
            topic = CourseTopic.objects.create(
                course=o.course, title=name, order=n, description=f"{n}-ci həftənin mövzusu."
            )
            CourseResource.objects.create(
                course=o.course, topic=topic, title=f"{name}: mühazirə mətni", resource_type="document",
                description="Dərsdən əvvəl oxuyun.", file=ContentFile(word(name, "Mühazirənin mətni."), name=f"movzu-{n}.docx"),
            )  # fmt: skip


# ── Sual bankı və imtahanlar ─────────────────────────────────────────────────

QUESTIONS = {
    "KE-201": [
        ("Növbə (queue) strukturunda ilk hansı element çıxır?", "İlk daxil olan", "Son daxil olan", "Ən böyük olan", "Ortadakı"),
        ("Yığın (stack) hansı prinsiplə işləyir?", "Son gələn ilk çıxır", "İlk gələn ilk çıxır", "Təsadüfi", "Əlifba sırası ilə"),
        ("İkili axtarış üçün siyahı necə olmalıdır?", "Sıralanmış", "Boş", "Təkrar elementli", "Yalnız ədədlərdən ibarət"),
        ("Massivdə elementə indekslə müraciət neçə addım tələb edir?", "Bir addım", "n addım", "log n addım", "n² addım"),
        ("Bağlı siyahının hər düyünündə nə saxlanılır?", "Dəyər və növbəti düyünə keçid", "Yalnız dəyər", "Yalnız indeks", "Siyahının uzunluğu"),
        ("Ağacda övladı olmayan düyün necə adlanır?", "Yarpaq", "Kök", "Budaq", "Səviyyə"),
    ],
    "RİY-104": [
        ("Boş çoxluğun neçə elementi var?", "Sıfır", "Bir", "İki", "Sonsuz"),
        ("İki çoxluğun kəsişməsi nəyi bildirir?", "Ortaq elementləri", "Bütün elementləri", "Fərqli elementləri", "Boş çoxluğu"),
        ("n elementli çoxluğun neçə alt çoxluğu var?", "2ⁿ", "n", "n²", "2n"),
        ("Doğru və yalan mülahizənin konyunksiyası nədir?", "Yalan", "Doğru", "Təyin olunmur", "Hər ikisi"),
        ("Tam qrafda hər təpə nə ilə birləşib?", "Bütün digər təpələrlə", "Yalnız biri ilə", "Heç biri ilə", "Yalnız özü ilə"),
        ("Refleksiv münasibətdə nə doğrudur?", "Hər element özü ilə münasibətdədir", "Heç bir cüt yoxdur", "Yalnız bir cüt var", "Çoxluq boşdur"),
    ],
    "KE-212": [
        ("«VƏ» elementi nə vaxt 1 verir?", "Bütün girişlər 1 olanda", "Bir giriş 1 olanda", "Girişlər 0 olanda", "Həmişə"),
        ("Yarımtoplayıcının neçə çıxışı var?", "İki: cəm və köçürmə", "Bir", "Üç", "Dörd"),
        ("Registr harada yerləşir?", "Prosessorun içində", "Sərt diskdə", "Monitorda", "Şəbəkə kartında"),
        ("Assemblerdə MOV əmri nə edir?", "Dəyəri köçürür", "Dəyəri silir", "Proqramı bağlayır", "İki ədədi vurur"),
        ("Proqram sayğacı nəyi saxlayır?", "Növbəti əmrin ünvanını", "Nəticəni", "Ekranın rəngini", "Faylın adını"),
        ("Keş yaddaş nə üçündür?", "Tez-tez lazım olan məlumatı sürətli vermək üçün", "Faylları silmək üçün", "Səs yazmaq üçün", "Çap etmək üçün"),
    ],
    "İT-203": [
        ("Cədvəldə hər sətri təkrarsız tanıdan sahə necə adlanır?", "Əsas açar", "Xarici açar", "İndeks", "Görünüş"),
        ("Cədvəldən məlumat oxumaq üçün hansı əmr işlədilir?", "SELECT", "DELETE", "INSERT", "DROP"),
        ("Xarici açar nəyi göstərir?", "Başqa cədvəlin sətrini", "Faylın yerini", "Sütunun rəngini", "İstifadəçinin adını"),
        ("Normallaşdırma nə üçündür?", "Təkrarlanan məlumatı azaltmaq üçün", "Ekranı böyütmək üçün", "Şifrəni gizlətmək üçün", "Səs yazmaq üçün"),
        ("Bir neçə əməliyyatı bir bütöv kimi yerinə yetirən nədir?", "Tranzaksiya", "Sütun", "İndeks", "Sorğu nəticəsi"),
        ("WHERE şərti nə edir?", "Yalnız uyğun sətirləri seçir", "Cədvəli silir", "Yeni sütun yaradır", "Bazanı bağlayır"),
    ],
    "KE-205": [
        ("Sinifdən yaradılan nümunə necə adlanır?", "Obyekt", "Metod", "Paket", "Dəyişən"),
        ("İnkapsulyasiya nə üçündür?", "Daxili məlumatı gizlətmək üçün", "Kodu sürətləndirmək üçün", "Fayl açmaq üçün", "Rəng seçmək üçün"),
        ("Varislik nəyə imkan verir?", "Mövcud sinfi genişləndirməyə", "Proqramı silməyə", "Yaddaşı artırmağa", "Şəbəkəyə qoşulmağa"),
        ("Konstruktor nə vaxt çağırılır?", "Obyekt yaradılanda", "Proqram bağlananda", "Fayl silinəndə", "Heç vaxt"),
        ("Eyni adlı metodun fərqli davranışı necə adlanır?", "Polimorfizm", "Kompilyasiya", "Rekursiya", "İterasiya"),
        ("Abstrakt sinifdən birbaşa obyekt yaratmaq olarmı?", "Xeyr", "Bəli", "Yalnız bir dəfə", "Yalnız testdə"),
    ],
}  # fmt: skip
WRITTEN = [
    "İkili axtarışın iş prinsipini addım-addım izah edin.",
    "Massiv ilə bağlı siyahını müqayisə edin: hansı halda hansını seçərdiniz?",
]


def banks(org, period):
    for username, code, title in (
        ("muellim01", "KE-201", "Alqoritmlər: test sualları"),
        ("muellim01", "RİY-104", "Diskret riyaziyyat: test sualları"),
        ("laborant", "KE-212", "Laboratoriya: test sualları"),
    ):
        teacher, subject = user(username), Subject.objects.get(organization=org, code=code)
        bank, made = QuestionBank.objects.get_or_create(
            name=title, created_by=teacher, organization=org,
            defaults={"subject": subject.name, "subject_ref": subject, "source_teacher": teacher, "exam_kind": "quiz",
                      "organization_type": "university", "default_question_type": "test", "language": "az"},
        )  # fmt: skip
        if not made:
            continue
        for n, (text, right, *wrong) in enumerate(QUESTIONS[code]):
            q = BankQuestion.objects.create(
                bank=bank, text=text, question_type="test", answer_mode="single", language="az", points=1, created_by=teacher,
                difficulty=("easy", "medium", "hard")[n % 3],
            )  # fmt: skip
            for label, (option, ok) in zip("ABCD", [(right, True)] + [(w, False) for w in wrong], strict=True):
                BankQuestionOption.objects.create(question=q, label=label, text=option, is_correct=ok)
    written, made = QuestionBank.objects.get_or_create(
        name="Alqoritmlər: yazılı suallar", created_by=user("muellim01"), organization=org,
        defaults={"subject": "Verilənlərin strukturu və alqoritmlər", "subject_ref": Subject.objects.get(organization=org, code="KE-201"),
                  "organization_type": "university", "default_question_type": "written", "language": "az"},
    )  # fmt: skip
    if made:
        for text in WRITTEN:
            BankQuestion.objects.create(
                bank=written,
                text=text,
                question_type="written",
                answer_mode="written",
                language="az",
                points=10,
                created_by=user("muellim01"),
            )


def make_exam(
    org,
    author,
    o,
    title,
    *,
    kind="quiz",
    exam_type="test",
    start=None,
    end=None,
    active=True,
    minutes=20,
    points=1,
    offerings=None,
    teacher=None,
):
    exam = Exam.objects.filter(organization=org, title=title).first()
    if exam:
        return exam, False
    exam = Exam.objects.create(
        author=author, organization=org, title=title, exam_type=exam_type, exam_type_extended=kind, subject=o.subject,
        journal_teacher=teacher or o.instructor, start_datetime=start, end_datetime=end, is_active=active, is_public=False, total_duration_minutes=minutes,
        max_attempts_per_user=1, default_question_points=points, course=o.course if kind == "quiz" else None,
        description=f"{o.subject.name} fənni üzrə {minutes} dəqiqəlik yoxlama.",
    )  # fmt: skip
    offerings = offerings or [o]
    exam.allowed_units.set([x.group for x in offerings])
    exam.journal_offerings.set(offerings)
    variant, _ = ExamLanguageVariant.objects.get_or_create(
        exam=exam, language="az", defaults={"display_name": "Azərbaycan dili", "is_active": True}
    )
    if exam_type == "test":
        for n, (text, right, *wrong) in enumerate(QUESTIONS[o.subject.code], start=1):
            q = ExamQuestion.objects.create(
                exam=exam,
                text=text,
                order=n,
                answer_mode="single",
                points=points,
                language="az",
                language_variant=variant,
                is_active=True,
            )
            for label, (option, ok) in zip("ABCD", [(right, True)] + [(w, False) for w in wrong], strict=True):
                ExamQuestionOption.objects.create(question=q, label=label, text=option, is_correct=ok)
    else:
        for n, text in enumerate(WRITTEN, start=1):
            ExamQuestion.objects.create(
                exam=exam,
                text=text,
                order=n,
                answer_mode="written",
                points=points,
                language="az",
                language_variant=variant,
                is_active=True,
            )
    return exam, True


def take(exam, student, when, strength=0.75):
    """Tələbənin bitmiş cəhdi: cavablar, çatdırılmış sualların dondurulmuş surəti, bitmə vaxtı."""
    variant = exam.language_variants.first()
    attempt = ExamAttempt.objects.create(
        user=student,
        exam=exam,
        attempt_number=1,
        status="in_progress",
        started_at=NOW,
        language="az",
        language_variant=variant,
    )
    for q in exam.questions.order_by("order"):
        options = list(q.options.order_by("pk"))
        answer = ExamAnswer.objects.create(
            attempt=attempt, question=q, question_snapshot=build_question_snapshot(q, options),
            text_answer="" if options else rnd.choice(ANSWERS),
        )  # fmt: skip
        if options:
            good = [x for x in options if x.is_correct]
            pick = good[0] if rnd.random() < strength else rnd.choice([x for x in options if not x.is_correct])
            answer.selected_options.set([pick])
            answer.selected_option_ids_snapshot, answer.is_correct = [pick.pk], pick.is_correct
            answer.save(update_fields=["selected_option_ids_snapshot", "is_correct"])
    if exam.exam_type == "test":
        attempt.recalculate_score()
    attempt.mark_finished(status="submitted")
    spent = rnd.randint(480, 900)
    ExamAttempt.objects.filter(pk=attempt.pk).update(
        started_at=when - dt.timedelta(seconds=spent), finished_at=when, duration_seconds=spent
    )
    attempt.refresh_from_db()
    return attempt


def roster(o):
    return [
        e.student
        for e in o.enrollments.filter(status="enrolled").select_related("student").order_by("student__username")
    ]


def exams(org, period):
    teacher, center = user("muellim01"), user("imtahan.rehberi")
    algo, algo2 = offering("KE-251", "KE-201", period), offering("KE-241", "KE-201", period)
    maths, oop = offering("KE-251", "RİY-104", period), offering("KE-251", "KE-205", period)
    days = lambda n: NOW - dt.timedelta(days=n)  # noqa: E731

    make_exam(
        org,
        teacher,
        algo,
        "Alqoritmlər: növbə və yığın üzrə test",
        start=days(0.1),
        end=NOW + dt.timedelta(days=20),
        offerings=[algo, algo2],
    )
    make_exam(
        org,
        teacher,
        maths,
        "Diskret riyaziyyat: qraflar üzrə test",
        start=NOW + dt.timedelta(days=4),
        end=NOW + dt.timedelta(days=5),
    )
    make_exam(org, teacher, algo2, "Alqoritmlər: ağaclar (qaralama)", active=False)

    quiz, made = make_exam(
        org, teacher, algo, "Alqoritmlər: axtarış üzrə test", start=days(12), end=days(11), offerings=[algo, algo2]
    )
    if made:
        for o in (algo, algo2):
            for student in roster(o)[:13]:
                take(quiz, student, days(11.5), rnd.choice([0.5, 0.7, 0.85, 0.95]))

    written, made = make_exam(
        org,
        teacher,
        algo,
        "Alqoritmlər: yazılı yoxlama",
        exam_type="written",
        start=days(2),
        end=days(0.5),
        points=10,
        minutes=45,
    )
    if made:
        for student in roster(algo)[:6]:
            take(written, student, days(1.2))

    from apps.exams.services.manual_grading import apply_attempt_grade

    earlier, made = make_exam(
        org,
        teacher,
        algo,
        "Alqoritmlər: ilk yazılı yoxlama",
        exam_type="written",
        start=days(26),
        end=days(25),
        points=10,
        minutes=45,
    )
    if made:
        for student in roster(algo)[:9]:
            attempt = take(earlier, student, days(25.4))
            try:
                apply_attempt_grade(
                    attempt_id=attempt.pk, score=rnd.randint(12, 19), feedback="Fikir aydındır, nümunə əlavə etsəydiniz daha yaxşı olardı.", grader=teacher, max_points=20
                )  # fmt: skip
            except Exception as error:  # qiymətləndirmə pəncərəsi bağlı ola bilər
                print("  yazılı qiymət:", type(error).__name__, error)

    for o, title, ago in (
        (maths, "Diskret riyaziyyat — Midterm", 1),
        (oop, "Obyektyönümlü proqramlaşdırma — Midterm", 16),
    ):
        midterm, made = make_exam(
            org,
            center,
            o,
            title,
            kind="midterm",
            start=days(ago + 0.2),
            end=days(ago - 0.1 if ago > 1 else 0.5),
            points=5,
            minutes=40,
        )
        if made:
            for student in roster(o):
                take(
                    midterm,
                    student,
                    days(ago),
                    0.6 if student.username == "telebe015" else rnd.choice([0.6, 0.75, 0.9]),
                )


def appeals(org, period):
    from apps.appeals.models import Appeal
    from apps.appeals.services import creation

    if Appeal.objects.filter(organization=org).exists():
        return
    title = "Obyektyönümlü proqramlaşdırma — Midterm"
    texts = [
        ("telebe015", "unclear_question", "Sualda «yalnız bir dəfə» variantı da məntiqli görünür, izah edilməsini xahiş edirəm.", "rejected",
         "Salam. Abstrakt sinifdən birbaşa obyekt yaradılmır, ona görə düzgün cavab «Xeyr» olaraq qalır."),
        ("telebe018", "wrong_answer_key", "Düşünürəm ki, seçdiyim cavab da doğrudur, mənbəni əlavə edirəm.", "accepted",
         "Sualın mətni dəqiq deyildi, bal əlavə olundu."),
        ("telebe021", "grading_issue", "Cavabım düzgün sayılmayıb, yenidən baxılmasını xahiş edirəm.", "", ""),
    ]  # fmt: skip
    maths = "Diskret riyaziyyat — Midterm"
    texts = [(title, *row) for row in texts] + [
        (maths, "telebe022", "wrong_answer_key", "Seçdiyim cavab dərslikdə də doğru göstərilib, baxmağınızı xahiş edirəm.", "", ""),
        (maths, "telebe025", "unclear_question", "Sualda hansı qrafın nəzərdə tutulduğu mənə aydın olmadı.", "", ""),
    ]  # fmt: skip
    for title, username, kind, comment, decision, reply in texts:
        attempt = ExamAttempt.objects.get(exam__title=title, user__username=username)
        finished = attempt.finished_at
        ExamAttempt.objects.filter(pk=attempt.pk).update(finished_at=NOW - dt.timedelta(hours=3))
        answer = attempt.answers.filter(is_correct=False).first() or attempt.answers.first()
        appeal = creation.create_appeal(
            attempt=attempt, student=attempt.user,
            items=[{"question_id": answer.question_id, "appeal_type": kind, "comment": comment}],
        )  # fmt: skip
        ExamAttempt.objects.filter(pk=attempt.pk).update(finished_at=finished)
        sent = min(finished + dt.timedelta(days=1), NOW - dt.timedelta(hours=2))
        if decision:
            appeal.items.update(
                status=decision, reviewer_response=reply, resolved_by=user("imtahan.rehberi"),
                resolved_at=sent + dt.timedelta(days=2), decided_by_teacher=user("muellim02"),
            )  # fmt: skip
        Appeal.objects.filter(pk=appeal.pk).update(
            created_at=sent, status=decision or "pending", reviewed_by=user("imtahan.rehberi") if decision else None,
            reviewed_at=sent + dt.timedelta(days=2) if decision else None,
            result_delivered_at=sent + dt.timedelta(days=2) if decision else None,
            result_notified_at=sent + dt.timedelta(days=2) if decision else None,
        )  # fmt: skip


# ── Sillabusların məzmunu ────────────────────────────────────────────────────

GENERIC_WEEKS = [
    "Fənnə giriş və əsas anlayışlar", "Nəzəri əsaslar", "Təsnifat və modellər", "Tətbiq sahələri", "Metodlar və yanaşmalar",
    "Praktik nümunələrin təhlili", "Alətlər və mühit", "Aralıq təkrar", "Layihələndirmə mərhələləri", "Qiymətləndirmə meyarları",
    "Müqayisəli təhlil", "Müasir tendensiyalar", "Komanda işi və təqdimat", "Yekun təkrar", "İmtahana hazırlıq",
]  # fmt: skip
SUBJECT_WEEKS = {
    "KE-201": [
        "Alqoritm anlayışı və mürəkkəblik", "Massivlər və onlarla iş", "Birtərəfli bağlı siyahı", "İkitərəfli bağlı siyahı",
        "Yığın (stack)", "Növbə (queue)", "Rekursiya", "Aralıq təkrar", "Xətti və ikili axtarış", "Sadə çeşidləmə üsulları",
        "Sürətli çeşidləmə", "İkili ağaclar", "Axtarış ağacları", "Heş cədvəllər", "Qraflar və onların gəzilməsi",
    ],
    "RİY-104": [
        "Çoxluqlar və əməllər", "Münasibətlər və funksiyalar", "Mülahizələr məntiqi", "Predikatlar və kvantorlar",
        "Riyazi induksiya", "Kombinatorika: yerdəyişmələr", "Kombinezonlar və binom düsturu", "Aralıq təkrar",
        "Rekurrent münasibətlər", "Qraflar: əsas anlayışlar", "Qrafların növləri", "Eyler və Hamilton yolları",
        "Ağaclar", "Ən qısa yol məsələsi", "Bul cəbri",
    ],
    "KE-205": [
        "Obyekt və sinif anlayışı", "Konstruktorlar", "İnkapsulyasiya", "Varislik", "Polimorfizm", "Abstrakt siniflər",
        "İnterfeyslər", "Aralıq təkrar", "İstisnaların emalı", "Kolleksiyalar", "Fayllarla iş", "Ümumiləşdirilmiş tiplər",
        "Layihələndirmə şablonları", "Test yazmaq", "Kiçik layihənin təqdimatı",
    ],
}  # fmt: skip


def syllabus_content(org, period):
    """Dosyelərin içi: təsvir, nəticələr, həftəlik plan, metodlar, ədəbiyyat — və dərslər plan həftəsinə bağlanır."""
    from apps.syllabus.models import SyllabusSection, SyllabusVersion
    from apps.syllabus.services.drafts import default_assess_data

    versions = SyllabusVersion.objects.filter(organization=org).exclude(status="draft").select_related(
        "syllabus__subject", "syllabus__offering", "syllabus__author"
    )  # fmt: skip
    for version in versions:
        offering, subject = version.syllabus.offering, version.syllabus.subject
        topics = SUBJECT_WEEKS.get(subject.code, GENERIC_WEEKS)
        kinds = set(Lesson.objects.filter(offering=offering).values_list("kind", flat=True))
        hours = {"lecture": 2, "seminar": 2, "lab": 0}
        if "lab" in kinds:
            hours = {"lecture": 2, "seminar": 0, "lab": 2}
        name = subject.name
        data = {
            "info": {
                "teacher": version.syllabus.author.get_full_name(), "office_hours": "Çərşənbə, 14:00–15:30, otaq 305",
                "prerequisites": "Orta məktəb proqramı və birinci semestrin fənləri",
            },
            "desc": {
                "description": f"«{name}» fənni sahənin əsas anlayışlarını, üsullarını və onların praktikada işlədilməsini "
                "öyrədir. Hər mövzu mühazirədə izah olunur, sonrakı dərsdə isə tapşırıqlar üzərində möhkəmləndirilir.",
                "goal": "Tələbə fənnin əsas anlayışlarını mənimsəyir və onları real məsələlərin həllində sərbəst tətbiq edir.",
            },
            "out": {"outcomes": [
                "Fənnin əsas anlayışlarını izah edir və düzgün işlədir", "Verilmiş məsələ üçün uyğun üsulu seçir və əsaslandırır",
                "Nəticəni təhlil edib qısa hesabat şəklində təqdim edir",
            ]},
            "week": {"rows": [{"topic": t, **hours, "outcome": f"TN{1 + i // 5}"} for i, t in enumerate(topics)]},
            "method": {"methods": ["Mühazirə və müzakirə", "Məsələ həlli", "Qrup işi", "Nümunələrin təhlili"], "note": ""},
            "assess": default_assess_data(org),
            "self": {"option": "", "topics": [], "archived": []},
            "lit": {
                "primary": [f"{name}: dərslik. Bakı, 2023", f"{name}: məsələlər toplusu. Bakı, 2024"],
                "additional": ["Mühazirə mətnləri — fənn qovluğunda"],
            },
            "prev": {}, "send": {},
        }  # fmt: skip
        for section_id, value in data.items():
            SyllabusSection.objects.update_or_create(
                version=version, section_id=section_id,
                defaults={"organization": org, "data": value, "is_complete": True, "updated_by": version.syllabus.author},
            )  # fmt: skip
        plan = {kind: value * len(topics) for kind, value in hours.items() if value}
        SyllabusVersion.objects.filter(pk=version.pk).update(plan_hours=plan)
        if "lab" in kinds:
            continue
        for week, (old, title) in enumerate(zip(GENERIC_WEEKS, topics, strict=True), start=1):
            Lesson.objects.filter(offering=offering, topic=old).update(topic=title, syllabus_week=week)


# ── Təkrar imtahan pəncərəsi, təhvil, müqavilə, sorğu, müraciət ───────────────


def retake_desk(org, period):
    if not RetakeWindow.objects.filter(organization=org, closed_at__isnull=True).exists():
        retake_window.open_window(
            actor=user("imtahan.rehberi"),
            organization=org,
            period=period,
            note="Qış sessiyası üçün 25% təkrar imtahan müraciətləri",
        )
    for year in (2024, 2025):
        RetakeTuition.objects.get_or_create(
            organization=org, academic_year=YEAR, admission_year=year, program=None, defaults={"annual_amount": 2500}
        )


def handover(org, period):
    if TeachingHandover.objects.filter(organization=org).exists():
        return
    dean, o = user("dekan1"), offering("İT-242", "İT-210", period)
    target = user("muellim05") if o.instructor.username != "muellim05" else user("muellim04")
    handover_actions.bulk_reassign(
        actor=dean, organization=org, reason="Müəllim məzuniyyətə çıxır, fənni həmkarı davam etdirir.",
        items=[{"offering_id": str(o.pk), "new_instructor_id": target.pk}],
    )  # fmt: skip


def contracts(org, period):
    hr, chair = user("kadrlar"), OrgUnit.objects.get(organization=org, name__startswith="Kompüter", unit_type="chair")
    for n, (username, position, rate) in enumerate(
        (
            ("muellim01", "Dosent", 1),
            ("muellim02", "Baş müəllim", 1),
            ("laborant", "Laborant", 0.5),
            ("tyutor", "Tyutor", 1),
        ),
        start=41,
    ):
        EmploymentContract.objects.get_or_create(
            organization=org, number=f"ƏM-2026/{n:03d}",
            defaults={
                "employee": user(username), "contract_type": "fixed_term", "position": position,
                "unit": chair, "start_date": dt.date(2026, 9, 1), "end_date": dt.date(2027, 8, 31), "weekly_hours": 36 * rate, "staff_rate": rate,
                "status": "active", "sent_at": NOW - dt.timedelta(days=2), "sent_by": hr, "created_by": hr,
                "file": ContentFile(b"%PDF-1.4\n%%EOF\n", name="muqavile.pdf"), "file_name": "muqavile.pdf",
            },
        )  # fmt: skip


def surveys(org, period):
    rim = user("rim.rehberi")
    plans = [
        ("students", "Payız semestri necə keçdi?", "Dərslər, cədvəl və kabinet haqqında beş qısa sual.", [
            ("likert5", "Dərslərin izahı mənim üçün aydın idi"), ("likert5", "Dərs cədvəli mənim üçün rahatdır"),
            ("yesno", "Elektron jurnaldakı balları mütəmadi izləyirsinizmi?"), ("text", "Növbəti semestrdə nəyi dəyişmək istərdiniz?"),
        ]),
        ("teachers", "Payız semestri: müəllim rəyi", "Auditoriya, cədvəl və jurnal haqqında dörd qısa sual.", [
            ("likert5", "Auditoriyaların təchizatı dərs üçün kifayətdir"), ("likert5", "Dərs cədvəli mənim üçün rahatdır"),
            ("yesno", "Elektron jurnalı dərs günü doldura bilirsinizmi?"), ("text", "Növbəti semestr üçün təklifiniz nədir?"),
        ]),
        ("staff", "Elektron jurnal: iş rahatlığı", "Müəllim və əməkdaşların gündəlik işi haqqında qısa sorğu.", [
            ("likert5", "Davamiyyəti jurnala yazmaq rahatdır"), ("likert5", "Lazım olan bölməni menyuda asan tapıram"),
            ("text", "Hansı əməliyyat çox vaxtınızı alır?"),
        ]),
    ]  # fmt: skip
    for audience, title, description, rows in plans:
        if Survey.objects.filter(organization=org, title=title).exists():
            continue
        survey = survey_builder.create_survey(org, kind="general", title=title, audience=audience, by_user=rim)
        survey_builder.update_settings(
            survey, {"description": description, "closes_on": TODAY + dt.timedelta(days=21)}, by_user=rim
        )
        survey.refresh_from_db()
        for kind, text in rows:
            survey_questions.add_question(
                survey, {"kind": kind, "text": text, "required": "1" if kind != "text" else ""}, by_user=rim
            )
        survey_builder.publish(survey, by_user=rim)


def student_groups(org, period):
    for code in ("KE-201", "RİY-104"):
        for name in ("KE-241", "KE-251"):
            o = offering(name, code, period)
            group, _ = StudentGroup.objects.get_or_create(
                organization=org,
                teacher=o.instructor,
                name=f"{name} · {o.subject.name}",
                defaults={"org_unit": o.group},
            )
            group.students.set(roster(o))
            group.teachers.set([o.instructor])


def visa_task(org, period):
    """Yük vizası növbəsi: yaz semestrinin hələ yoxlanılan sətirləri."""
    task = TeachingTask.objects.filter(
        organization=org, academic_year=YEAR, chair__name__startswith="İnformasiya"
    ).first()
    if not task:
        return
    TeachingTask.objects.filter(pk=task.pk).update(status="submitted", submitted_at=NOW - dt.timedelta(days=1))
    rows = list(task.rows.order_by("order"))
    for n, row in enumerate(rows):
        TeachingTaskRow.objects.filter(pk=row.pk).update(review_status="reviewed" if n < 3 else "pending")


def laborant_work(org, period):
    """Laborantın öz müəllim tərəfi: imtahan, kurs, yazılı iş, sual göndərişi, qruplar."""
    laborant, o = user("laborant"), offering("KE-251", "KE-212", period)
    days = lambda n: NOW - dt.timedelta(days=n)  # noqa: E731
    course, made = Course.objects.get_or_create(
        organization=org, owner=laborant, title="Kompüter arxitekturası: laboratoriya işləri",
        defaults={"description": "Laboratoriya tapşırıqları, sxemlər və təhlükəsizlik qaydaları.", "status": "published"},
    )  # fmt: skip
    if made:
        for student in roster(o):
            CourseMembership.objects.get_or_create(
                course=course, user=student, defaults={"role": "student", "group_name": "KE-251"}
            )
        for n, name in enumerate(LAB_TOPICS[:3], start=1):
            topic = CourseTopic.objects.create(
                course=course, title=name, order=n, description=f"{n}-ci laboratoriya işi."
            )
            CourseResource.objects.create(
                course=course, topic=topic, title=f"{name}: iş vərəqi", resource_type="document",
                description="Laboratoriyaya gəlməzdən əvvəl oxuyun.", file=ContentFile(word(name, "İşin gedişi."), name=f"lab-{n}.docx"),
            )  # fmt: skip
    make_exam(
        org,
        laborant,
        o,
        "Laboratoriya 3: yaddaş üzrə test",
        start=NOW + dt.timedelta(days=3),
        end=NOW + dt.timedelta(days=4),
        teacher=laborant,
    )
    quiz, made = make_exam(
        org, laborant, o, "Laboratoriya 1: məntiqi elementlər", start=days(15), end=days(14), teacher=laborant
    )
    if made:
        for student in roster(o)[:12]:
            take(quiz, student, days(14.5), rnd.choice([0.6, 0.8, 0.95]))
    written, made = make_exam(
        org,
        laborant,
        o,
        "Laboratoriya 2: yazılı hesabat",
        exam_type="written",
        start=days(3),
        end=days(0.5),
        points=10,
        minutes=40,
        teacher=laborant,
    )
    if made:
        for student in roster(o)[1:7]:
            take(written, student, days(1.1))
    QuestionSubmission.objects.get_or_create(
        organization=org, teacher=laborant, title="Kompüter arxitekturası — laboratoriya sualları",
        defaults={
            "group_label": "KE-251", "language": "az", "raw_text": "\n".join(f"{n}. {q[0]}" for n, q in enumerate(QUESTIONS["KE-212"], 1)),
            "question_count": 6, "chair_unit": OrgUnit.objects.get(organization=org, name__startswith="Kompüter", unit_type="chair"),
            "status": "submitted_to_chair", "subject": o.subject.name, "subject_ref": o.subject, "exam_kind": "final",
        },
    )  # fmt: skip
    for name in ("KE-241", "KE-251"):
        target = offering(name, "KE-212", period)
        group, _ = StudentGroup.objects.get_or_create(
            organization=org, teacher=laborant, name=f"{name} · laboratoriya", defaults={"org_unit": target.group}
        )
        group.students.set(roster(target))
        group.teachers.set([laborant])


def language_levels(org, period):
    """Dil səviyyə qrupu: İT qruplarının adi jurnalı və tyutorun açdığı A2 qrupu (B1 filmdə canlı açılır)."""
    chair = OrgUnit.objects.get(organization=org, name__startswith="Filologiya", unit_type="chair")
    teacher = user("muellim15")
    subjects = [
        Subject.objects.get_or_create(
            organization=org, code=f"İNG-{code}", defaults={"name": f"Xarici dildə işgüzar və akademik kommunikasiya-{n}({level})", "ects": 4, "chair_unit": chair},
        )[0]
        for n, (code, level) in enumerate((("101", "elementary"), ("102", "pre-intermediate")), start=1)
    ]  # fmt: skip
    for group, subject in (("İT-242", subjects[1]), ("İT-252", subjects[0])):
        unit = OrgUnit.objects.get(organization=org, name=group, unit_type="group")
        o, made = CourseOffering.objects.get_or_create(
            organization=org,
            group=unit,
            subject=subject,
            period=period,
            defaults={"instructor": teacher, "lesson_hours": 60},
        )
        if made:
            for record in StudentAcademicRecord.objects.filter(organization=org, group=unit, is_active=True):
                Enrollment.objects.get_or_create(
                    organization=org, offering=o, student=record.student, defaults={"status": "enrolled"}
                )
    tutor = user("tyutor")
    if LanguageLevelCohort.objects.filter(organization=org).exists():
        return
    cohort = language_cohorts.create_cohort(
        organization=org, actor=tutor, department=chair, period=period, subject=subjects[0], instructor=teacher, name="İT ortaq",
        lecture_hours=0, seminar_hours=60, lab_hours=0, confirm_separate=True,
    )  # fmt: skip
    for record in StudentAcademicRecord.objects.filter(organization=org, group__name="İT-252", is_active=True).order_by(
        "student__username"
    )[:5]:
        language_cohort_placement.place_student(
            cohort=cohort,
            record_id=record.pk,
            actor=tutor,
            reason="Səviyyə testinin nəticəsinə görə bu qrupa yerləşdirilir.",
            source_enrollment_id=Enrollment.objects.get(
                student=record.student, offering__subject=subjects[0], offering__group=record.group
            ).pk,
        )


def question_text(rows):
    return "\n\n".join(f"{n}. {q}\n*A) {a}\nB) {b}\nC) {c}\nD) {d}" for n, (q, a, b, c, d) in enumerate(rows, 1))


def question_texts(org, period):
    """Göndərilmiş dəstlərin içi: yoxlayan «Suallar və xəbərdarlıqlar»da əsl sualları görür."""
    for item in QuestionSubmission.objects.filter(organization=org).select_related("subject_ref"):
        code = item.subject_ref.code if item.subject_ref_id else {
            "Verilənlərin strukturu və alqoritmlər": "KE-201", "Diskret riyaziyyat": "RİY-104",
            "Kompüter arxitekturası": "KE-212", "Obyektyönümlü proqramlaşdırma": "KE-205",
        }.get(item.subject)  # fmt: skip
        if code in QUESTIONS:
            fill_submission(item, QUESTIONS[code])


def fill_submission(item, rows):
    question_submission._apply_snapshot(item, question_text(rows))
    item.save(update_fields=["raw_text", "parsed_snapshot", "question_count", "error_count", "warning_count"])


def dean_ready(org, period):
    """Yalnız dekan filminin surətində: vizadan keçmiş yük təsdiq gözləyir, dekanın öz dərsi və işləri var."""
    dean = user("dekan1")
    task = TeachingTask.objects.get(organization=org, academic_year=YEAR, chair__name__startswith="İnformasiya")
    TeachingTaskRow.objects.filter(task=task).update(review_status="reviewed")
    for pk in set(task.rows.values_list("faculty_id", flat=True)):
        TaskFacultySlice.objects.get_or_create(
            organization=org, task=task, faculty_id=pk, revision=task.revision,
            defaults={"status": "pending", "submitted_at": NOW - dt.timedelta(days=1)},
        )  # fmt: skip
    o = offering("İT-252", "İT-203", period)
    CourseOffering.objects.filter(pk=o.pk).update(instructor=dean)
    o.refresh_from_db()
    folder, _, _ = folders.create_folder(
        organization=org, subject=o.subject, owner=dean, by_user=dean, period=period,
        description="Verilənlər bazası sistemləri üzrə mühazirələr və ev tapşırıqları.",
    )  # fmt: skip
    folders.assign_folder(folder, [o], by_user=dean)
    topic = folder.topics.first() or folders.create_topic(folder, by_user=dean, title="Əlaqəli model", week_no=1)
    folders.create_material(
        folder, by_user=dean, kind="file", title="Əlaqəli model — mühazirə", topic=topic, is_published=True,
        description="Mühazirənin tam mətni.", file=SimpleUploadedFile("muhazire-1.docx", word("Əlaqəli model", "Mühazirənin mətni.")),
    )  # fmt: skip
    homework = folders.create_homework(
        folder, by_user=dean, title="Kitabxana bazasının cədvəllərini qurun", topic=topic, is_published=True,
        instructions="Ən azı üç cədvəl və aralarındakı əlaqəni göstərin.",
    )  # fmt: skip
    folders.set_deadline_for_all(homework, by_user=dean, due_at=NOW + dt.timedelta(days=6), late_policy="allow")
    answers = (
        "Oxucu, kitab və icarə adlı üç cədvəl qurmuşam, icarə hər ikisinə bağlıdır.",
        "Müəlliflər üçün ayrıca cədvəl əlavə etdim, çünki bir kitabın bir neçə müəllifi ola bilər.",
        "Hər sətrin öz nömrəsi var. Gecikən kitabları tarix sütunu ilə tapmaq olur.",
    )
    for student, text in zip(roster(o)[:3], answers, strict=True):
        folders.submit(
            task=homework, assignment=folder.assignments.first(), student=student, text=text,
            files=[SimpleUploadedFile("cavab.docx", word("Kitabxana bazası", text))],
        )  # fmt: skip
    make_exam(
        org,
        dean,
        o,
        "SQL sorğuları üzrə test",
        start=NOW + dt.timedelta(days=2),
        end=NOW + dt.timedelta(days=3),
        teacher=dean,
    )
    quiz, made = make_exam(
        org,
        dean,
        o,
        "Əlaqəli model: qısa test",
        start=NOW - dt.timedelta(days=9),
        end=NOW - dt.timedelta(days=8),
        teacher=dean,
    )
    if made:
        for student in roster(o)[:12]:
            take(quiz, student, NOW - dt.timedelta(days=8.5))
    chair = OrgUnit.objects.get(organization=org, name__startswith="İnformasiya", unit_type="chair")
    web = offering("İT-242", "İT-207", period)
    QuestionSubmission.objects.get_or_create(
        organization=org, teacher=user("muellim05"), title="Veb proqramlaşdırma — final sualları",
        defaults={
            "group_label": "İT-242", "language": "az", "question_count": 6, "chair_unit": chair, "status": "submitted_to_chair",
            "subject": web.subject.name, "subject_ref": web.subject, "exam_kind": "final", "routed_to_dean": True,
        },
    )  # fmt: skip
    fill_submission(
        QuestionSubmission.objects.get(organization=org, title="Veb proqramlaşdırma — final sualları"), WEB_QUESTIONS
    )


WEB_QUESTIONS = [
    ("Səhifənin quruluşunu hansı dil təsvir edir?", "HTML", "CSS", "SQL", "Python"),
    ("Rəng və şrift harada verilir?", "CSS-də", "HTML başlığında", "Serverdə", "Bazada"),
    ("Brauzerdə düyməyə reaksiyanı nə yaradır?", "JavaScript", "CSS", "SQL", "HTTP"),
    ("404 kodu nəyi bildirir?", "Səhifə tapılmadı", "Uğurlu cavab", "Server sönüb", "Giriş qadağandır"),
    ("Forma məlumatını göndərən üsul hansıdır?", "POST", "GET", "HEAD", "TRACE"),
    ("HTTPS nəyi təmin edir?", "Şifrəli bağlantını", "Sürətli yazını", "Çap imkanını", "Kiçik faylı"),
]  # fmt: skip

LETTERS = [
    ("telebe015", "arayis", "Təhsil haqqında arayış", "Salam. İş yerinə təqdim etmək üçün tələbə olduğumu təsdiqləyən arayış lazımdır."),
    ("telebe020", "hereket", "Qrup dəyişmək istəyirəm", "Salam. İşlədiyim üçün dərs saatları uyğun gəlmir, paralel qrupa keçmək mümkündürmü?"),
    ("telebe017", "davamiyyet", "Üzrlü qayıb haqqında", "Salam. 10–12 dekabr tarixlərində xəstə olmuşam, həkim arayışım var. Hara təqdim etməliyəm?"),
    ("telebe044", "cedvel", "Cədvəldə üst-üstə düşən dərs", "Salam. Cümə günü iki dərsim eyni saata düşür, baxmağınızı xahiş edirəm."),
    ("muellim02", "diger", "Laboratoriya otağı lazımdır", "Salam. Obyektyönümlü proqramlaşdırma üzrə son iki dərsi kompüter otağında keçirmək istəyirəm."),
    ("muellim01", "diger", "Sual toplusunun müddəti", "Salam. Final sual toplusunu cümə gününədək göndərsəm, uyğundurmu?"),
]  # fmt: skip


def letters(org, period):
    kinds = {k.code: k for k in ApplicationKind.objects.filter(organization=org)}
    print("  müraciət növləri:", ", ".join(sorted(kinds)))
    for username, code, subject, body in LETTERS:
        if Application.objects.filter(organization=org, subject=subject).exists():
            continue
        kind = kinds.get(code)
        if kind is None:
            print("  növ yoxdur:", code)
            continue
        sent = submit_application(organization=org, user=user(username), subject=subject, body=body, kind=kind)
        if sent.current_unit.requires_scope and sent.current_scope_unit_id is None:  # müəllimin kafedrası
            chair = OrgUnit.objects.get(organization=org, name__startswith="Kompüter", unit_type="chair")
            Application.objects.filter(pk=sent.pk).update(current_scope_unit=chair)


def teacher_ready(org, period):
    """Müəllim filmi (öz surətində): yenicə verilmiş boş jurnal, cavablanmış və əlavə məlumat istənən müraciət."""
    from apps.accounts.runtime_settings_models import RuntimeSetting
    from apps.applications.services import workflow

    RuntimeSetting.objects.update_or_create(
        key="journal.lesson_edit_minutes", defaults={"value": 15}
    )  # canlıdakı müddət
    org.exam_rooms.filter(building="", code__regex=r"^2\d\d$").update(
        building="Əsas bina"
    )  # dərs pəncərəsində korpus → otaq
    teacher, group = user("muellim01"), OrgUnit.objects.get(organization=org, name="İT-252", unit_type="group")
    subject, _ = Subject.objects.get_or_create(
        organization=org, code="İT-215", defaults={"name": "Əməliyyat sistemləri", "ects": 5}
    )
    like = offering("İT-252", "İT-203", period)
    o, created = CourseOffering.objects.get_or_create(
        organization=org, group=group, period=period, subject=subject,
        defaults={"instructor": teacher, "lesson_hours": 60},
    )  # fmt: skip
    if created:
        Enrollment.objects.bulk_create(
            Enrollment(organization=org, student_id=pk, offering=o)
            for pk in like.enrollments.filter(status=Enrollment.Status.ENROLLED).values_list("student_id", flat=True)
        )
        services.ensure_offering_course(offering=o)
        services.sync_offering_course_members(offering=o)
        gradebook.ensure_assessment_scheme(offering=o)
        for day, kind, room in ((1, "lecture", "214"), (3, "seminar", "209")):
            for band in (("13:30", "15:00"), ("15:10", "16:40"), ("16:50", "18:20")):
                try:
                    schedule.create_slot(
                        offering=o, weekday=day, start_time=dt.time.fromisoformat(band[0]),
                        end_time=dt.time.fromisoformat(band[1]), room=room, kind=kind, created_by=teacher,
                    )  # fmt: skip
                    break
                except schedule.ScheduleConflict:
                    continue
        pattern = TeachingTaskRow.objects.filter(
            subject__code="KE-201", period=period
        ).first()  # jurnal siyahısı yükə baxır
        given = list(pattern.assignments.filter(activity__in=("lecture", "seminar")))
        specialty = TeachingTaskRow.objects.filter(groups=group).first().specialty
        row = TeachingTaskRow.objects.get(pk=pattern.pk)
        row.pk, row._state.adding = None, True
        row.subject, row.specialty, row.credits, row.credits_value, row.order = subject, specialty, 5, 5, 99
        row.save()
        row.groups.set([group])
        for a in given:
            a.pk, a._state.adding, a.row, a.teacher, a.group = None, True, row, teacher, group
            a.save()
    kind, rim = ApplicationKind.objects.get(organization=org, code="texniki"), user("rim.rehberi")
    for subject_, body, act, text in (
        ("Midterm balını yaza bilmirəm", "Salam. KE-241 qrupunun midterm xanaları mənə bağlı görünür.", workflow.resolve,
         "Salam. Pəncərə 27 dekabradək açıqdır, səhifəni yeniləyib balları yaza bilərsiniz."),
        ("E-poçt hesabıma daxil ola bilmirəm", "Salam. Universitet e-poçtu dünəndən açılmır.", workflow.request_info,
         "Salam. Ekranda hansı xəta çıxır? Zəhmət olmasa, şəklini əlavə edin."),
    ):  # fmt: skip
        if not Application.objects.filter(organization=org, subject=subject_).exists():
            sent = submit_application(organization=org, user=teacher, subject=subject_, body=body, kind=kind)
            workflow.mark_seen(application=sent, user=rim)
            act(application=sent, user=rim, text=text)


def chair_ready(org, period):
    """Kafedra müdiri filminin surətində: öz mühazirəsi və bağlanmış semestr sorğusunun nəticələri var."""
    from apps.surveys.constants import Section
    from apps.surveys.models import SurveyAnswer, SurveyReceipt, SurveyResponse
    from apps.surveys.services import campaigns

    head, o = user("kafedra1"), offering("KE-241", "KE-205", period)
    o.schedule_slots.filter(kind="lecture").update(instructor=head)
    TeacherAssignment.objects.filter(row__subject=o.subject, row__groups=o.group, activity="lecture").update(
        teacher=head
    )
    spring = (
        AcademicPeriod.objects.filter(organization=org, start_date__lt=period.start_date)
        .order_by("-start_date")
        .first()
    )
    campaign, created, _ = campaigns.ensure_campaign(org, spring, by_user=user("rim.rehberi"))
    if not created:
        return
    questions = list(campaign.template.questions.all())
    praise = ("Mövzunu sadə dillə izah edir.", "Dərsdə çoxlu nümunə göstərir.", "Suallara həmişə cavab verir.")
    advice = (
        "Praktik tapşırıqlar bir az çox olsun.",
        "Slaydları dərsdən əvvəl paylaşsın.",
        "Müzakirəyə daha çox vaxt ayrılsın.",
    )
    for username, code, level in (
        ("muellim01", "KE-201", 4.6),
        ("muellim02", "KE-205", 4.2),
        ("muellim03", "KE-212", 3.8),
    ):
        for group in ("KE-241", "KE-251"):
            like = offering(group, code, period)
            SurveyReceipt.objects.bulk_create(
                SurveyReceipt(
                    organization=org, campaign=campaign, student=student, scope=Section.TEACHER, offering=like,
                    teacher=user(username), teacher_department=head_unit(org), completed_on=spring.end_date,
                )
                for student in roster(like)[:9]
            )  # fmt: skip
            for n in range(9):
                response = SurveyResponse.objects.create(
                    organization=org, campaign=campaign, scope=Section.TEACHER, teacher=user(username), subject=like.subject,
                    group=like.group, teacher_department=head_unit(org), faculty=head_unit(org).parent, course_year=2,
                )  # fmt: skip
                answers = []
                for q in questions:
                    if q.section != Section.TEACHER:
                        continue
                    row = {"organization": org, "response": response, "question": q}
                    if q.kind == "likert5":
                        answers.append(SurveyAnswer(**row, score=max(1, min(5, round(rnd.gauss(level, 0.6))))))
                    elif q.kind == "scale10":
                        answers.append(SurveyAnswer(**row, score=max(1, min(10, round(rnd.gauss(level * 2, 0.9))))))
                    elif n < 3:
                        answers.append(SurveyAnswer(**row, text=(praise if q.code == "strengths" else advice)[n]))
                SurveyAnswer.objects.bulk_create(answers)
    campaigns.close_campaign(campaign, by_user=user("rim.rehberi"))


def student_ready(org, period):
    """Tələbə filmi: PIN-li midterm (bu gün) və final; zalın bir kompüteri çəkilişin aparıldığı cihazdır."""
    from apps.exams.models import ExamRoomComputer

    center, o = user("imtahan.rehberi"), offering("KE-251", "KE-212", period)
    make_exam(
        org,
        center,
        o,
        "Kompüter arxitekturası — Midterm",
        kind="midterm",
        start=NOW - dt.timedelta(hours=1),
        end=NOW + dt.timedelta(hours=9),
        points=5,
        minutes=60,
    )
    final = (NOW + dt.timedelta(days=19)).replace(hour=6, minute=0, second=0, microsecond=0)
    make_exam(
        org,
        center,
        o,
        "Kompüter arxitekturası — Final",
        kind="final",
        start=final,
        end=final + dt.timedelta(hours=3),
        points=5,
        minutes=90,
    )
    seat = ExamRoomComputer.objects.filter(organization=org, room__code="Z-101").order_by("seat_number").first()
    seat.ip_address = "127.0.0.1"
    seat.save(update_fields=["ip_address"])


def incoming(org, rows):
    """Şöbənin müraciət qutusu: (kimdən, növ, mövzu, mətn) sətirləri bir dəfə göndərilir."""
    kinds = {k.code: k for k in ApplicationKind.objects.filter(organization=org)}
    for username, code, subject, body in rows:
        if not Application.objects.filter(organization=org, subject=subject).exists():
            submit_application(organization=org, user=user(username), subject=subject, body=body, kind=kinds[code])


def exam_ready(org, period):
    """İmtahan mərkəzi filmi: gələn müraciətlər və hazırda gedən imtahanı olan zal."""
    from django.core.management import call_command

    incoming(org, (
        ("telebe018", "imtahan", "İmtahan vaxtı iki fənn üst-üstə düşür", "Salam. Final günü iki imtahanım eyni saata düşür, hansına gəlməliyəm?"),
        ("muellim03", "imtahan", "Yazılı vərəqlər haqqında", "Salam. Kompüter arxitekturası üzrə vərəqləri hansı gün götürə bilərəm?"),
    ))  # fmt: skip
    call_command("seed_room_monitor_demo", room="Z-101")


def office_ready(org, period):
    """Tədris şöbəsi filmi: bağlanmış semestr sorğusu və planda hələ açılışı olmayan bir fənn (açılış canlı yaradılır)."""
    chair_ready(org, period)
    subject, _ = Subject.objects.get_or_create(
        organization=org, code="KE-218", defaults={"name": "Şəbəkə təhlükəsizliyi", "ects": 5}
    )
    for plan in Curriculum.objects.filter(organization=org, program__name="Kompüter elmləri"):
        like = plan.rows.filter(subject__code="RİY-104").first()
        if like and not plan.rows.filter(subject=subject).exists():
            CurriculumSubject.objects.create(
                organization=org, curriculum=plan, subject=subject, semester_number=like.semester_number, credits=5, total_hours=150,
                lecture_hours=30, seminar_hours=30, selfwork_hours=90,
            )  # fmt: skip


def load_case(org, period):
    """Yük bölgüsü filmi: planda hələ sətri olmayan, laboratoriyalı fənn (40 / 30 / 30 saat; sətir canlı yazılır)."""
    Subject.objects.get_or_create(
        organization=org, code="KE-230",
        defaults={"name": "Rəqəmsal sxemotexnika", "ects": 8, "chair_unit": head_unit(org)},
    )  # fmt: skip


def rim_ready(org, period):
    """RİM filmi: canlı zal, müraciətdəki səhv balın dəqiq ünvanı (jurnal düzəlişi filmdə canlı edilir)."""
    from django.core.management import call_command

    Application.objects.filter(organization=org, subject="Keçmiş dərsin balını düzəltmək lazımdır").update(
        body="Salam. 18 noyabr tarixli seminar dərsində KE-251 qrupundan Zəhra Örnəkliyə 8 əvəzinə 6 bal yazmışam. Təqdimatı əlavə edirəm."
    )
    call_command("seed_room_monitor_demo", room="Z-101")


def head_unit(org):
    return OrgUnit.objects.get(organization=org, name__startswith="Kompüter", unit_type="chair")


EXTRA = (
    student_ready,
    dean_ready,
    teacher_ready,
    chair_ready,
    exam_ready,
    office_ready,
    rim_ready,
)  # yalnız ONLY ilə, filmin öz surətində

with bypass_rls():
    org = Organization.objects.get(slug="qerbi-kaspi-universiteti")
    period = AcademicPeriod.objects.get(organization=org, is_current=True)
ONLY = os.environ.get("ONLY", "").split()
for step in (
    people, past_terms, publish_past, syllabus_content, midterms, labs, subject_folders, course_materials, banks, exams, appeals, retake_desk, handover,
    contracts, surveys, student_groups, visa_task, laborant_work, language_levels, letters,
    office_lessons, cards, holidays, question_texts, load_case, *(x for x in EXTRA if x.__name__ in ONLY),
):  # fmt: skip
    if ONLY and step.__name__ not in ONLY:
        continue
    try:
        with rls_worker_atomic(), bypass_rls():
            step(org, period)
        print(step.__name__, "hazırdır", flush=True)
    except Exception:
        print("XƏTA", step.__name__, traceback.format_exc()[-1500:], flush=True)
