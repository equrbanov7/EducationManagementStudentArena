"""«Müəllimin turu» — zal yarada bilən müəllim 3–10 əsərdən gəzinti qurur, tur keçidlə açılır.

* Yaratmaq icazəsi zal yaratmaqla eynidir (``Viewer.holds_key``); turu yalnız müəllifi dəyişir və silir.
* Turu öz təşkilatının daxil olmuş istifadəçisi keçidlə açır; turların ümumi siyahısı yoxdur.
* Müəllimin turu sərgi təsdiqindən (``Viewer.approve_scope``) keçir: təsdiqə qədər yalnız müəllifi və təsdiqləyən görür,
  məzmunu dəyişsə, yenidən təsdiqə düşür. Təsdiqləyənin öz turu dərhal açıqdır.
* Hər açılışda əsərin görünməsi yenidən yoxlanır: bağlı, təsdiqsiz və ya arxivlənmiş əsər heç kimə verilmir. Müəllif
  və təsdiqləyən belə dayanacağın yalnız yerini və turdakı qeydini görür (zal başqasının ola bilər).
* Xatirə zalının lövhəsinə sual yazılmır. Cavab və qiymət toplanmır.
"""

from __future__ import annotations

import re

from django.db import transaction
from django.db.models import Count, Prefetch
from django.utils import timezone
from django.utils.translation import pgettext

from core.constants import AuditAction

from ..models.exhibition import TITLE_MAX, Exhibition, ExhibitionWork
from ..models.exhibition_social import (
    INTRO_MAX,
    NOTE_MAX,
    QUESTION_MAX,
    ExhibitionTour,
    ExhibitionTourStop,
)
from . import service
from .materials import QUEUE_LIMIT, _approvable
from .music import BUILTIN
from .service import CTX, Refused, Status, Viewer

MIN_STOPS, MAX_STOPS = 3, 10
MAX_TOURS_PER_USER = 30
_EXHIBIT = re.compile(rf"(?:{'|'.join(BUILTIN)})-[a-z0-9-]{{1,40}}")


def _missing() -> Refused:
    return Refused(pgettext(CTX, "Belə tur yoxdur və ya silinib."), 404)


def _is_public(work: ExhibitionWork) -> bool:
    hall = work.exhibition
    return work.status == Status.APPROVED and hall.is_open and hall.is_approved and not hall.is_archived


def _is_solemn(stop: ExhibitionTourStop) -> bool:
    if stop.exhibit:
        return stop.exhibit.startswith("heroes-")
    return stop.work.exhibition.theme == Exhibition.Theme.MEMORIAL


# ── oxu ──────────────────────────────────────────────────────────────────
def _tours(viewer: Viewer):
    if viewer.organization is None:
        return ExhibitionTour.objects.none()
    return ExhibitionTour.objects.filter(organization=viewer.organization)


def _is_author(viewer: Viewer, tour: ExhibitionTour) -> bool:
    return tour.created_by_id is not None and tour.created_by_id == viewer.user.pk


def _approves(viewer: Viewer, tour: ExhibitionTour) -> bool:
    return not viewer.read_only and viewer.is_approver and viewer.approves_unit(tour.unit)


def _row(tour: ExhibitionTour) -> dict:
    return {"id": str(tour.pk), "title": tour.title, "stops": tour.total, "is_approved": tour.is_approved}


def _queue(viewer: Viewer) -> list[dict]:
    """Təsdiqləyənin əhatəsindəki gözləyən turlar (öz turu «Turlarım»dadır)."""
    scope = _approvable(viewer)
    if viewer.read_only or scope is None:
        return []
    rows = _tours(viewer).filter(scope, is_approved=False).exclude(created_by=viewer.user)
    rows = rows.select_related("created_by").annotate(total=Count("stops")).order_by("created_at")
    return [
        {**_row(row), "author": (row.created_by.get_full_name() or "") if row.created_by else ""}
        for row in rows[:QUEUE_LIMIT]
    ]


def list_mine(viewer: Viewer) -> dict:
    rows = _tours(viewer).filter(created_by=viewer.user).annotate(total=Count("stops"))
    return {
        "tours": [_row(row) for row in rows[:MAX_TOURS_PER_USER]],
        "can_create": viewer.organization is not None and viewer.holds_key,
        "is_approver": viewer.organization is not None and not viewer.read_only and viewer.is_approver,
        "pending": _queue(viewer),
    }


def _stop_data(stop: ExhibitionTourStop, insider: bool) -> dict | None:
    """Dayanacaq; görünməyən əsər üçün müəllifə və təsdiqləyənə yalnız turun mətni, başqasına ``None``."""
    data = {"note": stop.note, "question": "" if _is_solemn(stop) else stop.question, "available": True}
    if stop.exhibit:
        return {**data, "hall": stop.exhibit.partition("-")[0], "work": stop.exhibit, "title": "", "hall_title": ""}
    if _is_public(stop.work):
        hall = stop.work.exhibition
        place = {"hall": str(hall.pk), "work": str(stop.work_id), "hall_title": hall.title}
        return {**data, **place, "title": stop.work.title, "solemn": _is_solemn(stop)}
    if insider:
        return {**data, "available": False, "hall": "", "work": str(stop.work_id), "title": "", "hall_title": ""}
    return None


def open_tour(viewer: Viewer, pk) -> dict:
    stops = ExhibitionTourStop.objects.select_related("work__exhibition")
    tour = (
        _tours(viewer)
        .filter(pk=pk)
        .select_related("created_by", "unit")
        .prefetch_related(Prefetch("stops", queryset=stops))
        .first()
    )
    if tour is None:
        raise _missing()
    author, approver = _is_author(viewer, tour), _approves(viewer, tour)
    if not (tour.is_approved or author or approver):
        raise Refused(pgettext(CTX, "Tur hələ təsdiqlənməyib."), 403)
    rows = [_stop_data(stop, author or approver) for stop in tour.stops.all()]
    return {
        "id": str(tour.pk),
        "title": tour.title,
        "intro": tour.intro,
        "author": (tour.created_by.get_full_name() or "") if tour.created_by else "",
        "can_edit": author and viewer.holds_key,
        "can_delete": author and not viewer.read_only,
        "is_approved": tour.is_approved,
        "can_approve": approver and not tour.is_approved,
        "version": tour.updated_at.isoformat(),
        "stops": [row for row in rows if row is not None],
    }


# ── yazı ─────────────────────────────────────────────────────────────────
def _clean_stops(viewer: Viewer, value, kept: set[str]) -> list[dict]:
    """Yoxlanmış dayanacaqlar; ``kept`` — turda əvvəldən olan əsərlər (sonradan bağlansa da redaktəni saxlamasın)."""
    items = value if isinstance(value, list) else []
    if not MIN_STOPS <= len(items) <= MAX_STOPS or not all(isinstance(item, dict) for item in items):
        raise Refused(pgettext(CTX, "Tura 3–10 əsər seçin."))
    keys = [str(item.get("work") or "").lower() for item in items]
    if len(set(keys)) != len(keys):
        raise Refused(pgettext(CTX, "Bir əsər turda iki dəfə ola bilməz."))
    wanted = [key for key in keys if service.is_uuid(key)]
    found = ExhibitionWork.objects.filter(organization=viewer.organization, pk__in=wanted).select_related("exhibition")
    works = {str(work.pk): work for work in found if _is_public(work) or str(work.pk) in kept}
    out = []
    for key, item in zip(keys, items, strict=True):
        row = {
            "note": service._text(item.get("note"), NOTE_MAX, lines=True),
            "question": service._text(item.get("question"), QUESTION_MAX),
        }
        if _EXHIBIT.fullmatch(key):
            row["exhibit"] = key
        elif key in works:
            row["work"] = works[key]
        else:
            raise Refused(pgettext(CTX, "Tura yalnız hamıya açıq zallardakı əsərləri əlavə etmək olar."))
        if row["question"] and _is_solemn(ExhibitionTourStop(**row)):
            raise Refused(pgettext(CTX, "Xatirə zalının lövhəsinə sual yazılmır. Qeyd yaza bilərsiniz."))
        out.append(row)
    return out


def _title(data: dict) -> str:
    title = service._text(data.get("title"), TITLE_MAX)
    if not title:
        raise Refused(pgettext(CTX, "Turun adını yazın."))
    return title


def _settle(viewer: Viewer, tour: ExhibitionTour) -> None:
    """Dəyişən turun vəziyyəti: təsdiqləyənin öz turu açıqdır, müəlliminki təsdiq gözləyir."""
    approver = _approves(viewer, tour)
    tour.is_approved = approver
    tour.approved_by, tour.approved_at = (viewer.user, timezone.now()) if approver else (None, None)


def _link(tour: ExhibitionTour) -> str:
    return f"{service.GALLERY_LINK}&tour={tour.pk}"


def _ask(viewer: Viewer, tour: ExhibitionTour) -> None:
    text = " — ".join(filter(None, [viewer.user.get_full_name() or "", tour.title]))
    service.notify_approvers(viewer, tour.unit, pgettext(CTX, "Sərgi turu təsdiq gözləyir"), text, _link(tour))


def _content(tour: ExhibitionTour) -> tuple:
    stops = tour.stops.values_list("work", "exhibit", "note", "question")
    return tour.title, tour.intro, list(stops)


def _hang(viewer: Viewer, tour: ExhibitionTour, stops: list[dict]) -> None:
    ExhibitionTourStop.objects.bulk_create(
        ExhibitionTourStop(organization=viewer.organization, tour=tour, position=index, **stop)
        for index, stop in enumerate(stops, start=1)
    )


def _check_creator(viewer: Viewer) -> None:
    if viewer.organization is None or viewer.read_only or not viewer.holds_key:
        raise Refused(pgettext(CTX, "Tur qurmaq icazəniz yoxdur."), 403)


def _own_locked(viewer: Viewer, pk) -> ExhibitionTour:
    """Yalnız müəllifin turu, sətir kilidi ilə; çağıran ``transaction.atomic`` içindədir."""
    tour = _tours(viewer).select_for_update(of=("self",)).filter(pk=pk).first()
    if tour is None:
        raise _missing()
    if viewer.read_only or not _is_author(viewer, tour):
        raise Refused(pgettext(CTX, "Turu yalnız onu quran müəllim dəyişə bilər."), 403)
    return tour


def create_tour(viewer: Viewer, data: dict) -> dict:
    _check_creator(viewer)
    title, stops = _title(data), _clean_stops(viewer, data.get("stops"), set())
    if _tours(viewer).filter(created_by=viewer.user).count() >= MAX_TOURS_PER_USER:
        raise Refused(pgettext(CTX, "Çox tur qurmusunuz. Əvvəl lazım olmayanı silin."))
    with transaction.atomic():
        tour = ExhibitionTour(
            organization=viewer.organization,
            created_by=viewer.user,
            unit=service.home_unit(viewer.user, viewer.organization),
            title=title,
            intro=service._text(data.get("intro"), INTRO_MAX, lines=True),
        )
        _settle(viewer, tour)
        tour.save()
        _hang(viewer, tour, stops)
        if not tour.is_approved:
            _ask(viewer, tour)
        service._audit(viewer, AuditAction.CREATE, tour, title=title, stops=len(stops))
    return open_tour(viewer, tour.pk)


def update_tour(viewer: Viewer, pk, data: dict) -> dict:
    _check_creator(viewer)
    with transaction.atomic():
        tour = _own_locked(viewer, pk)
        kept = {str(key) for key in tour.stops.filter(work__isnull=False).values_list("work", flat=True)}
        before, was_open = _content(tour), tour.is_approved
        tour.title, stops = _title(data), _clean_stops(viewer, data.get("stops"), kept)
        tour.intro = service._text(data.get("intro"), INTRO_MAX, lines=True)
        tour.stops.all().delete()
        _hang(viewer, tour, stops)
        if before != _content(tour) or not was_open:
            _settle(viewer, tour)
        tour.save()
        if was_open and not tour.is_approved:  # onsuz da növbədə olan tur üçün ikinci bildiriş getmir
            _ask(viewer, tour)
        service._audit(viewer, AuditAction.UPDATE, tour, title=tour.title, stops=len(stops))
    return open_tour(viewer, pk)


def approve_tour(viewer: Viewer, pk, data: dict) -> dict:
    """Təsdiqləyən yalnız gördüyü məzmunu açır: bu arada dəyişibsə, yenidən baxmalıdır."""
    with transaction.atomic():
        tour = _tours(viewer).select_for_update(of=("self",)).filter(pk=pk).select_related("unit", "created_by").first()
        if tour is None:
            raise _missing()
        if not _approves(viewer, tour):
            raise service._no_approval()
        if not tour.is_approved:
            if data.get("version") != tour.updated_at.isoformat():
                raise Refused(pgettext(CTX, "Tur bu arada dəyişib. Yenidən açıb baxın."), 409)
            _settle(viewer, tour)
            tour.save(update_fields=["is_approved", "approved_by", "approved_at", "updated_at"])
            service._audit(viewer, AuditAction.UPDATE, tour, is_approved=True)
            title = pgettext(CTX, "Sərgi turunuz təsdiqləndi")
            service._notify(viewer, tour.created_by, title, tour.title, _link(tour))
    return open_tour(viewer, pk)


def delete_tour(viewer: Viewer, pk) -> None:
    with transaction.atomic():
        tour = _own_locked(viewer, pk)
        service._audit(viewer, AuditAction.DELETE, tour, title=tour.title)
        tour.delete()


__all__ = [
    "MAX_STOPS",
    "MIN_STOPS",
    "approve_tour",
    "create_tour",
    "delete_tour",
    "list_mine",
    "open_tour",
    "update_tour",
]
