from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.utils import timezone
from django.utils.crypto import get_random_string
from django.utils.text import slugify
from django.utils.translation import pgettext_lazy

from apps.exams.constants import (
    ATTEMPT_FINISHED_STATUSES,
    EXAM_STATUS_ACTIVE,
    EXAM_STATUS_DRAFT,
    EXAM_STATUS_SCHEDULED,
    QUESTION_BLOCK_POINTS_MAX,
    QUESTION_BLOCK_POINTS_MIN,
)

from .access_policy import ExamAccessPolicyMixin
from .fields import EncryptedAccessCodeField

User = get_user_model()

RETAKE_EXAM_LABEL = pgettext_lazy("exams.model.exam.choice.exam_type_extended", "Təkrar imtahan (25%)")


class Exam(ExamAccessPolicyMixin, models.Model):
    EXAM_TYPE_CHOICES = (
        ("test", pgettext_lazy("exams.model.exam.choice.exam_type", "test")),
        ("written", pgettext_lazy("exams.model.exam.choice.exam_type", "written")),
        ("coding", pgettext_lazy("exams.model.exam.choice.exam_type", "Practical Coding Exam")),
        ("mixed", pgettext_lazy("exams.model.exam.choice.exam_type", "Test + Yazılı")),
    )
    EXAM_TYPE_EXTENDED_CHOICES = (
        ("quiz", pgettext_lazy("exams.model.exam.choice.exam_type_extended", "quiz")),
        ("midterm", pgettext_lazy("exams.model.exam.choice.exam_type_extended", "midterm")),
        ("final", pgettext_lazy("exams.model.exam.choice.exam_type_extended", "final")),
        ("placement", pgettext_lazy("exams.model.exam.choice.exam_type_extended", "placement")),
        ("practice", pgettext_lazy("exams.model.exam.choice.exam_type_extended", "practice")),
    )
    MODE_CHOICES = (
        ("online", pgettext_lazy("exams.model.exam.choice.mode", "online")),
        ("offline", pgettext_lazy("exams.model.exam.choice.mode", "offline")),
        ("hybrid", pgettext_lazy("exams.model.exam.choice.mode", "hybrid")),
    )
    PROCTORING_LEVEL_CHOICES = (
        ("none", pgettext_lazy("exams.model.exam.choice.proctoring_level", "none")),
        ("basic", pgettext_lazy("exams.model.exam.choice.proctoring_level", "basic")),
        ("strict", pgettext_lazy("exams.model.exam.choice.proctoring_level", "strict")),
    )

    author = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="exams",
        verbose_name=pgettext_lazy("exams.model.exam.field", "author"),
        # Tutum testi 2026-10-05: (author, created_at) kompozit indeksinin prefiksidir.
        db_index=False,
    )
    title = models.CharField(
        max_length=200,
        verbose_name=pgettext_lazy("exams.model.exam.field", "title"),
    )
    description = models.TextField(
        blank=True,
        verbose_name=pgettext_lazy("exams.model.exam.field", "description"),
    )
    exam_type = models.CharField(
        pgettext_lazy("exams.model.exam.field", "exam_type"),
        max_length=20,
        choices=EXAM_TYPE_CHOICES,
        default="test",
    )
    start_datetime = models.DateTimeField(
        pgettext_lazy("exams.model.exam.field", "start_datetime"),
        blank=True,
        null=True,
        help_text=pgettext_lazy("exams.model.exam.help", "start_datetime"),
    )
    end_datetime = models.DateTimeField(
        pgettext_lazy("exams.model.exam.field", "end_datetime"),
        blank=True,
        null=True,
        help_text=pgettext_lazy("exams.model.exam.help", "end_datetime"),
    )
    is_active = models.BooleanField(
        pgettext_lazy("exams.model.exam.field", "is_active"),
        default=False,
        help_text=pgettext_lazy("exams.model.exam.help", "is_active"),
    )
    results_hidden_from_students = models.BooleanField(
        pgettext_lazy("exams.model.exam.field", "results_hidden_from_students"),
        default=False,
        help_text=pgettext_lazy("exams.model.exam.help", "results_hidden_from_students"),
    )
    # 2026-10-13 (gecə): nəticə gizli → görünən edildiyi SON an. Apellyasiya pəncərəsi
    # (apps/appeals/services/window.py) nəticə tələbəyə AÇILAN andan sayılır; NULL = heç
    # gizlədilməyib (pəncərə cəhdin bitmə / yoxlanma anından sayılır — köhnə davranış).
    results_published_at = models.DateTimeField(null=True, blank=True, editable=False)
    total_duration_minutes = models.PositiveIntegerField(
        pgettext_lazy("exams.model.exam.field", "total_duration_minutes"),
        blank=True,
        null=True,
        # Yeni imtahanlar defolt olaraq 60 dəqiqəlik açılır (forma da bu dəyəri
        # öncədən doldurur). Boş buraxmaq hələ də mümkündür = müddət limiti yox.
        # Mövcud imtahanlara toxunmur: köhnə NULL sətirlər NULL qalır.
        default=60,
        help_text=pgettext_lazy("exams.model.exam.help", "total_duration_minutes"),
    )
    default_question_time_seconds = models.PositiveIntegerField(
        pgettext_lazy("exams.model.exam.field", "default_question_time_seconds"),
        blank=True,
        null=True,
        help_text=pgettext_lazy("exams.model.exam.help", "default_question_time_seconds"),
    )
    max_attempts_per_user = models.PositiveIntegerField(
        pgettext_lazy("exams.model.exam.field", "max_attempts_per_user"),
        blank=True,
        null=True,
        help_text=pgettext_lazy("exams.model.exam.help", "max_attempts_per_user"),
    )
    random_question_count = models.PositiveIntegerField(
        pgettext_lazy("exams.model.exam.field", "random_question_count"),
        default=10,
        help_text=pgettext_lazy("exams.model.exam.help", "random_question_count"),
    )
    # Sahib 2026-12-20 («Test + Yazılı»): ``random_question_count`` ÜMUMİ saydır, bu isə onun içindən neçəsinin
    # yazılı olduğu — yazılı suallar tələbəyə sonda verilir. Yalnız ``exam_type="mixed"``də işlənir.
    # db_default: deploy anında köhnə kodun INSERT-i (sütunu bilməyən) NOT NULL-a ilişməsin.
    written_question_count = models.PositiveIntegerField(
        pgettext_lazy("exams.model.exam.field", "Yazılı sual sayı"),
        default=0,
        db_default=0,
        help_text=pgettext_lazy("exams.model.exam.help", "Ümumi sual sayından neçəsi yazılıdır (sonda verilir)."),
    )
    fair_question_distribution_enabled = models.BooleanField(
        pgettext_lazy("exams.model.exam.field", "fair_question_distribution_enabled"),
        default=True,
        help_text=pgettext_lazy("exams.model.exam.help", "fair_question_distribution_enabled"),
    )
    ai_difficulty_balance_enabled = models.BooleanField(
        pgettext_lazy("exams.model.exam.field", "ai_difficulty_balance_enabled"),
        default=False,
        help_text=pgettext_lazy("exams.model.exam.help", "ai_difficulty_balance_enabled"),
    )
    default_question_points = models.PositiveIntegerField(default=1)
    course = models.ForeignKey(
        "courses.Course",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="exams",
        verbose_name=pgettext_lazy("exams.model.exam.field", "course"),
        db_index=False,  # (course, created_at) kompozitinin prefiksi
    )
    # Akademik fənn (registrar.Subject) — bu imtahanın hansı fənlə əlaqəli
    # olduğunu göstərir. Final/midterm imtahanlarında məcburidir (forma clean()).
    subject = models.ForeignKey(
        "registrar.Subject",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="exams",
        verbose_name=pgettext_lazy("exams.model.exam.field", "subject"),
    )
    # 2026-10-24 (sahib, «JS Loop» halı): imtahanın elektron jurnalla AÇIQ bağlantısı. Yaradan əvvəl
    # MÜƏLLİMİ seçir (fənn siyahısı onun cari dövrdə tədris etdiyi fənlərə daralır), sonra fənni;
    # ``journal_offerings`` — fənn + qruplar (+ müəllim) üzrə hər qrupun ÖZ jurnal açılışı
    # (``services.exam_journal_link``). Test midterminin balı tələbənin bağlı jurnalına yazılır.
    journal_teacher = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="journal_linked_exams",
        verbose_name=pgettext_lazy("exams.model.exam.field", "Müəllim (jurnal)"),
    )
    journal_offerings = models.ManyToManyField(
        "registrar.CourseOffering",
        related_name="linked_exams",
        blank=True,
        editable=False,
        verbose_name=pgettext_lazy("exams.model.exam.field", "Bağlı jurnallar"),
    )
    organization = models.ForeignKey(
        "organizations.Organization",
        on_delete=models.CASCADE,
        related_name="exams",
        verbose_name=pgettext_lazy("exams.model.exam.field", "organization"),
        help_text=pgettext_lazy("exams.model.exam.help", "organization"),
        db_index=False,  # (organization, is_active|exam_type, created_at) kompozitlərinin prefiksi
    )
    exam_type_extended = models.CharField(
        pgettext_lazy("exams.model.exam.field", "exam_type_extended"),
        max_length=20,
        choices=EXAM_TYPE_EXTENDED_CHOICES,
        blank=True,
        null=True,
        help_text=pgettext_lazy("exams.model.exam.help", "exam_type_extended"),
    )
    # Sahib 2026-12-22: «Təkrar imtahan (25%)» — kateqoriya «final» qalır (zal, PIN, şəbəkə, apellyasiya eyni yolla),
    # bal isə yalnız 25% xanasına yazılır və imtahana yalnız şans verilmiş tələbə girir (``services.retake_exam``).
    # ``db_default`` — növbəli deploy-da köhnə kod sütunu göndərmədən INSERT edir.
    is_retake = models.BooleanField(
        pgettext_lazy("exams.model.exam.field", "Təkrar imtahan (25%)"), default=False, db_default=False, editable=False
    )
    mode = models.CharField(
        pgettext_lazy("exams.model.exam.field", "mode"),
        max_length=20,
        choices=MODE_CHOICES,
        default="online",
    )
    proctoring_level = models.CharField(
        pgettext_lazy("exams.model.exam.field", "proctoring_level"),
        max_length=20,
        choices=PROCTORING_LEVEL_CHOICES,
        default="none",
    )
    settings = models.JSONField(
        default=dict,
        blank=True,
        verbose_name=pgettext_lazy("exams.model.exam.field", "settings"),
        help_text=pgettext_lazy("exams.model.exam.help", "settings"),
    )
    is_public = models.BooleanField(
        pgettext_lazy("exams.model.exam.field", "is_public"),
        default=True,
        help_text=pgettext_lazy("exams.model.exam.help", "is_public"),
    )
    allowed_users = models.ManyToManyField(
        User,
        related_name="allowed_exams",
        blank=True,
        verbose_name=pgettext_lazy("exams.model.exam.field", "allowed_users"),
        help_text=pgettext_lazy("exams.model.exam.help", "allowed_users"),
    )
    excluded_users = models.ManyToManyField(
        User,
        related_name="excluded_exams",
        blank=True,
        verbose_name=pgettext_lazy("exams.model.exam.field", "excluded_users"),
        help_text=pgettext_lazy("exams.model.exam.help", "excluded_users"),
    )
    allowed_groups = models.ManyToManyField(
        "exams.StudentGroup",
        related_name="exams",
        blank=True,
        verbose_name=pgettext_lazy("exams.model.exam.field", "allowed_groups"),
        help_text=pgettext_lazy("exams.model.exam.help", "allowed_groups"),
    )
    # 2026-09-14 (W4 `w4wizard`, R2): sehrbazın «İcazəli qruplar» seçicisi yalnız
    # köhnə imtahan kohortlarını (`exams.StudentGroup`) tanıyırdı — real akademik
    # qruplar (qrup reyestri: `OrgUnit` tipi GROUP, məs. «634 ing») imtahana təyin
    # oluna bilmirdi. Sahibin qərarı (2026-09-07): qrup reyestri əsasdır, kohort
    # səthi silinməlidir. Bu M2M reyestr qrupunu birbaşa imtahana bağlayır; tələbə
    # üzvlüyü cari aktiv `StudentAcademicRecord.group` ilə həll olunur (bax
    # `apps.exams.domain.unit_assignment`). Tenant: yalnız imtahanın təşkilatının
    # GROUP tipli vahidləri (view qatında yoxlanır; `limit_choices_to` admin üçündür).
    allowed_units = models.ManyToManyField(
        "organizations.OrgUnit",
        related_name="assigned_exams",
        blank=True,
        limit_choices_to={"unit_type": "group"},
        verbose_name=pgettext_lazy("exams.model.exam.field", "allowed_units"),
        help_text=pgettext_lazy("exams.model.exam.help", "allowed_units"),
    )
    # EXAM-P1-09: bazada Fernet-şifrli saxlanır (şəffaf) — Python-da xam görünür,
    # forma clean_access_code hələ 6-simvol xam qaydasını tətbiq edir. DB sütunu
    # şifr-mətn üçün genişdir (max_length=255).
    access_code = EncryptedAccessCodeField(
        pgettext_lazy("exams.model.exam.field", "access_code"),
        max_length=255,
        blank=True,
        help_text=pgettext_lazy("exams.model.exam.help", "access_code"),
    )
    slug = models.SlugField(max_length=220, unique=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    enable_paint = models.BooleanField(
        pgettext_lazy("exams.model.exam.field", "enable_paint"),
        default=False,
        help_text=pgettext_lazy("exams.model.exam.help", "enable_paint"),
    )
    # Müəllim imtahanı arxivləyə bilər: nəticələr saxlanır, amma siyahıda
    # "Arxiv" bölməsinə keçir və tələbələrə təqdim olunmur (is_active ayrıca
    # idarə olunur). Soft-state — silmə deyil, geri qaytarıla bilər.
    is_archived = models.BooleanField(
        pgettext_lazy("exams.model.exam.field", "is_archived"),
        default=False,
        help_text=pgettext_lazy("exams.model.exam.help", "is_archived"),
    )
    archived_at = models.DateTimeField(
        pgettext_lazy("exams.model.exam.field", "archived_at"),
        blank=True,
        null=True,
        help_text=pgettext_lazy("exams.model.exam.help", "archived_at"),
    )
    # Yumşaq silmə (soft delete): müəllim imtahanı "silir", amma sətir və bütün
    # cəhdlər/nəticələr bazada qalır — yalnız gizlədilir və "Zibil qutusu"na
    # keçir. Oradan nəticələrə baxıla, imtahan bərpa oluna və ya birdəfəlik
    # (CASCADE) silinə bilər. is_archived-dən fərqli: arxiv göründüyü kimi qalır,
    # silinmiş imtahan isə bütün siyahılardan çıxarılır.
    is_deleted = models.BooleanField(
        pgettext_lazy("exams.model.exam.field", "is_deleted"),
        default=False,
        help_text=pgettext_lazy("exams.model.exam.help", "is_deleted"),
    )
    deleted_at = models.DateTimeField(
        pgettext_lazy("exams.model.exam.field", "deleted_at"),
        blank=True,
        null=True,
        help_text=pgettext_lazy("exams.model.exam.help", "deleted_at"),
    )

    class Meta:
        verbose_name = pgettext_lazy("exams.model.exam.meta", "singular")
        verbose_name_plural = pgettext_lazy("exams.model.exam.meta", "plural")
        ordering = ["-created_at"]
        indexes = [
            # Tenant-scoped exam lists are the hottest query on this table:
            # dashboards and exam pages always filter by organization, then
            # narrow by active state / type, and order newest-first.
            # Explicit name= keeps the DB index name readable and stops Django
            # from generating a RenameIndex migration.
            models.Index(
                fields=["organization", "is_active", "-created_at"],
                name="exam_org_active_created_idx",
            ),
            models.Index(
                fields=["organization", "exam_type", "-created_at"],
                name="exam_org_type_created_idx",
            ),
            # Course detail pages list a course's exams newest-first.
            models.Index(fields=["course", "-created_at"], name="exam_course_created_idx"),
            # "My exams" (teacher) — exams authored by a given user.
            models.Index(fields=["author", "-created_at"], name="exam_author_created_idx"),
            # "My exams" arxiv qruplaşdırması — müəllimin aktiv/arxiv imtahanları.
            models.Index(fields=["author", "is_archived", "-created_at"], name="exam_author_archived_idx"),
        ]

    def __str__(self):
        return f"{self.title} ({self.get_exam_type_display()})"

    def get_exam_type_extended_display(self) -> str:
        """Kateqoriyanın görünən adı — 25% imtahanı siyahılarda və kabinetdə «Final» kimi görünməsin."""
        if self.is_retake:
            return str(RETAKE_EXAM_LABEL)
        return str(dict(self.EXAM_TYPE_EXTENDED_CHOICES).get(self.exam_type_extended, self.exam_type_extended) or "")

    def save(self, *args, **kwargs):
        if self.course_id and getattr(self.course, "organization_id", None):
            self.organization = self.course.organization
        elif self.organization_id is None and self.author_id:
            profile = getattr(self.author, "profile", None)
            self.organization = getattr(profile, "organization", None)

        if self.organization_id is None:
            raise ValidationError(pgettext_lazy("exams.model.exam.error", "organization_required"))

        if not self.slug:
            base_slug = slugify(self.title)
            self.slug = f"{base_slug}-{get_random_string(6)}"
        super().save(*args, **kwargs)

    def is_before_start(self) -> bool:
        if not self.start_datetime:
            return False
        return timezone.now() < self.start_datetime

    def is_after_end(self) -> bool:
        if not self.end_datetime:
            return False
        return timezone.now() > self.end_datetime

    def is_currently_active(self) -> bool:
        return not self.is_before_start() and not self.is_after_end()

    @property
    def lifecycle_status(self) -> str:
        """
        Müəllim panelində qruplaşdırma üçün hesablanmış status:

        * ``draft``     — hələ dərc edilməyib (``is_active`` = False).
        * ``scheduled`` — aktiv, amma başlama vaxtından əvvəl.
        * ``active``    — aktiv və indi tələbələrə açıqdır.

        Qeyd: "arxiv" konsepti ləğv edildi — aktivləşdir/deaktiv et ilə eyni işi
        görürdü. Deaktiv (draft) imtahan zaten gizli/başladıla bilməzdir.

        Mənbə yeganədir: şablonlar, KPI sayğacları və filtrlər hamısı bu
        propertydən istifadə edir ki, status məntiqi bir yerdə qalsın.
        """
        if not self.is_active:
            return EXAM_STATUS_DRAFT
        if self.is_before_start():
            return EXAM_STATUS_SCHEDULED
        return EXAM_STATUS_ACTIVE

    def attempts_left_for(self, user: User, *, stale_attempts_expired: bool = False) -> int | None:
        """Qalan cəhd sayı (None = limitsiz).

        ``stale_attempts_expired=True`` — çağıran bu istifadəçinin bu imtahandakı
        açıq cəhdlərini ELƏ İNDİ köhnəlmə üçün yoxlayıb (və açıq cəhd qalmayıb);
        eyni döngü təkrar işlədilmir (perf 2026-10-06).
        """
        if not self.max_attempts_per_user:
            return None

        if not stale_attempts_expired:
            self._expire_stale_attempts_for(user)
        used = self.attempts.filter(user=user, status__in=ATTEMPT_FINISHED_STATUSES).exclude(is_trial=True).count()
        # Müəllim konkret tələbəyə əlavə cəhd(lər) verə bilər — qlobal limiti
        # dəyişmədən yalnız bu tələbənin limitini artırır.
        extra = self.attempt_grants.filter(student=user).values_list("extra_attempts", flat=True).first() or 0
        left = self.max_attempts_per_user + extra - used
        return max(left, 0)


class QuestionBlock(models.Model):
    exam = models.ForeignKey(
        "exams.Exam",
        on_delete=models.CASCADE,
        related_name="question_blocks",
        verbose_name=pgettext_lazy("exams.model.question_block.field", "exam"),
    )
    name = models.CharField(
        max_length=100,
        verbose_name=pgettext_lazy("exams.model.question_block.field", "name"),
    )
    order = models.PositiveIntegerField(
        default=1,
        verbose_name=pgettext_lazy("exams.model.question_block.field", "order"),
    )
    time_limit_minutes = models.PositiveIntegerField(
        pgettext_lazy("exams.model.question_block.field", "time_limit_minutes"),
        null=True,
        blank=True,
        help_text=pgettext_lazy("exams.model.question_block.help", "time_limit_minutes"),
    )
    enable_paint = models.BooleanField(
        null=True,
        blank=True,
        default=None,
        help_text=pgettext_lazy("exams.model.question_block.help", "enable_paint"),
    )
    # Sahib 2026-12-03: bölmə üzrə bal — doludursa bölmənin BÜTÜN sualları bu balı alır
    # (yadda saxlananda ``ExamQuestion.points`` toplu yenilənir); boşdursa hər sualın öz balı qalır.
    points = models.PositiveIntegerField(
        pgettext_lazy("exams.model.question_block.field", "Bal (hər sual)"),
        null=True,
        blank=True,
        validators=[MinValueValidator(QUESTION_BLOCK_POINTS_MIN), MaxValueValidator(QUESTION_BLOCK_POINTS_MAX)],
        help_text=pgettext_lazy(
            "exams.model.question_block.help",
            "Bölmənin hər sualının balı. Boş qalsa hər sual öz balını saxlayır.",
        ),
    )

    class Meta:
        verbose_name = pgettext_lazy("exams.model.question_block.meta", "singular")
        verbose_name_plural = pgettext_lazy("exams.model.question_block.meta", "plural")
        ordering = ["order", "id"]

    def __str__(self):
        return f"{self.exam.title} - {self.name}"


__all__ = [
    "Exam",
    "QuestionBlock",
]
