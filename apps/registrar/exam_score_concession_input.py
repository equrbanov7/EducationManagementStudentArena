"""GÜZƏŞT dialoqunun sahələri — «Güzəşt edən şəxs», «Güzəşt səbəbi», sənəd, yükləyən (sahib 2026-12-09).

Sahib (prod skrinşotu, 2026-12-09): «Güzəşt xanasına klikləyəndə modal açılsın: güzəşt balı, güzəşt edən şəxsin
adı və soyadı, güzəşt səbəbi, sənəd (PDF və ya Word); kim yükləyib — avtomatik». Qaydalar:

* **Güzəşt edən şəxs** — «Kim daxil edib / kimin qərarı ilə» siyahısı (:func:`candidates` — İM rəhbəri / əməkdaşı,
  RİM rəhbəri) qalır; şəxs siyahıda yoxdursa ad + soyad sərbəst yazılır (ən azı iki söz, ≤ 200 simvol) və seçimdən
  üstündür. Yazılan ad siyahıdakı adla üst-üstə düşürsə ``decided_by`` FK bağlanır, əks halda yalnız ad saxlanılır.
  Siyahıda olmayan ``decided_by`` id-si saxta POST sayılır (#668 qaydası).
* **Güzəşt səbəbi** — məcburi (``ExamScoreEntry.note``).
* **Sənəd** — istəyə bağlı (2026-12-15, açar ``exam.score_change_document_required``); seçilibsə PDF, Word (``.doc`` / ``.docx``) və ya şəkil, layihənin ümumi yükləmə limiti
  (``FILE_UPLOAD_SECURITY_MAX_SIZE_MB``, defolt 25 MB); uzantı + MIME + məzmun imzası
  ``core.upload_security.validate_uploaded_file``-dədir (``.docx`` adlı PDF rədd olunur). Saxlama — mövcud
  ``exam_score_entries/<org>/`` qorunan media yolu (``core.media_policies.check_exam_score_evidence_access``).
* **Yükləyən** — :func:`uploader`: view-as altında ƏSL aktor (``request.real_user``), adı isə
  ``corrections.correction_author_name`` ilə «hədəf (əsl aktor)»; vaxt — ``created_at``.
"""

from __future__ import annotations

from django.conf import settings
from django.core.exceptions import ValidationError
from django.utils.translation import pgettext

from core.roles import ProfileRole
from core.runtime_settings_appeals import score_change_document_required
from core.upload_security import DEFAULT_MAX_UPLOAD_SIZE_MB, validate_uploaded_file

_CTX = "registrar.exam_score_entry"

#: Qərar sənədi — PDF, Word və ya şəkil (sahib 2026-12-09: «PDF / şəkil-ə Word da əlavə olunsun»).
DOCUMENT_EXTENSIONS = (".pdf", ".doc", ".docx", ".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif")
DOCUMENT_ACCEPT = ",".join(DOCUMENT_EXTENSIONS)
NAME_MAX = 200
#: «Kimin qərarı ilə» — bu rolların aktiv üzvləri (``exam_center`` köhnə ad = rəhbər).
DECIDER_ROLES = (
    ProfileRole.EXAM_CENTER_HEAD,
    ProfileRole.EXAM_CENTER_STAFF,
    ProfileRole.EXAM_CENTER,
    ProfileRole.IKT_REHBER,
)


# ── «Güzəşt edən şəxs» təklifləri (#668-dən köçürülüb) ─────────────────────


def _role_label(role_name) -> str:
    role = ProfileRole.normalize_membership_role_name(role_name)
    if role == ProfileRole.IKT_REHBER:
        return pgettext(_CTX, "RİM rəhbəri")
    if role == ProfileRole.EXAM_CENTER_STAFF:
        return pgettext(_CTX, "İmtahan Mərkəzinin əməkdaşı")
    return pgettext(_CTX, "İmtahan Mərkəzinin rəhbəri")


def _person(first, last, username) -> str:
    return f"{first or ''} {last or ''}".strip() or (username or "")


def candidates(organization, *, current_user=None) -> list:
    """``[{id, pk, name, role}]`` — qərar verə bilənlər (BİR sorğu); cari aktor siyahıda yoxdursa başa əlavə olunur."""
    result, seen = [], set()
    if organization is not None:
        from django.apps import apps as django_apps

        membership = django_apps.get_model("organizations", "Membership")
        rows = (
            membership.objects.filter(
                organization=organization,
                is_active=True,
                role__is_active=True,
                role__name__in=DECIDER_ROLES,
                user__is_active=True,
            )
            .order_by("user__last_name", "user__first_name", "user__username")
            .values_list("user_id", "user__first_name", "user__last_name", "user__username", "role__name")
        )
        for user_id, first, last, username, role in rows:
            key = str(user_id)
            if key in seen:
                continue
            seen.add(key)
            result.append({"id": key, "pk": user_id, "name": _person(first, last, username), "role": _role_label(role)})
    if current_user is not None and getattr(current_user, "pk", None) and str(current_user.pk) not in seen:
        name = current_user.get_full_name() or current_user.username
        result.insert(0, {"id": str(current_user.pk), "pk": current_user.pk, "name": name, "role": ""})
    return result


def document_max_mb() -> int:
    """Layihənin ümumi yükləmə limiti (MB) — ``FILE_UPLOAD_SECURITY_MAX_SIZE_MB``."""
    return int(getattr(settings, "FILE_UPLOAD_SECURITY_MAX_SIZE_MB", DEFAULT_MAX_UPLOAD_SIZE_MB))


def _type_message() -> str:
    return pgettext(_CTX, "Sənəd PDF, Word (.doc, .docx) və ya şəkil faylı olmalıdır.")


def clean_document(upload):
    """Qərar sənədi — PDF / Word / şəkil, ölçü və məzmun imzası yoxlanır; ``ValidationError``.

    Boşdursa ``None`` — yalnız ``exam.score_change_document_required`` yandırılıbsa rədd (sahib 2026-12-15)."""
    if not upload:
        if not score_change_document_required():
            return None
        raise ValidationError(pgettext(_CTX, "Güzəşt qərarının sənədi yüklənməlidir."))
    name = str(getattr(upload, "name", "") or "").lower()
    if not name.endswith(DOCUMENT_EXTENSIONS):
        raise ValidationError(_type_message())
    validate_uploaded_file(upload, allowed_extensions=set(DOCUMENT_EXTENSIONS), max_size_mb=document_max_mb())
    return upload


def _normalize(text) -> str:
    return " ".join(str(text or "").split())


def clean_reason(note) -> str:
    """Məcburi «Güzəşt səbəbi»."""
    reason = str(note or "").strip()
    if not reason:
        raise ValidationError(pgettext(_CTX, "Güzəştin səbəbi yazılmalıdır."))
    return reason


def clean_granter(raw_name, raw_id, options) -> dict:
    """``{"pk": user_id | None, "name": "Ad Soyad"}`` — siyahıdan seçilmiş şəxs və / və ya yazılan ad + soyad.

    Yazılan ad seçimdən üstündür (şəxs siyahıda yoxdursa); siyahıdakı adla üst-üstə düşürsə FK də bağlanır.
    """
    wanted = str(raw_id or "").strip()
    chosen = None
    if wanted:
        chosen = next((option for option in options if option["id"] == wanted), None)
        if chosen is None:
            raise ValidationError(pgettext(_CTX, "Qərarı verən şəxs siyahıdan seçilməlidir."))
    name = _normalize(raw_name)
    if not name:
        if chosen is None:
            raise ValidationError(pgettext(_CTX, "Qərarı verən şəxsi siyahıdan seçin və ya adını və soyadını yazın."))
        return {"pk": chosen["pk"], "name": chosen["name"]}
    if len(name.split()) < 2:
        raise ValidationError(pgettext(_CTX, "Güzəşt edən şəxsin adı və soyadı yazılmalıdır."))
    if len(name) > NAME_MAX:
        raise ValidationError(pgettext(_CTX, "Güzəşt edən şəxsin adı çox uzundur."))
    key = name.casefold()
    pool = [chosen] if chosen is not None else options
    match = next((option for option in pool if _normalize(option["name"]).casefold() == key), None)
    return {"pk": match["pk"] if match else None, "name": name}


def uploader(by_user, request=None):
    """Sənədi yükləyən — view-as altında ƏSL aktor, əks halda ``by_user``."""
    if request is not None and getattr(request, "is_view_as", False):
        actor = getattr(request, "real_user", None)
        if actor is not None and getattr(actor, "pk", None):
            return actor
    return by_user


__all__ = [
    "DECIDER_ROLES",
    "candidates",
    "DOCUMENT_ACCEPT",
    "DOCUMENT_EXTENSIONS",
    "clean_document",
    "clean_granter",
    "clean_reason",
    "document_max_mb",
    "uploader",
]
