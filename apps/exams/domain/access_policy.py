from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import models
from django.utils.translation import pgettext, pgettext_lazy

from apps.organizations.public import organization_user_queryset, user_has_org_role
from core.roles import ProfileRole

#: «Bir gündə bir rəsmi imtahan» qaydasının aid olduğu kateqoriyalar (sahib 2026-10-27: yalnız final).
SAME_DAY_LIMITED_CATEGORIES = frozenset({"final"})

User = get_user_model()


def _user_can_manage_groups(user, organization) -> bool:
    """Aktiv üzvlüklərin rol icazələrində `group.manage` (wildcard daxil) varmı."""
    from core.permissions import has_permission

    permissions: set[str] = set()
    for membership in user.memberships.filter(organization=organization, is_active=True).select_related("role"):
        permissions.update(getattr(membership.role, "permissions", None) or [])
    return has_permission(list(permissions), "group.manage")


class StudentGroup(models.Model):
    """
    Müəllimin yaratdığı tələbə qrupu.
    Məs: 875i, 842A1 və s.

    KÖHNƏLMİŞ (2026-09-14, W7 `w7cohort`; sahibin 2026-09-07 qərarı): imtahan
    girişi üçün əsas seçici QRUP REYESTRİDİR (`Exam.allowed_units` → OrgUnit
    GROUP). Bu model yalnız kohortu hələ olan tenant-lar üçün saxlanılır;
    kohortsuz təşkilatda `/exams/groups/` səthi əvəzlənmə kartı göstərir
    (bax `apps/exams/domain/student_group_deprecation.py`). Yeni kod bu
    modelə istinad ETMƏMƏLİDİR; məlumat silinmir, cədvəl atılmır.
    """

    teacher = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="student_groups",
        verbose_name=pgettext_lazy("exams.model.student_group.field", "teacher"),
    )
    organization = models.ForeignKey(
        "organizations.Organization",
        on_delete=models.CASCADE,
        related_name="student_groups",
        null=True,
        blank=True,
        verbose_name=pgettext_lazy("exams.model.student_group.field", "organization"),
    )
    name = models.CharField(
        max_length=50,
        verbose_name=pgettext_lazy("exams.model.student_group.field", "name"),
    )
    students = models.ManyToManyField(
        User,
        related_name="student_groups_as_student",
        blank=True,
        verbose_name=pgettext_lazy("exams.model.student_group.field", "students"),
    )
    teachers = models.ManyToManyField(
        User,
        related_name="student_groups_as_teacher",
        blank=True,
        verbose_name=pgettext_lazy("exams.model.student_group.field", "teachers"),
    )
    # Bu qrupun tədris etdiyi fənlər (registrar master-data). String-referans →
    # exams→registrar import kənarı yaranmır. Müəllim sual göndərəndə fənn
    # dropdown-u qrupun bu fənlərindən gəlir (bənd 4-5).
    subjects = models.ManyToManyField(
        "registrar.Subject",
        related_name="student_groups",
        blank=True,
        verbose_name=pgettext_lazy("exams.model.student_group.field", "subjects"),
    )
    # Qrupun akademik vahidi (OrgUnit: ixtisas/qrup). Rol-skoplu görünüşün əsası
    # (bənd 3): kafedra öz alt-ağacını, dekan fakültəni görür. String-referans →
    # exams→organizations onsuz da mövcud kənardır, yeni asılılıq yaranmır.
    org_unit = models.ForeignKey(
        "organizations.OrgUnit",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="student_groups",
        verbose_name=pgettext_lazy("exams.model.student_group.field", "org_unit"),
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = pgettext_lazy("exams.model.student_group.meta", "singular")
        verbose_name_plural = pgettext_lazy("exams.model.student_group.meta", "plural")
        unique_together = ("organization", "teacher", "name")
        ordering = ["name"]

    def __str__(self):
        if self.organization:
            return f"{self.name} ({self.teacher.username} @ {self.organization.name})"
        return f"{self.name} ({self.teacher.username})"

    def clean(self):
        errors = {}

        if self.organization_id is None:
            errors["organization"] = pgettext("exams.model.error", "group_organization_required")

        if self.teacher_id:
            teacher_is_allowed = self.teacher.is_superuser or getattr(self.teacher, "is_superadmin", False)
            if not teacher_is_allowed and self.organization_id:
                teacher_is_allowed = user_has_org_role(
                    self.teacher,
                    self.organization,
                    {ProfileRole.TEACHER, ProfileRole.ASSISTANT_TEACHER},
                )
            # SAHİBİN QƏRARI (2026-09-07): qrup «əsas müəllim» seçilmədən yaradılır —
            # sahib (`teacher`) qrupu yaradan koordinator/dekanlıq ola bilər. Belə
            # sahib müəllim rolunda deyil, amma `group.manage` daşıyır.
            if not teacher_is_allowed and self.organization_id:
                teacher_is_allowed = _user_can_manage_groups(self.teacher, self.organization)

            if not teacher_is_allowed:
                errors["teacher"] = pgettext("exams.model.error", "group_primary_teacher_role_required")

            if (
                self.organization_id
                and not organization_user_queryset(
                    self.organization,
                    queryset=User.objects.filter(id=self.teacher_id),
                ).exists()
            ):
                errors["teacher"] = pgettext("exams.model.error", "group_primary_teacher_tenant_mismatch")

        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        self.full_clean()
        super().save(*args, **kwargs)

    def has_student(self, user: User) -> bool:
        return self.students.filter(id=user.id).exists()

    def has_teacher(self, user: User) -> bool:
        if user is None:
            return False
        return self.teacher_id == user.id or self.teachers.filter(id=user.id).exists()


class ExamAccessPolicyMixin:
    def _expire_stale_attempts_for(self, user: User) -> bool:
        changed = False
        # Use Python-side expiry logic because the effective deadline depends on
        # each attempt's started_at plus the exam duration, which is easier to
        # keep consistent in one place on the model.
        for attempt in self.attempts.filter(user=user, status__in=["draft", "in_progress"]).order_by("-started_at"):
            if attempt.expire_if_time_limit_reached():
                changed = True
        return changed

    @staticmethod
    def _expire_and_any_still_open(open_attempts) -> bool:
        # Perf 2026-10-06: köhnəlmiş cəhdləri bağlayan döngü elə bütün açıq
        # cəhdləri oxuyur — bağlanmayanlar aktiv qalanlardır; ayrıca `EXISTS` yox.
        still_active = False
        for attempt in open_attempts:
            if not attempt.expire_if_time_limit_reached():
                still_active = True
        return still_active

    def _open_attempt_outlives_end(self, user: User) -> bool:
        """İmtahanın ``end_datetime``-ı keçsə də tələbənin ÖZ açıq cəhdinin vaxtı hələ bitməyib (sahib 2026-12-05).

        Zal cəhdi və ya nəzarətçinin verdiyi əlavə vaxt cəhdin deadline-ını ``end_datetime``-dan o yana
        aparır; kompüter dəyişəndə / brauzer çökəndə tələbə start yolu ilə həmin cəhdə qayıda bilməlidir.
        Yeni cəhd açılmır — vaxtı bitmiş cəhd burada da bağlanır (``expire_if_time_limit_reached``)."""
        return self._user_has_active_attempt(user)

    def _user_has_active_attempt(self, user: User) -> bool:
        return self._expire_and_any_still_open(
            self.attempts.filter(user=user, status__in=["draft", "in_progress"]).order_by("-started_at")
        )

    def _open_attempts_split(self, user: User):
        """İstifadəçinin açıq cəhdləri TƏK sorğuda: ``(bu imtahanın, digər imtahanların rəsmi cəhdləri)``.

        Perf 2026-10-06: `can_user_start` bunları əvvəl iki sorğu ilə oxuyurdu —
        `_user_has_active_attempt`-in `self.attempts…`-i və `_concurrent_or_same_day_block`-un
        `exclude(exam=self)`-i. Sıra (`-started_at`) və süzgəclər (digərlərində
        `is_trial=False`) eynidir; bu imtahanın cəhdlərinə `exam` olaraq `self`
        qoyulur (related manager-in etdiyi kimi).
        """
        from apps.exams.models import ExamAttempt

        own, others = [], []
        open_attempts = (
            ExamAttempt.objects.filter(user=user, status__in=("draft", "in_progress"))
            .select_related("exam")
            .order_by("-started_at")
        )
        for attempt in open_attempts:
            if attempt.exam_id == self.pk:
                attempt.exam = self
                own.append(attempt)
            elif not attempt.is_trial:
                others.append(attempt)
        return own, others

    def _is_author(self, user: User) -> bool:
        """``user == self.author`` — müəllif obyektini yükləmədən (pk müqayisəsi)."""
        user_pk = getattr(user, "pk", None)
        return user_pk is not None and user_pk == self.author_id

    def _concurrent_or_same_day_block(self, user: User, *, other_active=None) -> tuple[bool, str | None]:
        """2026-07 imtahan-cədvəli qaydaları (yalnız YENİ cəhd üçün):

        1. **Eyni vaxtda bir imtahan** — tələbənin BAŞQA imtahanda aktiv (draft/
           in_progress) cəhdi varsa, yeni imtahan başlada bilməz (fiziki olaraq
           bir anda bir imtahan). Bu imtahanın öz davamı yuxarıda icazəlidir.
        2. **Eyni gündə bir rəsmi imtahan** — bu imtahan final/midtermdirsə
           və tələbə həmin gün BAŞQA final/midterm verib(sə), yenisi bloklanır.
           İSTİSNA: imtahan mərkəzi bu imtahan üçün retake (əlavə cəhd) veribsə
           (``StudentExamAttemptGrant``) və ya imtahanın özü 25% təkrar imtahandırsa, gün qaydası tətbiq olunmur.

        Qaytarır: ``(bloklandı, lokalizə-səbəb)``. ``other_active`` — çağıran
        digər imtahanların açıq rəsmi cəhdlərini artıq oxuyubsa (``_open_attempts_split``).
        """
        from apps.exams.constants import ATTEMPT_FINISHED_STATUSES
        from apps.exams.models import ExamAttempt

        # Digər imtahanlardakı köhnəlmiş (vaxtı keçmiş) cəhdləri əvvəlcə bağla:
        # tərk edilmiş/çökmüş sessiya «eyni anda bir imtahan» qaydası ilə tələbəni
        # növbəti imtahandan ƏBƏDİ bloklamamalıdır. Yalnız HƏQİQƏTƏN aktiv qalan
        # (deadline-ı keçməmiş) cəhd blok yaradır — bu, `_expire_stale_attempts_for`
        # məntiqinin digər imtahanlara genişləndirilməsidir.
        if other_active is None:
            other_active = (
                ExamAttempt.objects.filter(user=user, status__in=("draft", "in_progress"), is_trial=False)
                .exclude(exam_id=self.pk)
                .select_related("exam")
            )
        for attempt in other_active:
            if not attempt.expire_if_time_limit_reached():
                return True, pgettext("exams.model.access", "other_exam_in_progress")

        # Sahib 2026-10-27: «bir gündə birdən çox midterm vermək olsun» — gün qaydası YALNIZ final üçündür
        # (əvvəlki tələb də «final imtahanında gündə 1 fənn» idi); midterm nə bloklanır, nə də bloklayır.
        if getattr(self, "exam_type_extended", None) in SAME_DAY_LIMITED_CATEGORIES:
            # «Təkrar imtahan (25%)» özü əlavə şansdır: nə gün qaydasına düşür, nə də başqa finalı bağlayır.
            has_retake_grant = self.is_retake or self.attempt_grants.filter(student=user).exists()
            if not has_retake_grant:
                from django.utils import timezone

                today = timezone.localdate()
                same_day_official = (
                    ExamAttempt.objects.filter(
                        user=user,
                        is_trial=False,
                        status__in=ATTEMPT_FINISHED_STATUSES,
                        finished_at__date=today,
                        exam__exam_type_extended__in=tuple(SAME_DAY_LIMITED_CATEGORIES),
                        exam__is_retake=False,
                    )
                    .exclude(exam_id=self.pk)
                    .exists()
                )
                if same_day_official:
                    return True, pgettext("exams.model.access", "already_examined_today")

        return False, None

    def _user_in_allowed_units(self, user: User) -> bool:
        """Reyestr qrupu (OrgUnit GROUP) üzvlüyü — cari aktiv akademik qeyd üzrə."""
        from .unit_assignment import user_in_allowed_units

        return user_in_allowed_units(self, user)

    def _user_in_allowed_groups(self, user: User) -> bool:
        # 2026-09-14 (W4 `w4wizard`, R2): köhnə kohort (`StudentGroup`) VƏ YA
        # reyestr qrupu (`allowed_units`) — hər iki təyinat yolu eyni qapıdan
        # keçir ki, `can_user_see` / `can_user_start` çağıranları dəyişməsin.
        if self.allowed_groups.filter(students=user).exists():
            return True
        return self._user_in_allowed_units(user)

    def _user_is_excluded(self, user: User) -> bool:
        return self.excluded_users.filter(id=user.id).exists()

    def _user_in_assigned_course(self, user: User) -> bool:
        if not self.course_id:
            return False
        return self.course.memberships.filter(user=user, role="student").exists()

    def can_user_see(self, user: User, *, course_membership=None) -> bool:
        if self._is_author(user):
            return True

        # EXAM-P1-02: arxivlənmiş/soft-silinmiş imtahan tələbəyə görünmür.
        if not self.is_active or self.is_archived or getattr(self, "is_deleted", False):
            return False

        # EXAM-P1-03: exclusion siyahısı public imtahanlara da şamildir —
        # açıq imtahan bloklanmış istifadəçini görünürlükdən keçirməməlidir.
        if self._user_is_excluded(user):
            return False

        if self.is_public:
            return True

        if (
            course_membership is not None
            and course_membership.user_id == user.pk
            and course_membership.course_id == self.course_id
            and course_membership.role == "student"
        ):
            return True

        if self.allowed_users.filter(id=user.id).exists():
            return True

        if self._user_in_allowed_groups(user):
            return True

        if self._user_in_assigned_course(user):
            return True

        if self.access_code:
            return True

        return False

    def can_user_start(self, user: User, code: str | None = None, *, trial: bool = False) -> tuple[bool, str | None]:
        """Yeni cəhd / davam icazəsi — ``(icazə, lokalizə-səbəb)``.

        ``trial=True`` — 2026-10-20 (sahib): «Sınaq keç» deaktiv imtahanda və tarix pəncərəsindən
        kənarda da işləyir; eyni anda/gündə bir imtahan, cəhd limiti, exclusion və PIN/kod qapıları
        sınağa tətbiq olunmur. Çağıran ``trial``-ı YALNIZ ``services.trial_run.is_trial_run_request``
        təsdiqləyəndə verir (tələbənin ``?trial=1``-i bura ``False`` kimi gəlir). Arxiv/silinmə və
        dil parity-si sınaqda da yoxlanılır.
        """
        if not self.is_active and not trial:
            return False, pgettext("exams.model.access", "exam_not_active")

        # EXAM-P1-02: UI düymələrinin gizlənməsi sərhəd deyil — birbaşa URL ilə
        # arxivlənmiş və ya soft-silinmiş imtahan başladıla bilməz.
        if self.is_archived or getattr(self, "is_deleted", False):
            return False, pgettext("exams.model.access", "exam_not_active")

        if not trial and self.is_before_start():
            start_str = self.start_datetime.strftime("%d.%m.%Y %H:%M")
            return False, pgettext("exams.model.access", "exam_not_started").format(start_str=start_str)

        if not trial and self.is_after_end() and not self._open_attempt_outlives_end(user):
            return False, pgettext("exams.model.access", "exam_ended")

        # EXAM-P1-03: exclusion public imtahanlara da şamildir və aktiv cəhdin
        # davam etdirilməsindən əvvəl yoxlanır — istisna edilən tələbə davam
        # edə bilməz.
        # Perf 2026-10-06: müəllif yoxlaması pk ilə (`self.author` ayrıca sorğu idi).
        is_author = self._is_author(user)
        exempt = is_author or trial
        if not exempt and self._user_is_excluded(user):
            return False, pgettext("exams.model.access", "no_exam_access")

        own_open, other_open = self._open_attempts_split(user)
        if self._expire_and_any_still_open(own_open):
            return True, None

        # YENİ cəhd (bu imtahanın aktiv cəhdi yoxdur). 2026-07 qaydaları:
        # (müəllif özü / sınaq bu qaydalardan azaddır — o, aşağıda user==author
        #  yolu ilə keçir; burada yalnız tələbələr yoxlanır.)
        if not exempt:
            blocked, block_reason = self._concurrent_or_same_day_block(user, other_active=other_open)
            if blocked:
                return False, block_reason

        # Aktiv attempt yoxdursa yeni start yalnız dillər arası say/bal
        # parity-si qorunanda mümkündür. 0/1 aktiv variantlı legacy
        # imtahanlarda helper boş mesaj qaytarır və davranış dəyişmir.
        from apps.exams.services.language_parity import language_parity_error_message

        parity_error = language_parity_error_message(self)
        if parity_error:
            return False, parity_error

        # Sınaq cəhdi limitə sayılmır (``attempts_left_for`` sınaqları çıxır) — limit onu da bağlamır.
        if trial:
            return True, None

        # Yuxarıdakı döngü bu imtahanın köhnəlmiş cəhdlərini artıq bağlayıb
        # və açıq cəhd qalmayıb — limit hesabı həmin döngünü təkrarlamır.
        left = self.attempts_left_for(user, stale_attempts_expired=True)
        if left is not None and left <= 0:
            return False, pgettext("exams.model.access", "attempt_limit_reached")

        if is_author:
            return True, None

        in_allowed_any = (
            self.allowed_users.filter(id=user.id).exists()
            or self._user_in_allowed_groups(user)
            or self._user_in_assigned_course(user)
        )

        # Final/midterm imtahanlarında ümumi imtahan kodu yox, hər tələbənin
        # fərdi PIN-i tələb olunur (imtahan yaradılanda avtomatik verilir).
        if getattr(self, "exam_type_extended", None) in {"final", "midterm"}:
            if not self.is_public and not in_allowed_any:
                return False, pgettext("exams.model.access", "no_exam_access")
            if not code:
                return False, pgettext("exams.model.access", "access_code_required")
            from apps.exams.services.student_pins import verify_student_pin

            if not verify_student_pin(self, user, code):
                return False, pgettext("exams.model.access", "access_code_invalid")
            return True, None

        if not self.access_code:
            if self.is_public:
                return True, None
            if in_allowed_any:
                return True, None
            return False, pgettext("exams.model.access", "no_exam_access")

        if not self.is_public and not in_allowed_any:
            return False, pgettext("exams.model.access", "no_exam_access")

        if not code:
            return False, pgettext("exams.model.access", "access_code_required")
        if code != self.access_code:
            return False, pgettext("exams.model.access", "access_code_invalid")

        return True, None

    def requires_code_for(self, user: User) -> bool:
        if user == self.author or getattr(user, "is_teacher", False):
            return False

        if not self.is_active:
            return False

        # Final/midterm imtahanları hər zaman fərdi PIN tələb edir.
        if getattr(self, "exam_type_extended", None) in {"final", "midterm"}:
            return True

        if not self.access_code:
            return False

        return True


__all__ = [
    "ExamAccessPolicyMixin",
    "StudentGroup",
]
