"""Sertifikat almaq hüququ (sahib 2026-12-03: «almaq çox da rahat olmasın»).

Tələbə sertifikatı YALNIZ bu şərtlərin HAMISI ödənəndə ala bilər:

1. kurs **sertifikatlıdır** (``certificate_enabled``) və **yayımlanıb**;
2. kursun **sertifikat imtahanı** seçilib, həmin kursa bağlıdır, silinməyib və **test** tiplidir (bal
   obyektivdir — müəllim əl ilə «keçirə» bilmir);
3. tələbə kursun **tələbə üzvüdür** (kənar baxan / müəllim almır);
4. imtahanda **bitmiş** (təqdim edilmiş / vaxtı bitmiş), **sınaq olmayan**, nəzarətdən **çıxarılmamış** və
   nəticəsi **ləğv edilməmiş** cəhd var;
5. həmin cəhddə ən azı ``MIN_DELIVERED_QUESTIONS`` sual verilib (2–3 suallıq «asan» imtahan sayılmır);
6. ən yaxşı cəhdin nəticəsi ``certificate_pass_percent``-dən (70–100, defolt 80) **aşağı deyil**.

Sertifikat bir dəfə verilir (``CourseCertificate`` unikal ``(course, user)``); sonrakı baxışlar mövcud qeydi
göstərir.
"""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

from django.db.models import Exists, OuterRef

from apps.courses.models import CourseCertificate, CourseMembership
from apps.exams.models import ExamAttempt, ExamResultAnnulment
from apps.exams.public import calculate_test_attempt_result

from .switch import course_offers_certificate

#: Sertifikat imtahanında bir cəhdə verilən minimum sual sayı.
MIN_DELIVERED_QUESTIONS = 10

STATE_DISABLED = "disabled"  # kurs sertifikatlı deyil və ya ümumi açar sönülüdür (2026-12-09)
STATE_NOT_READY = "not_ready"  # imtahan seçilməyib / yararsızdır / kurs yayımlanmayıb
STATE_NOT_STUDENT = "not_student"
STATE_NO_ATTEMPT = "no_attempt"
STATE_BELOW = "below"  # nəticə hədddən aşağıdır
STATE_ELIGIBLE = "eligible"
STATE_ISSUED = "issued"


@dataclass(frozen=True)
class CertificateStatus:
    state: str
    required_percent: int = 0
    best_percent: Decimal | None = None
    attempt_id: int | None = None
    certificate: CourseCertificate | None = None
    exam_id: int | None = None

    @property
    def can_claim(self) -> bool:
        return self.state == STATE_ELIGIBLE


def certificate_exam_problem(course) -> str:
    """Kursun sertifikat imtahanı yararsızdırsa səbəb açarı, yararlıdırsa ``""``."""
    exam = course.certificate_exam if course.certificate_exam_id else None
    if exam is None:
        return "no_exam"
    if exam.course_id != course.pk or getattr(exam, "is_deleted", False):
        return "foreign_exam"
    if exam.exam_type != "test":
        return "not_test"
    return ""


def _finished_attempts(exam, user):
    active_annulment = ExamResultAnnulment.objects.filter(attempt_id=OuterRef("pk"), restored_at__isnull=True)
    return (
        ExamAttempt.objects.filter(exam=exam, user=user, status__in=("submitted", "expired"), is_trial=False)
        .exclude(supervision_status="removed")
        .annotate(_annulled=Exists(active_annulment))
        .filter(_annulled=False)
        .select_related("exam")
        .order_by("-finished_at", "-pk")
    )


def best_attempt(course, user):
    """``(attempt, percent)`` — ən yüksək faizli yararlı cəhd (bərabərlikdə ən erkən); yoxdursa ``(None, None)``."""
    best, best_percent = None, None
    for attempt in _finished_attempts(course.certificate_exam, user)[:20]:
        result = calculate_test_attempt_result(attempt)
        if result.delivered_count < MIN_DELIVERED_QUESTIONS:
            continue
        percent = Decimal(result.percentage)
        if best_percent is None or percent >= best_percent:
            best, best_percent = attempt, percent
    return best, best_percent


def certificate_status(course, user) -> CertificateStatus:
    """Tələbənin bu kurs üzrə sertifikat vəziyyəti (kurs paneli kartı və «Sertifikatı al» üçün)."""
    # 2026-12-09 (sahib): «Sistem tənzimləmələri» açarı sönülüdürsə mövcud sertifikat da «verilib» göstərilmir.
    if not course_offers_certificate(course):
        return CertificateStatus(STATE_DISABLED)
    required = int(course.certificate_pass_percent or course.CERTIFICATE_PASS_DEFAULT)
    existing = CourseCertificate.objects.filter(course=course, user=user).first() if user.pk else None
    if existing is not None:
        return CertificateStatus(
            STATE_ISSUED, required_percent=required, best_percent=existing.score_percent, certificate=existing
        )
    if course.status != "published" or certificate_exam_problem(course):
        return CertificateStatus(STATE_NOT_READY, required_percent=required)
    exam_id = course.certificate_exam_id
    if not CourseMembership.objects.filter(course=course, user=user, role="student").exists():
        return CertificateStatus(STATE_NOT_STUDENT, required_percent=required, exam_id=exam_id)
    attempt, percent = best_attempt(course, user)
    if attempt is None:
        return CertificateStatus(STATE_NO_ATTEMPT, required_percent=required, exam_id=exam_id)
    state = STATE_ELIGIBLE if percent >= required else STATE_BELOW
    return CertificateStatus(
        state, required_percent=required, best_percent=percent, attempt_id=attempt.pk, exam_id=exam_id
    )


__all__ = [
    "MIN_DELIVERED_QUESTIONS",
    "STATE_BELOW",
    "STATE_DISABLED",
    "STATE_ELIGIBLE",
    "STATE_ISSUED",
    "STATE_NOT_READY",
    "STATE_NOT_STUDENT",
    "STATE_NO_ATTEMPT",
    "CertificateStatus",
    "best_attempt",
    "certificate_exam_problem",
    "certificate_status",
]
