"""Registrar qiymətləndirmə/jurnal modelləri (U3/U7).

Elektron jurnal (Lesson/LessonMark), qiymətləndirmə sxemi + kilid vəziyyəti
(AssessmentScheme/ApprovalStatus), çəkili komponentlər, yekun qiymət və təkrar
imtahan. Akademik-struktur modelləri :mod:`apps.registrar.models.academic`-dədir.
"""

from __future__ import annotations

from django.conf import settings
from django.db import models
from django.utils.translation import pgettext_lazy

from core.models import OrderedModel, TimeStampedModel, UUIDModel

from ..reference_identity import ReferenceIdentityValidationMixin
from .academic import CourseOffering, Enrollment
from .grading_choices import (  # noqa: F401  (geriyə uyğunluq üçün re-export)
    ApprovalStatus,
    AttendanceStatus,
    ComponentKind,
    LessonKind,
    ResitReason,
    ResitStatus,
)

# ── Elektron jurnal (davamiyyət/qiymət jurnalı, U3 — UNEC modeli) ─────────────
#
# Elektron jurnal komponent-cəm DEYİL: müəllim hər dərs günü tələbələrin
# iştirak/qayıbını (iə/qb), seminar/lab dərslərində isə balını yazır. Sistem
# keçirilən dərsləri, qayıb saatını və "giriş balı"nı (seminar/lab ballarının
# cəmi) AVTOMATİK hesablayır. Mühazirədə yalnız iə/qb; seminarda bal da yazılır.
# Yekun imtahan burada YOXDUR — bu jurnal yalnız semestr fəaliyyətidir.
# Kilid qaydaları servis qatında (``apps/registrar/gradebook.py``): dərs tarixi
# yaranışdan sonra qısa müddət, iştirak/bal isə 1 gün sonra dəyişilə bilməz.


class AssessmentScheme(ReferenceIdentityValidationMixin, UUIDModel, TimeStampedModel):
    """Per-offering journal config + kilid vəziyyəti (tenant-configurable).

    The electronic journal accumulates the semester "entry score" (giriş balı,
    max ``entry_score_max`` ≈ 50) from seminar/lab lesson scores; the final exam
    is entered elsewhere.

    KİLİD: ``approval_status=APPROVED`` + ``is_published=True`` = jurnal bağlıdır
    (RİM semestr sonunda toplu bağlayır — :mod:`apps.registrar.journal_close`).
    Bağlı jurnalda tək-tək dəyişiklik YALNIZ sənədli düzəliş axını ilə mümkündür
    (``journal.correct`` + PDF)."""

    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.CASCADE, related_name="assessment_schemes"
    )
    offering = models.OneToOneField(CourseOffering, on_delete=models.CASCADE, related_name="assessment_scheme")
    entry_score_max = models.PositiveSmallIntegerField(
        default=50, help_text="Semestr 'giriş balı' tavanı (Boloniya ≈50; qalan 50 yekun imtahan)."
    )
    pass_threshold = models.PositiveSmallIntegerField(
        default=51, help_text="Keçid üçün minimum ümumi bal (giriş + imtahan, adətən 51)."
    )
    min_final_exam_score = models.PositiveSmallIntegerField(
        default=17, help_text="Yekun imtahandan keçid üçün minimum bal (kəsilmə qaydası)."
    )
    is_published = models.BooleanField(default=False, help_text="Yekunlaşdırılıb — jurnal redaktəsi bağlıdır.")
    approval_status = models.CharField(
        max_length=20, choices=ApprovalStatus.choices, default=ApprovalStatus.DRAFT, db_index=True
    )
    # LEGACY aktor sahələri — təsdiq zənciri ləğv edilib, yeni kod onları YAZMIR.
    # Sxemdən çıxarılmır: köhnə sətirlərdəki iz + legacy import J7 fazası (jurnal
    # kilidi) bu cədvələ bağlıdır, sütun silmək geri dönüşü çətinləşdirir.
    submitted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    chair_approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    dean_approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    returned_reason = models.TextField(blank=True, help_text="LEGACY: geri qaytarılma səbəbi (köhnə təsdiq zənciri).")

    objects = models.Manager()

    class Meta:
        verbose_name = pgettext_lazy("registrar.model.scheme.meta", "assessment scheme")
        verbose_name_plural = pgettext_lazy("registrar.model.scheme.meta", "assessment schemes")
        constraints = [
            models.CheckConstraint(
                condition=(
                    models.Q(is_published=True, approval_status=ApprovalStatus.APPROVED)
                    | (models.Q(is_published=False) & ~models.Q(approval_status=ApprovalStatus.APPROVED))
                ),
                name="registrar_scheme_publish_state_valid",
            )
        ]

    def __str__(self):
        return f"scheme<{self.offering_id}>"


class Lesson(ReferenceIdentityValidationMixin, UUIDModel, TimeStampedModel):
    """One held session (dərs) on a date — a journal column.

    ``kind`` decides what the teacher records: LECTURE → attendance only;
    SEMINAR/LAB → attendance + a score. Ordering by date gives the running
    sequence (neçənci dərs). The lesson row (date/time/kind/topic) is editable
    or deletable only within a short window after creation (service layer);
    new marks are writable within ``journal.late_entry_days`` (default 7) after the
    lesson date, never for a future date; a written mark freezes ``journal.mark_edit_minutes``
    (default 15) after it was first entered (``journal_edit_windows``)."""

    organization = models.ForeignKey("organizations.Organization", on_delete=models.CASCADE, related_name="lessons")
    offering = models.ForeignKey(CourseOffering, on_delete=models.CASCADE, related_name="lessons")
    date = models.DateField(help_text="Dərsin keçirildiyi tarix.")
    kind = models.CharField(max_length=16, choices=LessonKind.choices, default=LessonKind.LECTURE)
    #: Sahib 2026-11-03: «mövzu adında uzunluq məsələsi olmasın» — TextField (əvvəl CharField(255));
    #: sillabusun uzun həftə mövzusu jurnala kəsilmədən düşür. Sağlamlıq həddi: ``gradebook_lessons``.
    topic = models.TextField(blank=True, help_text="Mövzu (opsional).")
    #: Açılışın TƏSDİQLƏNMİŞ sillabusunun həftəlik planındakı SƏTİR nömrəsi (1-dən, ``week.rows``
    #: sırası ilə; boş mövzulu sətirlər də sayılır). ``topic`` boşdursa jurnal mövzunu bu sətirdən
    #: göstərir; sillabusun «keçilib / keçilməyib» statusu da buna söykənir (sahib 2026-10-25).
    #: Bax ``apps/registrar/journal_topics.py``.
    syllabus_week = models.PositiveSmallIntegerField(
        null=True,
        blank=True,
        help_text="Sillabusun həftəlik planındakı sətir nömrəsi (1-dən). Boş = sillabus sətrinə bağlı deyil.",
    )
    hours = models.PositiveSmallIntegerField(default=2, help_text="Bu dərsin akademik saatı (qayıb hesabı üçün).")
    start_time = models.TimeField(null=True, blank=True, help_text="Dərs saatı (cədvəl slotundan seçilir — opsional).")
    end_time = models.TimeField(null=True, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    instructor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="taught_lessons",
        help_text="Bu dərsi keçən müəllim — fənn 2 müəllim arasında bölünübsə (məs. mühazirə "
        "bir müəllim, seminar başqa). Boşdursa açılışın (CourseOffering) müəllimi götürülür.",
    )
    #: Dərsin keçirildiyi otaq — korpus (bina) otağın ÖZ sahəsindən gəlir
    #: (``ExamRoom.building``), ona görə ayrıca "korpus" sütunu saxlanmır: UI-da
    #: korpus yalnız otaq siyahısını daraldan süzgəcdir.
    #:
    #: Niyə ``exams.ExamRoom``: təşkilatın YEGANƏ otaq reyestri odur (org-scoped,
    #: ``building``/``floor``/``capacity`` sahələri və hazır CRUD ekranı ilə) —
    #: yeni model yaratmaq əvəzinə mövcud olan təkrar istifadə olunur. Sətir-ref
    #: ("exams.ExamRoom") işlədilir ki, registrar → exams Python idxal asılılığı
    #: YARANMASIN (modul-sərhəd gate-i).
    #:
    #: MƏCBURİ DEYİL: köhnə dərslərdə otaq yoxdur və boş qala bilər. Otaq
    #: reyestrdən silinsə dərs qalır, sahə NULL olur (SET_NULL).
    room = models.ForeignKey(
        "exams.ExamRoom",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="lessons",
        help_text="Dərsin keçirildiyi otaq (opsional). Korpus otağın öz 'building' sahəsindədir.",
    )
    #: Köçürmə nişanı — UYDURMA DƏRS DEYİL, mövcud balın daşıyıcısıdır.
    #:
    #: Köhnə sistemdə 570 jurnalın dərs cədvəli (``journals_dates_added_by_teacher``)
    #: boş və ya qismən boşdur, halbuki həmin jurnalların bal/davamiyyət xanaları
    #: doludur.  Xananın özü hansı (ay, gün, saat) slotuna aid olduğunu daşıyır,
    #: ona görə köçürmə həmin slotdan dərs sətrini BƏRPA edir — əks halda 164,747
    #: mövcud xana (12,424 real qiymət daxil) hədəfə heç cür bağlana bilməzdi.
    #:
    #: ``True`` = bu dərs sətrini müəllim köhnə sistemdə YAZMAYIB; o, mövcud bal
    #: xanalarının açarından bərpa olunub.  Xanaların DƏYƏRİ mənbədəndir və
    #: dəyişdirilməyib.  Ledger izi: ``legacy_lesson_synthesised``.
    is_legacy_synthesised = models.BooleanField(
        default=False,
        editable=False,
        help_text=(
            "Bu dərs köhnə sistemin dərs cədvəlində yoxdur — mövcud bal/davamiyyət "
            "xanalarının (ay, gün, saat) açarından bərpa olunub. Xananın dəyəri mənbədəndir."
        ),
    )
    #: Cədvəldən KƏNAR açılmış dərsin səbəbi (UNEC P1-1, 2026-09-25): açılışın cədvəli var, amma bu
    #: tarix/saatda slot yoxdur (əvəzetmə, kompensasiya…). Boş = cədvəl üzrə və ya cədvəl ümumiyyətlə yoxdur.
    off_schedule_reason = models.CharField(
        max_length=255, blank=True, default="", help_text="Cədvəldən kənar dərsin səbəbi (boş = cədvəl üzrə)."
    )
    #: Yalnız LAB dərsində: bu dərs hansı laboratoriya qrupunundur (``Enrollment.lab_group``, sahib 2026-11-06).
    #: Boş = bütün qrup (köhnə davranış). Bax :mod:`apps.registrar.lab_groups`.
    lab_group = models.PositiveSmallIntegerField(
        null=True, blank=True, help_text="Laboratoriya qrupu (yalnız lab dərsi); boş = bütün qrup."
    )
    #: Yalnız SEMİNAR dərsində: bu dərs hansı seminar alt qrupunundur (``Enrollment.seminar_group``, sahib
    #: 2026-11-07). Boş = bütün qrup (köhnə davranış). Bax :mod:`apps.registrar.seminar_groups`.
    seminar_group = models.PositiveSmallIntegerField(
        null=True, blank=True, help_text="Seminar alt qrupu (yalnız seminar dərsi); boş = bütün qrup."
    )
    #: «Passiv» dərs (sahib 2026-11-14): saat yazılır, amma müəllimin keçirilmiş saatına / həddə / yükə / qayıb
    #: məxrəcinə DÜŞMÜR, xana yazılmır; «Keçilmiş dərslər»də ayrıca sayılır. Qaydalar: :mod:`apps.registrar.passive_lessons`.
    is_passive = models.BooleanField(default=False, db_default=False, help_text="Passiv dərs — saat hesabına düşmür.")
    #: Sistemin özü yaratdığı passiv dərs (sahib 2026-12-05, :mod:`apps.registrar.passive_autofill`): müəllim yük
    #: saatını yazıb bitirəndə fənnin rəsmi saatına qədər qalan hissə. Yalnız bu dərsləri sistem silir/yeniləyir.
    auto_passive = models.BooleanField(default=False, db_default=False, help_text="Sistemin avtomatik passiv dərsi.")

    objects = models.Manager()

    def get_kind_display(self):  # açılış «praktiki»dirsə seminar → «Praktiki məşğələ» (yalnız görünüş)
        from apps.registrar.practical_label import kind_display

        return kind_display(self)

    class Meta:
        ordering = ["date", "created_at"]
        verbose_name = pgettext_lazy("registrar.model.lesson.meta", "lesson")
        verbose_name_plural = pgettext_lazy("registrar.model.lesson.meta", "lessons")
        indexes = [
            models.Index(fields=["organization", "offering", "date"]),
            # Perf auditi 2026-09-13 §6 Q3/Q5/Q8 (2026-09-14): dövr üzrə seçimlər
            # (`lessons-log`, açılış/fənn DISTINCT-ləri) `(organization, date)`
            # aralığı ilə gəlir — mövcud `(organization, offering, date)` bu
            # şərti örtmür (klonda 305 k sətirdə Parallel Seq Scan, 141 ms).
            # INCLUDE (offering, hours): siyahı/`SUM(hours)` sorğuları index-only.
            # Miqrasiya 0076 `CREATE INDEX CONCURRENTLY` ilə qurur.
            models.Index(
                fields=["organization", "date"],
                include=["offering", "hours"],
                name="registrar_lesson_org_date_idx",
            ),
        ]

    def __str__(self):
        return f"{self.offering_id} · {self.date} ({self.kind})"

    @property
    def display_topic(self) -> str:
        """Göstərilən mövzu: yazılmış ``topic``, yoxdursa bağlı sillabus sətrinin mövzusu.

        Sillabus mövzusu sorğu ilə gəlmir — ``journal_topics.attach_syllabus_topics`` toplu
        şəkildə ``_syllabus_topic`` qoyur; qoyulmayıbsa boş qalır (uydurma mövzu yoxdur)."""
        return self.topic or getattr(self, "_syllabus_topic", "") or ""


class LessonMark(ReferenceIdentityValidationMixin, UUIDModel, TimeStampedModel):
    """One student's record for one lesson (the journal cell): attendance + score.

    ``status`` is the attendance (present/absent = iə/qb); ``score`` is filled
    only for seminar/lab lessons. Editable for a limited window after entry
    (see the service layer) — no back-dated tampering."""

    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.CASCADE, related_name="lesson_marks"
    )
    lesson = models.ForeignKey(Lesson, on_delete=models.CASCADE, related_name="marks")
    enrollment = models.ForeignKey(Enrollment, on_delete=models.CASCADE, related_name="lesson_marks")
    status = models.CharField(max_length=12, choices=AttendanceStatus.choices, default=AttendanceStatus.PRESENT)
    score = models.DecimalField(
        max_digits=5, decimal_places=2, null=True, blank=True, help_text="Seminar/lab balı (opsional)."
    )
    entered_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    objects = models.Manager()

    class Meta:
        verbose_name = pgettext_lazy("registrar.model.mark.meta", "lesson mark")
        verbose_name_plural = pgettext_lazy("registrar.model.mark.meta", "lesson marks")
        constraints = [
            models.UniqueConstraint(fields=["lesson", "enrollment"], name="uniq_lesson_enrollment_mark"),
        ]
        indexes = [models.Index(fields=["organization", "enrollment"])]

    def __str__(self):
        return f"{self.lesson_id} · {self.enrollment_id} = {self.status}"


# ── Çəkili qiymətləndirmə komponentləri (U7.1) ───────────────────────────────
#
# Sadələşdirilmiş jurnal "giriş balı"nı seminar/lab dərs ballarının cəmindən alır.
# Universitetlər isə tez-tez struktur qiymətləndirmə işlədir: cari bal = seminar +
# kollokvium(lar) + SDF/sərbəst iş + layihə, hər komponentin öz tavanı (max_score)
# ilə (cəmi ≈ entry_score_max). Bu, ADDİTİVdir: offering üçün komponent təyin
# olunmayıbsa, jurnal əvvəlki dərs-cəm məntiqi ilə işləyir (geriyə-uyğun).


class Rubric(UUIDModel, TimeStampedModel):
    """Təkrar istifadə olunan qiymətləndirmə rubriki (U22) — org-səviyyəli şablon.

    Meyar dəsti (:class:`RubricCriterion`) komponentə qoşulur; müəllim tələbəni
    meyar-meyar qiymətləndirir, meyar ballarının cəmi komponent balına yazılır
    (komponentin ``max_score``-u ilə clamp). Şablon olduğu üçün eyni rubrik
    bir neçə fənnin komponentlərində paylaşıla bilir."""

    organization = models.ForeignKey("organizations.Organization", on_delete=models.CASCADE, related_name="rubrics")
    name = models.CharField(max_length=150, help_text="Rubrik adı (məs. Layihə təqdimatı).")
    description = models.CharField(max_length=300, blank=True, default="")
    is_active = models.BooleanField(default=True)

    objects = models.Manager()

    class Meta:
        ordering = ["name"]
        verbose_name = pgettext_lazy("registrar.model.rubric.meta", "rubric")
        verbose_name_plural = pgettext_lazy("registrar.model.rubric.meta", "rubrics")
        constraints = [
            models.UniqueConstraint(fields=["organization", "name"], name="uniq_rubric_org_name"),
        ]

    def __str__(self):
        return self.name


class RubricCriterion(ReferenceIdentityValidationMixin, UUIDModel, TimeStampedModel):
    """Rubrikin bir meyarı: ad + maksimum bal (sıralı)."""

    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.CASCADE, related_name="rubric_criteria"
    )
    rubric = models.ForeignKey(Rubric, on_delete=models.CASCADE, related_name="criteria")
    name = models.CharField(max_length=150)
    max_points = models.PositiveSmallIntegerField(default=5, help_text="Bu meyar üzrə maksimum bal.")
    order = models.PositiveSmallIntegerField(default=0)

    objects = models.Manager()

    class Meta:
        ordering = ["order", "name"]
        verbose_name = pgettext_lazy("registrar.model.rubric_criterion.meta", "rubric criterion")
        verbose_name_plural = pgettext_lazy("registrar.model.rubric_criterion.meta", "rubric criteria")
        constraints = [
            models.UniqueConstraint(fields=["rubric", "name"], name="uniq_criterion_rubric_name"),
        ]
        indexes = [models.Index(fields=["organization", "rubric"])]

    def __str__(self):
        return f"{self.name} ({self.max_points})"


class AssessmentComponent(ReferenceIdentityValidationMixin, UUIDModel, TimeStampedModel, OrderedModel):
    """One weighted entry-score component of an offering (seminar / kollokvium /
    SDF / layihə). ``max_score`` is its contribution ceiling; the components'
    ``max_score`` values normally sum to the scheme's ``entry_score_max`` (≈50)."""

    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.CASCADE, related_name="assessment_components"
    )
    offering = models.ForeignKey(CourseOffering, on_delete=models.CASCADE, related_name="assessment_components")
    name = models.CharField(max_length=100, help_text="Komponent adı (məs. Seminar, Kollokvium 1, SDF, Layihə).")
    kind = models.CharField(max_length=16, choices=ComponentKind.choices, default=ComponentKind.GENERIC, db_index=True)
    held_on = models.DateField(
        null=True, blank=True, help_text="Keçirilmə tarixi (kollokvium üçün — tələbə tarixçəsində göstərilir)."
    )
    max_score = models.PositiveSmallIntegerField(default=10, help_text="Bu komponentin giriş balına maksimum töhfəsi.")
    rubric = models.ForeignKey(
        Rubric,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="components",
        help_text="Qoşulubsa, bu komponent meyar-meyar (rubrik ilə) qiymətləndirilir (U22).",
    )

    objects = models.Manager()

    class Meta:
        ordering = ["offering", "order", "name"]
        verbose_name = pgettext_lazy("registrar.model.component.meta", "assessment component")
        verbose_name_plural = pgettext_lazy("registrar.model.component.meta", "assessment components")
        constraints = [
            models.UniqueConstraint(fields=["offering", "name"], name="uniq_component_offering_name"),
        ]
        indexes = [models.Index(fields=["organization", "offering"])]

    def __str__(self):
        return f"{self.offering_id} · {self.name} (≤{self.max_score})"


class ComponentScore(ReferenceIdentityValidationMixin, UUIDModel, TimeStampedModel):
    """One student's score for one assessment component (manual, capped at max)."""

    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.CASCADE, related_name="component_scores"
    )
    component = models.ForeignKey(AssessmentComponent, on_delete=models.CASCADE, related_name="scores")
    enrollment = models.ForeignKey(Enrollment, on_delete=models.CASCADE, related_name="component_scores")
    score = models.DecimalField(max_digits=5, decimal_places=2, default=0, help_text="Komponent balı.")
    entered_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    #: Sahib 2026-10-21: test formatlı midterm cəhdindən AVTOMATİK yazılmış balın mənbəyi
    #: (``{"attempt_id", "exam_id", "exam_title", "exam_slug", "percent"}``); NULL = əl ilə yazılıb.
    #: Dolu olan xananı müəllim / generic yazı yolları dəyişmir (``midterm_bridge``).
    exam_source = models.JSONField(null=True, blank=True, editable=False)

    objects = models.Manager()

    class Meta:
        verbose_name = pgettext_lazy("registrar.model.component_score.meta", "component score")
        verbose_name_plural = pgettext_lazy("registrar.model.component_score.meta", "component scores")
        constraints = [
            models.UniqueConstraint(fields=["component", "enrollment"], name="uniq_component_enrollment_score"),
        ]
        indexes = [models.Index(fields=["organization", "enrollment"])]

    def __str__(self):
        return f"{self.component_id} · {self.enrollment_id} = {self.score}"


class CriterionScore(ReferenceIdentityValidationMixin, UUIDModel, TimeStampedModel):
    """Bir tələbənin bir rubrik meyarı üzrə balı (U22)."""

    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.CASCADE, related_name="criterion_scores"
    )
    component = models.ForeignKey(
        AssessmentComponent,
        on_delete=models.PROTECT,
        related_name="criterion_scores",
    )
    criterion = models.ForeignKey(RubricCriterion, on_delete=models.PROTECT, related_name="scores")
    enrollment = models.ForeignKey(Enrollment, on_delete=models.CASCADE, related_name="criterion_scores")
    points = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    entered_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    objects = models.Manager()

    class Meta:
        verbose_name = pgettext_lazy("registrar.model.criterion_score.meta", "criterion score")
        verbose_name_plural = pgettext_lazy("registrar.model.criterion_score.meta", "criterion scores")
        constraints = [
            models.UniqueConstraint(
                fields=["component", "criterion", "enrollment"],
                name="uniq_component_criterion_enrollment_score",
            ),
        ]
        indexes = [
            models.Index(fields=["organization", "enrollment"]),
            models.Index(fields=["component", "enrollment"], name="reg_crit_comp_enroll_idx"),
        ]

    def __str__(self):
        return f"{self.component_id} · {self.criterion_id} · {self.enrollment_id} = {self.points}"


# ── Sərbəst iş (sillabus strukturu: 1×10 / 2×5 / 10×1) + Kurs işi ─────────────
#
# Sərbəst iş: mövzular sillabusun strukturundan (və ya köhnə çeklist kimi əl ilə,
# ≤10) qurulur; hər tələbəyə mövzu-mövzu təhvil işarəsi və ya BAL yazılır, cəm
# (≤10) giriş balına ÜSTƏGƏL olunur — kanonik qayda ``apps.registrar.selfwork_points``.
# Kurs işi giriş balına DAXİL DEYİL — ayrıca 0-100 qiymətdir (yekun cədvəldə öz sütunu).


# Sərbəst iş modelləri (mövzu + işarə/bal) modul-ölçü büdcəsinə görə ayrıca
# moduldadır; adlar buradan da re-eksport olunur (sxem dəyişmir).
from .selfwork import (  # noqa: E402,F401
    SELFWORK_TOTAL_POINTS,
    SelfWorkMark,
    SelfWorkSource,
    SelfWorkTopic,
)


class CourseWork(ReferenceIdentityValidationMixin, UUIDModel, TimeStampedModel):
    """Kurs işi — giriş balından KƏNAR ayrıca 0-100 qiymət (mövzu + təhvil tarixi).

    Hər qeydiyyata ən çox bir kurs işi; redaktə pəncərəsi servis qatında
    (yazılışdan sonra məhdud müddət) tətbiq olunur."""

    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.CASCADE, related_name="course_works"
    )
    enrollment = models.OneToOneField(Enrollment, on_delete=models.CASCADE, related_name="course_work")
    topic = models.CharField(max_length=255, help_text="Kurs işinin mövzusu.")
    score = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True, help_text="Bal (0-100).")
    submitted_on = models.DateField(null=True, blank=True, help_text="Təhvil tarixi.")
    entered_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    objects = models.Manager()

    class Meta:
        verbose_name = pgettext_lazy("registrar.model.coursework.meta", "course work")
        verbose_name_plural = pgettext_lazy("registrar.model.coursework.meta", "course works")
        indexes = [models.Index(fields=["organization", "enrollment"])]

    def __str__(self):
        return f"coursework<{self.enrollment_id}> {self.score}"


# ── Yekun qiymət + təkrar imtahan (U3+, kəsilmə/resit qaydası) ────────────────
#
# Yekun bal = jurnaldan "giriş balı" (semestr, ≈50) + yekun imtahan balı (≈50).
# Tələbə kəsilir (imtahana buraxılmır/keçmir) → ``ResitRecord`` (təkrar imtahan
# hüququ). Hesablama servis qatındadır (``apps/registrar/finals.py``).


class FinalGrade(ReferenceIdentityValidationMixin, UUIDModel, TimeStampedModel):
    """The final-exam score for one enrollment (the other half of the total)."""

    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.CASCADE, related_name="final_grades"
    )
    enrollment = models.OneToOneField(Enrollment, on_delete=models.CASCADE, related_name="final_grade")
    exam_score = models.DecimalField(
        max_digits=5, decimal_places=2, null=True, blank=True, help_text="Yekun imtahan balı (≈max 50)."
    )
    # U15 — bonus/cərimə: müsbət (əlavə fəallıq) və ya mənfi (gecikmə cəriməsi)
    # düzəliş; ümumi bal 0..100 aralığında clamp olunur (finals.compute_final_result).
    bonus = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=0,
        help_text="Bonus (+) / cərimə (−) düzəlişi — ümumi bala əlavə olunur.",
    )
    comment = models.CharField(
        max_length=500, blank=True, help_text="Müəllimin yekun rəyi — tələbəyə görünür (opsional)."
    )
    is_published = models.BooleanField(default=False, help_text="Nəticə rəsmiləşdirilib.")
    entered_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    objects = models.Manager()

    #: Yekun imtahan balının sxem tavanı — Boloniya 50/50 bölgüsü
    #: (``finals.exam_score_max`` = 100 − ``entry_score_max``, bütün sxemlərdə 50).
    EXAM_SCORE_MAX = 50

    class Meta:
        verbose_name = pgettext_lazy("registrar.model.final.meta", "final grade")
        verbose_name_plural = pgettext_lazy("registrar.model.final.meta", "final grades")
        indexes = [models.Index(fields=["organization", "enrollment"])]
        constraints = [
            # 2026-09-13 məlumat auditi, F1 (P1): klonda 349 sətir ``exam_score`` > 50
            # (max 89) — legacy mənbədə «imtahan» sütununa yekun bal yazılıb; yeni
            # daxil etmə ``finals.set_exam_score`` ``_clamp`` ilə qorunsa da DB-də
            # CHECK yox idi. Miqrasiya 0075 bunu ``NOT VALID`` əlavə edir: köhnə
            # sətirlər miqrasiyanı dayandırmır, YENİ yazı/yeniləmə isə rədd olunur.
            # Orkestrator qərarı (2026-09-13): tavan 50 deyil 100-dür — legacy J-V2
            # qaydası (`rehearsal_journal_finals_phase.write_exam_score`) >50 dəyəri
            # OLDUĞU KİMİ yazıb `legacy_journal_exam_score_above_scheme` ilə
            # işarələyir; 50-lik CHECK həmin fazanı və 349 legacy sətrin
            # yenidən yazılmasını dayandırardı. Yeni yazı yolu onsuz da
            # `_clamp` ilə 50-dədir; DB CHECK yalnız zibil (mənfi / >100) tutur.
            models.CheckConstraint(
                condition=models.Q(exam_score__isnull=True) | models.Q(exam_score__gte=0, exam_score__lte=100),
                name="registrar_finalgrade_exam_score_range",
            ),
        ]

    def __str__(self):
        return f"final<{self.enrollment_id}> exam={self.exam_score}"


class ResitRecord(ReferenceIdentityValidationMixin, UUIDModel, TimeStampedModel):
    """A student's resit (təkrar imtahan) right for one enrollment.

    Created when the student fails; once a ``resit_score`` is entered the final
    result is recomputed with it in place of the original exam score."""

    organization = models.ForeignKey("organizations.Organization", on_delete=models.CASCADE, related_name="resits")
    # `db_index=False`: `uniq_resit_per_enrollment` unikal indeksi eyni sütunu
    # onsuz da örtür — FK-nın avtomatik indeksi dublikat idi (data auditi
    # 2026-09-13 §6.2; miqrasiya 0076 `DROP INDEX CONCURRENTLY`).
    enrollment = models.ForeignKey(Enrollment, on_delete=models.CASCADE, related_name="resit_records", db_index=False)
    reason = models.CharField(max_length=12, choices=ResitReason.choices)
    status = models.CharField(max_length=12, choices=ResitStatus.choices, default=ResitStatus.ELIGIBLE)
    resit_score = models.DecimalField(
        max_digits=5, decimal_places=2, null=True, blank=True, help_text="Təkrar imtahan balı."
    )
    decided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    objects = models.Manager()

    class Meta:
        ordering = ["-created_at"]
        verbose_name = pgettext_lazy("registrar.model.resit.meta", "resit record")
        verbose_name_plural = pgettext_lazy("registrar.model.resit.meta", "resit records")
        constraints = [
            models.UniqueConstraint(fields=["enrollment"], name="uniq_resit_per_enrollment"),
        ]
        indexes = [models.Index(fields=["organization", "enrollment"])]

    def __str__(self):
        return f"resit<{self.enrollment_id}> {self.status}"
