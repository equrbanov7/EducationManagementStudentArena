"""Uydurma universitetin gündəlik işi: dərs yükü, müraciətlər, elanlar, zallar, sillabuslar.

`demo_university.py`-dan sonra eyni qayda ilə işə salınır (yalnız `ems_tourvid_*` bazası).
"""

import datetime as dt
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection
from django.test import RequestFactory
from django.utils import timezone

from apps.announcements.constants import Audience, Category
from apps.announcements.models import Announcement
from apps.applications.models import Application, ApplicationKind
from apps.applications.services import workflow
from apps.applications.services.catalog import seed_catalog
from apps.applications.services.submit import submit_application
from apps.audit.models import AuditLog
from apps.exams.models import BankQuestion, ExamRoom, ExamRoomComputer, QuestionBank, QuestionSubmission
from apps.organizations import structure_actions
from apps.organizations.models import AcademicPeriod, Membership, Organization, OrgUnit
from apps.registrar.corrections import apply_correction
from apps.registrar.gradebook_marks import recompute_absence_hours_many
from apps.registrar.models import (
    CourseOffering,
    Curriculum,
    CurriculumSubject,
    Enrollment,
    JournalCorrection,
    LessonMark,
    RetakeApplication,
)
from apps.registrar.models.kollokvium_window import KollokviumWindow
from apps.syllabus.models import Syllabus, SyllabusVersion
from apps.workload.models import TeacherAssignment, TeacherWorkloadProfile, TeachingTask, TeachingTaskRow
from core.rls import bypass_rls
from core.rls_pooling import rls_worker_atomic

if not connection.settings_dict["NAME"].startswith("ems_tourvid"):
    raise SystemExit("Yalnız ems_tourvid_* bazasında işləyir.")

U = get_user_model()
YEAR = "2026/2027"
NOW = timezone.now()


def workload(org, period):
    chairs = OrgUnit.objects.filter(organization=org, unit_type="chair").select_related("parent").order_by("name")
    head = U.objects.get(username="tedris.rehberi")
    for index, chair in enumerate(chairs):
        status = ("distributed", "distributing", "distributed", "approved", "distributed", "distributing")[index % 6]
        task, _ = TeachingTask.objects.update_or_create(
            organization=org, academic_year=YEAR, chair=chair,
            defaults={"status": status, "created_by": head, "submitted_by": head, "submitted_at": NOW - dt.timedelta(days=95)},
        )  # fmt: skip
        if task.rows.exists():
            continue
        offerings = CourseOffering.objects.filter(
            organization=org, period=period, group__parent__parent=chair
        ).select_related("subject", "group__parent", "instructor")
        for n, o in enumerate(offerings.order_by("group__name", "subject__code")):
            row = TeachingTaskRow.objects.create(
                organization=org, task=task, season="fall", period=period, subject=o.subject,
                specialty=o.group.parent, faculty=chair.parent, student_count=14,
                lecture_plan=30, lecture_total=30, seminar_plan=30, seminar_total=30,
                official_lecture_hours=30, official_seminar_hours=30,
                consult_hours=2, exam_hours=5, total_hours=67,
                credits=str(o.subject.ects), credits_value=o.subject.ects, review_status="reviewed", order=n,
            )  # fmt: skip
            row.groups.add(o.group)
            vacant = status == "approved" or (status == "distributing" and n % 4 == 3)
            for activity in ("lecture", "seminar"):
                if vacant and activity == "seminar":
                    continue
                TeacherAssignment.objects.create(
                    organization=org, row=row, teacher=o.instructor, activity=activity, hours=30, group=o.group,
                    assigned_by=head,
                )  # fmt: skip
        for k, m in enumerate(Membership.objects.filter(organization=org, scope_unit=chair, role__name="teacher")):
            TeacherWorkloadProfile.objects.get_or_create(
                organization=org, teacher=m.user, academic_year=YEAR,
                defaults={"position": ("dosent", "bas_muellim", "muellim")[k % 3], "staff_fraction": ("1.0", "1.0", "0.5")[k % 3],
                          "annual_norm_hours": (500, 550, 300)[k % 3]},
            )  # fmt: skip


APPLICATIONS = [
    ("muellim02", "texniki", "Keçmiş dərsin balını düzəltmək lazımdır",
     "Salam. 18 noyabr tarixli seminar dərsində KE-251 qrupundan Zəhra Örnəkliyə 8 əvəzinə 6 bal yazmışam. Təqdimatı əlavə edirəm.", "review"),
    ("muellim05", "texniki", "Jurnalda qrup görünmür",
     "Salam. Veb proqramlaşdırma fənni üzrə İT-252 qrupunun jurnalı siyahımda görünmür, dərs isə sabah saat doqquzdadır.", "answer"),
    ("telebe003", "texniki", "Hesabıma daxil ola bilmirəm",
     "Salam. Telefonumu dəyişmişəm, e-poçt ünvanım da köhnədir. Parolumu yeniləmək üçün nə etməliyəm?", "info"),
    ("muellim09", "texniki", "Fayl yüklənmir", "Salam. Fənn qovluğuna təqdimat faylını əlavə edəndə ölçü xəbərdarlığı çıxır.", None),
    ("telebe031", "texniki", "Profildə soyadım səhv yazılıb",
     "Salam. Soyadımın son hərfi yanlışdır, şəxsiyyət vəsiqəmə uyğun düzəldilməsini xahiş edirəm.", None),
    ("kafedra2", "texniki", "Yeni müəllimə hesab lazımdır",
     "Salam. Kafedramıza yeni müəllim qəbul olunub, yaz semestrindən dərs deyəcək. Hesabının açılmasını xahiş edirik.", None),
]  # fmt: skip


def applications(org):
    seed_catalog(org)
    if Application.objects.filter(organization=org).exists():
        return
    rim = U.objects.get(username="rim.rehberi")
    for username, kind, subject, body, step in APPLICATIONS:
        app = submit_application(
            organization=org, user=U.objects.get(username=username), subject=subject, body=body,
            kind=ApplicationKind.objects.get(organization=org, code=kind),
        )  # fmt: skip
        if step:
            workflow.mark_seen(application=app, user=rim)
        if step == "answer":
            workflow.resolve(
                application=app, user=rim,
                text="Salam! Fənn müəllimin dərs yükünə bağlanmamışdı. Düzəltdik, jurnal artıq siyahınızdadır.",
            )  # fmt: skip
        if step == "info":
            workflow.request_info(
                application=app, user=rim, text="Salam! Yeni e-poçt ünvanınızı və tələbə kartınızın şəklini göndərin."
            )


ANNOUNCEMENTS = [
    ("Qış imtahan sessiyası 5 yanvarda başlayır", "exam", 2, True,
     "İmtahanlar 5–31 yanvar tarixlərində keçirilir. Qrup cədvəlləri 25 dekabrda elan olunacaq.", 30),
    ("Payız semestrinin jurnalları: son yoxlama", "academic", 1, False,
     "Müəllimlərdən semestr bağlanmazdan əvvəl boş qalan xanaları yoxlamaq xahiş olunur.", 12),
    ("Tələbə elmi konfransı üçün müraciətlər açıqdır", "event", 1, False,
     "Məruzə mövzusunu və qısa xülasəni 15 yanvaradək göndərə bilərsiniz.", 26),
]  # fmt: skip


def announcements(org):
    rim = U.objects.get(username="rim.rehberi")
    known = {c.value for c in Category}
    for n, (title, category, priority, pinned, summary, days) in enumerate(ANNOUNCEMENTS):
        Announcement.objects.get_or_create(
            organization=org, title=title,
            defaults={
                "summary": summary, "body": summary, "category": category if category in known else "general",
                "audience_families": [c.value for c in Audience], "priority": priority, "is_pinned": pinned, "status": "published", "created_by": rim,
                "published_at": NOW - dt.timedelta(days=n + 1), "publish_at": NOW - dt.timedelta(days=n + 1),
                "expires_at": NOW + dt.timedelta(days=days),
            },
        )  # fmt: skip


def halls(org, period):
    owner = U.objects.get(username="imtahan.rehberi")
    for n, (code, name, seats) in enumerate(
        [("Z-101", "Zal 101", 24), ("Z-102", "Zal 102", 20), ("Z-203", "Zal 203", 16)]
    ):
        room, _ = ExamRoom.objects.get_or_create(
            organization=org, code=code,
            defaults={"name": name, "building": "Əsas bina", "floor": code[2], "capacity": seats,
                      "computer_count": seats, "created_by": owner},
        )  # fmt: skip
        if not room.computers.exists():
            ExamRoomComputer.objects.bulk_create(
                ExamRoomComputer(
                    organization=org, room=room, label=f"PC-{k:02d}", seat_number=k,
                    mac_address=f"02:00:00:00:{n + 1:02X}:{k:02X}",
                )  # fmt: skip
                for k in range(1, seats + 1)
            )
    for k in range(201, 219):
        ExamRoom.objects.get_or_create(
            organization=org, code=str(k), defaults={"name": f"Otaq {k}", "capacity": 30, "is_exam_hall": False}
        )
    KollokviumWindow.objects.get_or_create(
        organization=org, period=period, k_index=0,
        defaults={"opens_on": dt.date(2026, 12, 14), "closes_on": dt.date(2026, 12, 27), "is_active": True, "created_by": owner},
    )  # fmt: skip


def plans(org, period):
    """Təsdiqlənmiş tədris planları (kredit və saatla), qayıb sayğacları, son giriş vaxtları."""
    for row in CurriculumSubject.objects.filter(organization=org).select_related("subject"):
        ects = row.subject.ects or 5
        CurriculumSubject.objects.filter(pk=row.pk).update(
            credits=ects, total_hours=ects * 30, lecture_hours=30, seminar_hours=30, selfwork_hours=ects * 30 - 60
        )
    Curriculum.objects.filter(organization=org).update(status="approved", approved_at=NOW - dt.timedelta(days=120))
    for group in OrgUnit.objects.filter(organization=org, unit_type="group"):
        admitted = 2024 if "-24" in group.name else 2025
        group.settings = {
            **(group.settings or {}), "course_year": 2027 - admitted, "admission_year": admitted,
            "language_sector": "AZ", "education_form": "eyani",
        }  # fmt: skip
        group.save(update_fields=["settings"])
    recompute_absence_hours_many(Enrollment.objects.filter(organization=org))
    for n, pk in enumerate(U.objects.filter(memberships__organization=org).distinct().values_list("pk", flat=True)):
        if n % 9:
            U.objects.filter(pk=pk).update(last_login=NOW - dt.timedelta(hours=(n * 7) % 90 + 1))


def syllabi(org, period):
    """Hər fənn açılışına qısa dosye: çoxu təsdiqlənib, bir neçəsi növbədə və qaralamadadır."""
    offerings = CourseOffering.objects.filter(organization=org, period=period).select_related(
        "subject", "instructor", "group__parent__parent"
    )
    heads = {
        m.scope_unit_id: m.user for m in Membership.objects.filter(organization=org, role__name="chair_head").select_related("user")
    }  # fmt: skip
    for n, o in enumerate(offerings.order_by("subject__code", "group__name")):
        if Syllabus.objects.filter(offering=o).exists():
            continue
        status = {3: "submitted", 9: "submitted", 14: "draft", 20: "revision"}.get(n, "approved")
        syllabus = Syllabus.objects.create(
            organization=org, subject=o.subject, period=period, offering=o, author=o.instructor,
            chair_unit=o.group.parent.parent,
        )  # fmt: skip
        sent = NOW - dt.timedelta(days=3 if status == "submitted" else 90)
        version = SyllabusVersion.objects.create(
            organization=org, syllabus=syllabus, status=status, applies_to_period=period, created_by=o.instructor,
            completion_percent=45 if status == "draft" else 100, submitted_at=None if status == "draft" else sent,
            submitted_by=None if status == "draft" else o.instructor,
            approved_at=sent if status == "approved" else None, locked_at=sent if status == "approved" else None,
            decision_reason="Həftəlik planda 9-cu mövzunun saatını dəqiqləşdirin." if status == "revision" else "",
            approved_by=heads.get(o.group.parent.parent_id) if status == "approved" else None,
        )  # fmt: skip
        Syllabus.objects.filter(pk=syllabus.pk).update(
            current_version=version, approved_version=version if status == "approved" else None
        )


def questions(org):
    """Sual bankları və kafedra növbəsindəki göndərişlər."""
    if QuestionBank.objects.filter(organization=org).exists():
        return
    offerings = list(
        CourseOffering.objects.filter(organization=org).select_related("subject", "instructor", "group__parent__parent")
        .order_by("subject__code", "group__name")
    )  # fmt: skip
    center = U.objects.get(username="imtahan.rehberi")
    seen = {}
    for o in offerings:
        seen.setdefault(o.subject_id, o)
    for n, o in enumerate(list(seen.values())[:12]):
        kind = "midterm" if n % 3 == 1 else "final"
        groups = {"subject": o.subject.name, "subject_ref": o.subject, "organization": org, "exam_kind": kind}
        if n < 6:
            bank = QuestionBank.objects.create(
                name=f"{o.subject.name} — {'Midterm' if kind == 'midterm' else 'Final'}", created_by=center,
                source_teacher=o.instructor, organization_type="university", **groups,
            )  # fmt: skip
            BankQuestion.objects.bulk_create(
                BankQuestion(
                    bank=bank, text=f"{o.subject.name}: nümunə sual {i}", question_type="written", language="az"
                )
                for i in range(1, 31 + n * 5)
            )
        waiting = n % 3 != 2
        QuestionSubmission.objects.create(
            teacher=o.instructor, title=f"{o.subject.name} — imtahan sualları", group_label=o.group.name, language="az",
            raw_text="1. Nümunə sual", question_count=40, chair_unit=o.group.parent.parent,
            status="submitted_to_chair" if waiting else "chair_approved",
            chair_decision="" if waiting else "approved", chair_reviewed_at=None if waiting else NOW - dt.timedelta(days=1),
            reached_center_at=None if waiting else NOW - dt.timedelta(days=1), **groups,
        )  # fmt: skip


def corrections(org):
    """RİM-in təqdimatla etdiyi bir neçə real düzəliş — tarixçə, audit və nəzarət bölmələri boş qalmasın."""
    if JournalCorrection.objects.filter(organization=org).exists():
        return
    rim = U.objects.get(username="rim.rehberi")
    marks = LessonMark.objects.filter(organization=org, score__gte=5, score__lte=7).select_related("lesson")
    for mark in marks.order_by("-lesson__date", "pk")[:6]:
        apply_correction(
            mark=mark, field="score", new_score=int(mark.score) + 2, reason="technical",
            note="Müəllimin təqdimatı əsasında: bal jurnala səhv köçürülüb.", by_user=rim,
            document=SimpleUploadedFile("teqdimat.pdf", b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n", "application/pdf"),
        )  # fmt: skip


def unit_rename(org):
    """Audit jurnalında «əvvəl → sonra» görünən real əməl: kafedranın adı düzəldilir."""
    rim = U.objects.get(username="rim.rehberi")
    unit = OrgUnit.objects.filter(organization=org, unit_type="chair", name__startswith="İnformasiya texnologiya").get()
    if AuditLog.objects.filter(organization=org, user=rim, resource_id=str(unit.pk)).exists():
        return
    right = unit.name
    OrgUnit.objects.filter(pk=unit.pk).update(name="İnformatika kafedrası")
    unit.refresh_from_db()
    request = RequestFactory().post("/", {"unit": str(unit.pk), "name": right, "code": unit.code})
    request.user = rim
    with patch.object(structure_actions, "_visible_unit", return_value=unit):
        structure_actions._rename(request, org, None)


def retakes(org, period):
    """25% növbəsi: ödənişi yoxlanılan və qərar gözləyən müraciətlər."""
    if RetakeApplication.objects.filter(organization=org).exists():
        return
    rows = Enrollment.objects.filter(organization=org).select_related("student", "offering__subject", "offering__group")
    states = (
        "payment_pending_review",
        "payment_pending_review",
        "payment_verified",
        "payment_pending_review",
        "admitted",
    )
    for n, (row, state) in enumerate(zip(rows.order_by("pk")[::37], states, strict=False)):
        RetakeApplication.objects.create(
            organization=org, student=row.student, enrollment=row, subject=row.offering.subject, period=period,
            student_group=row.offering.group, kind="retake_25", status=state, attempt_number=1, expected_fee=75,
            base_exam_score=12 + n, base_total=41 + n,
        )  # fmt: skip


with bypass_rls():
    org = Organization.objects.get(slug="qerbi-kaspi-universiteti")
    period = AcademicPeriod.objects.get(organization=org, is_current=True)
STEPS = (
    (workload, (org, period)), (applications, (org,)), (announcements, (org,)),
    (halls, (org, period)), (plans, (org, period)), (syllabi, (org, period)),
    (questions, (org,)), (corrections, (org,)), (unit_rename, (org,)), (retakes, (org, period)),
)  # fmt: skip
for step, args in STEPS:
    with rls_worker_atomic(), bypass_rls():
        step(*args)
    print(step.__name__, "hazırdır", flush=True)
