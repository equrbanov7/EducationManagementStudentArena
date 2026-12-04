"""``seed_infra_course_20261204`` — sertifikatlı «Şəbəkə və Server İnfrastrukturu» kursu (sahib 2026-12-04).

Sahib: «Laboratoriyada nə edirlərsə, kurslarımda da öyrənə bilsinlər». Kurs ``apps.courses.it_catalog.infra``-dadır:
12 mövzu «Laboratoriya otağı» İT qapısındakı ssenarilərlə bir-birə-bir uyğundur. 2026-12-03 seed-inin köməkçiləri
(``seed_certified_it_courses_20261203``) təkrar istifadə olunur, lakin kurs AYRI işarə ilə (``MARK``) tanınır —
mövcud 6 kursa nə yaratma, nə də ``--undo`` toxunur.

Kurs YAYIMLANMIŞ, «Bütün universitet» görünüşlü, sertifikatlı (DevOps / Cloud istiqaməti, minimum 80%); hər mövzuda
məqsəd + tapşırıq (təsvirdə), YouTube dərsləri, sənəd keçidləri («Link» resursları) və «Laboratoriyada aç»
resursları (``resource_type="lab"``, ``lab_scenario=<ssenari id>``); TEST imtahanı: 40 suallıq bank, hər cəhddə
təsadüfi 20 sual, 45 dəqiqə, 3 cəhd.

Sahib: təşkilatın aktiv RİM rəhbəri (``ikt_rehber``); ``--owner`` ilə dəyişmək olar. İdempotent; DEFOLT DRY-RUN.
``--undo`` YALNIZ bu əmrin yaratdığı və seed-dən sonra HEÇ BİR məlumat yaranmamış kursu silir (``courses_kept_in_use``).
Stdout-a YALNIZ saylar (``it_courses:``); xəta ``CommandError: it_courses_failed_<sinif>_<mətn>``.
"""

from __future__ import annotations

from collections import Counter

from django.apps import apps as django_apps
from django.core.management.base import BaseCommand, CommandError
from django.db import router, transaction
from django.db.models.deletion import Collector

from apps.courses.it_catalog import INFRA_COURSE
from apps.courses.management.commands.seed_certified_it_courses_20261203 import (
    LABELS,
    UNDO_ALLOWED,
    _attach_cover,
    _owner,
    _superadmin,
    failure_code,
    shuffled_options,
    topic_description,
)
from apps.courses.models import Course, CourseCertificate, CourseResource, CourseTopic
from apps.exams.models import Exam, ExamAttempt, ExamQuestion, ExamQuestionOption
from core.audit import log_action
from core.constants import AuditAction
from core.rls import apply_rls_request_context, bypass_rls
from core.rls_pooling import rls_worker_atomic

PREFIX = "it_courses:"
MARK = "_it_seed_20261204"
RESOURCE = "courses.it_seed_20261204"
QUESTIONS_PER_ATTEMPT = 20
DURATION_MINUTES = 45
MAX_ATTEMPTS = 3


def _existing(organization):
    found = {}
    for course in Course.objects.filter(organization=organization, settings__has_key=MARK):
        found[(course.settings or {}).get(MARK)] = course
    return found


def _resource_rows(topic_spec):
    """``[(resource_type, kwargs)]`` — video və sənəd «link», laboratoriya «lab»."""
    rows = [
        ("link", {"title": t, "url": u, "description": d}) for t, u, d in [*topic_spec["videos"], *topic_spec["links"]]
    ]
    rows += [("lab", {"title": t, "lab_scenario": sid, "description": d}) for sid, t, d in topic_spec["labs"]]
    return rows


def _create_exam(spec, *, course, owner):
    exam_spec = spec["exam"]
    exam = Exam.objects.create(
        title=exam_spec["title"],
        description=(
            f"Sertifikat imtahanı: bankdan təsadüfi {QUESTIONS_PER_ATTEMPT} sual, {DURATION_MINUTES} dəqiqə, "
            f"ən çox {MAX_ATTEMPTS} cəhd. Sertifikat üçün ən azı {spec['pass_percent']}% lazımdır."
        ),
        author=owner,
        course=course,
        exam_type="test",
        is_active=True,
        total_duration_minutes=DURATION_MINUTES,
        max_attempts_per_user=MAX_ATTEMPTS,
        random_question_count=QUESTIONS_PER_ATTEMPT,
    )
    for order, (text, options, correct) in enumerate(exam_spec["questions"], start=1):
        question = ExamQuestion.objects.create(
            exam=exam, order=order, text=text, points=1, answer_mode="single", is_active=True
        )
        for label, (option_text, is_correct) in zip(LABELS, shuffled_options(text, options, correct)):
            ExamQuestionOption.objects.create(question=question, label=label, text=option_text, is_correct=is_correct)
    return exam


def _create_course(spec, *, organization, owner):
    course = Course.objects.create(
        owner=owner,
        organization=organization,
        title=spec["title"],
        description=spec["description"],
        status="published",
        visibility=Course.VISIBILITY_UNIVERSITY,
        certificate_enabled=True,
        certificate_track=spec["track"],
        certificate_title=spec["certificate_title"],
        certificate_pass_percent=spec["pass_percent"],
        settings={MARK: spec["key"]},
    )
    resources = labs = 0
    for order, topic_spec in enumerate(spec["topics"], start=1):
        topic = CourseTopic.objects.create(
            course=course, title=topic_spec["title"], description=topic_description(topic_spec), order=order
        )
        for resource_type, fields in _resource_rows(topic_spec):
            CourseResource.objects.create(course=course, topic=topic, resource_type=resource_type, **fields)
            resources += 1
            labs += int(resource_type == "lab")
    exam = _create_exam(spec, course=course, owner=owner)
    Course.objects.filter(pk=course.pk).update(certificate_exam=exam)
    _attach_cover(course, spec)
    return course, len(spec["topics"]), resources, labs, exam.questions.count()


def _audit(actor, organization, course, values):
    log_action(
        action=AuditAction.DELETE if values.get("undo") else AuditAction.CREATE,
        user=actor,
        organization=organization,
        obj=course,
        resource_type=RESOURCE,
        resource_id=str(course.pk),
        resource_repr=(course.title or "")[:255],
        new_values=values,
        reason="Sahib 2026-12-04: Şəbəkə və Server İnfrastrukturu sertifikatlı kursu (İT laboratoriyası ilə)",
    )


def seed(organization, actor, owner_username, counts):
    spec = INFRA_COURSE
    owner = _owner(organization, owner_username)
    existing = _existing(organization).get(spec["key"])
    if existing is not None:
        counts["courses_existing"] += 1
        counts["covers_added"] += int(_attach_cover(existing, spec))
        return
    course, topics, resources, labs, questions = _create_course(spec, organization=organization, owner=owner)
    _audit(actor, organization, course, {"key": spec["key"], "topics": topics, "labs": labs, "questions": questions})
    counts["courses_created"] += 1
    counts["covers_added"] += 1
    counts["topics"] += topics
    counts["resources"] += resources
    counts["labs"] += labs
    counts["questions"] += questions


def _in_use(course, exams) -> bool:
    """Seed-dən sonra yaranmış İSTƏNİLƏN məlumat (üzv, tapşırıq, təqdimat, cəhd, sertifikat, əlavə mövzu/resurs)."""
    if CourseCertificate.objects.filter(course=course).exists():
        return True
    if ExamAttempt.objects.filter(exam__in=exams).exists():
        return True
    spec = INFRA_COURSE
    if course.topics.count() != len(spec["topics"]):
        return True
    if course.resources.count() != sum(len(_resource_rows(topic)) for topic in spec["topics"]):
        return True
    collector = Collector(using=router.db_for_write(Course))
    collector.collect([course])
    if any(model._meta.label not in UNDO_ALLOWED and rows for model, rows in collector.data.items()):
        return True
    return any(qs.model._meta.label not in UNDO_ALLOWED and qs.exists() for qs in collector.fast_deletes)


def undo(organization, actor, counts):
    for key, course in _existing(organization).items():
        exams = list(Exam.objects.filter(course=course))
        if _in_use(course, exams):
            counts["courses_kept_in_use"] += 1
            continue
        _audit(actor, organization, course, {"undo": True, "key": key})
        Course.objects.filter(pk=course.pk).update(certificate_exam=None)
        for exam in exams:
            exam.delete()
        course.delete()
        counts["courses_deleted"] += 1


class Command(BaseCommand):
    help = "«Şəbəkə və Server İnfrastrukturu» sertifikatlı kursu (12 mövzu, lab resursları, 40 sual); defolt dry-run."

    def add_arguments(self, parser):
        parser.add_argument("--org", required=True, help="Təşkilatın slug-ı (məs. qku)")
        parser.add_argument("--actor", required=True, help="Aktiv superadmin istifadəçi adı (audit müəllifi)")
        parser.add_argument("--owner", default="", help="Kursun sahibi (boş = təşkilatın RİM rəhbəri)")
        parser.add_argument("--apply", action="store_true", help="Faktiki yaz (defolt: dry-run)")
        parser.add_argument("--undo", action="store_true", help="Bu əmrin yaratdığı, istifadə olunmamış kursu sil")

    def handle(self, *args, **options):
        counts = Counter()
        try:
            actor = _superadmin(options["actor"])
            Organization = django_apps.get_model("organizations", "Organization")
            with rls_worker_atomic(), bypass_rls():
                organization = Organization.objects.filter(slug=str(options["org"]).strip()).first()
                if organization is None:
                    raise CommandError("it_courses_organization_unknown")
                apply_rls_request_context(user_id=actor.pk, org_id=organization.pk)
                with transaction.atomic():
                    if options["undo"]:
                        undo(organization, actor, counts)
                    else:
                        seed(organization, actor, str(options["owner"] or "").strip(), counts)
                    if not options["apply"]:
                        transaction.set_rollback(True)
        except CommandError:
            raise
        except Exception as exc:  # noqa: BLE001 — prod-data-ops yalnız CommandError kodunu göstərir
            raise CommandError(failure_code(exc)) from None
        mode = ("undo_" if options["undo"] else "") + ("apply" if options["apply"] else "dry_run")
        self.stdout.write(f"{PREFIX} mode={mode}")
        self.stdout.write(PREFIX + " " + " ".join(f"{key}={value}" for key, value in sorted(counts.items())))
