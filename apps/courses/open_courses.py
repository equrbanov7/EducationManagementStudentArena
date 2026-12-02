"""«Hamıya açıq kurslar» — kabinet siyahılarında (sahib 2026-12-02: «bütün uni ilə paylaşanda hamı görmür»).

Müəllim kursu «Bütün universitet» görünürlüyü ilə yayımlayanda o, kataloqda (``courses:catalog``) idi, amma tələbənin
«Təyin olunmuş kurslar» və müəllimin «Kurslarım» bölmələri YALNIZ üzv / sahib olduğu kursları göstərirdi — açıq kurs
üçün kiçik kataloq keçidindən başqa heç nə yox idi. :func:`open_courses_for` həmin bölmələrə ayrıca blok verir.

Kimə nə: təşkilatdakı YAYIMLANMIŞ, ``visibility="university"`` kurslar; baxanın öz kursları və artıq üzv olduğu kurslar
çıxarılır (onlar öz siyahısındadır). Giriş qaydası dəyişmir — kartın keçidi ``access.resolve_course_access``-in
«ziyarətçi» yoluna düşür. Sorğu: 1 SELECT (sayğaclar alt-sorğu ilə, ``annotate_card_engagement``).
"""

from __future__ import annotations

from .engagement import annotate_card_engagement
from .models import Course, CourseMembership

DEFAULT_LIMIT = 12


def open_courses_for(user, organization, *, limit: int = DEFAULT_LIMIT) -> list:
    """Baxana görünən, amma onun siyahısında olmayan hamıya açıq kurslar (ən son yenilənən əvvəl)."""
    if user is None or organization is None or not getattr(user, "is_authenticated", False):
        return []
    member_courses = CourseMembership.objects.filter(user=user).values("course_id")
    queryset = (
        Course.objects.filter(
            organization=organization,
            status="published",
            visibility=Course.VISIBILITY_UNIVERSITY,
        )
        .exclude(owner_id=user.pk)
        .exclude(pk__in=member_courses)
        .select_related("owner")
        .order_by("-updated_at", "-id")
    )
    return list(annotate_card_engagement(queryset)[:limit])


__all__ = ["DEFAULT_LIMIT", "open_courses_for"]
