"""Kim sertifikatlı kurs qurur və kim verilmiş sertifikata baxır (sahib 2026-12-03).

* **Qurmaq** (kurs formasında «Sertifikatlı kurs» sahələri): ``course_certificate.manage`` açarı — bu gün RİM rolları;
  sahib başqa rola «Rollar» redaktorundan verir.
* **Sertifikata baxmaq / PDF**: sertifikatın sahibi, kursun sahibi və ``course_certificate.manage`` açarı olan əməkdaş.
  Kənar şəxs yalnız publik ``/yoxla/<kod>/`` səhifəsini görür (maskalı ad).
"""

from __future__ import annotations

from core.permissions import request_has_permission

PERM_COURSE_CERTIFICATE = "course_certificate.manage"


def can_manage_certificates(request) -> bool:
    if getattr(request, "is_view_as", False):
        return False
    return request_has_permission(request, PERM_COURSE_CERTIFICATE)


def can_manage_certificates_form(request) -> bool:
    """Kurs formasında sertifikat sahələri: açar + ümumi açar yanılı (2026-12-09; sönülüdə dəyərlər toxunulmur)."""
    from .switch import certificates_enabled

    return can_manage_certificates(request) and certificates_enabled()


def certificate_form_kwargs(request, course) -> dict:
    """``CourseForm`` redaktə kwargs-ı: icazə + kursun test imtahanları (sertifikat imtahanı seçimi)."""
    from .form_fields import certificate_exam_queryset

    allow = can_manage_certificates_form(request)
    return {
        "allow_certificate": allow,
        "certificate_exam_queryset": certificate_exam_queryset(course) if allow and course is not None else None,
    }


def can_view_certificate(request, certificate) -> bool:
    user = request.user
    if not getattr(user, "is_authenticated", False):
        return False
    if certificate.user_id == user.pk:
        return True
    course = certificate.course
    if course is not None and course.owner_id == user.pk:
        return True
    return can_manage_certificates(request)


__all__ = [
    "PERM_COURSE_CERTIFICATE",
    "can_manage_certificates",
    "can_manage_certificates_form",
    "can_view_certificate",
    "certificate_form_kwargs",
]
