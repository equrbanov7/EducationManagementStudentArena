"""courses model paketi — verilmiş kurs sertifikatı (sahib 2026-12-03).

``CourseCertificate`` — bir tələbəyə bir kurs üzrə verilmiş sertifikatın DAİMİ qeydidir. Verilmə anındakı
faktlar (ad, kursun adı, istiqamət, nəticə, müəllim) SNAPSHOT kimi saxlanılır: kurs sonradan adını dəyişsə və
ya silinsə də sertifikat və onun QR möhürü (``verification.DocumentSeal``, ``seal_code``) dəyişmir.

* Tələbə başına kurs üzrə BİR sertifikat (``courses_cert_course_user``) — təkrar klik eyni qeydi qaytarır.
* PDF verilmə anında BİR DƏFƏ qurulur və ``pdf_file``-da saxlanılır (qorunan media, yalnız görünüş verir) —
  sonradan təşkilatın adı / loqosu / publik domeni dəyişsə də yüklənən baytlar möhürdəki ``file_sha256`` ilə eyni
  qalır (publik səhifədə «faylı müqayisə et» işləyir). Fayl itərsə deterministik renderer ehtiyat yoldur.
* RLS: birbaşa ``organization_id`` (miqrasiya 0006).
"""

import uuid

from django.db import models

from ._base import User
from .course import Course


class CourseCertificate(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.PROTECT, related_name="+", db_index=False
    )
    course = models.ForeignKey(
        Course, null=True, blank=True, on_delete=models.SET_NULL, related_name="certificates", db_index=False
    )
    user = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="course_certificates")
    #: Sertifikatı qazandıran cəhd (FK deyil — imtahan modulu cəhdi silsə/arxivləsə də sertifikat qalır).
    exam_attempt_id = models.BigIntegerField(null=True, blank=True)
    score_percent = models.DecimalField(max_digits=5, decimal_places=2)
    holder_name = models.CharField(max_length=200)
    course_title = models.CharField(max_length=255)
    certificate_title = models.CharField(max_length=160)
    track = models.CharField(max_length=16, blank=True, default="")
    teacher_name = models.CharField(max_length=200, blank=True, default="")
    seal_code = models.CharField(max_length=40, unique=True)
    pdf_file = models.FileField(upload_to="course_certificates/%Y/%m/", blank=True, default="")
    issued_at = models.DateTimeField()
    #: Verilmə anındakı sertifikat mətnləri (``certificates.texts.resolve``) — təşkilat mətni sonra dəyişsə də
    #: HTML görünüş və ehtiyat PDF möhürlənmiş nüsxə ilə eyni qalır (2026-12-05). Köhnə sertifikatlarda boşdur.
    texts = models.JSONField(default=dict, blank=True)

    class Meta:
        verbose_name = "Kurs sertifikatı"
        verbose_name_plural = "Kurs sertifikatları"
        ordering = ["-issued_at"]
        constraints = [
            models.UniqueConstraint(fields=["course", "user"], name="courses_cert_course_user"),
        ]
        indexes = [
            models.Index(fields=["organization", "-issued_at"], name="courses_cert_org_issued"),
        ]

    def __str__(self):
        return f"{self.holder_name} — {self.certificate_title} ({self.seal_code})"
