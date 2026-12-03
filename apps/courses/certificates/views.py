"""Sertifikat səhifələri (sahib 2026-12-03).

* ``POST /courses/<id>/certificate/claim/`` — tələbə «Sertifikatı al» (şərtlər ``eligibility``-dədir);
* ``GET  /courses/certificate/<uuid>/`` — müasir HTML sertifikat (çap edilə bilər) + QR;
* ``GET  /courses/certificate/<uuid>/pdf/`` — rəsmi PDF (möhürlənmiş baytlar).
"""

from __future__ import annotations

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.http import Http404, HttpResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils import timezone
from django.utils.translation import pgettext
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET, require_POST

from apps.courses.access import resolve_course_access
from apps.courses.models import CourseCertificate, CourseMembership
from apps.verification.public import mark_for
from core.helpers import _tenant_scoped_courses
from core.tenancy import get_request_organization

from . import eligibility
from .access import can_view_certificate
from .issue import CertificateNotAllowed, facts_for, format_percent, issue_certificate, render_pdf
from .panel import can_self_enroll
from .qr_svg import qr_svg_path

_CTX = "courses.certificate"


def refusal_message(state: str) -> str:
    messages_by_state = {
        eligibility.STATE_DISABLED: pgettext(_CTX, "Bu kurs sertifikat vermir."),
        eligibility.STATE_NOT_READY: pgettext(_CTX, "Kursun sertifikat imtahanı hələ hazır deyil."),
        eligibility.STATE_NOT_STUDENT: pgettext(_CTX, "Sertifikat yalnız kursun tələbələrinə verilir."),
        eligibility.STATE_NO_ATTEMPT: pgettext(_CTX, "Əvvəlcə sertifikat imtahanını tamamlayın."),
        eligibility.STATE_BELOW: pgettext(_CTX, "İmtahan nəticəniz sertifikat üçün tələb olunan həddən aşağıdır."),
    }
    return messages_by_state.get(state, pgettext(_CTX, "Sertifikat verilə bilmədi."))


@login_required
@require_POST
def claim_certificate(request, course_id):
    course = get_object_or_404(_tenant_scoped_courses(request).select_related("owner", "organization"), pk=course_id)
    resolve_course_access(request, course)
    dashboard = reverse("courses:course_dashboard", args=[course.pk])
    if getattr(request, "is_view_as", False):
        messages.error(request, pgettext(_CTX, "«Kimi gör» rejimində sertifikat alınmır."))
        return redirect(dashboard)
    try:
        certificate = issue_certificate(course=course, user=request.user, request=request)
    except CertificateNotAllowed as refused:
        messages.error(request, refusal_message(refused.state))
        return redirect(f"{dashboard}#sec-certificate")
    messages.success(request, pgettext(_CTX, "Təbriklər! Sertifikatınız hazırdır."))
    return redirect("courses:certificate_detail", certificate_id=certificate.pk)


@login_required
@require_POST
def join_certified_course(request, course_id):
    """Kənar tələbə universitet üzrə açıq sertifikatlı kursa qoşulur (imtahana giriş üçün kurs üzvlüyü lazımdır)."""
    course = get_object_or_404(_tenant_scoped_courses(request), pk=course_id)
    access = resolve_course_access(request, course)
    dashboard = reverse("courses:course_dashboard", args=[course.pk])
    if getattr(request, "is_view_as", False) or not can_self_enroll(course, request.user, is_visitor=access.is_visitor):
        messages.error(request, pgettext(_CTX, "Bu kursa özünüz qoşula bilməzsiniz."))
        return redirect(dashboard)
    _membership, created = CourseMembership.objects.get_or_create(
        course=course, user=request.user, defaults={"role": "student"}
    )
    if created:
        messages.success(request, pgettext(_CTX, "Kursa qoşuldunuz. Uğurlar — sertifikat sizi gözləyir!"))
    return redirect(f"{dashboard}#sec-certificate")


def _certificate_or_404(request, certificate_id):
    organization = get_request_organization(request)
    if organization is None:
        raise Http404
    certificate = get_object_or_404(
        CourseCertificate.objects.select_related("organization", "course", "user"),
        pk=certificate_id,
        organization=organization,
    )
    if not can_view_certificate(request, certificate):
        raise Http404
    return certificate


@never_cache
@login_required
@require_GET
def certificate_detail(request, certificate_id):
    certificate = _certificate_or_404(request, certificate_id)
    organization = certificate.organization
    facts = facts_for(certificate, organization)
    mark = mark_for(certificate.seal_code, certificate.issued_at)
    qr = qr_svg_path(mark.url)
    context = {
        "certificate": certificate,
        "facts": facts,
        "mark": mark,
        "qr_path": qr.path,
        "qr_size": qr.size,
        "issued_local": timezone.localtime(certificate.issued_at),
        "score_text": format_percent(certificate.score_percent),
        "organization": organization,
        "is_holder": certificate.user_id == request.user.pk,
        "course_url": (
            reverse("courses:course_dashboard", args=[certificate.course_id]) if certificate.course_id else ""
        ),
    }
    return render(request, "courses/certificate_detail.html", context)


@never_cache
@login_required
@require_GET
def certificate_pdf(request, certificate_id):
    certificate = _certificate_or_404(request, certificate_id)
    data = render_pdf(certificate)
    response = HttpResponse(data, content_type="application/pdf")
    filename = f"sertifikat-{certificate.seal_code}.pdf"
    disposition = "inline" if request.GET.get("view") == "1" else "attachment"
    response["Content-Disposition"] = f'{disposition}; filename="{filename}"'
    response["X-Content-Type-Options"] = "nosniff"
    return response


__all__ = ["certificate_detail", "certificate_pdf", "claim_certificate", "join_certified_course", "refusal_message"]
