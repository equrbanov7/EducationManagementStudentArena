"""Kursu kim aça bilər — kurs paneli, «Bəyən» və statistika üçün TƏK qayda (2026-12-02).

Qayda əvvəl yalnız ``CourseDashboardView.get_object``-də idi; «Bəyən» düyməsi və statistika səhifəsi eyni qərarı
verməlidir, ona görə buraya çıxarıldı (davranış dəyişməyib):

* sahib — həmişə;
* kurs üzvü — həmişə, AMMA tələbə üzv qaralama kursu görmür;
* üzv olmayan — yalnız YAYIMLANMIŞ kurs və (bütün universitetə açıq ∨ ``course.oversee`` əhatəsində) — «ziyarətçi».
"""

from __future__ import annotations

from dataclasses import dataclass

from django.core.exceptions import PermissionDenied
from django.utils.translation import pgettext

from .models import CourseMembership
from .oversight import can_oversee_course


@dataclass(frozen=True)
class CourseAccess:
    membership: CourseMembership | None
    is_owner: bool
    is_visitor: bool

    @property
    def role(self):
        return self.membership.role if self.membership is not None else None

    @property
    def can_manage(self) -> bool:
        return self.is_owner or self.role in {"teacher", "assistant"}


def resolve_course_access(request, course, *, membership=None) -> CourseAccess:
    """Baxanın kursa girişi; girişi yoxdursa ``PermissionDenied``."""
    user = request.user
    if membership is None:
        membership = CourseMembership.objects.filter(course=course, user=user).first()
    is_owner = course.owner_id == user.id
    if is_owner:
        return CourseAccess(membership=membership, is_owner=True, is_visitor=False)
    if membership is None:
        # 2026-12-01 (sahib): üzv olmayan YALNIZ-OXU baxış — yayımlanmış kurs ya bütün universitetə açıqdır,
        # ya da baxanın nəzarət əhatəsindədir (kafedra / məktəb / universitet, `courses.oversight`).
        if course.status == "published" and (course.is_university_wide or can_oversee_course(request, course)):
            return CourseAccess(membership=None, is_owner=False, is_visitor=True)
        raise PermissionDenied(pgettext("courses.view.permission", "no_access_this_course"))
    if membership.role == "student" and course.status == "draft":
        # «Qaralama — tələbələrdən gizlidir»: siyahıda görünmür, birbaşa keçidlə də açılmır.
        raise PermissionDenied(pgettext("courses.view.permission", "no_access_this_course"))
    return CourseAccess(membership=membership, is_owner=False, is_visitor=False)


__all__ = ["CourseAccess", "resolve_course_access"]
