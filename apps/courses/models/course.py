"""courses model paketi — Course (əsas)."""

import itertools

from django.core.exceptions import ValidationError
from django.db import models
from django.utils.text import slugify
from django.utils.translation import pgettext_lazy

from ..areas import AREA_CHOICES, AREA_ICONS, area_label
from ._base import (
    User,
)


class Course(models.Model):
    """
    Əsas Kurs modeli.

    Nə üçün:
    - Müəllim bir neçə kurs yarada bilər
    - Hər kursun öz mövzuları, işləri, resursları var

    Atributlar:
    - owner: Müəllim (FK → User)
    - title: Kurs adı
    - description: Kurs təsviri
    - slug: URL-də istifadə üçün (otomatik)
    - status: draft / published / archived
    - cover_image: Kurs şəkli
    - created_at, updated_at: Vaxt məlumatı

    Related (sorğu üçün):
    - topics: course.topics.all() → Mövzular
    - memberships: course.memberships.all() → Üzvlər (tələbələr, qruplar)
    - resources: course.resources.all() → Resurslar
    """

    STATUS_CHOICES = (
        ("draft", "Draft (yayımlanmayıb)"),
        ("published", "Yayımlandı"),
        ("archived", "Arxivləndi"),
    )

    owner = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="taught_courses",
        verbose_name="Müəllif (Müəllim)",
        help_text="Kursun sahibi olan müəllim",
    )

    title = models.CharField(max_length=255, verbose_name="Kurs Adı")

    description = models.TextField(blank=True, verbose_name="Kurs Təsviri")

    slug = models.SlugField(max_length=255, unique=True, blank=True, verbose_name="URL Slug")

    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default="draft",
        verbose_name="Status",
        help_text="Draft: tələbələr görmə, Published: görsün",
    )

    cover_image = models.ImageField(
        upload_to="course_covers/%Y/%m/",
        blank=True,
        null=True,
        verbose_name="Kurs Şəkli",
    )

    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Yaradılma Tarixi")

    updated_at = models.DateTimeField(auto_now=True, verbose_name="Yenilənmə Tarixi")

    # ══════════════════════════════════════════════════════════════════════════
    # SPRINT 7: YENİ SAHƏLƏR
    # ══════════════════════════════════════════════════════════════════════════

    organization = models.ForeignKey(
        "organizations.Organization",
        on_delete=models.CASCADE,
        related_name="courses",
        verbose_name="Təşkilat",
        help_text="Kursun aid olduğu təşkilat",
    )

    unit = models.ForeignKey(
        "organizations.OrgUnit",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="courses",
        verbose_name="Kafedra/Şöbə",
        help_text="Kursun aid olduğu kafedra və ya şöbə",
    )

    period = models.ForeignKey(
        "organizations.AcademicPeriod",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="courses",
        verbose_name="Akademik Dövr",
        help_text="Kursun aid olduğu akademik dövr (semestr, trisemestr, və s.)",
    )

    GRADING_TYPE_CHOICES = (
        ("percentage", "Faiz (0-100)"),
        ("letter", "Hərf (A, B, C, D, F)"),
        ("pass_fail", "Keç/Qal"),
        ("points", "Xal sistemi"),
    )

    grading_type = models.CharField(
        max_length=20,
        choices=GRADING_TYPE_CHOICES,
        default="percentage",
        verbose_name="Qiymətləndirmə Tipi",
        help_text="Kursun qiymətləndirmə metodunu seçin",
    )

    passing_grade = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        null=True,
        blank=True,
        verbose_name="Keçid Qiyməti",
        help_text="Minimum keçid balı (məs: 50.00)",
    )

    settings = models.JSONField(
        default=dict,
        blank=True,
        verbose_name="Əlavə Parametrlər",
        help_text="JSON formatında əlavə tənzimləmələr",
    )

    # 2026-10-18: «Sillabusdan mövzuları götür» — kursun bağlı olduğu sillabus dosyesi (fənn onun üzərindən).
    # Sillabus silinsə / deaktiv olsa kurs qalır (SET_NULL); tərs keçid yoxdur (`+`) — sillabus kursları tanımır.
    syllabus = models.ForeignKey(
        "syllabus.Syllabus",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
        verbose_name="Bağlı sillabus",
        help_text="Mövzuların götürüldüyü sillabus dosyesi (fənn + semestr).",
    )

    # 2026-12-01 (sahib): kurs YARADILANDA fənn seçilir — müəllimin həmin fənn üzrə dərs dediyi qruplar avtomatik
    # əlavə olunur; fənnin kafedrası (``Subject.chair_unit``) kursu iyerarxiyaya yerləşdirir (``unit``). Köhnə kurslar
    # fənnsizdir (``null``) — miqrasiya 0004 bağlı sillabusun fənnini köçürür.
    subject = models.ForeignKey(
        "registrar.Subject",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
        verbose_name="Fənn",
    )

    VISIBILITY_GROUPS = "groups"
    VISIBILITY_UNIVERSITY = "university"
    VISIBILITY_CHOICES = (
        (VISIBILITY_GROUPS, "Yalnız seçilmiş qruplar"),
        (VISIBILITY_UNIVERSITY, "Bütün universitet"),
    )
    # «Bütün universitet» — YAYIMLANMIŞ kurs təşkilatdakı hər kəsə (digər fakültə tələbə və müəllimləri də) açıq
    # material kimi görünür (yalnız oxu: mövzular + resurslar). Defolt — yalnız kursun üzvləri.
    visibility = models.CharField(
        max_length=16,
        choices=VISIBILITY_CHOICES,
        default=VISIBILITY_GROUPS,
        verbose_name="Kimlər görür",
    )

    # 2026-12-05 (sahib): kursun SAHƏSİ (İT, süni intellekt, pedaqogika, dil …) — yaradılışda / redaktədə seçilir,
    # «Kurslarım» və kataloq bu sahə ilə süzülür. Siyahı ``apps.courses.areas``-dadır; boş = «Seçilməyib».
    area = models.CharField(max_length=16, choices=AREA_CHOICES, blank=True, default="", verbose_name="Sahə")

    # ══════════════════════════════════════════════════════════════════════════
    # 2026-12-03 (sahib): SERTİFİKATLI KURS. Yalnız ``course_certificate.manage`` açarı olan (bu gün RİM) qurur;
    # tələbə ``certificate_exam`` (kursun TEST imtahanı) üzrə ``certificate_pass_percent``-dən yüksək nəticə
    # göstərəndə QR möhürlü rəsmi sertifikat alır (``apps.courses.certificates``).
    # ══════════════════════════════════════════════════════════════════════════
    CERTIFICATE_TRACK_CHOICES = (
        ("frontend", "Frontend Developer"),
        ("backend", "Backend Developer"),
        ("fullstack", "Full-Stack Developer"),
        ("mobile", "Mobile Developer"),
        ("data", "Data Analyst / Data Science"),
        ("ai", "AI / Machine Learning"),
        ("devops", "DevOps / Cloud"),
        ("security", "Cyber Security"),
        ("uiux", "UI/UX Design"),
        ("qa", "QA / Software Testing"),
        ("pm", "Project Management"),
        ("python", "Python Developer"),
        ("other", "Digər"),
    )
    CERTIFICATE_PASS_MIN = 70
    CERTIFICATE_PASS_DEFAULT = 80

    certificate_enabled = models.BooleanField(default=False, verbose_name="Sertifikatlı kurs")
    certificate_track = models.CharField(
        max_length=16, choices=CERTIFICATE_TRACK_CHOICES, blank=True, default="", verbose_name="Sertifikat istiqaməti"
    )
    certificate_title = models.CharField(
        max_length=120,
        blank=True,
        default="",
        verbose_name="Sertifikatın adı",
        help_text="Sertifikatda böyük yazılan ixtisas adı (boşdursa istiqamətin adı).",
    )
    certificate_pass_percent = models.PositiveSmallIntegerField(
        default=CERTIFICATE_PASS_DEFAULT, verbose_name="Sertifikat üçün minimum nəticə (%)"
    )
    certificate_exam = models.ForeignKey(
        "exams.Exam",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
        verbose_name="Sertifikat imtahanı",
    )

    class Meta:
        verbose_name = "Kurs"
        verbose_name_plural = "Kurslar"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["owner", "-created_at"]),
            models.Index(fields=["status"]),
            # `slug` Meta indeksi silindi (2026-09-14): sahənin `unique=True`
            # indeksi eyni sütunu örtür (data auditi 2026-09-13 §6.2, miqrasiya 0002).
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(certificate_pass_percent__gte=70, certificate_pass_percent__lte=100),
                name="courses_course_cert_pass_range",
            ),
        ]

    def __str__(self):
        return f"{self.title} ({self.get_status_display()})"

    def save(self, *args, **kwargs):
        """
        Slug avtomatik generasiya (əgər yoxdursa).

        Misal:
        - title: "Python Başlanğıc"
        - slug: "python-baslangic-a1b2c3"
        (Unikallığı təmin etmək üçün sonunda random string əlavə edilir)
        """
        if not self.slug:
            base_slug = slugify(self.title)

            # Əgər həmin slug artıq varsa, rəqəm əlavə et
            original_slug = base_slug
            for x in itertools.count(1):
                if not Course.objects.filter(slug=base_slug).exists():
                    break
                base_slug = f"{original_slug}-{x}"

            self.slug = base_slug

        if self.organization_id is None and self.owner_id:
            profile = getattr(self.owner, "profile", None)
            self.organization = getattr(profile, "organization", None)

        if self.organization_id is None:
            raise ValidationError(pgettext_lazy("courses.model.course.error", "organization_required"))

        super().save(*args, **kwargs)

    @property
    def certificate_display_title(self):
        """Sertifikatda böyük yazılan ad — əl ilə yazılıb, yoxdursa istiqamət, o da yoxdursa kursun adı."""
        if self.certificate_title:
            return self.certificate_title
        if self.certificate_track and self.certificate_track != "other":
            return self.get_certificate_track_display()
        return self.title

    @property
    def public_description(self):
        """Göstəriləcək təsvir — kurs sertifikatları sönülüdürsə sertifikat cümlələri çıxarılır (2026-12-09).

        Bazadakı ``description`` dəyişmir; redaktə forması xam mətni göstərir.
        """
        from apps.courses.certificates.description import public_description

        return public_description(self.description)

    @property
    def area_display(self):
        return area_label(self.area)

    @property
    def area_icon(self):
        return AREA_ICONS.get(self.area, "fa-shapes")

    @property
    def is_university_wide(self):
        return self.visibility == self.VISIBILITY_UNIVERSITY

    def is_owner(self, user):
        """Bu müəllim kursun sahibimi?"""
        return self.owner == user

    @property
    def cover_image_url(self):
        """Return the cover image URL only when the file still exists in storage."""
        if not self.cover_image:
            return ""

        name = getattr(self.cover_image, "name", "")
        if not name:
            return ""

        try:
            if not self.cover_image.storage.exists(name):
                return ""
            return self.cover_image.url
        except Exception:
            return ""

    @property
    def topic_count(self):
        """Kursda neçə mövzu var?"""
        return self.topics.count()

    @property
    def student_count(self):
        """Neçə tələbə qeydiyyatdan keçib?"""
        return self.memberships.filter(role="student").count()
