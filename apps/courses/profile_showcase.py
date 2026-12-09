"""Açıq profilə kurs modulunun töhfəsi — «Kurslar» və «Sertifikatlar» (sahib 2026-12-05).

Sahib: «müəllimin Kurslarımda ümumi paylaşdığı kursları, sertifikatlarını … profilində görsünlər, açıb baxa
bilsinlər». ``accounts`` kurs modellərini birbaşa tanımır — açıq profil view-ı bu funksiyanı ``apps.courses.public``
fasadından çağırır.

KİM NƏ GÖRÜR (mövcud qaydalar dəyişmir):

* **Kurslar** — yalnız YAYIMLANMIŞ və «Bütün universitet» görünüşlü kurslar, baxanın AKTİV təşkilatında. Bunlar
  kataloqda onsuz da hər kəsə açıqdır (yalnız oxu); qrup kursları və qaralamalar heç vaxt göstərilmir.
* **Sertifikatlar** — profil sahibinin aldığı kurs sertifikatları. Daxili sertifikat səhifəsi yalnız sahibə /
  kurs müəllliminə / RİM-ə açıqdır, ona görə kənar baxan PUBLİK yoxlama səhifəsinə (``/yoxla/<kod>/`` — maskalı
  ad) gedir; sahib öz önizləməsində daxili səhifəni açır.
"""

from __future__ import annotations

from django.urls import reverse

from core.tenancy import get_request_organization

from . import presentation
from .certificates.switch import certificates_enabled
from .course_list import _count_subquery
from .models import Course, CourseCertificate, CourseTopic

#: Profildə göstərilən kurs kartı tavanı — qalanı «Hamısı kataloqda» keçidi ilə.
COURSE_LIMIT = 6
CERTIFICATE_LIMIT = 12


def _empty():
    return {
        "courses": [],
        "courses_total": 0,
        "courses_more_url": "",
        "certificates": [],
        "has_certified_course": False,
    }


def _public_courses(organization, profile_user):
    return (
        Course.objects.filter(
            organization=organization,
            owner=profile_user,
            status="published",
            visibility=Course.VISIBILITY_UNIVERSITY,
        )
        .select_related("subject")
        .annotate(card_topic_count=_count_subquery(CourseTopic.objects.all()))
        .order_by("-certificate_enabled", "-updated_at", "-pk")
    )


def _certificates(request, organization, profile_user):
    from apps.verification.public import mark_for

    is_self = request.user.pk == profile_user.pk
    rows = (
        CourseCertificate.objects.filter(organization=organization, user=profile_user)
        .only("id", "course_title", "certificate_title", "score_percent", "seal_code", "issued_at")
        .order_by("-issued_at")[:CERTIFICATE_LIMIT]
    )
    items = []
    for certificate in rows:
        public_url = mark_for(certificate.seal_code, certificate.issued_at).url
        items.append(
            {
                "title": certificate.certificate_title,
                "course_title": certificate.course_title,
                "issued_at": certificate.issued_at,
                "url": (
                    reverse("courses:certificate_detail", kwargs={"certificate_id": certificate.pk})
                    if is_self
                    else public_url
                ),
            }
        )
    return items


def public_showcase_context(request, profile_user) -> dict:
    organization = get_request_organization(request)
    if organization is None:
        return _empty()
    queryset = _public_courses(organization, profile_user)
    courses = presentation.decorate(list(queryset[:COURSE_LIMIT]))
    total = len(courses) if len(courses) < COURSE_LIMIT else queryset.count()
    full_name = " ".join(str(profile_user.get_full_name() or "").split())
    more_url = ""
    if total > len(courses) and full_name:
        from urllib.parse import urlencode

        more_url = f"{reverse('courses:catalog')}?{urlencode({'show': 'open', 'q': full_name})}"
    # 2026-12-09 (sahib): «Sistem tənzimləmələri»ndə kurs sertifikatları sönülüdürsə profildə də görünmür.
    certificates_on = certificates_enabled()
    return {
        "courses": courses,
        "courses_total": total,
        "courses_more_url": more_url,
        "certificates": _certificates(request, organization, profile_user) if certificates_on else [],
        "has_certified_course": certificates_on and any(course.certificate_enabled for course in courses),
    }


__all__ = ["public_showcase_context"]
