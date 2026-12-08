"""Kurs panelinin «Sertifikat» tabı (sahib 2026-12-03) — yalnız sertifikatlı kursda görünür.

* **Tələbə**: tələb (imtahan + minimum faiz), ən yaxşı nəticəsi, irəliləyiş zolağı və vəziyyətə görə
  «Sertifikatı al» / «Sertifikata bax» düyməsi.
* **Kursu idarə edən / sertifikat açarı olan**: ayarların xülasəsi, imtahan problemi (seçilməyib / test deyil),
  verilmiş sertifikatların siyahısı (son 50).
"""

from __future__ import annotations

from decimal import Decimal

from django.utils.translation import pgettext

from apps.courses.models import CourseCertificate

from . import eligibility
from .issue import format_percent
from .switch import course_offers_certificate

_CTX = "courses.certificate"


def _exam_problem_text(problem: str) -> str:
    return {
        "no_exam": pgettext(
            _CTX, "Sertifikat imtahanı seçilməyib — «Redaktə et» pəncərəsindən kursun test imtahanını seçin."
        ),
        "foreign_exam": pgettext(_CTX, "Seçilmiş imtahan artıq bu kursa bağlı deyil və ya silinib — yenisini seçin."),
        "not_test": pgettext(
            _CTX, "Sertifikat imtahanı yalnız TEST tipli ola bilər (bal avtomatik və obyektiv hesablanır)."
        ),
    }.get(problem, "")


def can_self_enroll(course, user, *, is_visitor: bool) -> bool:
    """Kənar TƏLƏBƏ «Bütün universitet» görünən yayımlanmış sertifikatlı kursa özü qoşula bilər (2026-12-03)."""
    return bool(
        is_visitor
        and course_offers_certificate(course)
        and course.status == "published"
        and course.is_university_wide
        and getattr(user, "is_student", False)
    )


def build_panel(
    *, course, user, is_student: bool, can_manage: bool, can_certify: bool, is_visitor: bool = False
) -> dict | None:
    if not course_offers_certificate(course):
        return None
    exam = course.certificate_exam if course.certificate_exam_id else None
    panel = {
        "title": course.certificate_display_title,
        "track_label": course.get_certificate_track_display() if course.certificate_track else "",
        "required_percent": course.certificate_pass_percent,
        "exam": exam,
        "min_questions": eligibility.MIN_DELIVERED_QUESTIONS,
        "student": None,
        "manage": None,
        "can_join": can_self_enroll(course, user, is_visitor=is_visitor),
    }
    if is_student:
        status = eligibility.certificate_status(course, user)
        best = status.best_percent
        progress = 0
        if best is not None and status.required_percent:
            progress = int(min(Decimal(100), best * 100 / Decimal(status.required_percent)))
        panel["student"] = {
            "state": status.state,
            "best_text": format_percent(best) if best is not None else "",
            "progress": progress,
            "certificate": status.certificate,
        }
    if can_manage or can_certify:
        problem = eligibility.certificate_exam_problem(course)
        issued = list(
            CourseCertificate.objects.filter(course=course).select_related("user").order_by("-issued_at")[:50]
        )
        panel["manage"] = {
            "problem": problem,
            "problem_text": _exam_problem_text(problem),
            "is_published": course.status == "published",
            "issued": [{"row": row, "score_text": format_percent(row.score_percent)} for row in issued],
            "issued_count": CourseCertificate.objects.filter(course=course).count(),
        }
    return panel


__all__ = ["build_panel", "can_self_enroll"]
