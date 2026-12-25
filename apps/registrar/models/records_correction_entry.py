"""«Akademik qeydlər»dən edilən bal düzəlişinin izi — köhnə / yeni bal, səbəb və istəyə bağlı sənəd (sahib 2026-12-25).

Sətir hər düzəlişdə yazılır, dəyişdirilmir və silinmir. Sənəd MƏCBURİ DEYİL. İmtahan xanasında sənəd
``ExamScoreEntry.evidence``-dədir və burada yalnız həmin faylın yolu qalır; 25 % xanasında və bal dəyişmədən
dəqiqləşdiriləndə fayl bu sətrin özünündür.
"""

from __future__ import annotations

from django.conf import settings
from django.db import models
from django.utils.translation import pgettext_lazy

from core.upload_security import DEFAULT_MAX_UPLOAD_SIZE_MB, FileUploadValidator

from .corrections import ImmutableCorrectionEvidence, storage_name
from .exam_score_entry import EVIDENCE_EXTENSIONS

_CTX = "registrar.model.records_correction"


def records_correction_document_path(instance, filename: str) -> str:
    return f"records_corrections/{instance.organization_id}/{storage_name(filename)}"


class RecordsCorrectionCell(models.TextChoices):
    ENTRY = "entry", pgettext_lazy(_CTX, "Giriş balı")
    EXAM = "exam", pgettext_lazy(_CTX, "İmtahan")
    RETAKE = "retake", pgettext_lazy(_CTX, "25% təkrar imtahan")


class RecordsCorrectionEntry(ImmutableCorrectionEvidence):
    organization = models.ForeignKey("organizations.Organization", on_delete=models.PROTECT, related_name="+")
    enrollment = models.ForeignKey("registrar.Enrollment", on_delete=models.PROTECT, related_name="+")
    cell = models.CharField(max_length=8, choices=RecordsCorrectionCell.choices)
    old_score = models.CharField(max_length=12)
    new_score = models.CharField(max_length=12)
    reason = models.CharField(max_length=500)
    document = models.FileField(
        upload_to=records_correction_document_path,
        blank=True,
        validators=[
            FileUploadValidator(
                allowed_extensions=EVIDENCE_EXTENSIONS | {".doc", ".docx"}, max_size_mb=DEFAULT_MAX_UPLOAD_SIZE_MB
            )
        ],
    )
    corrected_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        verbose_name = pgettext_lazy(_CTX, "akademik qeyd düzəlişi")
        verbose_name_plural = pgettext_lazy(_CTX, "akademik qeyd düzəlişləri")
        indexes = [models.Index(fields=["enrollment", "-created_at"], name="reg_reccorr_enr_idx")]

    def __str__(self):
        return f"records-correction<{self.cell}:{self.enrollment_id}> {self.old_score} → {self.new_score}"


__all__ = [
    "RecordsCorrectionCell",
    "RecordsCorrectionEntry",
    "records_correction_document_path",
]
