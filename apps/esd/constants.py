"""ESD sabitləri — statuslar, marşrut əməlləri, hadisə növləri, icazə açarları və limitlər."""

from __future__ import annotations

from django.db import models
from django.utils.translation import pgettext_lazy

PERM_CREATE = "esd.create"
PERM_REGISTER = "esd.register"
PERM_VIEW_ALL = "esd.view_all"
PERM_VIEW_CONFIDENTIAL = "esd.view_confidential"
PERM_MANAGE = "esd.manage"
ALL_PERMISSIONS = (PERM_CREATE, PERM_REGISTER, PERM_VIEW_ALL, PERM_VIEW_CONFIDENTIAL, PERM_MANAGE)

MAX_MAIN_FILE_MB = 25
MAX_ATTACHMENT_MB = 25
MAX_ATTACHMENTS_PER_VERSION = 20
MAX_ROUTE_STEPS = 30
MIN_SUBJECT_LENGTH = 3
MAX_SUBJECT_LENGTH = 255
MAX_SUMMARY_LENGTH = 2000
MIN_REASON_LENGTH = 5
MAX_COMMENT_LENGTH = 2000
MIN_IDEMPOTENCY_KEY = 8
MAX_IDEMPOTENCY_KEY = 80
PAGE_SIZE = 25

PDF_MAGIC = b"%PDF-"
MAIN_FILE_EXTENSIONS = frozenset({".pdf", ".doc", ".docx"})
ATTACHMENT_EXTENSIONS = frozenset(
    {
        ".pdf",
        ".doc",
        ".docx",
        ".xls",
        ".xlsx",
        ".ppt",
        ".pptx",
        ".jpg",
        ".jpeg",
        ".png",
        ".webp",
        ".txt",
        ".csv",
        ".zip",
    }
)

#: Reyestr nömrəsinin prefiksi — nömrədə işləndiyi üçün yalnız latın böyük hərfi və rəqəm.
NUMBER_PREFIX_REGEX = r"^[A-Z0-9]{1,10}$"
SHA256_REGEX = r"^[0-9a-f]{64}$"


class Direction(models.TextChoices):
    INTERNAL = "internal", pgettext_lazy("esd.direction", "Daxili")
    INCOMING = "incoming", pgettext_lazy("esd.direction", "Daxil olan")
    OUTGOING = "outgoing", pgettext_lazy("esd.direction", "Çıxan")


class Confidentiality(models.TextChoices):
    NORMAL = "normal", pgettext_lazy("esd.confidentiality", "Adi")
    OFFICIAL = "official", pgettext_lazy("esd.confidentiality", "Xidməti istifadə üçün")
    CONFIDENTIAL = "confidential", pgettext_lazy("esd.confidentiality", "Məxfi")


class DocumentStatus(models.TextChoices):
    DRAFT = "draft", pgettext_lazy("esd.status", "Qaralama")
    IN_ROUTE = "in_route", pgettext_lazy("esd.status", "Marşrutdadır")
    SIGNED = "signed", pgettext_lazy("esd.status", "İmzalanıb")
    REGISTERED = "registered", pgettext_lazy("esd.status", "Qeydiyyata alınıb")
    IN_EXECUTION = "in_execution", pgettext_lazy("esd.status", "İcradadır")
    CLOSED = "closed", pgettext_lazy("esd.status", "Bağlanıb")
    RETURNED = "returned", pgettext_lazy("esd.status", "Düzəlişə qaytarılıb")
    REJECTED = "rejected", pgettext_lazy("esd.status", "Rədd edilib")
    CANCELLED = "cancelled", pgettext_lazy("esd.status", "Ləğv edilib")


#: Müəllifin yazdığı rekvizitlər: göndəriləndə versiyaya köçürülür, sonra dəyişmir.
CONTENT_FIELDS = (
    "subject",
    "summary",
    "confidentiality",
    "correspondent",
    "external_number",
    "external_date",
    "due_date",
)

#: Müəllifin məzmunu dəyişə bildiyi statuslar.
EDITABLE_STATUSES = frozenset({DocumentStatus.DRAFT.value, DocumentStatus.RETURNED.value})

#: Göndərilmiş və hələ bitməmiş sənəd — açıq addımın icraçısı dəyişdirilə bilər.
RUNNING_STATUSES = frozenset(
    {
        DocumentStatus.IN_ROUTE.value,
        DocumentStatus.SIGNED.value,
        DocumentStatus.REGISTERED.value,
        DocumentStatus.IN_EXECUTION.value,
    }
)

#: Daha heç bir əməl gözlənilməyən statuslar.
FINAL_STATUSES = frozenset({DocumentStatus.CLOSED.value, DocumentStatus.REJECTED.value, DocumentStatus.CANCELLED.value})


class StepAction(models.TextChoices):
    APPROVE = "approve", pgettext_lazy("esd.step.action", "Razılaşdırma")
    SIGN = "sign", pgettext_lazy("esd.step.action", "İmza")
    REGISTER = "register", pgettext_lazy("esd.step.action", "Qeydiyyat")
    ACKNOWLEDGE = "acknowledge", pgettext_lazy("esd.step.action", "Tanışlıq")
    EXECUTE = "execute", pgettext_lazy("esd.step.action", "İcra")


class StepStatus(models.TextChoices):
    PENDING = "pending", pgettext_lazy("esd.step.status", "Gözləyir")
    ACTIVE = "active", pgettext_lazy("esd.step.status", "Növbədədir")
    DONE = "done", pgettext_lazy("esd.step.status", "Tamamlanıb")
    RETURNED = "returned", pgettext_lazy("esd.step.status", "Qaytarılıb")
    REJECTED = "rejected", pgettext_lazy("esd.step.status", "Rədd edilib")
    SKIPPED = "skipped", pgettext_lazy("esd.step.status", "Keçilib")


class EventKind(models.TextChoices):
    CREATED = "created", pgettext_lazy("esd.event", "Qaralama yaradıldı")
    UPDATED = "updated", pgettext_lazy("esd.event", "Rekvizitlər dəyişdirildi")
    VERSION_ADDED = "version_added", pgettext_lazy("esd.event", "Yeni versiya əlavə olundu")
    ATTACHMENT_ADDED = "attachment_added", pgettext_lazy("esd.event", "Qoşma əlavə olundu")
    ATTACHMENT_REMOVED = "attachment_removed", pgettext_lazy("esd.event", "Qoşma çıxarıldı")
    ROUTE_SET = "route_set", pgettext_lazy("esd.event", "Marşrut quruldu")
    SUBMITTED = "submitted", pgettext_lazy("esd.event", "Marşruta göndərildi")
    RESUBMITTED = "resubmitted", pgettext_lazy("esd.event", "Düzəlişdən sonra yenidən göndərildi")
    STEP_ACTIVATED = "step_activated", pgettext_lazy("esd.event", "Addım növbəyə alındı")
    STEP_REASSIGNED = "step_reassigned", pgettext_lazy("esd.event", "Addım başqa şəxsə keçirildi")
    APPROVED = "approved", pgettext_lazy("esd.event", "Razılaşdırıldı")
    SIGNED = "signed", pgettext_lazy("esd.event", "İmzalandı")
    ACKNOWLEDGED = "acknowledged", pgettext_lazy("esd.event", "Tanış olundu")
    EXECUTED = "executed", pgettext_lazy("esd.event", "İcra olundu")
    RETURNED = "returned", pgettext_lazy("esd.event", "Düzəlişə qaytarıldı")
    REJECTED = "rejected", pgettext_lazy("esd.event", "Rədd edildi")
    REGISTERED = "registered", pgettext_lazy("esd.event", "Qeydiyyata alındı")
    CANCELLED = "cancelled", pgettext_lazy("esd.event", "Ləğv edildi")
    CLOSED = "closed", pgettext_lazy("esd.event", "Bağlandı")
    SEALED = "sealed", pgettext_lazy("esd.event", "Universitetin möhürü vuruldu")


class CopyKind(models.TextChoices):
    SIGNATURE = "signature", pgettext_lazy("esd.copy", "Şəxsi elektron imza")
    SEAL = "seal", pgettext_lazy("esd.copy", "Universitetin möhürü")


class SignatureMethod(models.TextChoices):
    """İmza addımı necə tamamlanıb. Hesab təsdiqi elektron imza DEYİL və belə adlandırılmır."""

    PERSONAL = "personal", pgettext_lazy("esd.signature", "Şəxsi elektron imza")
    ACCOUNT = "account", pgettext_lazy("esd.signature", "Hesab təsdiqi ilə imza")


#: Şəxsi imzanın istinadı (``digital_signatures``) belə başlayır; hesab təsdiqində istinad boşdur.
PERSONAL_REFERENCE_PREFIX = "esign:"


#: Müəllifin hazırlıq hadisələri — sənəd (yenidən) göndərilənə qədər yalnız ona görünür.
DRAFTING_EVENTS = frozenset(
    {
        EventKind.CREATED.value,
        EventKind.UPDATED.value,
        EventKind.VERSION_ADDED.value,
        EventKind.ATTACHMENT_ADDED.value,
        EventKind.ATTACHMENT_REMOVED.value,
        EventKind.ROUTE_SET.value,
    }
)
SUBMISSION_EVENTS = frozenset({EventKind.SUBMITTED.value, EventKind.RESUBMITTED.value})

#: Uğurlu qərar → tarixçə hadisəsi.
DONE_EVENT = {
    StepAction.APPROVE.value: EventKind.APPROVED.value,
    StepAction.SIGN.value: EventKind.SIGNED.value,
    StepAction.REGISTER.value: EventKind.REGISTERED.value,
    StepAction.ACKNOWLEDGE.value: EventKind.ACKNOWLEDGED.value,
    StepAction.EXECUTE.value: EventKind.EXECUTED.value,
}
