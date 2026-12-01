"""courses model paketi — kursa baxış və bəyənmə (sahib 2026-12-02: «kursa neçə adam baxıb, bəyənmə»).

* ``CourseViewDay`` — bir istifadəçinin bir kursu BİR GÜNDƏ açması üçün TƏK sətir (gün × kurs × istifadəçi).
  Unikal baxan = fərqli ``user_id``; «baxış» (``views``) = 30 dəqiqəlik fasilə ilə ayrılan ziyarətlər (səhifəni
  yeniləmək saymır). Yazı sorğu başına bir UPSERT-dir (``apps.courses.engagement.record_course_view``).
* ``CourseLike`` — «Bəyən» düyməsi: istifadəçi başına bir sətir (kurs × istifadəçi unikal).

Hər iki cədvəldə ``organization_id`` birbaşa saxlanılır (kursun təşkilatı) — RLS siyasəti birbaşa təşkilat
izolyasiyasıdır (miqrasiya 0005) və universitet üzrə aqreqatlar ``courses_course`` JOIN-i olmadan süzülür.
Şəxs səviyyəli məlumat (kim baxıb / kim bəyənib) tələbələrə HEÇ VAXT göstərilmir — yalnız say.
"""

from django.db import models
from django.utils import timezone

from ._base import User
from .course import Course


class CourseViewDay(models.Model):
    organization = models.ForeignKey(
        "organizations.Organization",
        on_delete=models.CASCADE,
        related_name="+",
        db_index=False,
    )
    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="view_days", db_index=False)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="+")
    day = models.DateField()
    views = models.PositiveIntegerField(default=1)
    first_viewed_at = models.DateTimeField(default=timezone.now)
    last_viewed_at = models.DateTimeField(default=timezone.now)

    class Meta:
        verbose_name = "Kursa baxış (gün)"
        verbose_name_plural = "Kursa baxışlar (gün)"
        constraints = [
            models.UniqueConstraint(fields=["course", "user", "day"], name="courses_viewday_course_user_day"),
        ]
        indexes = [
            models.Index(fields=["course", "day"], name="courses_viewday_course_day"),
            models.Index(fields=["organization", "day"], name="courses_viewday_org_day"),
        ]

    def __str__(self):
        return f"{self.course_id} · {self.user_id} · {self.day} ({self.views})"


class CourseLike(models.Model):
    organization = models.ForeignKey(
        "organizations.Organization",
        on_delete=models.CASCADE,
        related_name="+",
        db_index=False,
    )
    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="likes", db_index=False)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "Kurs bəyənməsi"
        verbose_name_plural = "Kurs bəyənmələri"
        constraints = [
            models.UniqueConstraint(fields=["course", "user"], name="courses_like_course_user"),
        ]
        indexes = [
            models.Index(fields=["organization", "created_at"], name="courses_like_org_created"),
        ]

    def __str__(self):
        return f"{self.course_id} ♥ {self.user_id}"
