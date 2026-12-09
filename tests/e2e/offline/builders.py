"""Oflayn E2E dəsti üçün fikstur qurucuları — vahid testlərin ÖZ qurucularını işlədir (eyni qaydalar)."""

from __future__ import annotations

from types import SimpleNamespace

from django.contrib.auth import get_user_model
from django.utils import timezone

from core.rls import bypass_rls


def journal(prefix: str, students: int = 3, lessons: int = 1) -> SimpleNamespace:
    """Bir müəllim, bir fənn, `students` tələbə, bugünkü `lessons` seminar (bal + davamiyyət xanaları)."""
    from apps.organizations import services as org_services  # noqa: F401 — rollar siqnalla yaranır
    from apps.registrar import gradebook, services
    from apps.registrar.models import LessonKind, StudentAcademicRecord
    from apps.registrar.tests.test_journal_rules import _setup_offering

    ns = SimpleNamespace()
    with bypass_rls():
        _setup_offering(ns, prefix)
        User = get_user_model()
        ns.enrollments = [ns.enrollment]
        for index in range(2, students + 1):
            student = User.objects.create_user(f"{prefix}_s{index}", f"{prefix}_s{index}@qku.edu.az", "pw")
            from apps.organizations.models import Membership

            Membership.objects.create(
                user=student,
                organization=ns.org,
                role=ns.org.roles.get(name="student"),
                is_primary=True,
                is_active=True,
            )
            record = StudentAcademicRecord.objects.create(
                organization=ns.org,
                student=student,
                program=ns.program,
                curriculum=ns.curriculum,
                group=ns.group,
                admission_year=2026,
            )
            services.enroll_mandatory_subjects(record=record, period=ns.period, semester_number=1)
            ns.enrollments.append(student.enrollments.get())
        ns.lessons = [
            gradebook.create_lesson(
                allow_past=True, offering=ns.offering, date=timezone.localdate(), kind=LessonKind.SEMINAR
            )
            for _ in range(lessons)
        ]
        ns.lesson = ns.lessons[0]
    return ns


def marks(lesson, enrollments=None):
    """{enrollment_id: (status, score)} — bazadakı yazılar (dublikat yoxlaması üçün siyahı da qaytarır)."""
    from apps.registrar.models import LessonMark

    with bypass_rls():
        qs = LessonMark.objects.filter(lesson=lesson)
        if enrollments is not None:
            qs = qs.filter(enrollment__in=enrollments)
        rows = list(qs.values_list("enrollment_id", "status", "score"))
    return rows


def exam_scores(prefix: str, students: int = 2):
    """İmtahan Mərkəzi fiksturu (Midterm dövrü): İM rəhbəri `center`, işçi `staff`, RİM `rim`, müəllim, tələbələr."""
    from apps.registrar.tests.test_exam_score_assessment_2026_10_25 import MidtermPeriodFixture

    fixture = type(f"Fx{prefix}", (MidtermPeriodFixture,), {})
    with bypass_rls():
        fixture.build_fixture(prefix)
    return fixture


def exam_score_url(ns, assessment="midterm", full=True):
    from urllib.parse import urlencode

    from django.urls import reverse

    params = {"section": "exam-score-entry", "ese_offering": str(ns.offering.pk), "ese_assessment": assessment}
    if full:
        params["ese_full"] = "1"
    return reverse("accounts:profile") + "?" + urlencode(params)


def written_exam(prefix: str, questions: int = 3, started_minutes_ago: int = 1, duration: int = 60):
    """Yazılı imtahan + tələbənin açıq cəhdi (`_make_people` — vahid testlərin qurucusu)."""
    from datetime import timedelta

    from apps.exams.models import Exam, ExamAnswer, ExamAttempt, ExamQuestion
    from apps.exams.tests.test_audit_2026_09_13_exam_integrity import _make_people

    ns = SimpleNamespace()
    with bypass_rls():
        ns.org, ns.teacher, ns.student = _make_people(prefix)
        ns.exam = Exam.objects.create(
            author=ns.teacher,
            organization=ns.org,
            title=f"Oflayn {prefix}",
            exam_type="written",
            is_active=True,
            is_public=False,
            total_duration_minutes=duration,
        )
        ns.exam.allowed_users.add(ns.student)
        ns.questions = [
            ExamQuestion.objects.create(exam=ns.exam, order=i + 1, text=f"Sual {i + 1}", points=1)
            for i in range(questions)
        ]
        ns.attempt = ExamAttempt.objects.create(user=ns.student, exam=ns.exam, status="in_progress", attempt_number=1)
        for question in ns.questions:
            ExamAnswer.objects.create(attempt=ns.attempt, question=question)
        ExamAttempt.objects.filter(pk=ns.attempt.pk).update(
            started_at=timezone.now() - timedelta(minutes=started_minutes_ago)
        )
        ns.attempt.refresh_from_db()
    return ns


def answers(ns):
    from apps.exams.models import ExamAnswer

    with bypass_rls():
        return {
            row.question_id: row.text_answer or ""
            for row in ExamAnswer.objects.filter(attempt=ns.attempt).only("question_id", "text_answer")
        }


def attempt_status(ns):
    from apps.exams.models import ExamAttempt

    with bypass_rls():
        return ExamAttempt.objects.get(pk=ns.attempt.pk).status


def take_exam_url(ns):
    from django.urls import reverse

    return reverse("exams:take_exam", args=[ns.exam.slug, ns.attempt.id])


def syllabus(prefix: str):
    """Müəllimin redaktə etdiyi sillabus qaralaması (vahid testlərin `apps.syllabus.tests.factories` qurucuları)."""
    from apps.syllabus import services
    from apps.syllabus.tests.factories import (
        PLAN_HOURS,
        activate_member,
        complete_section_data,
        make_academic_stack,
        make_offering,
        make_org,
    )

    ns = SimpleNamespace()
    with bypass_rls():
        ns.org = make_org(f"{prefix}-syl")
        ns.teacher = get_user_model().objects.create_user(f"{prefix}_sylt", f"{prefix}_sylt@x.test", "pw")
        activate_member(
            ns.org,
            ns.teacher,
            "teacher",
            permissions=["syllabus.view", "syllabus.edit", "syllabus.submit", "grade.input"],
            level=60,
        )
        stack = make_academic_stack(ns.org, code=prefix.upper()[:8])
        offering = make_offering(ns.org, stack, ns.teacher)
        ns.actor = services.resolve_actor(ns.teacher, ns.org)
        ns.syllabus, ns.version = services.create_draft(
            organization=ns.org,
            subject=stack["subject"],
            period=stack["period"],
            actor=ns.actor,
            offering=offering,
            program=stack["program"],
            chair_unit=stack["chair"],
            author=ns.teacher,
            plan_hours=dict(PLAN_HOURS),
        )
        for section_id, data in complete_section_data().items():
            if section_id in {"prev", "send", "self"}:
                continue
            services.save_section(version=ns.version, section_id=section_id, data=data, actor=ns.actor)
    return ns


def syllabus_url(ns):
    from urllib.parse import urlencode

    from django.urls import reverse

    return reverse("accounts:profile") + "?" + urlencode({"section": "syllabus-editor", "version": str(ns.version.pk)})


def syllabus_section(ns, section_id):
    """(data, revision) — bölmənin bazadakı vəziyyəti."""
    from apps.syllabus.models import SyllabusSection

    with bypass_rls():
        row = SyllabusSection.objects.get(version_id=ns.version.pk, section_id=section_id)
        return row.data, row.revision


def survey(prefix: str, anonymous: bool):
    """Dərc olunmuş sorğu + respondent tələbə (`apps.surveys.tests` qurucuları)."""
    from apps.surveys.tests.builder_world import make_survey
    from apps.surveys.tests.factories import build_world

    ns = SimpleNamespace()
    with bypass_rls():
        ns.world = build_world(prefix, students=1)
    ns.org = ns.world["org"]
    ns.student = ns.world["students"][0]
    ns.survey = make_survey(ns.world, anonymous=anonymous, title=f"Oflayn sorğu {prefix}")
    return ns


def survey_url(ns):
    from django.urls import reverse

    return reverse("surveys:take", args=[ns.survey.pk])


def survey_state(ns):
    """(iştirak var?, şəxsli cavablar, anonim cavablar, gözləyən, server qaralaması)."""
    from apps.surveys.models.submissions import (
        SurveyDraft,
        SurveyParticipation,
        SurveyPendingSubmission,
        SurveySubmission,
    )

    with bypass_rls():
        subs = SurveySubmission.objects.filter(survey=ns.survey)
        return {
            "participated": SurveyParticipation.objects.filter(survey=ns.survey, user=ns.student).count(),
            "named": subs.filter(respondent=ns.student).count(),
            "anonymous": subs.filter(respondent__isnull=True).count(),
            "pending": SurveyPendingSubmission.objects.filter(survey=ns.survey).count(),
            "drafts": SurveyDraft.objects.filter(survey=ns.survey, user=ns.student).count(),
        }


def announcement_world(prefix: str):
    from apps.announcements.tests.world import build_world

    with bypass_rls():
        return build_world(prefix)


def announcements(title: str) -> int:
    from apps.announcements.models import Announcement

    with bypass_rls():
        return Announcement.objects.filter(title=title).count()
