"""``seed_pro_certified_courses_20261208`` — 3 peşəkar sertifikatlı kurs (sahib 2026-12-08).

Sahib (rəqəmsal inkişaf direktoru): «Kurslarımda Coursera səviyyəli 3 yeni sertifikatlı kurs — imtahanlı və
qiymətləndirilən tapşırıqlı». Kataloq ``apps.courses.pro_catalog``-dadır (layihə idarəetməsi, UX dizayn, Python).
Hər kurs:

* YAYIMLANMIŞ, «Bütün universitet» görünüşlü, sahəsi (``Course.area``) kataloqdan, sertifikatlı (istiqamət + ad +
  minimum faiz), mətnsiz örtüklə (``apps.courses.cover_art``, motiv / palitra ``pro_catalog.COVER_ART``);
* mövzular — məqsəd + praktiki tapşırıq (təsvirdə), YouTube dərsləri və sənəd keçidləri (varsa «Laboratoriyada aç»);
* hər mövzu üçün QİYMƏTLƏNDİRİLƏN TAPŞIRIQ — ``assignments.Assignment`` (müəllimin «Yeni tapşırıq» düyməsinin
  yaratdığı EYNİ model; tapşırıq kursa bağlanır, mövzu FK-sı yoxdur — ad mövzunun adı ilə başlayır): tapşırıq,
  təhvil və 10 ballıq rubrika mətndə, maksimum 10 bal;
* TEST sertifikat imtahanı: bankdan hər cəhddə təsadüfi 20 sual, 45 dəqiqə, 3 cəhd (2026-12-04 kursu kimi).

Sahib: ``--owner`` (təşkilatda AKTİV üzvlüyü olan aktiv istifadəçi); boşdursa təşkilatın RİM rəhbəri.
İdempotent: kurs ``settings[MARK] = key`` ilə tanınır; işarəsiz, amma eyni sahib + eyni adlı kurs varsa yaradılmır
(``courses_title_taken``); mövcud seed kursuna çatışmayan tapşırıq / örtük əlavə olunur. DEFOLT DRY-RUN (fayl da
yazılmır). ``--undo`` YALNIZ bu əmrin yaratdığı və seed-dən sonra HEÇ BİR məlumat (üzv, təyinat, təqdimat, əlavə
mövzu/resurs/tapşırıq, imtahan cəhdi, sertifikat) yaranmamış kursları silir (``courses_kept_in_use``).
Stdout-a YALNIZ saylar (``pro_courses:``); xəta ``CommandError: pro_courses_failed_<sinif>_<mətn>``.
"""

from __future__ import annotations

import re
from collections import Counter
from decimal import Decimal

from django.apps import apps as django_apps
from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand, CommandError
from django.db import router, transaction
from django.db.models.deletion import Collector
from django.utils import timezone

from apps.courses.areas import AREA_KEYS
from apps.courses.cover_art import cover_png
from apps.courses.management.commands.seed_certified_it_courses_20261203 import (
    LABELS,
    UNDO_ALLOWED,
    _owner,
    _superadmin,
    shuffled_options,
    topic_description,
)
from apps.courses.models import Course, CourseCertificate, CourseResource, CourseTopic
from apps.exams.models import Exam, ExamAttempt, ExamQuestion, ExamQuestionOption
from core.audit import log_action
from core.constants import AuditAction
from core.rls import apply_rls_request_context, bypass_rls
from core.rls_pooling import rls_worker_atomic

PREFIX = "pro_courses:"
MARK = "_pro_seed_20261208"
RESOURCE = "courses.pro_seed_20261208"
QUESTIONS_PER_ATTEMPT = 20
DURATION_MINUTES = 45
MAX_ATTEMPTS = 3
ASSIGNMENT_MAX_SCORE = Decimal("10.00")
ASSIGNMENT_MAX_ATTEMPTS = 3
DEFAULT_COVER = ("code", "indigo")
TRACKS = frozenset(key for key, _label in Course.CERTIFICATE_TRACK_CHOICES)

#: Seed-in özü yaratdığı tapşırıqlar da silinə bilər (təqdimat / təyinat varsa ``Collector`` onları tutur).
PRO_UNDO_ALLOWED = UNDO_ALLOWED | {"assignments.Assignment"}


def failure_code(exc: Exception) -> str:
    slug = re.sub(r"[^a-z0-9_]+", "_", f"{type(exc).__name__}_{exc}".lower()).strip("_")
    return f"pro_courses_failed_{slug}"[:120]


def _catalog():
    """``(COURSES, COVER_ART)`` — gec idxal: testlər saxta kataloqla əvəz edir."""
    from apps.courses import pro_catalog

    return pro_catalog.COURSES, pro_catalog.COVER_ART


def spec_problem(spec) -> str:
    """Kataloq lüğətinin yoxlanması — boş sətir = qaydasındadır, əks halda qısa kod (yazmadan əvvəl)."""
    if spec.get("area") not in AREA_KEYS:
        return "area_invalid"
    if spec.get("track") not in TRACKS:
        return "track_invalid"
    if not 70 <= int(spec.get("pass_percent") or 0) <= 100:
        return "pass_percent_invalid"
    if not spec.get("topics"):
        return "topics_missing"
    for topic in spec["topics"]:
        if not str(topic.get("task") or "").strip() or not str(topic.get("deliverable") or "").strip():
            return "task_missing"
        if sum(points for _criterion, points in topic.get("rubric") or ()) != 10:
            return "rubric_not_ten"
    questions = spec.get("exam", {}).get("questions") or ()
    if len(questions) < 10:
        return "questions_too_few"
    for _text, options, correct in questions:
        if len(options) != len(LABELS) or correct not in range(len(LABELS)):
            return "question_invalid"
    return ""


def _owner_in_org(organization, username: str):
    if not username:
        try:
            return _owner(organization, "")  # təşkilatın RİM rəhbəri (2026-12-03 seed-i ilə eyni qayda)
        except CommandError:
            raise CommandError("pro_courses_owner_missing") from None
    owner = get_user_model().objects.filter(username=username, is_active=True).first()
    Membership = django_apps.get_model("organizations", "Membership")
    if owner is None or not Membership.objects.filter(organization=organization, user=owner, is_active=True).exists():
        raise CommandError("pro_courses_owner_not_member")
    return owner


def _existing(organization):
    found = {}
    for course in Course.objects.filter(organization=organization, settings__has_key=MARK):
        found[(course.settings or {}).get(MARK)] = course
    return found


def _resource_rows(topic_spec):
    """``[(resource_type, kwargs)]`` — video və sənəd «link», laboratoriya (varsa) «lab»."""
    rows = [
        ("link", {"title": t, "url": u, "description": d})
        for t, u, d in [*topic_spec.get("videos", ()), *topic_spec.get("links", ())]
    ]
    rows += [("lab", {"title": t, "lab_scenario": sid, "description": d}) for sid, t, d in topic_spec.get("labs", ())]
    return rows


def assignment_title(topic_spec) -> str:
    return f"Tapşırıq — {topic_spec['title']}"[:255]


def assignment_text(topic_spec) -> tuple[str, str]:
    """``(description, instructions)``: tapşırıq + təhvil + rubrika (UI yalnız ``description``-u göstərir)."""
    rubric = "\n".join(f"• {criterion} — {points} bal" for criterion, points in topic_spec["rubric"])
    instructions = f"Qiymətləndirmə (cəmi 10 bal):\n{rubric}"
    description = f"Tapşırıq: {topic_spec['task']}\n\nTəhvil: {topic_spec['deliverable']}\n\n{instructions}"
    return description, instructions


def _ensure_assignments(course, spec, owner) -> tuple[int, int]:
    """Hər mövzu üçün bir tapşırıq (kurs + ad üzrə); ``(yaradılan, mövcud)``."""
    titles = set(course.assignments.values_list("title", flat=True))
    created = existing = 0
    for topic_spec in spec["topics"]:
        title = assignment_title(topic_spec)
        if title in titles:
            existing += 1
            continue
        description, instructions = assignment_text(topic_spec)
        course.assignments.create(
            title=title,
            description=description,
            instructions=instructions,
            type="homework",
            max_score=ASSIGNMENT_MAX_SCORE,
            max_attempts=ASSIGNMENT_MAX_ATTEMPTS,
            start_date=timezone.now(),
            due_date=None,
            status="active",
            created_by=owner,
        )
        titles.add(title)
        created += 1
    return created, existing


def _create_exam(spec, *, course, owner):
    exam_spec = spec["exam"]
    per_attempt = min(QUESTIONS_PER_ATTEMPT, len(exam_spec["questions"]))
    exam = Exam.objects.create(
        title=exam_spec["title"],
        description=(
            f"Sertifikat imtahanı: bankdan təsadüfi {per_attempt} sual, {DURATION_MINUTES} dəqiqə, "
            f"ən çox {MAX_ATTEMPTS} cəhd. Sertifikat üçün ən azı {spec['pass_percent']}% lazımdır."
        ),
        author=owner,
        course=course,
        exam_type="test",
        is_active=True,
        total_duration_minutes=DURATION_MINUTES,
        max_attempts_per_user=MAX_ATTEMPTS,
        random_question_count=per_attempt,
    )
    for order, (text, options, correct) in enumerate(exam_spec["questions"], start=1):
        question = ExamQuestion.objects.create(
            exam=exam, order=order, text=text, points=1, answer_mode="single", is_active=True
        )
        for label, (option_text, is_correct) in zip(LABELS, shuffled_options(text, options, correct)):
            ExamQuestionOption.objects.create(question=question, label=label, text=option_text, is_correct=is_correct)
    return exam


def _attach_cover(course, spec, cover_art, *, write_files: bool) -> bool:
    """Mətnsiz örtük — yalnız örtüyü OLMAYAN kursa; dry-run-da fayl yazılmır (yalnız sayılır)."""
    if course.cover_image:
        return False
    if write_files:
        motif, palette = cover_art.get(spec["key"], DEFAULT_COVER)
        png = cover_png(motif=motif, palette=palette)
        course.cover_image.save(f"pro-{spec['key']}-{course.pk}.png", ContentFile(png), save=False)
        Course.objects.filter(pk=course.pk).update(cover_image=course.cover_image.name)
    return True


def _create_course(spec, *, organization, owner, counts):
    course = Course.objects.create(
        owner=owner,
        organization=organization,
        title=spec["title"],
        description=spec["description"],
        status="published",
        visibility=Course.VISIBILITY_UNIVERSITY,
        area=spec["area"],
        certificate_enabled=True,
        certificate_track=spec["track"],
        certificate_title=spec["certificate_title"],
        certificate_pass_percent=spec["pass_percent"],
        settings={MARK: spec["key"]},
    )
    for order, topic_spec in enumerate(spec["topics"], start=1):
        topic = CourseTopic.objects.create(
            course=course, title=topic_spec["title"], description=topic_description(topic_spec), order=order
        )
        for resource_type, fields in _resource_rows(topic_spec):
            CourseResource.objects.create(course=course, topic=topic, resource_type=resource_type, **fields)
            counts["resources"] += 1
            counts["labs"] += int(resource_type == "lab")
    exam = _create_exam(spec, course=course, owner=owner)
    Course.objects.filter(pk=course.pk).update(certificate_exam=exam)
    counts["topics"] += len(spec["topics"])
    counts["questions"] += exam.questions.count()
    return course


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
        reason="Sahib 2026-12-08: peşəkar sertifikatlı kurslar (imtahan + qiymətləndirilən tapşırıqlar)",
    )


def seed(organization, actor, owner_username, counts, *, write_files: bool):
    courses, cover_art = _catalog()
    for spec in courses:
        problem = spec_problem(spec)
        if problem:
            raise CommandError(f"pro_courses_catalog_{problem}")
    owner = _owner_in_org(organization, owner_username)
    existing = _existing(organization)
    for spec in courses:
        course = existing.get(spec["key"])
        if (
            course is None
            and Course.objects.filter(organization=organization, owner=owner, title=spec["title"]).exists()
        ):
            counts["courses_title_taken"] += 1
            continue
        if course is None:
            course = _create_course(spec, organization=organization, owner=owner, counts=counts)
            created, _existing_count = _ensure_assignments(course, spec, owner)
            _audit(actor, organization, course, {"key": spec["key"], "area": spec["area"], "assignments": created})
            counts["courses_new"] += 1
        else:
            created, existing_count = _ensure_assignments(course, spec, owner)
            counts["courses_existing"] += 1
            counts["assignments_existing"] += existing_count
            if created:
                _audit(actor, organization, course, {"key": spec["key"], "assignments_added": created})
        counts["assignments_new"] += created
        counts["covers_added"] += int(_attach_cover(course, spec, cover_art, write_files=write_files))


def _in_use(course, exams, spec) -> bool:
    """Seed-dən sonra yaranmış İSTƏNİLƏN məlumat (üzv, təyinat, təqdimat, cəhd, sertifikat, əlavə mövzu/resurs/iş)."""
    if CourseCertificate.objects.filter(course=course).exists():
        return True
    if ExamAttempt.objects.filter(exam__in=exams).exists():
        return True
    if spec is not None:
        if course.topics.count() != len(spec["topics"]):
            return True
        if course.resources.count() != sum(len(_resource_rows(topic)) for topic in spec["topics"]):
            return True
        expected = {assignment_title(topic) for topic in spec["topics"]}
        if set(course.assignments.values_list("title", flat=True)) != expected or course.assignments.count() != len(
            expected
        ):
            return True
    collector = Collector(using=router.db_for_write(Course))
    collector.collect([course])
    if any(model._meta.label not in PRO_UNDO_ALLOWED and rows for model, rows in collector.data.items()):
        return True
    return any(qs.model._meta.label not in PRO_UNDO_ALLOWED and qs.exists() for qs in collector.fast_deletes)


def undo(organization, actor, counts):
    courses, _cover_art = _catalog()
    specs = {spec["key"]: spec for spec in courses}
    for key, course in _existing(organization).items():
        exams = list(Exam.objects.filter(course=course))
        if _in_use(course, exams, specs.get(key)):
            counts["courses_kept_in_use"] += 1
            continue
        _audit(actor, organization, course, {"undo": True, "key": key})
        Course.objects.filter(pk=course.pk).update(certificate_exam=None)
        for exam in exams:
            exam.delete()
        course.delete()
        counts["courses_deleted"] += 1


class Command(BaseCommand):
    help = "3 peşəkar sertifikatlı kurs (mövzular, qiymətləndirilən tapşırıqlar, test imtahanı); defolt dry-run."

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
                    raise CommandError("pro_courses_organization_unknown")
                apply_rls_request_context(user_id=actor.pk, org_id=organization.pk)
                with transaction.atomic():
                    if options["undo"]:
                        undo(organization, actor, counts)
                    else:
                        owner = str(options["owner"] or "").strip()
                        seed(organization, actor, owner, counts, write_files=bool(options["apply"]))
                    if not options["apply"]:
                        transaction.set_rollback(True)
        except CommandError:
            raise
        except Exception as exc:  # noqa: BLE001 — prod-data-ops yalnız CommandError kodunu göstərir
            raise CommandError(failure_code(exc)) from None
        mode = ("undo_" if options["undo"] else "") + ("apply" if options["apply"] else "dry_run")
        self.stdout.write(f"{PREFIX} mode={mode}")
        defaults = (
            ("courses_deleted", "courses_kept_in_use") if options["undo"] else ("courses_new", "courses_existing")
        )
        summary = {**dict.fromkeys(defaults, 0), **counts}
        self.stdout.write(PREFIX + " " + " ".join(f"{key}={value}" for key, value in sorted(summary.items())))
