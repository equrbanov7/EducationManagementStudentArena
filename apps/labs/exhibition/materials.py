"""Laboratoriya və sərgi materialları — müəllim yükləyir, kafedra müdiri / dekan / RİM təsdiqləyir (FAIL-CLOSED).

* Yükləyən: ``exhibition.manage`` açarı olan (müəllim, laborant, kafedra, dekanlıq, təşkilat rolu).
* Təsdiqə qədər materialı yalnız göndərən və onun bölməsini təsdiqləyən görür. Təsdiqlənmiş material dəyişəndə
  yenidən təsdiqə düşür. Təsdiqləyənin öz əhatəsində yüklədiyi dərhal açılır.
* Şəkil yenidən kodlanır; sənəd imza ilə yoxlanır və yalnız endirmə kimi verilir (``core.upload_security``).
"""

from __future__ import annotations

import os
import re
from urllib.parse import urlsplit

from django.core.cache import cache
from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone
from django.utils.translation import pgettext

from apps.courses.public import video_embed_for
from core.constants import AuditAction
from core.upload_security import validate_uploaded_file

from ..models.exhibition import VIDEO_MAX, ExhibitionWork
from ..models.material import BODY_MAX, NAME_MAX, ROLE_MAX, SOURCE_MAX, YEARS_MAX, LabMaterial
from ..models.science_room import SCIENCE_EXPERIMENTS
from . import images, service
from .service import CTX, Refused, Viewer

Kind, Status = LabMaterial.Kind, LabMaterial.Status
HALLS = (
    "history",
    "it",
    "heroes",
    "ai",
    "sculpture",
    "painting",
    "space",
    "illusions",
    "wonders",
    "architecture",
    "instruments",
    "nature",
    "ancient",
    "inventions",
    "cultures",
    "carpet",
)
FILE_TYPES = {
    ".pdf": "application/pdf",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
}
FILE_MAX_MB = 25
MAX_PER_PLACE = 60
MAX_PENDING_PER_USER = 30
QUEUE_LIMIT = 200
LINK = "/accounts/profile/lab/?materials=1"
_EXHIBIT = re.compile(rf"^exhibit:(?:{'|'.join(HALLS)})-[a-z0-9-]{{1,40}}$")


def _missing() -> Refused:
    return Refused(pgettext(CTX, "Belə material yoxdur."), 404)


def _can_add(viewer: Viewer) -> bool:
    return viewer.organization is not None and viewer.holds_key and not viewer.read_only


def check_place(viewer: Viewer, value, *, write: bool = False) -> str:
    """Tanınan yer açarı; ``work:`` üçün əsəri görmək (yazıda — idarə etmək) lazımdır."""
    place = str(value or "")
    kind, _, key = place.partition(":")
    if kind == "lab" and key in SCIENCE_EXPERIMENTS:
        return place
    if (kind == "hall" and key in HALLS) or _EXHIBIT.match(place):
        return place
    if kind == "work" and service.is_uuid(key):
        _work, managed = service.get_work(viewer, key)
        if managed or not write:
            return f"work:{_work.pk}"
        raise Refused(pgettext(CTX, "Bu əsərə material əlavə etmək icazəniz yoxdur."), 403)
    raise Refused(pgettext(CTX, "Materialın yerini seçin."))


# ── oxu ──────────────────────────────────────────────────────────────────
def _rows(viewer: Viewer):
    if viewer.organization is None:
        return LabMaterial.objects.none()
    return LabMaterial.objects.filter(organization=viewer.organization).select_related("unit", "submitted_by")


def _approvable(viewer: Viewer) -> Q | None:
    """Təsdiqləyənin əhatəsindəki materiallar; əhatə yoxdursa ``None``."""
    scope = viewer.approve_scope
    if scope.is_org_wide:
        return Q()
    if not viewer.is_approver:
        return None
    from apps.organizations.models import OrgUnit

    units = OrgUnit.objects.filter(organization=viewer.organization).filter(scope.unit_subtree_q())
    return Q(unit__in=units.values("pk"))


def _visible(viewer: Viewer):
    allowed = Q(status=Status.APPROVED) | Q(submitted_by=viewer.user)
    scope = _approvable(viewer)
    if scope is not None:
        allowed |= Q(status=Status.PENDING) & scope
    return _rows(viewer).filter(allowed)


def _approves(viewer: Viewer, row: LabMaterial) -> bool:
    return not viewer.read_only and viewer.is_approver and viewer.approves_unit(row.unit)


def material_data(viewer: Viewer, row: LabMaterial) -> dict:
    own = row.submitted_by_id == viewer.user.pk
    approver = _approves(viewer, row)
    embed = video_embed_for(row.url) if row.kind == Kind.VIDEO else None
    return {
        "id": str(row.pk),
        "place": row.place,
        "kind": row.kind,
        "title": row.title,
        "body": row.body,
        "source": row.source,
        "url": row.url,
        "embed": embed.embed_url if embed else "",
        "file_name": row.file_name,
        "file_size": row.file_size,
        "ratio": round(row.image_height / max(1, row.image_width), 4),
        "is_main": row.is_main,
        "years": row.years,
        "role": row.role,
        "after": row.after,
        "status": row.status,
        "own": own,
        "can_approve": approver,
        "can_edit": not viewer.read_only and (own or approver),
        "review_note": row.review_note if own or approver else "",
        "submitted_by": (row.submitted_by.get_full_name() or "") if (own or approver) and row.submitted_by else "",
        "unit_name": row.unit.name if (own or approver) and row.unit else "",
        "version": int(row.updated_at.timestamp()),  # şəkil dəyişəndə brauzer köhnə nüsxəni göstərməsin
        "created": row.created_at.date().isoformat() if own or approver else "",
    }


def _answer(viewer: Viewer, rows) -> dict:
    return {"materials": [material_data(viewer, row) for row in rows], "can_add": _can_add(viewer)}


def list_place(viewer: Viewer, value) -> dict:
    place = check_place(viewer, value)
    data = _answer(viewer, _visible(viewer).filter(place=place)[: MAX_PER_PLACE * 2])
    if place.startswith("work:"):
        data["can_add"] = data["can_add"] and service.get_work(viewer, place[5:])[1]
    return data


def list_hall(viewer: Viewer, key: str) -> dict:
    """Hazır zalın bütün materialları: zalın özü və lövhələri."""
    if key not in HALLS:
        raise Refused(pgettext(CTX, "Materialın yerini seçin."))
    rows = _visible(viewer).filter(Q(place=f"hall:{key}") | Q(place__startswith=f"exhibit:{key}-"))
    data = _answer(viewer, rows[: MAX_PER_PLACE * 5])
    # Formanın düyməsi: «Divara as», yoxsa «Təsdiqə göndər» — son qərar yenə yazı anında verilir.
    home = service.home_unit(viewer.user, viewer.organization) if data["can_add"] else None
    return {**data, "is_approver": data["can_add"] and viewer.is_approver and viewer.approves_unit(home)}


def list_mine(viewer: Viewer) -> dict:
    return _answer(viewer, _rows(viewer).filter(submitted_by=viewer.user).order_by("-created_at")[:QUEUE_LIMIT])


def _queue(viewer: Viewer):
    scope = None if viewer.read_only else _approvable(viewer)
    rows = _rows(viewer)
    return rows.none() if scope is None else rows.filter(scope, status=Status.PENDING)


def _waiting_halls(viewer: Viewer) -> list[dict]:
    """Təsdiq gözləyən sərgi zalları və əsər sayı — eyni növbədə göstərilir."""
    if not viewer.is_approver:
        return []
    halls = service.list_halls(viewer)["halls"]
    return [
        {key: hall[key] for key in ("id", "title", "curator", "unit_name", "is_approved", "pending")}
        for hall in halls
        if hall["can_approve"] and ((hall["is_open"] and not hall["is_approved"]) or hall["pending"])
    ]


def list_queue(viewer: Viewer) -> dict:
    data = _answer(viewer, _queue(viewer)[:QUEUE_LIMIT])
    return {**data, "halls": _waiting_halls(viewer), "is_approver": viewer.is_approver}


def summary(viewer: Viewer) -> dict:
    """Otağın açılışı üçün yüngül məlumat: hansı təcrübədə neçə material var və neçəsi növbədədir."""
    counts = _visible(viewer).filter(place__startswith="lab:").values("place").annotate(total=Count("pk")).order_by()
    waiting = _queue(viewer).count() + len(_waiting_halls(viewer)) if viewer.is_approver else 0
    return {
        "counts": {row["place"][4:]: row["total"] for row in counts},
        "can_add": _can_add(viewer),
        "is_approver": viewer.is_approver,
        "waiting": waiting,
    }


def get_material(viewer: Viewer, pk) -> LabMaterial:
    row = _visible(viewer).filter(pk=pk).first()
    if row is None:
        raise _missing()
    if row.place.startswith("work:"):
        service.get_work(viewer, row.place[5:])  # əsər bağlıdırsa, materialı da görünmür
    return row


# ── yazı ─────────────────────────────────────────────────────────────────
def _link(value) -> str:
    url = str(value or "").strip()
    try:
        parts = urlsplit(url)
        valid = parts.scheme == "https" and "." in (parts.hostname or "") and not (parts.username or parts.password)
    except ValueError:
        valid = False
    if not valid or len(url) > VIDEO_MAX or re.search(r"[\s<>\"'\\]", url):
        raise Refused(pgettext(CTX, "Keçid https:// ilə başlamalıdır."))
    return url


def _apply(row: LabMaterial, data) -> None:
    if "title" in data:
        row.title = service._text(data["title"], NAME_MAX)
    if "body" in data:
        row.body = service._text(data["body"], BODY_MAX, lines=True)
    if "source" in data:
        row.source = service._text(data["source"], SOURCE_MAX)
    if "is_main" in data:
        wanted = data["is_main"] in (True, "1", "true", "on")
        row.is_main = wanted and row.kind in (Kind.IMAGE, Kind.TEXT) and row.place.startswith(("exhibit:", "hall:"))
    if row.is_main:
        _apply_plaque(row, data)
    if "url" in data and row.kind == Kind.VIDEO:
        row.url = service._text(data["url"], VIDEO_MAX)
        if video_embed_for(row.url) is None:
            raise Refused(pgettext(CTX, "Video üçün YouTube və ya Vimeo keçidi yazın."))
    if "url" in data and row.kind == Kind.LINK:
        row.url = _link(data["url"])
    if not row.title:
        raise Refused(pgettext(CTX, "Materialın adını yazın."))
    if row.kind == Kind.TEXT and not row.body:
        raise Refused(pgettext(CTX, "Mətni yazın."))


def _apply_plaque(row: LabMaterial, data) -> None:
    """Lövhənin alt yazısı və zaldakı yeri."""
    if "years" in data:
        row.years = service._text(data["years"], YEARS_MAX)
    if "role" in data:
        row.role = service._text(data["role"], ROLE_MAX)
    if "after" in data and row.place.startswith("hall:"):
        after = str(data["after"] or "")
        if after and not (_EXHIBIT.match(f"exhibit:{after}") and after.startswith(f"{row.place[5:]}-")):
            raise Refused(pgettext(CTX, "Lövhənin yerini seçin."))
        row.after = after


def _attach(row: LabMaterial, upload) -> None:
    if upload is None:
        raise Refused(pgettext(CTX, "Fayl seçin."))
    name = os.path.basename(getattr(upload, "name", "") or "")
    row.file_name, row.file_size = service._text(name, NAME_MAX), getattr(upload, "size", 0) or 0
    if row.kind == Kind.IMAGE:
        try:
            full, thumb, row.image_width, row.image_height = images.encode(upload)
        except images.ImageRefused as exc:
            raise Refused(str(exc), 429 if isinstance(exc, images.ImageBusy) else 400) from exc
        row.file_size = full.size
        row.file.save("material.jpg", full, save=False)
        row.thumb.save("thumb.jpg", thumb, save=False)
        return
    suffix = os.path.splitext(name)[1].lower()
    if suffix not in FILE_TYPES:
        raise Refused(pgettext(CTX, "Fayl PDF, DOCX, PPTX və ya XLSX olmalıdır."))
    try:
        validate_uploaded_file(upload, allowed_extensions=set(FILE_TYPES), max_size_mb=FILE_MAX_MB)
    except ValidationError as exc:
        raise Refused(" ".join(exc.messages)) from exc
    upload.seek(0)
    row.file.save(f"material{suffix}", upload, save=False)


def add_material(viewer: Viewer, data, upload=None) -> LabMaterial:
    if not _can_add(viewer):
        raise Refused(pgettext(CTX, "Material yükləmək icazəniz yoxdur."), 403)
    kind = str(data.get("kind") or "")
    if kind not in Kind.values:
        raise Refused(pgettext(CTX, "Materialın növünü seçin."))
    place = check_place(viewer, data.get("place"), write=True)
    row = LabMaterial(organization=viewer.organization, place=place, kind=kind, submitted_by=viewer.user)
    row.unit = service.home_unit(viewer.user, viewer.organization)
    _apply(row, {"title": "", "body": "", "url": "", **{key: data[key] for key in data}})
    if _rows(viewer).filter(place=place).exclude(status=Status.REJECTED).count() >= MAX_PER_PLACE:
        raise Refused(pgettext(CTX, "Bu yerdə material çoxdur. Əvvəl lazım olmayanı silin."))
    mine = _rows(viewer).filter(submitted_by=viewer.user, status=Status.PENDING).count()
    approver = _approves(viewer, row)
    if approver:
        row.status, row.reviewed_by, row.reviewed_at = Status.APPROVED, viewer.user, timezone.now()
    elif mine >= MAX_PENDING_PER_USER:
        raise Refused(pgettext(CTX, "Yoxlanılmamış materialınız çoxdur. Əvvəlkilərin cavabını gözləyin."))
    if kind in (Kind.IMAGE, Kind.FILE):
        _attach(row, upload)
    row.save()
    service._audit(viewer, AuditAction.CREATE, row, place=place, kind=kind, status=row.status)
    # Növbə boş ikən gələn ilk material üçün bir bildiriş — göndərən üzrə saatda bir dəfə.
    if not approver and mine == 0 and cache.add(f"labs:material:notice:{viewer.user.pk}", 1, 3600):
        _ask(viewer, row)
    if not approver:
        _tell_rim(viewer, row)
    return row


def _notice(viewer: Viewer, row: LabMaterial) -> tuple[str, str]:
    author = viewer.user.get_full_name() or ""
    title = pgettext(CTX, "Laboratoriya materialı təsdiq gözləyir")
    return title, " — ".join(filter(None, [author, row.title]))


def _ask(viewer: Viewer, row: LabMaterial) -> None:
    service.notify_approvers(viewer, row.unit, *_notice(viewer, row), LINK)


def _tell_rim(viewer: Viewer, row: LabMaterial) -> None:
    """Sərgi lövhəsi üçün RİM-ə bildiriş — göndərən üzrə saatda bir dəfə."""
    if row.is_main and cache.add(f"labs:plaque:notice:{viewer.user.pk}", 1, 3600):
        service.notify_rim(viewer, *_notice(viewer, row), LINK)


def update_material(viewer: Viewer, pk, data: dict, upload=None) -> LabMaterial:
    row = get_material(viewer, pk)
    approver = _approves(viewer, row)
    if viewer.read_only or not (approver or (row.submitted_by_id == viewer.user.pk and _can_add(viewer))):
        raise _missing()
    was, old = row.status, None
    # Şəkilsiz lövhəyə sonradan şəkil qoyulur və ya şəkil dəyişir; fayl (PDF, Word) əvəz olunmur.
    if upload is not None and row.kind == Kind.TEXT and row.is_main and row.place.startswith("hall:"):
        row.kind = Kind.IMAGE
    _apply(row, data)
    if upload is not None:
        if row.kind != Kind.IMAGE:
            raise Refused(pgettext(CTX, "Bu materialın şəkli yoxdur."))
        old = [(field.storage, field.name) for field in (row.file, row.thumb) if field]
        _attach(row, upload)
    if not approver:
        row.status, row.review_note = Status.PENDING, ""
    with transaction.atomic():
        row.save()
        images.delete_files_on_commit(old or [])
    service._audit(viewer, AuditAction.UPDATE, row, place=row.place, status=row.status)
    if row.status == Status.PENDING != was:
        _ask(viewer, row)
        _tell_rim(viewer, row)
    return row


def review_material(viewer: Viewer, pk, status: str, note: str = "") -> LabMaterial:
    row = get_material(viewer, pk)
    if not _approves(viewer, row):
        raise service._no_approval()
    if status not in (Status.APPROVED, Status.REJECTED):
        raise Refused(pgettext(CTX, "Qərarı seçin."))
    changed = row.status != status
    row.status, row.review_note = status, service._text(note, 300)
    row.reviewed_by, row.reviewed_at = viewer.user, timezone.now()
    row.save(update_fields=["status", "review_note", "reviewed_by", "reviewed_at", "updated_at"])
    if changed:
        service._audit(viewer, AuditAction.UPDATE, row, place=row.place, status=status)
        approved = status == Status.APPROVED
        title = pgettext(CTX, "Materialınız təsdiqləndi") if approved else pgettext(CTX, "Materialınız qəbul olunmadı")
        text = " — ".join(filter(None, [row.title, row.review_note]))
        service._notify(viewer, row.submitted_by, title, text, LINK)
    return row


def delete_material(viewer: Viewer, pk) -> None:
    row = get_material(viewer, pk)
    own = row.submitted_by_id == viewer.user.pk
    if viewer.read_only or not (own or _approves(viewer, row)):
        raise _missing()
    with transaction.atomic():
        service._audit(viewer, AuditAction.DELETE, row, place=row.place)
        images.delete_on_commit(row.file, row.thumb)
        row.delete()


def delete_for_work(work: ExhibitionWork) -> None:
    """Silinən sərgi əsərinin materialları da gedir (yer açarı FK deyil)."""
    for row in LabMaterial.objects.filter(organization_id=work.organization_id, place=f"work:{work.pk}"):
        images.delete_on_commit(row.file, row.thumb)
        row.delete()
