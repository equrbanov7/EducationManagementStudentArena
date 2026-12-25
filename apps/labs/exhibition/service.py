"""Virtual sərgi zalı — kim nəyi görür, əlavə edir və təsdiqləyir (FAIL-CLOSED).

* Zalı ``exhibition.manage`` açarı olan yaradır: müəllim, laborant, kafedra, dekanlıq, təşkilat rolu.
* Zalı idarə edən: onu yaradan (açar hələ varsa), bölməsi öz əhatəsində olan rəhbər, təşkilat rolu / superadmin.
* Kuratorun əsəri dərhal divara çıxır; qalanlarınkı ``pending`` olur və kurator təsdiqləyənədək yalnız
  göndərən və kuratorlar görür.
* Başqa istifadəçinin adından baxış (view-as) heç vaxt yazmır.
"""

from __future__ import annotations

from datetime import date

from django.core.cache import cache
from django.db import transaction
from django.db.models import Count, Max, Q
from django.utils import timezone
from django.utils.translation import pgettext

from apps.courses.public import video_embed_for
from apps.notifications.public import create_notification
from apps.organizations.models import Membership, OrgUnit
from apps.organizations.public import (
    EMPTY_SCOPE,
    ORG_WIDE_SCOPE,
    create_audit_log,
    get_permission_scope,
    has_active_membership_permission,
)
from core.constants import AuditAction, OrgUnitType
from core.permissions import is_superadmin_user

from ..models.exhibition import SHORT_MAX, TEXT_MAX, TITLE_MAX, VIDEO_MAX, Exhibition, ExhibitionWork
from . import images

PERM = "exhibition.manage"
CTX = images.CTX
MAX_WORKS = 80
MAX_HALLS_PER_USER = 20
MAX_PENDING_PER_USER = 10
#: Əsərin redaktə olunan sahələri — status və qərar yalnız ``review_work``-dən yazılır.
WORK_FIELDS = ("title", "author", "technique", "description", "year", "width_cm", "video")
UNIT_TYPES = (
    OrgUnitType.FACULTY,
    OrgUnitType.DEANERY,
    OrgUnitType.CHAIR,
    OrgUnitType.DEPARTMENT,
    OrgUnitType.INSTITUTE,
    OrgUnitType.CENTER,
    OrgUnitType.LAB,
)
Status = ExhibitionWork.Status


class Refused(Exception):
    """Mesaj istifadəçiyə göstərilir; ``status`` HTTP kodudur."""

    def __init__(self, message: str, status: int = 400):
        super().__init__(message, status)  # hər iki arqument: pickle/copy (B042)
        self.message, self.status = message, status


def _missing() -> Refused:
    return Refused(pgettext(CTX, "Belə sərgi və ya əsər yoxdur."), 404)


def _forbidden() -> Refused:
    return Refused(pgettext(CTX, "Bu zalı idarə etmək icazəniz yoxdur."), 403)


# ── icazə ────────────────────────────────────────────────────────────────
class Viewer:
    """Bir sorğunun iştirakçısı: icazələr bir dəfə hesablanır."""

    def __init__(self, user, organization, request=None):
        self.user, self.organization, self.request = user, organization, request
        self.read_only = bool(getattr(request, "is_view_as", False))
        self.holds_key, self.scope = False, EMPTY_SCOPE
        if organization is None or self.read_only:
            return
        if is_superadmin_user(user):
            self.holds_key, self.scope = True, ORG_WIDE_SCOPE
            return
        self.scope = get_permission_scope(user, organization, PERM, request=request)
        self.holds_key = self.scope.has_structure_access or has_active_membership_permission(user, organization, PERM)

    def _covers(self, unit) -> bool:
        if self.scope.is_org_wide:
            return True
        if not self.scope.is_unit_scoped or unit is None or self.scope.excludes_unit(unit.pk):
            return False
        if str(unit.pk) in {str(pk) for pk in self.scope.unit_ids}:
            return True
        return any((unit.path or "").startswith(f"{path}/") for path in self.scope.unit_paths)

    def manages(self, hall: Exhibition) -> bool:
        if not self.holds_key or hall.organization_id != self.organization.pk:
            return False
        return hall.created_by_id == self.user.pk or self._covers(hall.unit)

    def unit_options(self):
        """Zalın bağlana biləcəyi bölmələr: rəhbər — öz alt-ağacı, müəllim — öz kafedrası."""
        if not self.holds_key:
            return OrgUnit.objects.none()
        rows = OrgUnit.objects.filter(organization=self.organization, is_active=True, unit_type__in=UNIT_TYPES)
        if self.scope.has_structure_access:
            return rows.filter(self.scope.unit_subtree_q()).order_by("name")
        own = Membership.objects.filter(
            user=self.user, organization=self.organization, is_active=True, scope_unit__isnull=False
        ).values("scope_unit")
        return rows.filter(pk__in=own).order_by("name")


# ── oxu ──────────────────────────────────────────────────────────────────
def _halls(viewer: Viewer):
    if viewer.organization is None:
        return Exhibition.objects.none()
    return Exhibition.objects.filter(organization=viewer.organization, is_archived=False).select_related(
        "unit", "created_by"
    )


def get_hall(viewer: Viewer, pk, *, manage: bool = False) -> Exhibition:
    hall = _halls(viewer).filter(pk=pk).first()
    if hall is None:
        raise _missing()
    managed = viewer.manages(hall)
    if manage and not managed:
        raise _forbidden() if hall.is_open else _missing()
    if not (hall.is_open or managed):
        raise _missing()
    return hall


def get_work(viewer: Viewer, pk) -> tuple[ExhibitionWork, bool]:
    """``(əsər, idarə edirmi)`` — görmək icazəsi olmayana 404."""
    if viewer.organization is None:
        raise _missing()
    work = (
        ExhibitionWork.objects.filter(organization=viewer.organization, pk=pk, exhibition__is_archived=False)
        .select_related("exhibition__unit", "submitted_by")
        .first()
    )
    if work is None:
        raise _missing()
    managed = viewer.manages(work.exhibition)
    own = work.submitted_by_id == viewer.user.pk
    if not (managed or (work.exhibition.is_open and (own or work.status == Status.APPROVED))):
        raise _missing()
    return work, managed


def hall_data(viewer: Viewer, hall: Exhibition) -> dict:
    return {
        "id": str(hall.pk),
        "title": hall.title,
        "description": hall.description,
        "theme": hall.theme,
        "unit": str(hall.unit_id or ""),
        "unit_name": hall.unit.name if hall.unit else "",
        "curator": (hall.created_by.get_full_name() or "") if hall.created_by else "",
        "is_open": hall.is_open,
        "accepts_works": hall.accepts_works,
        "can_manage": viewer.manages(hall),
        "works": getattr(hall, "approved_count", None),
        "pending": getattr(hall, "pending_count", None) if viewer.manages(hall) else None,
    }


def work_data(viewer: Viewer, work: ExhibitionWork, managed: bool) -> dict:
    own = work.submitted_by_id == viewer.user.pk
    embed = video_embed_for(work.video) if work.video else None
    return {
        "id": str(work.pk),
        "title": work.title,
        "author": work.author,
        "technique": work.technique,
        "year": work.year,
        "description": work.description,
        "width_cm": work.width_cm,
        "video": work.video,
        "embed": embed.embed_url if embed else "",
        "ratio": round(work.image_height / max(1, work.image_width), 4),
        "status": work.status,
        "own": own,
        "review_note": work.review_note if own or managed else "",
        "submitted_by": (work.submitted_by.get_full_name() or "") if managed and work.submitted_by else "",
    }


def list_halls(viewer: Viewer) -> dict:
    rows = _halls(viewer).annotate(
        approved_count=Count("works", filter=Q(works__status=Status.APPROVED)),
        pending_count=Count("works", filter=Q(works__status=Status.PENDING)),
    )
    halls = [hall_data(viewer, hall) for hall in rows if hall.is_open or viewer.manages(hall)]
    units = [{"id": str(pk), "name": name} for pk, name in viewer.unit_options().values_list("pk", "name")[:300]]
    me = viewer.user.get_full_name() or ""
    return {"halls": halls, "can_create": viewer.holds_key, "units": units, "me": me}


def open_hall(viewer: Viewer, pk) -> dict:
    hall = get_hall(viewer, pk)
    managed = viewer.manages(hall)
    works = hall.works.select_related("submitted_by")
    if not managed:
        works = works.filter(Q(status=Status.APPROVED) | Q(submitted_by=viewer.user))
    return {
        "hall": hall_data(viewer, hall),
        "works": [work_data(viewer, work, managed) for work in works],
        "can_submit": viewer.organization is not None and not viewer.read_only and (managed or hall.accepts_works),
    }


# ── yazı: zal ────────────────────────────────────────────────────────────
def _text(value, limit: int, *, lines: bool = False) -> str:
    text = str(value or "").replace("\x00", "")
    text = "\n".join(" ".join(line.split()) for line in text.splitlines()).strip() if lines else " ".join(text.split())
    return text[:limit]


def _audit(viewer, action, obj, **values):
    create_audit_log(
        viewer.user,
        viewer.organization,
        action,
        resource_type=type(obj).__name__,
        resource_id=str(obj.pk),
        resource_repr=str(obj)[:200],
        new_values=values or None,
        request=viewer.request,
    )


def _apply_hall(viewer: Viewer, hall: Exhibition, data: dict) -> None:
    if "title" in data:
        hall.title = _text(data["title"], TITLE_MAX)
    if not hall.title:
        raise Refused(pgettext(CTX, "Sərginin adını yazın."))
    if "description" in data:
        hall.description = _text(data["description"], TEXT_MAX, lines=True)
    if "theme" in data:
        if data["theme"] not in Exhibition.Theme.values:
            raise Refused(pgettext(CTX, "Belə zal görünüşü yoxdur."))
        hall.theme = data["theme"]
    for flag in ("is_open", "accepts_works"):
        if flag in data:
            setattr(hall, flag, data[flag] is True)
    if "unit" in data and str(data["unit"] or "") != str(hall.unit_id or ""):
        wanted = str(data["unit"] or "")
        unit = next((row for row in viewer.unit_options() if str(row.pk) == wanted), None) if wanted else None
        if wanted and unit is None:
            raise Refused(pgettext(CTX, "Bu bölmə sizin əhatənizdə deyil."), 403)
        hall.unit = unit


def create_hall(viewer: Viewer, data: dict) -> Exhibition:
    if viewer.organization is None or not viewer.holds_key:
        raise Refused(pgettext(CTX, "Sərgi zalı yaratmaq icazəniz yoxdur."), 403)
    if _halls(viewer).filter(created_by=viewer.user).count() >= MAX_HALLS_PER_USER:
        raise Refused(pgettext(CTX, "Çox zal yaratmısınız. Əvvəl lazım olmayanı arxivləyin."))
    hall = Exhibition(organization=viewer.organization, created_by=viewer.user)
    _apply_hall(viewer, hall, data)
    hall.save()
    _audit(viewer, AuditAction.CREATE, hall, title=hall.title, is_open=hall.is_open)
    return hall


def update_hall(viewer: Viewer, pk, data: dict) -> Exhibition:
    hall = get_hall(viewer, pk, manage=True)
    _apply_hall(viewer, hall, data)
    hall.save()
    _audit(viewer, AuditAction.UPDATE, hall, title=hall.title, is_open=hall.is_open)
    return hall


def archive_hall(viewer: Viewer, pk) -> None:
    hall = get_hall(viewer, pk, manage=True)
    hall.is_archived, hall.is_open = True, False
    hall.save(update_fields=["is_archived", "is_open", "updated_at"])
    _audit(viewer, AuditAction.UPDATE, hall, is_archived=True)


# ── yazı: əsər ───────────────────────────────────────────────────────────
def _number(value, low: int, high: int, message: str) -> int | None:
    if value in (None, ""):
        return None
    try:
        number = int(str(value).strip())
    except ValueError:
        raise Refused(message) from None
    if not low <= number <= high:
        raise Refused(message)
    return number


def _apply_work(work: ExhibitionWork, data) -> None:
    for name, limit in (("title", TITLE_MAX), ("author", SHORT_MAX), ("technique", SHORT_MAX)):
        if name in data:
            setattr(work, name, _text(data[name], limit))
    if "description" in data:
        work.description = _text(data["description"], TEXT_MAX, lines=True)
    if "year" in data:
        work.year = _number(data["year"], 1000, date.today().year + 1, pgettext(CTX, "İli düzgün yazın."))
    if "width_cm" in data:
        message = pgettext(CTX, "Əsərin eni 10–400 sm arasında olmalıdır.")
        work.width_cm = _number(data["width_cm"], 10, 400, message) or 90
    if "video" in data:
        work.video = _text(data["video"], VIDEO_MAX)
        if work.video and video_embed_for(work.video) is None:
            raise Refused(pgettext(CTX, "Video üçün YouTube və ya Vimeo keçidi yazın."))
    if not work.title:
        raise Refused(pgettext(CTX, "Əsərin adını yazın."))
    if not work.author:
        raise Refused(pgettext(CTX, "Müəllifin adını yazın."))


def _notify(viewer, recipient, title: str, message: str) -> None:
    if recipient is None or recipient.pk == viewer.user.pk:
        return
    create_notification(
        recipient=recipient,
        title=title,
        message=message,
        link="/accounts/profile/lab/?room=design&open=design_gallery",
        organization=viewer.organization,
    )


def _check_room(viewer: Viewer, hall: Exhibition, managed: bool) -> None:
    """Yer həddi. Kurator üçün yalnız divardakılar sayılır — gözləyən əsərlər onun yolunu bağlamasın."""
    taken = hall.works.filter(status=Status.APPROVED) if managed else hall.works.exclude(status=Status.REJECTED)
    if taken.count() >= MAX_WORKS:
        raise Refused(pgettext(CTX, "Zalda yer yoxdur: bir zala ən çox 80 əsər yerləşir."))
    if managed:
        return
    waiting = ExhibitionWork.objects.filter(
        organization=viewer.organization, submitted_by=viewer.user, status=Status.PENDING
    ).count()
    if waiting >= MAX_PENDING_PER_USER:
        raise Refused(pgettext(CTX, "Yoxlanılmamış əsəriniz çoxdur. Əvvəlkilərin cavabını gözləyin."))


def add_work(viewer: Viewer, hall_pk, data, upload) -> ExhibitionWork:
    hall = get_hall(viewer, hall_pk)
    managed = viewer.manages(hall)
    if viewer.read_only or not (managed or hall.accepts_works):
        raise Refused(pgettext(CTX, "Bu zal hazırda əsər qəbul etmir."), 403)
    work = ExhibitionWork(organization=viewer.organization, exhibition=hall, submitted_by=viewer.user)
    _apply_work(work, data)
    _check_room(viewer, hall, managed)  # şəkil açılmazdan əvvəl; kilid altında təkrar yoxlanır
    try:
        full, thumb, work.image_width, work.image_height = images.encode(upload)
    except images.ImageRefused as exc:
        raise Refused(str(exc), 429 if isinstance(exc, images.ImageBusy) else 400) from exc
    with transaction.atomic():
        Exhibition.objects.select_for_update().get(pk=hall.pk)  # say həddi paralel yükləmədə aşılmasın
        _check_room(viewer, hall, managed)
        if managed:
            work.status, work.reviewed_by, work.reviewed_at = Status.APPROVED, viewer.user, timezone.now()
        work.position = (hall.works.aggregate(top=Max("position"))["top"] or 0) + 1
        work.image.save("work.jpg", full, save=False)
        work.thumb.save("thumb.jpg", thumb, save=False)
        work.save()
        # Kurator hər əsər üçün yox, növbə boş ikən gələn ilk əsər üçün bildiriş alır — zal üzrə saatda bir dəfə.
        first = not managed and hall.works.filter(status=Status.PENDING).count() == 1
        if first and cache.add(f"labs:exhibition:notice:{hall.pk}", 1, 3600):
            _notify(
                viewer,
                hall.created_by,
                pgettext(CTX, "Sərgiyə yeni əsər göndərildi"),
                f"{hall.title}: {work.title}",
            )
    return work


def update_work(viewer: Viewer, pk, data: dict) -> tuple[ExhibitionWork, bool]:
    work, managed = get_work(viewer, pk)
    own_pending = work.submitted_by_id == viewer.user.pk and work.status == Status.PENDING
    if viewer.read_only or not (managed or own_pending):
        raise _forbidden()
    with transaction.atomic():
        # Bu arada kurator qərar verə bilər: status kilid altında yenidən oxunur və buradan heç vaxt yazılmır.
        fresh = ExhibitionWork.objects.select_for_update().get(pk=work.pk)
        if not managed and fresh.status != Status.PENDING:
            raise _forbidden()
        fresh.exhibition = work.exhibition
        _apply_work(fresh, data)
        fresh.save(update_fields=[*WORK_FIELDS, "updated_at"])
    return fresh, managed


def review_work(viewer: Viewer, pk, status: str, note: str = "") -> ExhibitionWork:
    work, managed = get_work(viewer, pk)
    if not managed:
        raise _forbidden()
    if status not in (Status.APPROVED, Status.REJECTED):
        raise Refused(pgettext(CTX, "Qərarı seçin."))
    changed = work.status != status
    if changed and status == Status.APPROVED:
        _check_room(viewer, work.exhibition, managed)
    work.status, work.review_note = status, _text(note, 300)
    work.reviewed_by, work.reviewed_at = viewer.user, timezone.now()
    work.save(update_fields=["status", "review_note", "reviewed_by", "reviewed_at", "updated_at"])
    if changed:
        _audit(viewer, AuditAction.UPDATE, work, status=status)
        approved = status == Status.APPROVED
        title = pgettext(CTX, "Əsəriniz sərgidədir") if approved else pgettext(CTX, "Əsəriniz sərgiyə qəbul olunmadı")
        _notify(viewer, work.submitted_by, title, " — ".join(filter(None, [work.title, work.review_note])))
    return work


def move_work(viewer: Viewer, pk, step: int) -> None:
    """Əsəri divarda bir yer irəli / geri aparır."""
    work, managed = get_work(viewer, pk)
    if not managed:
        raise _forbidden()
    with transaction.atomic():
        rows = list(work.exhibition.works.select_for_update().order_by("position", "created_at"))
        at = next(index for index, row in enumerate(rows) if row.pk == work.pk)
        to = min(len(rows) - 1, max(0, at + (1 if step > 0 else -1)))
        rows.insert(to, rows.pop(at))
        for index, row in enumerate(rows, start=1):
            row.position = index
        ExhibitionWork.objects.bulk_update(rows, ["position"])


def delete_work(viewer: Viewer, pk) -> None:
    work, managed = get_work(viewer, pk)
    own_waiting = work.submitted_by_id == viewer.user.pk and work.status != Status.APPROVED
    if viewer.read_only or not (managed or own_waiting):
        raise _forbidden()
    with transaction.atomic():
        _audit(viewer, AuditAction.DELETE, work, exhibition=str(work.exhibition_id))
        images.delete_on_commit(work.image, work.thumb)
        work.delete()
