"""
Apellyasiya domeni.

- ``Appeal``          — bir imtahan attempt-i üzrə apellyasiya başlığı.
- ``AppealItem``      — apellyasiya edilən HƏR sual üçün ayrıca yazı (öz tipi,
                        şərhi və statusu ilə).
- ``ScoreAdjustment`` — qəbul olunmuş apellyasiya nəticəsində bal düzəlişinin
                        audit qeydi. ``AppealItem`` ilə OneToOne olduğundan
                        eyni apellyasiya üçün bal İKİ DƏFƏ artırıla bilmir
                        (idempotentlik).
"""

from django.conf import settings
from django.db import models
from django.utils.translation import pgettext_lazy

from .constants import (
    APPEAL_ITEM_STATUS_CHOICES,
    APPEAL_ITEM_STATUS_PENDING,
    APPEAL_STATUS_CHOICES,
    APPEAL_STATUS_PENDING,
    APPEAL_TYPE_CHOICES,
)

User = settings.AUTH_USER_MODEL

#: Apellyasiya qərarının əsaslandırıcı sənədi — PDF/JPG/PNG, 10 MB (qorunan media prefiksi).
APPEAL_DOCUMENT_PREFIX = "appeal_documents/"
APPEAL_DOCUMENT_EXTENSIONS = {".pdf", ".jpg", ".jpeg", ".png"}
APPEAL_DOCUMENT_MAX_MB = 10


class Appeal(models.Model):
    """Bir imtahan attempt-i üzrə student apellyasiyasının başlığı."""

    attempt = models.ForeignKey(
        "exams.ExamAttempt",
        on_delete=models.CASCADE,
        related_name="appeals",
        verbose_name=pgettext_lazy("appeals.model.appeal.field", "attempt"),
    )
    # Denormallaşdırılmış sahələr — sürətli filtr/qruplaşma üçün.
    exam = models.ForeignKey(
        "exams.Exam",
        on_delete=models.CASCADE,
        related_name="appeals",
        verbose_name=pgettext_lazy("appeals.model.appeal.field", "exam"),
    )
    student = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="exam_appeals",
        verbose_name=pgettext_lazy("appeals.model.appeal.field", "student"),
    )
    organization = models.ForeignKey(
        "organizations.Organization",
        on_delete=models.CASCADE,
        related_name="exam_appeals",
        verbose_name=pgettext_lazy("appeals.model.appeal.field", "organization"),
    )
    # Faculty/department səviyyəli scope (gələcək rollar üçün hazır).
    org_unit = models.ForeignKey(
        "organizations.OrgUnit",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="exam_appeals",
        verbose_name=pgettext_lazy("appeals.model.appeal.field", "org_unit"),
    )
    status = models.CharField(
        max_length=20,
        choices=APPEAL_STATUS_CHOICES,
        default=APPEAL_STATUS_PENDING,
        db_index=True,
        verbose_name=pgettext_lazy("appeals.model.appeal.field", "status"),
    )
    reviewed_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="reviewed_appeals",
        verbose_name=pgettext_lazy("appeals.model.appeal.field", "reviewed_by"),
    )
    reviewed_at = models.DateTimeField(
        null=True,
        blank=True,
        verbose_name=pgettext_lazy("appeals.model.appeal.field", "reviewed_at"),
    )
    reviewer_note = models.TextField(
        blank=True,
        verbose_name=pgettext_lazy("appeals.model.appeal.field", "reviewer_note"),
    )
    # 2026-10-20 (sahib): müraciət «imtahan sonunda» (qısa müddət, universitet şəbəkəsi, eyni sessiya —
    # tələbə variantları və düzgün cavabı görürdü) yoxsa «sonradan» (yalnız suallar) verilib. YARADILMA
    # anında serverdə qərarlaşdırılır və bir daha dəyişmir (bax ``services/onsite.py``).
    filed_onsite = models.BooleanField(
        default=False,
        verbose_name=pgettext_lazy("appeals.model.appeal.field", "filed_onsite"),
    )
    # Sahib 2026-12-19 («Saxlasın»): qərar jurnala və tələbəyə YALNIZ 5 dəqiqəlik redaktə pəncərəsi
    # bağlanandan sonra çatır (``services/delivery.py``). ``result_delivered_at`` — çatdırılmış ən son
    # qərarın ``AppealItem.resolved_at``-ı (su nişanı); ``result_notified_at`` — tələbəyə nəticə bildirişi.
    result_delivered_at = models.DateTimeField(
        null=True,
        blank=True,
        verbose_name=pgettext_lazy("appeals.model.appeal.field", "result_delivered_at"),
    )
    result_notified_at = models.DateTimeField(
        null=True,
        blank=True,
        verbose_name=pgettext_lazy("appeals.model.appeal.field", "result_notified_at"),
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = pgettext_lazy("appeals.model.appeal.meta", "singular")
        verbose_name_plural = pgettext_lazy("appeals.model.appeal.meta", "plural")
        ordering = ["-created_at", "id"]
        indexes = [
            models.Index(fields=["organization", "status", "-created_at"], name="appeal_org_status_idx"),
            models.Index(fields=["exam", "status"], name="appeal_exam_status_idx"),
            models.Index(fields=["student", "-created_at"], name="appeal_student_created_idx"),
        ]

    def __str__(self):
        return f"Appeal#{self.pk} · attempt={self.attempt_id} · {self.status}"


class AppealItem(models.Model):
    """Apellyasiya edilən bir sual — öz tipi, şərhi və statusu ilə."""

    appeal = models.ForeignKey(
        "appeals.Appeal",
        on_delete=models.CASCADE,
        related_name="items",
        verbose_name=pgettext_lazy("appeals.model.item.field", "appeal"),
    )
    question = models.ForeignKey(
        "exams.ExamQuestion",
        on_delete=models.CASCADE,
        related_name="appeal_items",
        verbose_name=pgettext_lazy("appeals.model.item.field", "question"),
    )
    # Hansı cavaba aiddir (varsa). Cavab silinsə apellyasiya qalır.
    answer = models.ForeignKey(
        "exams.ExamAnswer",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="appeal_items",
        verbose_name=pgettext_lazy("appeals.model.item.field", "answer"),
    )
    appeal_type = models.CharField(
        max_length=30,
        choices=APPEAL_TYPE_CHOICES,
        verbose_name=pgettext_lazy("appeals.model.item.field", "appeal_type"),
    )
    # Minimum uzunluq (APPEAL_MIN_COMMENT_LENGTH) form/clean səviyyəsində
    # tətbiq olunur — DB səviyyəsində məhdudiyyət qoyulmur.
    comment = models.TextField(
        verbose_name=pgettext_lazy("appeals.model.item.field", "comment"),
    )
    status = models.CharField(
        max_length=20,
        choices=APPEAL_ITEM_STATUS_CHOICES,
        default=APPEAL_ITEM_STATUS_PENDING,
        db_index=True,
        verbose_name=pgettext_lazy("appeals.model.item.field", "status"),
    )
    reviewer_response = models.TextField(
        blank=True,
        verbose_name=pgettext_lazy("appeals.model.item.field", "reviewer_response"),
    )
    resolved_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="resolved_appeal_items",
        verbose_name=pgettext_lazy("appeals.model.item.field", "resolved_by"),
    )
    resolved_at = models.DateTimeField(
        null=True,
        blank=True,
        verbose_name=pgettext_lazy("appeals.model.item.field", "resolved_at"),
    )
    # 2026-10-21 (sahib): «hansı müəllim qəbul edib / bal artırıb, qeyd olsun» — qərarı verən MÜƏLLİM
    # (yadda saxlayan əməkdaş ``resolved_by``-dadır; ikisi fərqli ola bilər). Qərar yazısı: ``AppealDecisionRecord``.
    decided_by_teacher = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="appeal_items_decided_as_teacher",
        verbose_name=pgettext_lazy("appeals.model.item.field", "decided_by_teacher"),
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = pgettext_lazy("appeals.model.item.meta", "singular")
        verbose_name_plural = pgettext_lazy("appeals.model.item.meta", "plural")
        ordering = ["id"]
        constraints = [
            # Eyni apellyasiyada eyni sual təkrar apellyasiya edilə bilməz.
            models.UniqueConstraint(fields=["appeal", "question"], name="appeal_item_unique_question"),
        ]
        indexes = [
            models.Index(fields=["appeal", "status"], name="appeal_item_status_idx"),
        ]

    def __str__(self):
        return f"AppealItem#{self.pk} · q={self.question_id} · {self.status}"


class ScoreAdjustment(models.Model):
    """
    Qəbul olunmuş apellyasiya nəticəsində bal düzəlişinin audit qeydi.

    ``appeal_item`` ilə OneToOne olduğu üçün eyni apellyasiya item-i üçün bal
    yalnız BİR DƏFƏ tətbiq oluna bilər — ikiqat artımın qarşısı alınır.
    """

    appeal_item = models.OneToOneField(
        "appeals.AppealItem",
        on_delete=models.CASCADE,
        related_name="score_adjustment",
        verbose_name=pgettext_lazy("appeals.model.adjustment.field", "appeal_item"),
    )
    attempt = models.ForeignKey(
        "exams.ExamAttempt",
        on_delete=models.CASCADE,
        related_name="score_adjustments",
        verbose_name=pgettext_lazy("appeals.model.adjustment.field", "attempt"),
    )
    question = models.ForeignKey(
        "exams.ExamQuestion",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="score_adjustments",
        verbose_name=pgettext_lazy("appeals.model.adjustment.field", "question"),
    )
    delta_points = models.DecimalField(
        max_digits=7,
        decimal_places=2,
        default=0,
        verbose_name=pgettext_lazy("appeals.model.adjustment.field", "delta_points"),
    )
    previous_is_correct = models.BooleanField(null=True, blank=True)
    new_is_correct = models.BooleanField(null=True, blank=True)
    previous_score = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)
    new_score = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)
    # Written/coding üçün: qəbuldan əvvəlki cavab balı (answer.teacher_score).
    # Revert zamanı dəqiq bərpa üçün saxlanılır (test üçün null).
    previous_answer_score = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)
    applied_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="applied_score_adjustments",
        verbose_name=pgettext_lazy("appeals.model.adjustment.field", "applied_by"),
    )
    applied_at = models.DateTimeField(auto_now_add=True)
    reverted = models.BooleanField(default=False)

    class Meta:
        verbose_name = pgettext_lazy("appeals.model.adjustment.meta", "singular")
        verbose_name_plural = pgettext_lazy("appeals.model.adjustment.meta", "plural")
        ordering = ["-applied_at", "id"]
        # `score_adj_attempt_idx` silindi (2026-09-14): `attempt` FK-nın avtomatik
        # indeksi eyni sütunu örtür (data auditi 2026-09-13 §6.2, miqrasiya 0004).

    def __str__(self):
        return f"ScoreAdjustment#{self.pk} · item={self.appeal_item_id} · Δ{self.delta_points}"


def appeal_document_path(instance, filename: str) -> str:
    """``appeal_documents/<org>/<təsadüfi ad>`` — orijinal ad ``document_name``-dədir, yolda yox."""
    from .services.documents import random_document_name

    return f"{APPEAL_DOCUMENT_PREFIX}{instance.organization_id}/{random_document_name(filename)}"


def appeal_document_validators():
    from core.upload_security import FileUploadValidator

    return [FileUploadValidator(allowed_extensions=APPEAL_DOCUMENT_EXTENSIONS, max_size_mb=APPEAL_DOCUMENT_MAX_MB)]


class AppealDecisionRecord(models.Model):
    """«Qərarları yadda saxla» əməliyyatının BİR yazısı — append-only (sahib 2026-10-21).

    Sahib: «Apellyasiyaya baxıb qəbul edərkən orada seçim olsun ki, hansı müəllim qəbul edib. Hələlik məcburi
    olmasa da sənəd yükləmə yeri olsun». Kim qərarı VERİB (``decided_by_teacher``), kim yadda SAXLAYIB
    (``saved_by``), hansı suallar, bal əvvəl → sonra və əsaslandırıcı sənəd (opsional; «Sistem tənzimləmələri» →
    ``exam.appeal_document_required`` yandırılıbsa məcburi). Sənəd qorunan mediadır (``appeal_documents/``) —
    yalnız apellyasiya heyəti və RİM/superadmin endirir (``services/documents.py``).
    """

    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.CASCADE, related_name="appeal_decision_records"
    )
    appeal = models.ForeignKey("appeals.Appeal", on_delete=models.CASCADE, related_name="decision_records")
    decided_by_teacher = models.ForeignKey(
        User, on_delete=models.SET_NULL, null=True, blank=True, related_name="appeal_decisions_as_teacher"
    )
    saved_by = models.ForeignKey(
        User, on_delete=models.SET_NULL, null=True, blank=True, related_name="appeal_decisions_saved"
    )
    item_ids = models.JSONField(default=list, blank=True)
    accepted_count = models.PositiveSmallIntegerField(default=0)
    rejected_count = models.PositiveSmallIntegerField(default=0)
    score_before = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)
    score_after = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)
    document = models.FileField(
        upload_to=appeal_document_path, blank=True, max_length=200, validators=appeal_document_validators()
    )
    document_name = models.CharField(max_length=255, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]
        indexes = [models.Index(fields=["appeal", "created_at"], name="appeal_decision_rec_idx")]

    def __str__(self):
        return f"AppealDecisionRecord#{self.pk} · appeal={self.appeal_id}"


class AnswerKeyCorrection(models.Model):
    """Test sualının CAVAB AÇARININ düzəlişi — sualı cavablayan BÜTÜN tələbələr üçün (2026-10-13, gecə).

    Sahib: «cavabın düzəldilməsi». Fərdi apellyasiya qəbulu (``ScoreAdjustment``) yalnız müraciət
    edən tələbəyə +1 verir; açar özü səhv olanda eyni sualı cavablayan hər kəs zərər çəkir. Bu
    model həmin qərarın AUDİT başlığıdır: kim, nə vaxt, hansı apellyasiyadan, köhnə → yeni açar,
    səbəb. Tələbə üzrə təsir ``KeyCorrectionCredit`` sətirlərindədir.

    Çatdırılan snapshot (``ExamAnswer.question_snapshot``) DƏYİŞDİRİLMİR — baza bal tarixçəsi
    olduğu kimi qalır, düzəliş additiv kreditdir (``ScoreAdjustment`` ilə eyni dizayn). Geri alma
    sətri silmir: ``revoked_at`` doldurulur, kreditlər ``reverted`` olur.
    """

    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.CASCADE, related_name="answer_key_corrections"
    )
    exam = models.ForeignKey("exams.Exam", on_delete=models.CASCADE, related_name="answer_key_corrections")
    question = models.ForeignKey("exams.ExamQuestion", on_delete=models.CASCADE, related_name="answer_key_corrections")
    source_item = models.ForeignKey(
        "appeals.AppealItem",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="key_corrections",
    )
    previous_option_ids = models.JSONField(default=list, blank=True)
    corrected_option_ids = models.JSONField(default=list)
    reason = models.TextField()
    created_by = models.ForeignKey(
        User, on_delete=models.SET_NULL, null=True, blank=True, related_name="answer_key_corrections"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    affected_count = models.PositiveIntegerField(default=0)
    credited_count = models.PositiveIntegerField(default=0)
    revoked_at = models.DateTimeField(null=True, blank=True)
    revoked_by = models.ForeignKey(
        User, on_delete=models.SET_NULL, null=True, blank=True, related_name="revoked_answer_key_corrections"
    )
    revoke_reason = models.TextField(blank=True)

    class Meta:
        ordering = ["-created_at", "id"]
        constraints = [
            # Bir sual üçün eyni anda yalnız BİR aktiv açar düzəlişi (ikiqat kredit olmasın).
            models.UniqueConstraint(
                fields=["question"],
                condition=models.Q(revoked_at__isnull=True),
                name="appeal_key_fix_one_active_per_q",
            ),
        ]
        indexes = [models.Index(fields=["exam", "-created_at"], name="appeal_key_fix_exam_idx")]

    def __str__(self):
        return f"AnswerKeyCorrection#{self.pk} · q={self.question_id}"


class KeyCorrectionCredit(models.Model):
    """Açar düzəlişinin BİR cəhdə təsiri — append-only kredit sətri (geri alma ``reverted`` ilə)."""

    correction = models.ForeignKey("appeals.AnswerKeyCorrection", on_delete=models.CASCADE, related_name="credits")
    attempt = models.ForeignKey("exams.ExamAttempt", on_delete=models.CASCADE, related_name="key_correction_credits")
    question = models.ForeignKey("exams.ExamQuestion", on_delete=models.CASCADE, related_name="key_correction_credits")
    delta_points = models.DecimalField(max_digits=7, decimal_places=2, default=0)
    previous_score = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)
    new_score = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)
    reverted = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["id"]
        constraints = [
            models.UniqueConstraint(fields=["correction", "attempt"], name="appeal_key_credit_unique_attempt"),
        ]
        indexes = [models.Index(fields=["attempt", "reverted"], name="appeal_key_credit_attempt_idx")]

    def __str__(self):
        return f"KeyCorrectionCredit#{self.pk} · attempt={self.attempt_id} · Δ{self.delta_points}"


__all__ = [
    "APPEAL_DOCUMENT_PREFIX",
    "AnswerKeyCorrection",
    "Appeal",
    "AppealDecisionRecord",
    "AppealItem",
    "KeyCorrectionCredit",
    "ScoreAdjustment",
]
