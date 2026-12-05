"""Sertifikat buraxılışı — ``CourseCertificate``-ın YEGANƏ yazıçısı (sahib 2026-12-03).

Axın: ``certificate_status`` → ``eligible`` → tələbənin üzvlük sətri kilidlənir (eyni tələbənin iki paralel
klikini ardıcıl edir) → ``verification.issue_sealed_document`` (QR möhürü + PDF baytlarının həşi) →
``CourseCertificate`` (snapshot faktlar + ``seal_code``). Təkrar çağırış mövcud sertifikatı qaytarır.

Publik yoxlama səhifəsində (``/yoxla/<kod>/``) yalnız MASKALI ad («Elvin Q.»), sertifikatın adı, kurs,
istiqamət və nəticə görünür.
"""

from __future__ import annotations

import logging
from decimal import ROUND_HALF_UP, Decimal

from django.core.files.base import ContentFile
from django.db import transaction
from django.utils import translation
from django.utils.translation import pgettext

from apps.courses.models import CourseCertificate, CourseMembership
from apps.verification.public import DocType, issue_sealed_document, mark_for, mask_holder_name

from .eligibility import STATE_ELIGIBLE, STATE_ISSUED, certificate_status
from .pdf import CertificateFacts, render_certificate_pdf
from .texts import resolve as resolve_texts

_CTX = "courses.certificate"
logger = logging.getLogger("courses")
#: Rəsmi sənəd həmişə dövlət dilində qurulur — baytlar möhürün ``file_sha256``-ı ilə hər yükləmədə eyni qalsın
#: (interfeys dili ingilis/rus olsa belə).
DOCUMENT_LANGUAGE = "az"


class CertificateNotAllowed(ValueError):
    """Sertifikat verilə bilmir — ``state`` maşın açarı (``eligibility.STATE_*``)."""

    def __init__(self, state: str):
        super().__init__(state)
        self.state = state


def format_percent(value) -> str:
    """``Decimal('92.50')`` → «92.5%», ``Decimal('90')`` → «90%»."""
    number = Decimal(value or 0).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)
    text = f"{number:f}".rstrip("0").rstrip(".")
    return f"{text}%"


def _full_name(user) -> str:
    return " ".join(str(user.get_full_name() or "").split()) or user.username


def facts_for(certificate: CourseCertificate, organization) -> CertificateFacts:
    from apps.courses.models import Course

    track_label = dict(Course.CERTIFICATE_TRACK_CHOICES).get(certificate.track, "") if certificate.track else ""
    if certificate.track == "other":
        track_label = ""
    return CertificateFacts(
        holder_name=certificate.holder_name,
        course_title=certificate.course_title,
        certificate_title=certificate.certificate_title,
        track_label=str(track_label),
        score_percent=format_percent(certificate.score_percent),
        teacher_name=certificate.teacher_name,
        org_name=getattr(organization, "name", "") or "",
    )


def _public_payload(certificate: CourseCertificate, user, organization, facts: CertificateFacts) -> dict:
    return {
        # Daxili istinad (publik səhifədə göstərilmir): eyni gün eyni faktlı iki fərqli kursun möhürü qarışmasın.
        "ref": str(certificate.pk),
        "holder": mask_holder_name(user),
        "org": getattr(organization, "name", "") or "",
        "facts": [
            ["certificate", certificate.certificate_title],
            ["course", certificate.course_title],
            ["certificate_track", facts.track_label],
            ["result", facts.score_percent],
        ],
    }


def render_pdf(certificate: CourseCertificate) -> bytes:
    """Sertifikatın PDF-i: verilmə anında saxlanmış baytlar; fayl yoxdursa möhürün kodu + anı ilə yenidən qurulur."""
    if certificate.pdf_file:
        try:
            with certificate.pdf_file.open("rb") as handle:
                return handle.read()
        except Exception:  # noqa: BLE001 — storage problemi PDF-i bloklamasın, deterministik ehtiyat yol var
            logger.warning("courses.certificate: saxlanmış PDF oxunmadı (%s)", certificate.seal_code)
    organization = certificate.organization
    with translation.override(DOCUMENT_LANGUAGE):
        return render_certificate_pdf(
            organization=organization,
            facts=facts_for(certificate, organization),
            mark=mark_for(certificate.seal_code, certificate.issued_at),
            texts=texts_for(certificate),
        )


def texts_for(certificate: CourseCertificate) -> dict:
    """Sertifikatın mətnləri: verilmə anındakı snapshot; köhnə (snapshotsuz) sertifikatda təşkilatın cari mətni."""
    return resolve_texts(certificate.organization, snapshot=certificate.texts or None)


def issue_certificate(*, course, user, request=None) -> CourseCertificate:
    """Uyğun tələbəyə sertifikat verir və ya mövcudunu qaytarır; uyğun deyilsə ``CertificateNotAllowed``."""
    with translation.override(DOCUMENT_LANGUAGE), transaction.atomic():
        # Eyni tələbənin paralel iki klikini ardıcıl et (ikinci çağırış aşağıda mövcud qeydi tapır).
        list(CourseMembership.objects.select_for_update().filter(course=course, user=user, role="student"))
        status = certificate_status(course, user)
        if status.state == STATE_ISSUED:
            return status.certificate
        if status.state != STATE_ELIGIBLE:
            raise CertificateNotAllowed(status.state)

        organization = course.organization
        owner = course.owner
        certificate = CourseCertificate(
            organization=organization,
            course=course,
            user=user,
            exam_attempt_id=status.attempt_id,
            score_percent=Decimal(status.best_percent).quantize(Decimal("0.01")),
            holder_name=_full_name(user)[:200],
            course_title=course.title[:255],
            certificate_title=str(course.certificate_display_title)[:160],
            track=course.certificate_track or "",
            teacher_name=(_full_name(owner) if owner else "")[:200],
        )
        facts = facts_for(certificate, organization)
        certificate.texts = resolve_texts(organization)

        def _render(mark):
            return render_certificate_pdf(organization=organization, facts=facts, mark=mark, texts=certificate.texts)

        data, seal = issue_sealed_document(
            organization=organization,
            doc_type=DocType.COURSE_CERTIFICATE,
            subject_user=user,
            title=pgettext(_CTX, "Kurs sertifikatı: %(title)s") % {"title": certificate.certificate_title},
            payload=_public_payload(certificate, user, organization, facts),
            issued_by=user,
            render=_render,
            request=request,
        )
        certificate.seal_code = seal.code
        certificate.issued_at = seal.issued_at
        certificate.pdf_file.save(f"{certificate.pk.hex}.pdf", ContentFile(data), save=False)
        certificate.save(force_insert=True)
    return certificate


__all__ = ["CertificateNotAllowed", "facts_for", "format_percent", "issue_certificate", "render_pdf", "texts_for"]
