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
from .access import can_manage_certificates, can_view_certificate
from .issue import CertificateNotAllowed, facts_for, format_percent, issue_certificate, render_pdf, texts_for
from .panel import can_self_enroll
from .qr_svg import qr_svg_path
from .switch import certificates_enabled
from .texts import fill_body
from .texts import resolve as resolve_texts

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
        # Sahib 2026-12-08: sertifikatlı kursun qiymətləndirilən tapşırıqları qoşulan tələbəyə də görünsün
        # (tələbə yalnız ona təyin olunmuş tapşırığı görür).
        for assignment in course.assignments.filter(status__in=("active", "published")):
            assignment.assigned_students.add(request.user)
        messages.success(request, pgettext(_CTX, "Kursa qoşuldunuz. Uğurlar — sertifikat sizi gözləyir!"))
    return redirect(f"{dashboard}#sec-certificate")


def _certificate_or_404(request, certificate_id):
    organization = get_request_organization(request)
    # 2026-12-09: ümumi açar sönülüdürsə sertifikat səhifəsi / PDF heç kimə açılmır (publik /yoxla/ işləyir).
    if organization is None or not certificates_enabled():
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
    texts = texts_for(certificate)
    score_text = format_percent(certificate.score_percent)
    context = {
        "certificate": certificate,
        "texts": texts,
        "body_text": fill_body(texts, course=certificate.course_title, score=score_text),
        "facts": facts,
        "mark": mark,
        "qr_path": qr.path,
        "qr_size": qr.size,
        "issued_local": timezone.localtime(certificate.issued_at),
        "score_text": score_text,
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


#: Nümunə sertifikatın kodu — real möhür kodu formatına bənzəyir, amma heç vaxt verilmir (yoxlama «tapılmadı» deyir).
SAMPLE_CODE = "NUMUNE-0000-0000"


def _sample_course(request):
    """Təşkilatın baxana görünən sertifikatlı kurslarından biri (sorğu — tək sətir); yoxdursa ``None``."""
    return (
        _tenant_scoped_courses(request)
        .filter(certificate_enabled=True, status="published")
        .only("title", "certificate_title", "certificate_track", "certificate_pass_percent", "owner")
        .select_related("owner")
        .order_by("pk")
        .first()
    )


def sample_context(request) -> dict:
    """Nümunə vərəqin konteksti (nümunə səhifəsi və mətn redaktorunun önizləməsi) — heç nə yazmır."""
    from dataclasses import replace
    from types import SimpleNamespace

    from apps.courses.models import Course

    organization = get_request_organization(request)
    course = _sample_course(request) if organization is not None else None
    holder = " ".join(str(request.user.get_full_name() or "").split()) or request.user.username
    if course is not None:
        course_title = course.title
        certificate_title = course.certificate_title or course.title
        track = course.certificate_track or ""
        teacher = " ".join(str(course.owner.get_full_name() or "").split()) if course.owner_id else ""
        pass_percent = course.certificate_pass_percent or Course.CERTIFICATE_PASS_DEFAULT
    else:
        course_title = pgettext(_CTX, "Veb proqramlaşdırmanın əsasları")
        certificate_title = "Frontend Developer"
        track, teacher, pass_percent = "frontend", "", Course.CERTIFICATE_PASS_DEFAULT
    track_label = "" if track in ("", "other") else str(dict(Course.CERTIFICATE_TRACK_CHOICES).get(track, ""))
    now = timezone.now()
    mark = mark_for(SAMPLE_CODE, now)
    detail_path = reverse("verification:detail", args=[SAMPLE_CODE])
    mark = replace(mark, url=mark.url.replace(detail_path, reverse("verification:home")))
    qr = qr_svg_path(mark.url)
    texts = resolve_texts(organization)
    score_text = format_percent(92)
    org_name = getattr(organization, "name", "") or ""
    return {
        "certificate": SimpleNamespace(
            holder_name=holder, course_title=course_title, certificate_title=certificate_title, teacher_name=teacher
        ),
        "facts": SimpleNamespace(
            holder_name=holder,
            course_title=course_title,
            certificate_title=certificate_title,
            track_label=track_label,
            score_percent=score_text,
            teacher_name=teacher,
            org_name=org_name,
        ),
        "texts": texts,
        "body_text": fill_body(texts, course=course_title, score=score_text),
        "organization": organization,
        "mark": mark,
        "qr_path": qr.path,
        "qr_size": qr.size,
        "issued_local": timezone.localtime(now),
        "score_text": score_text,
        "pass_percent": f"{pass_percent}%",
        "can_edit_texts": organization is not None and can_manage_certificates(request),
    }


@never_cache
@login_required
@require_GET
def certificate_sample(request):
    """Sertifikatın NÜMUNƏSİ (sahib 2026-12-05) — yalnız göstəriş; heç nə yazmır, möhür yaratmır."""
    if not certificates_enabled():
        raise Http404
    context = sample_context(request)
    context["back_url"] = (
        request.META.get("HTTP_REFERER", "") if _same_origin_referer(request) else reverse("courses:catalog")
    )
    return render(request, "courses/certificate_sample.html", context)


@never_cache
@login_required
@require_GET
def certificate_sample_pdf(request):
    """Nümunənin PDF-i — rəsmi PDF-in eyni çəkicisi, «NÜMUNƏ» su nişanı ilə; möhürlənmir, saxlanmır."""
    from django.utils import translation

    from .issue import DOCUMENT_LANGUAGE
    from .pdf import CertificateFacts, render_certificate_pdf

    if not certificates_enabled():
        raise Http404
    context = sample_context(request)
    facts = context["facts"]
    with translation.override(DOCUMENT_LANGUAGE):
        data = render_certificate_pdf(
            organization=context["organization"],
            facts=CertificateFacts(**vars(facts)),
            mark=context["mark"],
            texts=context["texts"],
            sample=True,
        )
    response = HttpResponse(data, content_type="application/pdf")
    response["Content-Disposition"] = 'inline; filename="sertifikat-numune.pdf"'
    response["X-Content-Type-Options"] = "nosniff"
    return response


def _same_origin_referer(request) -> bool:
    from django.utils.http import url_has_allowed_host_and_scheme

    referer = request.META.get("HTTP_REFERER", "")
    return bool(referer) and url_has_allowed_host_and_scheme(
        referer, allowed_hosts={request.get_host()}, require_https=request.is_secure()
    )


__all__ = [
    "certificate_detail",
    "certificate_pdf",
    "certificate_sample",
    "certificate_sample_pdf",
    "claim_certificate",
    "join_certified_course",
    "refusal_message",
    "sample_context",
]
