"""Kursa baxış və «Bəyən» — yazı qatı + kart/başlıq sayğacları (sahib 2026-12-02).

Sahibin sözü: «kursların üzərində göstərmək — neçə adam baxıb; kursu qiymətləndirmək olsun — like kimi».

YAZI (``record_course_view``): kurs panelinin TAM səhifə açılışında bir UPSERT — (kurs, istifadəçi, gün) sətri
yaranır və ya ``views`` sayğacı artır. ``views`` səhifəni yeniləmək deyil, ZİYARƏTDİR: eyni gün içində son açılışdan
``VISIT_GAP`` keçməyibsə artmır. Sayılmayanlar: kursun sahibi (öz kursuna baxışı statistikanı şişirdir), view-as
sessiyası (baxan əslində başqa şəxsdir), AJAX / HTMX / prefetch sorğuları. Yazı xətası səhifəni sındırmır —
``transaction.atomic`` savepoint-i (prod-da ``ATOMIC_REQUESTS``) xətanı içində saxlayır.

OXU: kartlar üçün korrelyasiyalı alt-sorğu ifadələri (``annotate_card_engagement`` — kart sayından asılı olmayan
sorğu sayı), kurs başlığı üçün tək sorğu (``course_engagement``). Tələbəyə yalnız SAY göstərilir — kim baxıb / kim
bəyənib heç vaxt.
"""

from __future__ import annotations

import logging
from datetime import timedelta

from django.db import DatabaseError, IntegrityError, connection, transaction
from django.db.models import Count, IntegerField, OuterRef, Q, Subquery, Value
from django.db.models.functions import Coalesce
from django.utils import timezone

from .models import CourseLike, CourseViewDay

logger = logging.getLogger(__name__)

#: Eyni gün içində bu fasilədən qısa təkrar açılış yeni «baxış» sayılmır (yeniləmə / geri-irəli).
VISIT_GAP = timedelta(minutes=30)

_VIEW_TABLE = CourseViewDay._meta.db_table
_UPSERT_SQL = f"""
INSERT INTO {_VIEW_TABLE} (organization_id, course_id, user_id, day, views, first_viewed_at, last_viewed_at)
VALUES (%s, %s, %s, %s, 1, %s, %s)
ON CONFLICT (course_id, user_id, day) DO UPDATE SET
    views = {_VIEW_TABLE}.views
        + CASE WHEN {_VIEW_TABLE}.last_viewed_at < EXCLUDED.last_viewed_at - %s THEN 1 ELSE 0 END,
    last_viewed_at = GREATEST({_VIEW_TABLE}.last_viewed_at, EXCLUDED.last_viewed_at)
"""


def _is_background_request(request) -> bool:
    meta = request.META
    if meta.get("HTTP_X_REQUESTED_WITH") == "XMLHttpRequest" or meta.get("HTTP_HX_REQUEST"):
        return True
    purpose = f"{meta.get('HTTP_SEC_PURPOSE', '')} {meta.get('HTTP_PURPOSE', '')}".casefold()
    return "prefetch" in purpose or "prerender" in purpose


def should_record_view(request, course) -> bool:
    user = getattr(request, "user", None)
    if user is None or not getattr(user, "is_authenticated", False):
        return False
    if course.owner_id == user.pk or getattr(request, "is_view_as", False):
        return False
    return request.method == "GET" and not _is_background_request(request)


def record_course_view(request, course, *, now=None) -> bool:
    """Kursa baxışı qeyd edir (bir UPSERT). Qeyd olundusa ``True``."""
    if not should_record_view(request, course):
        return False
    now = now or timezone.now()
    params = [course.organization_id, course.pk, request.user.pk, timezone.localdate(now), now, now, VISIT_GAP]
    try:
        with transaction.atomic(), connection.cursor() as cursor:
            cursor.execute(_UPSERT_SQL, params)
    except DatabaseError:  # pragma: no cover — statistika yazısı heç vaxt kurs panelini sındırmamalıdır
        logger.warning("course view tracking failed", extra={"course_id": course.pk}, exc_info=True)
        return False
    return True


# ── Sayğac ifadələri ────────────────────────────────────────────────────────────────────────────────


def _coalesced(rows):
    return Coalesce(Subquery(rows, output_field=IntegerField()), Value(0))


def viewer_count_expression(*, since=None, outer="pk"):
    """Kursun unikal baxanları (istəyə görə ``since`` günündən) — korrelyasiyalı alt-sorğu."""
    rows = CourseViewDay.objects.filter(course_id=OuterRef(outer))
    if since is not None:
        rows = rows.filter(day__gte=since)
    return _coalesced(rows.order_by().values("course_id").annotate(n=Count("user_id", distinct=True)).values("n"))


def like_count_expression(*, outer="pk"):
    rows = CourseLike.objects.filter(course_id=OuterRef(outer)).order_by().values("course_id")
    return _coalesced(rows.annotate(n=Count("pk")).values("n"))


def annotate_card_engagement(queryset):
    """Kart sayğacları: ``card_viewer_count`` (unikal baxan, bütün vaxt) + ``card_like_count``."""
    return queryset.annotate(card_viewer_count=viewer_count_expression(), card_like_count=like_count_expression())


def course_engagement(course, user) -> dict:
    """Kurs başlığı üçün: baxan / bəyənmə sayı, baxan bəyənibmi, bəyənə bilərmi — iki aqreqat sorğu.

    ``courses_course``-a təkrar müraciət ETMİR (kurs paneli kursu bir dəfə oxuyur — Paket E ölçümü).
    """
    user_id = getattr(user, "pk", None)
    likes = CourseLike.objects.filter(course_id=course.pk).aggregate(
        total=Count("pk"), mine=Count("pk", filter=Q(user_id=user_id))
    )
    viewers = CourseViewDay.objects.filter(course_id=course.pk).aggregate(n=Count("user_id", distinct=True))["n"]
    return {
        "viewers": viewers or 0,
        "likes": likes["total"] or 0,
        "liked": bool(likes["mine"]),
        "can_like": user_id is not None and course.owner_id != user_id,
    }


# ── «Bəyən» ─────────────────────────────────────────────────────────────────────────────────────────


def set_course_like(course, user, *, liked: bool) -> tuple[bool, int]:
    """Bəyənməni istənən vəziyyətə gətirir (idempotent — ikiqat klik eyni nəticə). ``(liked, say)`` qaytarır."""
    if liked:
        try:
            with transaction.atomic():
                CourseLike.objects.get_or_create(
                    course=course, user=user, defaults={"organization_id": course.organization_id}
                )
        except IntegrityError:  # paralel ikinci klik — sətir artıq var
            pass
    else:
        CourseLike.objects.filter(course=course, user=user).delete()
    return liked, CourseLike.objects.filter(course=course).count()


__all__ = [
    "VISIT_GAP",
    "annotate_card_engagement",
    "course_engagement",
    "like_count_expression",
    "record_course_view",
    "set_course_like",
    "should_record_view",
    "viewer_count_expression",
]
