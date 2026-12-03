"""``seed_certified_it_courses_20261203`` — 6 sertifikatlı IT kursu (sahib 2026-12-03).

Sahib: «IT sektorundan 5–6 sertifikatlı kurs yarat». Kataloq ``apps.courses.it_catalog``-dadır: Frontend,
Backend, Full-Stack, Data Analyst, AI / ML, Kibertəhlükəsizlik. Hər kurs:

* YAYIMLANMIŞ, «Bütün universitet» görünüşlü, sertifikatlı (istiqamət + ad + minimum 80%), istiqamət rəngli örtüklə
  (``it_catalog.covers``; mövcud örtüksüz seed kursuna təkrar çağırışda əlavə olunur);
* 6 mövzu — məqsəd + praktiki tapşırıq (mövzu təsvirində), YouTube video dərsləri və sənədləşmə keçidləri
  («Link» resursları; YouTube kursda oynadılır);
* TEST tipli sertifikat imtahanı: 20 suallıq bank, hər cəhddə təsadüfi 15 sual, 40 dəqiqə, 3 cəhd; variantların
  sırası sualın mətnindən DETERMİNİSTİK qarışdırılır (düzgün cavab həmişə «A» olmasın).

Sahib: kursun sahibi — təşkilatın aktiv RİM rəhbəri (``ikt_rehber`` üzvlüyü, ən kiçik id); ``--owner`` ilə
dəyişmək olar. Tələbələr kursa kurs səhifəsindəki «Sertifikat proqramına qoşul» ilə özləri qoşulur.

İdempotent: kurs ``settings[MARK] = key`` ilə tanınır, mövcud kurs yenidən yaradılmır. DEFOLT DRY-RUN.
``--undo`` YALNIZ bu əmrin yaratdığı və seed-dən sonra HEÇ BİR məlumat (üzv, tapşırıq, təqdimat, əlavə mövzu/resurs,
imtahan cəhdi, sertifikat) yaranmamış kursları silir; qalanları saxlayır (``courses_kept_in_use``).
Stdout-a YALNIZ saylar (``it_courses:``); gözlənilməz xəta ``CommandError: it_courses_failed_<sinif>_<mətn>``.
"""

from __future__ import annotations

import random
import re
from collections import Counter

from django.apps import apps as django_apps
from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand, CommandError
from django.db import router, transaction
from django.db.models.deletion import Collector

from apps.courses.it_catalog import COURSES
from apps.courses.it_catalog.covers import cover_png
from apps.courses.models import Course, CourseCertificate, CourseResource, CourseTopic
from apps.exams.models import Exam, ExamAttempt, ExamQuestion, ExamQuestionOption
from core.audit import log_action
from core.constants import AuditAction
from core.rls import apply_rls_request_context, bypass_rls
from core.rls_pooling import rls_worker_atomic

PREFIX = "it_courses:"
MARK = "_it_seed_20261203"
RESOURCE = "courses.it_seed_20261203"
OWNER_ROLE = "ikt_rehber"
QUESTIONS_PER_ATTEMPT = 15
DURATION_MINUTES = 40
MAX_ATTEMPTS = 3
LABELS = "ABCD"


def failure_code(exc: Exception) -> str:
    slug = re.sub(r"[^a-z0-9_]+", "_", f"{type(exc).__name__}_{exc}".lower()).strip("_")
    return f"it_courses_failed_{slug}"[:120]


def _superadmin(username: str):
    actor = get_user_model().objects.filter(username=username, is_active=True, is_superuser=True).first()
    if actor is None:
        raise CommandError("actor_must_be_active_superuser")
    return actor


def _owner(organization, username: str):
    User = get_user_model()
    if username:
        owner = User.objects.filter(username=username, is_active=True).first()
        if owner is None:
            raise CommandError("it_courses_owner_unknown")
        return owner
    Membership = django_apps.get_model("organizations", "Membership")
    membership = (
        Membership.objects.filter(
            organization=organization, role__name=OWNER_ROLE, is_active=True, user__is_active=True
        )
        .select_related("user")
        .order_by("pk")
        .first()
    )
    if membership is None:
        raise CommandError("it_courses_owner_missing")
    return membership.user


def shuffled_options(text: str, options, correct: int):
    """Variantların sırası sualın mətnindən asılı sabit qarışdırılır → ``[(mətn, düzgündür)]``."""
    pairs = [(option, index == correct) for index, option in enumerate(options)]
    random.Random(f"{MARK}|{text}").shuffle(pairs)
    return pairs


def topic_description(topic) -> str:
    return f"Məqsəd: {topic['goal']}\n\nPraktiki tapşırıq: {topic['task']}"


def _existing(organization):
    found = {}
    for course in Course.objects.filter(organization=organization, settings__has_key=MARK):
        found[(course.settings or {}).get(MARK)] = course
    return found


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
    resources = 0
    for order, topic_spec in enumerate(spec["topics"], start=1):
        topic = CourseTopic.objects.create(
            course=course, title=topic_spec["title"], description=topic_description(topic_spec), order=order
        )
        for title, url, description in [*topic_spec["videos"], *topic_spec["links"]]:
            CourseResource.objects.create(
                course=course, topic=topic, title=title, url=url, description=description, resource_type="link"
            )
            resources += 1
    exam = _create_exam(spec, course=course, owner=owner)
    Course.objects.filter(pk=course.pk).update(certificate_exam=exam)
    _attach_cover(course, spec)
    return course, len(spec["topics"]), resources, exam.questions.count()


def _attach_cover(course, spec) -> bool:
    """İstiqamətə uyğun örtük şəkli (``it_catalog.covers``) — yalnız örtüyü OLMAYAN kursa."""
    if course.cover_image:
        return False
    png = cover_png(track=spec["track"], headline=spec["title"], certificate_title=spec["certificate_title"])
    course.cover_image.save(f"it-{spec['key']}-{course.pk}.png", ContentFile(png), save=False)
    Course.objects.filter(pk=course.pk).update(cover_image=course.cover_image.name)
    return True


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


def _audit(actor, organization, course, values):
    log_action(
        action=AuditAction.CREATE if not values.get("undo") else AuditAction.DELETE,
        user=actor,
        organization=organization,
        obj=course,
        resource_type=RESOURCE,
        resource_id=str(course.pk),
        resource_repr=(course.title or "")[:255],
        new_values=values,
        reason="Sahib 2026-12-03: sertifikatlı IT kursları kataloqu",
    )


def seed(organization, actor, owner_username, counts):
    owner = _owner(organization, owner_username)
    existing = _existing(organization)
    for spec in COURSES:
        if spec["key"] in existing:
            counts["courses_existing"] += 1
            counts["covers_added"] += int(_attach_cover(existing[spec["key"]], spec))
            continue
        course, topics, resources, questions = _create_course(spec, organization=organization, owner=owner)
        _audit(actor, organization, course, {"key": spec["key"], "topics": topics, "questions": questions})
        counts["courses_created"] += 1
        counts["covers_added"] += 1
        counts["topics"] += topics
        counts["resources"] += resources
        counts["questions"] += questions


#: Silinəndə yalnız bu cədvəllərə toxunulmasına icazə var (seed-in özü + baxış/bəyənmə statistikası).
UNDO_ALLOWED = frozenset(
    {"courses.Course", "courses.CourseTopic", "courses.CourseResource", "courses.CourseViewDay", "courses.CourseLike"}
)


def _in_use(course, exams) -> bool:
    """Kursda seed-dən sonra yaranmış İSTƏNİLƏN məlumat varsa (üzv, tapşırıq, təqdimat, cəhd, sertifikat) ``True``.

    Review 2026-12-03: ``course.delete()`` CASCADE ilə üzvlükləri, tapşırıqları və təqdimatları da silərdi —
    ona görə silinəcək hər şey ``Collector`` ilə yığılır və icazəli siyahıdan kənar bir sətir varsa kurs saxlanılır.
    """
    if CourseCertificate.objects.filter(course=course).exists():
        return True
    if ExamAttempt.objects.filter(exam__in=exams).exists():
        return True
    spec = next((item for item in COURSES if item["key"] == (course.settings or {}).get(MARK)), None)
    if spec is not None:
        if course.topics.count() != len(spec["topics"]):
            return True
        expected = sum(len(topic["videos"]) + len(topic["links"]) for topic in spec["topics"])
        if course.resources.count() != expected:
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
    help = "6 sertifikatlı IT kursu (mövzular, video dərslər, test imtahanı); defolt dry-run."

    def add_arguments(self, parser):
        parser.add_argument("--org", required=True, help="Təşkilatın slug-ı (məs. qku)")
        parser.add_argument("--actor", required=True, help="Aktiv superadmin istifadəçi adı (audit müəllifi)")
        parser.add_argument("--owner", default="", help="Kursların sahibi (boş = təşkilatın RİM rəhbəri)")
        parser.add_argument("--apply", action="store_true", help="Faktiki yaz (defolt: dry-run)")
        parser.add_argument("--undo", action="store_true", help="Bu əmrin yaratdığı, istifadə olunmamış kursları sil")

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
