"""courses model paketi — mövzu/resurs."""

from pathlib import PurePosixPath

from django.core.exceptions import ValidationError
from django.core.validators import RegexValidator
from django.db import models

from .course import (
    Course,
)

#: ``apps/courses/resource_upload.py`` VIDEO_EXTENSIONS ilə eyni (model modulu formaları import etmir).
_PLAYABLE_VIDEO_EXTENSIONS = frozenset({".mp4", ".mov", ".webm", ".m4v"})


class CourseTopic(models.Model):
    """
    Kurs Mövzusu (Həftə, Bölmə, Unit, və s.).

    Nə üçün:
    - Kurs mövzulara bölünür (məsələn: "Həftə 1", "Həftə 2")
    - Hər mövzunun resursları, açıklaması, sırası var

    Atributlar:
    - course: Hansı kursa aiddir
    - title: Mövzu adı (məs: "Həftə 1: Giriş")
    - description: Mövzu təsviri
    - order: Sıra nömrəsi (1, 2, 3, ...)
    - created_at: Yaradılma tarixi

    Misal:
    - CourseTopic(course=Python101, title="Həftə 1: Giriş", order=1)
    - CourseTopic(course=Python101, title="Həftə 2: Dəyişkənlər", order=2)

    Related:
    - resources: topic.resources.all() → Bu mövzuya aid resurslar
    """

    course = models.ForeignKey(
        Course,
        on_delete=models.CASCADE,
        related_name="topics",
        verbose_name="Kurs",
        help_text="Bu mövzu hansı kursa aiddir",
    )

    title = models.CharField(max_length=255, verbose_name="Mövzu Adı")

    description = models.TextField(blank=True, verbose_name="Mövzu Təsviri")

    order = models.PositiveIntegerField(
        default=1,
        verbose_name="Sıra Nömrəsi",
        help_text="1, 2, 3, ... (hansı mövzu əvvəl göstərilsin)",
    )

    # 2026-10-18: sillabusun həftəlik planından götürülübsə həftə nömrəsi (1-dən); əl ilə yaradılanda boş.
    syllabus_week = models.PositiveSmallIntegerField(
        null=True,
        blank=True,
        verbose_name="Sillabus həftəsi",
        help_text="Sillabusdan idxal olunubsa həftə nömrəsi — təkrar idxalda eyni həftə yenidən yaradılmır.",
    )

    # Mənbə sillabus — təkrar idxal açarı `(syllabus_source, syllabus_week)`; sillabus silinsə mövzu qalır.
    syllabus_source = models.ForeignKey(
        "syllabus.Syllabus",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
        verbose_name="Mənbə sillabus",
        help_text="Mövzu sillabusdan idxal olunubsa həmin sillabus dosyesi.",
    )

    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Yaradılma Tarixi")

    class Meta:
        verbose_name = "Kurs Mövzusu"
        verbose_name_plural = "Kurs Mövzuları"
        ordering = ["course", "order"]
        unique_together = ("course", "order")
        # `(course, order)` Meta indeksi silindi (2026-09-14): `unique_together`
        # eyni açarla unikal indeks yaradır (data auditi 2026-09-13 §6.2, miqrasiya 0002).

    def __str__(self):
        return f"{self.course.title} → {self.title}"


class CourseResource(models.Model):
    """
    Kurs Resursu (Fayl, Link, Video, Sənəd, və s.).

    Nə üçün:
    - Tələbələr kurs materiallarına ehtiyac duyur
    - Müəllim PDF, Link, Video, və s. paylaşır
    - Mövzuya aiddir (topic), amma isteğe bağlı

    Atributlar:
    - course: Hansı kursa aiddir
    - topic: İsteğe bağlı, hansı mövzuya aid
    - title: Resurs adı
    - description: Açıqlama
    - resource_type: file / link / document / video
    - file: Yüklənmiş fayl (FileField)
    - url: Xarici link (URLField)
    - created_at: Yaradılma tarixi

    Misal:
    - CourseResource(course=Python101, title="Giriş PDF", file="intro.pdf")
    - CourseResource(course=Python101, title="Python Docs", url="https://docs.python.org")
    """

    RESOURCE_TYPE_CHOICES = (
        ("file", "Fayl (PDF, ZIP, və s.)"),
        ("link", "Xarici Link"),
        ("document", "Sənəd"),
        ("video", "Video"),
        ("lab", "Laboratoriya ssenarisi"),
    )

    #: 2026-12-04: «Laboratoriya otağı» İT qapısındakı ssenarinin identifikatoru (məs. ``it_vlan``). URL deyil —
    #: domen mühitdən asılıdır; keçid şablonda ``accounts:science_room_page`` ilə qurulur (``_resource_lab.html``).
    LAB_SCENARIO_VALIDATOR = RegexValidator(
        r"^[a-z][a-z0-9_]{1,39}$", "Ssenari identifikatoru: kiçik hərf, rəqəm və _."
    )

    course = models.ForeignKey(Course, on_delete=models.CASCADE, related_name="resources", verbose_name="Kurs")

    topic = models.ForeignKey(
        CourseTopic,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="resources",
        verbose_name="Mövzu (isteğe bağlı)",
        help_text="Bu resurs hansı mövzuya aid (boş olabilər - kurs səviyyəsində)",
    )

    title = models.CharField(max_length=255, verbose_name="Resurs Başlığı")

    description = models.TextField(blank=True, verbose_name="Açıqlama")

    resource_type = models.CharField(
        max_length=20,
        choices=RESOURCE_TYPE_CHOICES,
        default="file",
        verbose_name="Resurs Tipi",
    )

    file = models.FileField(
        upload_to="course_resources/%Y/%m/",
        blank=True,
        null=True,
        verbose_name="Fayl",
        help_text="Fayl yükləyin (PDF, ZIP, IMG, və s.)",
    )

    url = models.URLField(blank=True, verbose_name="URL Linki", help_text="Məs: https://docs.python.org")

    lab_scenario = models.CharField(
        max_length=40,
        blank=True,
        default="",
        validators=[LAB_SCENARIO_VALIDATOR],
        verbose_name="Laboratoriya ssenarisi",
        help_text="Yalnız «Laboratoriya ssenarisi» tipi üçün: məs. it_vlan",
    )

    created_at = models.DateTimeField(auto_now_add=True, verbose_name="Yaradılma Tarixi")

    class Meta:
        verbose_name = "Kurs Resursu"
        verbose_name_plural = "Kurs Resursları"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["course", "topic"]),
        ]

    def __str__(self):
        return f"{self.title} ({self.get_resource_type_display()})"

    def clean(self):
        super().clean()
        if self.resource_type == "lab":
            if not self.lab_scenario:
                raise ValidationError({"lab_scenario": "Laboratoriya ssenarisi üçün identifikator daxil edin."})
            if self.url or self.file:
                raise ValidationError("Laboratoriya resursunda fayl və ya xarici URL olmur.")
        elif self.lab_scenario:
            raise ValidationError({"lab_scenario": "Ssenari yalnız «Laboratoriya ssenarisi» tipində göstərilir."})

    @property
    def is_lab(self):
        return self.resource_type == "lab" and bool(self.lab_scenario)

    def is_file(self):
        """Bu resurs fayl mı?"""
        return bool(self.file)

    def is_link(self):
        """Bu resurs link mı?"""
        return bool(self.url) and not self.file

    @property
    def file_extension(self):
        """Saxlanmış faylın uzantısı (kiçik hərf, nöqtəli) — fayl yoxdursa ``""``."""
        name = getattr(self.file, "name", "") or ""
        return PurePosixPath(name.lower()).suffix if name else ""

    @property
    def is_video_file(self):
        """Brauzerdə ``<video>`` ilə göstərilə bilən fayl (tipdən asılı deyil — köhnə «Fayl» videoları da)."""
        return self.file_extension in _PLAYABLE_VIDEO_EXTENSIONS

    @property
    def video_embed(self):
        """YouTube / Vimeo ünvanıdırsa kursda oynadılan ``VideoEmbed`` (``apps.courses.video_embed``), deyilsə ``None``."""
        if self.file or not self.url:
            return None
        from apps.courses.video_embed import embed_for

        return embed_for(self.url)

    @property
    def is_quicktime_video(self):
        """iPhone ``.MOV`` (çox vaxt HEVC) — Chrome/Android-də oynamaya bilər, «Endir» ehtiyatı göstərilir."""
        return self.file_extension == ".mov"
